import Booking from '../models/Booking.js';
import Notification from '../models/notification.model.js';
import User from '../models/user.model.js';
import Listing from '../models/listing.model.js';
import Helper from '../models/helper.model.js';
import Service from '../models/service.model.js';
import Event from '../models/event.model.js';
import Shuttle from '../models/shuttle.model.js';
import ShuttleBooking from '../models/shuttleBooking.model.js';
import MovingVehicle from '../models/movingVehicle.model.js';
import MovingRequest from '../models/movingRequest.model.js';
import { advanceShuttleDeparture, getScheduledShuttleDeparture } from './shuttleTripLifecycle.js';
import { emitPublicShuttleEvent, emitUserShuttleEvent } from './shuttleRealtime.js';
import { sendFoodTableReminders } from '../controllers/foodTableBooking.controller.js';
import { sendFoodOrderReminders } from '../controllers/foodOrderJourney.controller.js';
import { isStayListing } from '../controllers/booking.js';
import { getStaySchedule } from './staySchedule.js';

const isBookingAlertsEnabled = async (userId) => {
  if (!userId) return false;
  const user = await User.findById(userId).select('notificationPreferences').lean();
  return user?.notificationPreferences?.activity?.bookingUpdates !== false;
};

async function sendStayCheckoutReminders(now) {
  const day = 24 * 60 * 60 * 1000;
  const bookings = await Booking.find({
    listing: { $ne: null }, status: { $in: ['confirmed', 'approved'] },
    endDate: { $gte: new Date(now.getTime() - day), $lte: new Date(now.getTime() + 2 * day) },
  }).populate({ path: 'listing', select: 'name type kind listingType pricePeriod checkInTime checkOutTime userRef' });
  for (const booking of bookings) {
    if (!isStayListing(booking.listing)) continue;
    const checkout = booking.staySchedule?.checkOutAt || getStaySchedule(booking.startDate, booking.endDate, booking.listing).checkOutAt;
    if (!checkout) continue;
    const remaining = new Date(checkout).getTime() - now.getTime();
    const key = remaining > 0 && remaining <= day ? 'stay_checkout_24h' : remaining <= 0 && remaining > -6 * 60 * 60 * 1000 ? 'stay_checkout_due' : null;
    if (!key || booking.remindersSent.includes(key)) continue;
    const claim = await Booking.updateOne({ _id: booking._id, status: { $in: ['confirmed', 'approved'] }, remindersSent: { $ne: key } }, { $addToSet: { remindersSent: key } });
    if (claim.modifiedCount !== 1) continue;
    try {
      const formatted = new Date(checkout).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' });
      const recipients = [
        ...(booking.customerRemindersEnabled !== false ? [{ id: booking.user, host: false }] : []),
        { id: booking.listing.userRef, host: true },
      ];
      const notifications = [];
      for (const recipient of recipients) {
        if (!recipient.id || !(await isBookingAlertsEnabled(recipient.id))) continue;
        notifications.push({
          userId: recipient.id, type: 'booking', title: key === 'stay_checkout_due' ? 'Stay checkout is due' : 'Upcoming stay checkout',
          message: recipient.host
            ? `Checkout for "${booking.listing.name}" is ${formatted}. Record checkout in Calendar when the guest leaves.`
            : `Checkout for "${booking.listing.name}" is ${formatted}. Review your checkout instructions or message your host.`,
          data: { bookingId: booking._id, route: `/calendar?bookingId=${booking._id}`, reminderStage: key },
        });
      }
      if (notifications.length) await Notification.insertMany(notifications);
    } catch (error) {
      await Booking.updateOne({ _id: booking._id }, { $pull: { remindersSent: key } });
      console.error('[STAY CHECKOUT REMINDER]', error.message);
    }
  }
}

