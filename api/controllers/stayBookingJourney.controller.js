import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Notification from '../models/notification.model.js';
import { isStayListing, isMonthlyRentalListing } from './booking.js';
import { getStaySchedule, getStayGuideVisibility } from '../utils/staySchedule.js';

const confirmed = ['confirmed', 'approved'];
const occupied = ['pending', 'confirmed', 'approved', 'ongoing', 'assigned', 'enroute'];
const fail = (res, status, error) => res.status(status).json({ error });

async function notify(userId, title, message, bookingId) {
  try {
    await Notification.create({ userId, type: 'booking', title, message, data: { bookingId, route: `/calendar?bookingId=${bookingId}` } });
  } catch (error) {
    console.error('[stay notification]', error.message);
  }
}

async function hasAvailability(booking, listing, start, end) {
  const residence = ['house', 'apartment'].includes(String(listing.kind || '').toLowerCase());
  const roomType = (listing.roomTypes || []).find(room => room.name === booking.subtype);
  const inventory = Math.max(1, Number(roomType?.count || (residence
    ? listing.bedrooms || listing.numberOfRooms || listing.totalUnits
    : listing.numberOfRooms || listing.numberOfApartments || listing.totalUnits || listing.bedrooms)) || 1);
  const entire = booking.accommodationSelection === 'entire';
  const requested = entire ? inventory : Math.max(1, Number(booking.numberOfRooms) || 1);
  const overlaps = await Booking.find({
    _id: { $ne: booking._id }, listing: listing._id, status: { $in: occupied },
    startDate: { $lt: end }, endDate: { $gt: start },
    ...(!entire && roomType ? { $or: [{ subtype: booking.subtype }, { accommodationSelection: 'entire' }] } : {}),
  }).select('startDate endDate numberOfRooms accommodationSelection').lean();
  const points = [start.getTime(), ...overlaps.map(b => new Date(b.startDate).getTime())]
    .filter(t => t >= start.getTime() && t < end.getTime());
  return points.every(t => requested + overlaps.reduce((sum, b) => {
    const count = b.accommodationSelection === 'entire' ? inventory : Math.max(1, Number(b.numberOfRooms) || 1);
    return sum + (new Date(b.startDate).getTime() <= t && new Date(b.endDate).getTime() > t ? count : 0);
  }, 0) <= inventory);
}