const checkShuttleDepartureReminders = async (now) => {
  try {
    // departureDate is stored as a local calendar date; query a wide range, then
    // use the shared South Africa timezone parser for the actual departure time.
    const shuttles = await Shuttle.find({
      active: true,
      currentStatus: { $in: ['scheduled', 'boarding'] },
      departureDate: { $gte: new Date(now.getTime() - 26 * 60 * 60 * 1000), $lte: new Date(now.getTime() + 26 * 60 * 60 * 1000) },
      departureTime: /(\d{1,2}:\d{2}|\d{1,2}\s*(AM|PM|A\.?M\.?|P\.?M\.?))/i,
    }).select('_id currentStatus departureDate departureTime originCity destinationCity');

    const reminderStages = [
      { label: '1 hour', minutes: 60 },
      { label: '30 minutes', minutes: 30 },
    ];

    for (const shuttle of shuttles) {
      const departureAt = getScheduledShuttleDeparture(shuttle);
      if (!departureAt) continue;
      // Run the same transition from a minute scheduler so currently open
      // browser tabs update even when nobody reloads the shuttle page.
      await advanceShuttleDeparture(shuttle, now);
      const timeUntilDeparture = departureAt.getTime() - now.getTime();
      for (const stage of reminderStages) {
        const stageMs = stage.minutes * 60 * 1000;
        // The scheduler runs once per minute. A five-minute window tolerates
        // a short API restart while keeping the reminder close to its target.
        if (timeUntilDeparture > stageMs || timeUntilDeparture <= stageMs - 5 * 60 * 1000) continue;
        const reminderKey = `departure_${stage.minutes}m_${departureAt.getTime()}`;
        const bookings = await ShuttleBooking.find({
          shuttleRef: shuttle._id,
          status: { $in: ['approved', 'paid'] },
          remindersSent: { $ne: reminderKey },
        }).select('_id passengerRef pickupLocation dropoffLocation');

        for (const booking of bookings) {
          if (!await isBookingAlertsEnabled(booking.passengerRef)) continue;
          const claim = await ShuttleBooking.updateOne(
            { _id: booking._id, status: { $in: ['approved', 'paid'] }, remindersSent: { $ne: reminderKey } },
            { $addToSet: { remindersSent: reminderKey } }
          );
          if (claim.modifiedCount !== 1) continue;

          const title = 'Shuttle departure reminders';
          const previousReminder = await Notification.findOne({
            userId: booking.passengerRef,
            type: 'shuttle',
            'data.bookingId': booking._id,
            'data.isDepartureReminderGroup': true,
            'data.departureAt': departureAt.toISOString(),
          });
          const reminderStagesSent = [...new Set([...(previousReminder?.data?.reminderStages || []), `departure_${stage.minutes}m`])]
            .sort((a, b) => Number(b.match(/_(\d+)m$/)?.[1] || 0) - Number(a.match(/_(\d+)m$/)?.[1] || 0));
          const stagesText = reminderStagesSent.map((key) => key === 'departure_60m' ? '1 hour' : '30 minutes').join(' and ');
          const message = `Your confirmed shuttle from ${shuttle.originCity} to ${shuttle.destinationCity} is scheduled to depart in ${stage.label}. Be ready at ${booking.pickupLocation || 'your agreed pickup point'} and watch for driver updates. Reminder(s): ${stagesText}.`;
          try {
            const data = {
                bookingId: booking._id,
                shuttleId: shuttle._id,
                isDepartureReminderGroup: true,
                notificationGroup: `shuttle-booking-reminder-${booking._id}`,
                departureAt: departureAt.toISOString(),
                reminderStages: reminderStagesSent,
                pickupLocation: booking.pickupLocation,
                dropoffLocation: booking.dropoffLocation,
                route: '/shuttles?tab=my-tickets',
              };
            if (previousReminder) {
              previousReminder.title = title;
              previousReminder.message = message;
              previousReminder.data = data;
              previousReminder.read = false;
              await previousReminder.save();
            } else {
              await Notification.create({ userId: booking.passengerRef, type: 'shuttle', title, message, data });
            }
          } catch (notificationError) {
            await ShuttleBooking.updateOne({ _id: booking._id }, { $pull: { remindersSent: reminderKey } });
            console.error(`[SHUTTLE REMINDER] Could not send ${stage.label} reminder for ${booking._id}:`, notificationError.message);
          }
        }
      }
    }
  } catch (error) {
    console.error('[SHUTTLE REMINDER] Scheduler error:', error.message);
  }
};

const expireStaleShuttleAndMovingRides = async (now) => {
  try {
    // 1. Auto-expire approved shuttle bookings past their 24h paymentDeadline and release seats.
    const overdueApprovedBookings = await ShuttleBooking.find({
      status: 'approved',
      paymentDeadline: { $ne: null, $lt: now },
    }).populate('shuttleRef', 'originCity destinationCity');

    for (const booking of overdueApprovedBookings) {
      const claim = await ShuttleBooking.findOneAndUpdate(
        { _id: booking._id, status: 'approved', paymentDeadline: { $lt: now } },
        { $set: { status: 'cancelled', declineReason: 'Payment deadline (24 hours) expired automatically.' } },
        { new: true }
      );
      if (!claim) continue;
      const update = { $inc: { availableSeats: claim.seatsBooked || 1 } };
      if (claim.seatNumbers?.length) update.$pull = { reservedSeatNumbers: { $in: claim.seatNumbers.map(String) } };
      await Shuttle.findByIdAndUpdate(claim.shuttleRef, update).catch(() => {});

      await Promise.all([
        Notification.create({
          userId: claim.passengerRef,
          type: 'shuttle',
          title: '⌛ Shuttle Booking Expired',
          message: `Your approved booking for ${booking.shuttleRef?.originCity || 'your shuttle'} → ${booking.shuttleRef?.destinationCity || ''} expired because payment was not completed within 24 hours.`,
          data: { bookingId: claim._id, shuttleId: claim.shuttleRef, route: '/shuttles?tab=my-tickets' },
        }),
        Notification.create({
          userId: claim.driverRef,
          type: 'shuttle',
          title: 'Seat Released (Unpaid Booking Expired)',
          message: `${claim.passengerName}'s seat reservation expired after 24 hours without payment and the seat(s) returned to availability.`,
          data: { bookingId: claim._id, shuttleId: claim.shuttleRef, route: '/shuttles?tab=driver-desk' },
        }),
      ]).catch(() => {});

      emitUserShuttleEvent([claim.passengerRef, claim.driverRef], 'booking:updated', {
        bookingId: String(claim._id),
        shuttleId: String(claim.shuttleRef),
        status: 'cancelled',
      });
      emitPublicShuttleEvent('shuttle:updated', { shuttleId: String(claim.shuttleRef) });
    }

    // 2. Auto-expire pending shuttle requests whose shuttle departure has passed by >15m or >24h stale.
    const stalePendingBookings = await ShuttleBooking.find({
      status: 'pending_approval',
    }).populate('shuttleRef', 'departureDate departureTime originCity destinationCity currentStatus');

    for (const pending of stalePendingBookings) {
      const shuttle = pending.shuttleRef;
      const departureAt = shuttle ? getScheduledShuttleDeparture(shuttle) : null;
      const pastDeparture = departureAt && departureAt.getTime() + 15 * 60 * 1000 < now.getTime();
      const staleAge = pending.createdAt && new Date(pending.createdAt).getTime() + 24 * 60 * 60 * 1000 < now.getTime();
      const inactiveShuttle = !shuttle || ['completed', 'cancelled', 'arrived'].includes(shuttle.currentStatus);
      if (!pastDeparture && !staleAge && !inactiveShuttle) continue;

      const claim = await ShuttleBooking.findOneAndUpdate(
        { _id: pending._id, status: 'pending_approval' },
        { $set: { status: 'declined', declineReason: 'Request expired before departure with no driver confirmation.' } },
        { new: true }
      );
      if (!claim) continue;
      if (shuttle?._id) {
        const update = { $inc: { availableSeats: claim.seatsBooked || 1 } };
        if (claim.seatNumbers?.length) update.$pull = { reservedSeatNumbers: { $in: claim.seatNumbers.map(String) } };
        await Shuttle.findByIdAndUpdate(shuttle._id, update).catch(() => {});
      }
      await Notification.create({
        userId: claim.passengerRef,
        type: 'shuttle',
        title: '⌛ Shuttle Request Expired',
        message: `Your pending seat request for ${shuttle?.originCity || 'shuttle'} → ${shuttle?.destinationCity || ''} expired automatically and your seat reservation was released.`,
        data: { bookingId: claim._id, shuttleId: claim.shuttleRef, route: '/shuttles' },
      }).catch(() => {});

      emitUserShuttleEvent([claim.passengerRef, claim.driverRef], 'booking:updated', {
        bookingId: String(claim._id),
        shuttleId: String(claim.shuttleRef),
        status: 'declined',
      });
      emitPublicShuttleEvent('shuttle:updated', { shuttleId: String(claim.shuttleRef) });
    }

    // 3. Reset stale live GPS beacons (> 2 minutes since last ping).
    const staleGpsCutoff = new Date(now.getTime() - 2 * 60 * 1000);
    await Promise.all([
      Shuttle.updateMany(
        { 'currentCoordinates.isLive': true, 'currentCoordinates.updatedAt': { $lt: staleGpsCutoff } },
        { $set: { 'currentCoordinates.isLive': false } }
      ),
      MovingVehicle.updateMany(
        { 'liveCoordinates.isLive': true, 'liveCoordinates.updatedAt': { $lt: staleGpsCutoff } },
        { $set: { 'liveCoordinates.isLive': false } }
      ),
    ]).catch(() => {});

    // 4. Auto-expire stale unanswered MovingRequests (> 45m old AND requestedAt passed).
    const staleMovingCutoff = new Date(now.getTime() - 45 * 60 * 1000);
    const expiredMovingRequests = await MovingRequest.find({
      status: 'pending',
      createdAt: { $lt: staleMovingCutoff },
      requestedAt: { $lt: now },
    });

    for (const moveReq of expiredMovingRequests) {
      const claim = await MovingRequest.findOneAndUpdate(
        { _id: moveReq._id, status: 'pending' },
        { $set: { status: 'cancelled', cancellationReason: 'Expired automatically with no driver response.', cancelledAt: now, cancelledByRole: 'system' } },
        { new: true }
      );
      if (!claim) continue;
      await MovingVehicle.updateOne(
        { _id: claim.vehicleRef, currentRequestRef: claim._id },
        { $set: { currentRequestRef: null } }
      ).catch(() => {});
      await Notification.create({
        userId: claim.requesterRef,
        type: 'shuttle',
        title: '⌛ Moving Request Expired',
        message: 'Your pending moving request expired with no driver response. The vehicle is released and you can request another nearby truck.',
        data: { movingRequestId: claim._id, route: '/shuttles?vehicleType=moving' },
      }).catch(() => {});

      emitUserShuttleEvent([claim.requesterRef, claim.driverRef], 'moving:updated', {
        requestId: String(claim._id),
        status: 'cancelled',
      });
      emitPublicShuttleEvent('moving:updated', { vehicleId: String(claim.vehicleRef) });
    }
  } catch (error) {
    console.error('[SHUTTLE EXPIRY] Scheduler error:', error.message);
  }
};