export const updateStayJourney = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return fail(res, 400, 'Invalid booking.');
    const booking = await Booking.findById(req.params.bookingId).populate('listing');
    const listing = booking?.listing;
    if (!booking || !isStayListing(listing)) return fail(res, 404, 'Stay booking not found.');
    const guest = String(booking.user) === String(req.user.id);
    const host = String(listing.userRef) === String(req.user.id);
    if (!guest && !host) return fail(res, 403, 'This booking belongs to another account.');
    const { action, prompt, checkInId, note, startDate, response, guide } = req.body;
    if (!confirmed.includes(booking.status)) return fail(res, 409, 'This stay is not confirmed.');
    const now = new Date();
    let recipient = guest ? listing.userRef : booking.user;
    let title, message;
    const changes = {};
    if (action === 'on_way' && guest) {
      if (booking.stayMilestones?.onTheWayAt || booking.stayMilestones?.arrivedAt) return fail(res, 409, 'This update was already recorded.');
      changes['stayMilestones.onTheWayAt'] = now;
      title = 'Guest on the way'; message = 'Your guest is on the way to the property.';
    } else if (action === 'check_in' && host && !guest) {
      if (booking.stayMilestones?.hostCheckedInAt) return fail(res, 409, 'The guest has already been checked in.');
      changes['stayMilestones.hostCheckedInAt'] = now;
      if (!booking.stayMilestones?.arrivedAt) changes['stayMilestones.arrivedAt'] = now;
      recipient = booking.user;
      title = 'Host checked you in'; message = 'Your host has checked you in. Your stay details are available in Calendar.';
    } else if (action === 'save_guide' && host && !guest) {
      const method = String(guide?.method || 'in_person');
      const arrivalInstructions = String(guide?.arrivalInstructions || '').trim();
      const checkoutInstructions = String(guide?.checkoutInstructions || '').trim();
      if (!['in_person', 'lockbox', 'keypad', 'other'].includes(method) || arrivalInstructions.length > 1500 || checkoutInstructions.length > 1500)
        return fail(res, 400, 'Choose a check-in method and keep each instruction under 1,500 characters.');
      changes.stayGuide = { method, arrivalInstructions, checkoutInstructions, updatedAt: now };
      title = 'Stay guide updated'; message = 'Your host updated the arrival and checkout guide for your reservation.';
    } else if (action === 'follow_up' && guest) {
      if (!['still_on', 'how_far'].includes(prompt)) return fail(res, 400, 'Choose a follow-up question.');
      if (booking.checkIns.some(c => c.prompt === prompt && !c.respondedAt)) return fail(res, 409, 'This question is already waiting for a reply.');
      if (booking.checkIns.length >= 50) return fail(res, 409, 'Please contact your host directly.');
      changes.$push = { checkIns: { requestedBy: booking.user, prompt, requestedAt: now } };
      title = 'Guest follow-up'; message = prompt === 'still_on' ? 'Your guest asks if the stay is still on.' : 'Your guest asks about arrival or check-in details.';
    } else if (action === 'reply' && host) {
      const question = booking.checkIns.id(checkInId);
      if (!question || question.respondedAt) return fail(res, 409, 'This question is unavailable or already answered.');
      const reply = String(note || '').trim();
      if (!reply || reply.length > 240) return fail(res, 400, 'Enter a reply of up to 240 characters.');
      question.response = 'host_reply'; question.responseNote = reply; question.respondedAt = now;
      title = 'Host replied'; message = reply;
    } else if (action === 'reschedule' && guest) {
      const original = new Date(booking.startDate);
      const proposed = new Date(startDate);
      const duration = new Date(booking.endDate) - original;
      if (!Number.isFinite(proposed.getTime()) || proposed <= now || original <= now || proposed.getTime() === original.getTime() || duration <= 0)
        return fail(res, 400, 'Choose a different future check-in date.');
      if (booking.rescheduleRequest?.status === 'pending') return fail(res, 409, 'A date change is already waiting for the host.');
      if (booking.stayMilestones?.arrivedAt) return fail(res, 409, 'An arrived stay cannot be rescheduled here.');
      changes.rescheduleRequest = { proposedStart: proposed, proposedEnd: new Date(proposed.getTime() + duration), status: 'pending', requestedAt: now, respondedAt: null };
      title = 'Stay date change requested'; message = 'Your guest requested a different check-in date. Review it in your calendar.';
    } else if (action === 'respond_reschedule' && host) {
      const request = booking.rescheduleRequest;
      if (request?.status !== 'pending' || !['accepted', 'declined'].includes(response)) return fail(res, 409, 'No date change is available to review.');
      if (response === 'accepted') {
        const start = new Date(request.proposedStart), end = new Date(request.proposedEnd);
        if (start <= now || new Date(booking.startDate) <= now || booking.stayMilestones?.arrivedAt) return fail(res, 409, 'This stay can no longer be rescheduled here.');
        if (!(await hasAvailability(booking, listing, start, end))) return fail(res, 409, 'The property is unavailable for those dates.');
        changes.startDate = start; changes.endDate = end; changes.remindersSent = [];
        changes.staySchedule = getStaySchedule(start, end, listing);
        if (isMonthlyRentalListing(listing)) changes.moveInDate = start;
      }
      changes['rescheduleRequest.status'] = response; changes['rescheduleRequest.respondedAt'] = now;
      title = `Stay date change ${response}`;
      message = response === 'accepted' ? 'Your host accepted the new dates.' : 'Your host declined the change. Your original dates remain booked.';
    } else return fail(res, 403, 'This action is not available for this account.');

    if (changes.$push) { booking.checkIns.push(changes.$push.checkIns); delete changes.$push; }
    for (const [key, value] of Object.entries(changes)) booking.set(key, value);
    await booking.save();
    await notify(recipient, title, message, booking._id);
    return res.json({ status: booking.status, startDate: booking.startDate, endDate: booking.endDate,
      moveInDate: booking.moveInDate, stayMilestones: booking.stayMilestones, staySchedule: booking.staySchedule, rescheduleRequest: booking.rescheduleRequest,
      checkIns: booking.checkIns, remindersSent: booking.remindersSent, ...getStayGuideVisibility(booking, listing, host) });
  } catch (error) {
    console.error('[stay journey]', error.message);
    return fail(res, 500, 'Could not update the stay. Please try again.');
  }
};