/**
 * Periodically processes reminders and auto-cancellations
 */
export const checkBookingsAndActions = async () => {
  try {
    const now = new Date();
    await sendFoodTableReminders(now).catch((error) => console.error('[FOOD TABLE REMINDERS]', error.message));
    await sendFoodOrderReminders(now).catch((error) => console.error('[FOOD ORDER REMINDERS]', error.message));
    await sendStayCheckoutReminders(now).catch((error) => console.error('[STAY CHECKOUT REMINDERS]', error.message));
    await checkShuttleDepartureReminders(now);
    await expireStaleShuttleAndMovingRides(now);
    
    // -------------------------------------------------------------
    // TASK 1: REMIND BOTH BOOKING PARTIES AT 24, 8, AND 2 HOURS
    // -------------------------------------------------------------
    const oneDayLater = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const upcomingBookings = await Booking.find({
      $or: [
        { 'staySchedule.checkInAt': { $gt: now, $lte: oneDayLater } },
        { startDate: { $gt: new Date(now.getTime() - 24 * 60 * 60 * 1000), $lte: oneDayLater } },
      ],
      status: { $in: ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing'] }
    })
    .populate('user', 'username')
    .populate({ path: 'listing', populate: [{ path: 'userRef', select: 'username' }, { path: 'creator', select: 'username' }] })
    .populate({ path: 'helper', populate: { path: 'userRef', select: 'username' } })
    .populate({ path: 'service', populate: [{ path: 'userRef', select: 'username' }, { path: 'creator', select: 'username' }] })
    .populate({ path: 'event', populate: { path: 'userRef', select: 'username' } });

    for (const booking of upcomingBookings) {
      const item = booking.listing || booking.helper || booking.service || booking.event;
      const clientId = booking.user?._id?.toString();
      const provider = item?.userRef || item?.creator;
      const providerId = provider?._id?.toString();
      if (!clientId) continue;

      const scheduledStart = booking.listing && isStayListing(booking.listing)
        ? booking.staySchedule?.checkInAt || getStaySchedule(booking.startDate, booking.endDate, booking.listing).checkInAt
        : booking.startDate;
      const timeUntilStartMs = new Date(scheduledStart).getTime() - now.getTime();
      const reminderStages = [
        { key: '24h', minutes: 1440, window: 60, label: '24-hour' },
        { key: '8h', minutes: 480, window: 60, label: '8-hour' },
        { key: '2h', minutes: 120, window: 60, label: '2-hour' },
        { key: '30m', minutes: 30, window: 5, label: '30-minute' },
        { key: '10m', minutes: 10, window: 5, label: '10-minute' },
      ];
      // Use a shorter delivery window for reminders close to the appointment.
      const stage = reminderStages.find(({ minutes, window }) =>
        timeUntilStartMs <= minutes * 60 * 1000 && timeUntilStartMs > (minutes - window) * 60 * 1000
      );
      if (!stage || (booking.remindersSent || []).includes(stage.key)) continue;

      // Claim this stage atomically so duplicate API instances cannot send it twice.
      const claim = await Booking.updateOne(
        { _id: booking._id, status: { $in: ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing'] }, remindersSent: { $ne: stage.key } },
        { $addToSet: { remindersSent: stage.key } }
      );
      if (claim.modifiedCount !== 1) continue;

      const itemName = item ? item.name || item.title : 'Service Request';
      const providerName = provider?.username || item?.name || item?.title || 'your service provider';
      const clientName = booking.user?.username || 'the client';
      const formattedDate = new Date(scheduledStart).toLocaleDateString('en-ZA', {
        weekday: 'long', 
        day: 'numeric', 
        month: 'long', 
        year: 'numeric',
        timeZone: 'Africa/Johannesburg'
      });
      const formattedTime = new Date(scheduledStart).toLocaleTimeString('en-ZA', {
        hour: '2-digit', 
        minute: '2-digit',
        timeZone: 'Africa/Johannesburg'
      });
      const audience = new Map();
      if (booking.customerRemindersEnabled !== false) audience.set(clientId, { userId: booking.user._id, role: 'client', name: clientName });
      if (providerId && !audience.has(providerId)) audience.set(providerId, { userId: provider._id, role: 'provider', name: providerName });
      const enabledRecipients = await Promise.all([...audience.values()].map(async (recipient) => (
        await isBookingAlertsEnabled(recipient.userId) ? recipient : null
      )));
      const recipients = enabledRecipients.filter(Boolean);
      if (!recipients.length) continue;

      const title = `⏰ ${stage.label} booking reminder`;
      const notifications = recipients.map((recipient) => {
        const message = booking.status === 'pending'
          ? recipient.role === 'provider'
            ? `The request for "${itemName}" from ${clientName} is still awaiting your response for ${formattedTime} on ${formattedDate}.`
            : `Your request for "${itemName}" is still waiting for the provider to accept ${formattedTime} on ${formattedDate}.`
          : recipient.role === 'provider'
            ? `You have a booking for "${itemName}" with ${clientName} at ${formattedTime} on ${formattedDate}.`
            : `Your booking for "${itemName}" with ${providerName} is at ${formattedTime} on ${formattedDate}.`;
        return {
          userId: recipient.userId,
          type: 'booking',
          title,
          message: `${message} This is your ${stage.label} reminder.`,
          data: { bookingId: booking._id, type: 'reminder', reminderStage: stage.key, audience: recipient.role, route: `/calendar?bookingId=${booking._id}` }
        };
      });

      try {
        await Notification.insertMany(notifications);
      } catch (error) {
        await Booking.updateOne({ _id: booking._id }, { $pull: { remindersSent: stage.key } });
        console.error(`[BOOKING REMINDER] Could not save ${stage.key} reminder for ${booking._id}:`, error.message);
        continue;
      }

    }

    // -------------------------------------------------------------
    // TASK 2: AUTO-EXPIRE UNANSWERED PENDING REQUESTS
    // -------------------------------------------------------------
    const expiredPendingBookings = await Booking.find({
      status: 'pending',
      $or: [
        { startDate: { $lte: now } },
        { createdAt: { $lt: new Date(now.getTime() - 48 * 60 * 60 * 1000) } }
      ]
    })
    .populate('user')
    .populate({ path: 'listing', populate: { path: 'userRef' } })
    .populate({ path: 'helper', populate: { path: 'userRef' } })
    .populate({ path: 'service', populate: [{ path: 'userRef' }, { path: 'creator' }] })
    .populate({ path: 'event', populate: { path: 'userRef' } });

    for (const pending of expiredPendingBookings) {
      pending.status = 'declined';
      await pending.save().catch(() => {});

      const item = pending.listing || pending.helper || pending.service || pending.event;
      const itemName = item?.name || item?.title || 'Service Request';
      const hostId = item?.userRef?._id || item?.userRef || item?.creator?._id || item?.creator;
      if (pending.event?._id) {
        await Event.updateOne({ _id: pending.event._id }, { $inc: { ticketsBooked: -Math.max(1, Number(pending.numberOfGuests) || 1) } }).catch(() => {});
      }
      if (pending.event?._id) {
        await Event.updateOne({ _id: pending.event._id }, { $inc: { ticketsBooked: -Math.max(1, Number(pending.numberOfGuests) || 1) } }).catch(() => {});
      }

      if (pending.user && await isBookingAlertsEnabled(pending.user._id)) {
        await new Notification({
          userId: pending.user._id,
          type: 'booking',
          title: '⌛ Booking Request Expired',
          message: `Your booking request for "${itemName}" has expired because the host did not respond in time. The time slot has been released.`,
          data: { bookingId: pending._id, status: 'declined' }
        }).save().catch(() => {});
      }

      if (hostId && await isBookingAlertsEnabled(hostId)) {
        await new Notification({
          userId: hostId,
          type: 'booking',
          title: '⌛ Booking Request Expired',
          message: `The booking request for "${itemName}" from ${pending.user?.username || 'a guest'} has expired and the calendar slot has been unblocked.`,
          data: { bookingId: pending._id, status: 'declined' }
        }).save().catch(() => {});
      }
    }

    // Remind customers once when a provider has finished the work and
    // customer confirmation is still outstanding.
    const awaitingConfirmation = await Booking.find({
      status: 'work_completed',
      $or: [{ helper: { $ne: null } }, { service: { $ne: null } }],
      'serviceMilestones.workFinishedAt': { $ne: null, $lte: new Date(now.getTime() - 2 * 60 * 60 * 1000) },
      'serviceMilestones.completionReminderSentAt': null,
    }).select('user');
    for (const booking of awaitingConfirmation) {
      const claim = await Booking.updateOne(
        { _id: booking._id, status: 'work_completed', 'serviceMilestones.completionReminderSentAt': null },
        { $set: { 'serviceMilestones.completionReminderSentAt': now } }
      );
      if (claim.modifiedCount !== 1 || !await isBookingAlertsEnabled(booking.user)) continue;
      try {
        await Notification.create({
          userId: booking.user, type: 'booking', title: 'Confirm service completion',
          message: 'Your provider marked the work finished. Review the outcome in your booking.',
          data: { bookingId: booking._id, link: '/upcoming-bookings' },
        });
      } catch (error) {
        await Booking.updateOne({ _id: booking._id }, { $set: { 'serviceMilestones.completionReminderSentAt': null } });
        console.error('[completion reminder]', error.message);
      }
    }

    // -------------------------------------------------------------
    // TASK 3: AUTO-CANCELLATION (Date passed without completion)
    // -------------------------------------------------------------
    // Find bookings that have ended and are not completed, cancelled, or declined
    const expiredBookings = await Booking.find({
      endDate: { $lt: now },
      status: { $in: ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'] }
    })
    .populate('user')
    .populate({ path: 'listing', populate: { path: 'userRef' } })
    .populate({ path: 'helper', populate: { path: 'userRef' } })
    .populate({ path: 'service', populate: [{ path: 'userRef' }, { path: 'creator' }] })
    .populate({ path: 'event', populate: { path: 'userRef' } });

    for (const booking of expiredBookings) {
      const item = booking.listing || booking.helper || booking.service || booking.event;
      const itemName = item ? item.name || item.title : 'Service Request';
      if (booking.helper || booking.service) {
        // A passed appointment time does not establish whether work happened.
        // Keep the booking open for both parties to confirm its outcome.
        if (now.getTime() - new Date(booking.endDate).getTime() > 24 * 60 * 60 * 1000) continue;
        const claim = await Booking.updateOne(
          { _id: booking._id, status: booking.status, 'serviceMilestones.followUpSentAt': null },
          { $set: { 'serviceMilestones.followUpSentAt': now } }
        );
        if (claim.modifiedCount !== 1) continue;
        const providerId = item?.userRef?._id || item?.userRef || item?.creator?._id || item?.creator;
        const recipients = [...new Set([booking.user?._id, providerId].filter(Boolean).map(String))];
        const enabled = await Promise.all(recipients.map(async (id) => await isBookingAlertsEnabled(id) ? id : null));
        try {
          const notices = enabled.filter(Boolean).map((userId) => ({
            userId, type: 'booking', title: 'Confirm service outcome',
            message: `The scheduled time for "${itemName}" has passed. Update the booking to confirm what happened.`,
            data: { bookingId: booking._id, link: '/notifications' },
          }));
          if (notices.length) await Notification.insertMany(notices);
        } catch (error) {
          await Booking.updateOne({ _id: booking._id }, { $set: { 'serviceMilestones.followUpSentAt': null } });
          console.error('[service outcome reminder]', error.message);
        }
        continue;
      }
      const formattedDate = new Date(booking.startDate).toLocaleDateString('en-ZA', { 
        day: 'numeric', 
        month: 'short', 
        year: 'numeric' 
      });

      // Update status to cancelled
      booking.status = 'cancelled';
      await booking.save();
      if (booking.event?._id) {
        await Event.updateOne({ _id: booking.event._id }, { $inc: { ticketsBooked: -Math.max(1, Number(booking.numberOfGuests) || 1) } }).catch(() => {});
      }

      const hostId = item?.userRef?._id || item?.userRef || item?.creator?._id || item?.creator;

      // 1. Notify guest
      if (booking.user && await isBookingAlertsEnabled(booking.user._id)) {
        const cancelNotification = new Notification({
          userId: booking.user._id,
          type: 'booking',
          title: '🚨 Booking Auto-Cancelled',
          message: `Your booking for "${itemName}" on ${formattedDate} has been automatically cancelled because it passed the end date without being marked as completed. It has been removed from your active calendar.`,
          data: { bookingId: booking._id, status: 'cancelled' }
        });
        await cancelNotification.save().catch(() => {});
      }

      // 2. Notify host
      if (hostId && await isBookingAlertsEnabled(hostId)) {
        const hostCancelNotification = new Notification({
          userId: hostId,
          type: 'booking',
          title: '🚨 Booking Auto-Cancelled',
          message: `Booking for "${itemName}" on ${formattedDate} with ${booking.user?.username || 'the guest'} was automatically closed because the end date passed without being marked as completed.`,
          data: { bookingId: booking._id, status: 'cancelled' }
        });
        await hostCancelNotification.save().catch(() => {});
      }
    }

  } catch (error) {
    console.error('Error running booking scheduler:', error);
  }
};

/**
 * Initializes the background scheduler job
 */
export const initBookingScheduler = () => {
  if (process.env.NODE_ENV === 'test') {
    console.log('🕒 loopOut Booking Scheduler bypass in test mode.');
    return;
  }

  console.log('🕒 Initializing loopOut Booking Background Scheduler...');
  
  // Run immediately on startup
  checkBookingsAndActions();

  // Run every 60 seconds (1 minute) to check for tasks promptly
  setInterval(checkBookingsAndActions, 60 * 1000);
};
