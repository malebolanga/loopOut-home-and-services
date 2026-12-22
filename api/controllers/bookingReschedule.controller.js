import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import BookingSlotLock from '../models/BookingSlotLock.js';
import Notification from '../models/notification.model.js';

const active = ['confirmed', 'approved', 'assigned'];
const providerId = (booking) => String(booking.helper?.userRef?._id || booking.helper?.userRef || booking.service?.userRef?._id || booking.service?.userRef || booking.service?.creator?._id || booking.service?.creator || '');
const loadBooking = (id) => Booking.findById(id)
  .populate({ path: 'helper', select: 'name userRef' })
  .populate({ path: 'service', select: 'name title userRef creator' });
const notify = async (data) => {
  try { await Notification.create(data); }
  catch (error) { console.error('[booking reschedule notification]', error.message); }
};

export const requestReschedule = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(400).json({ error: 'Invalid booking.' });
    const booking = await loadBooking(req.params.bookingId);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (String(booking.user) !== String(req.user.id)) return res.status(403).json({ error: 'Only the customer can request a new time.' });
    if (!(booking.helper || booking.service) || !active.includes(booking.status) || new Date(booking.startDate) <= new Date()) {
      return res.status(409).json({ error: 'Only an upcoming accepted service can be rescheduled.' });
    }
    const start = new Date(req.body.startDate);
    const duration = new Date(booking.endDate) - new Date(booking.startDate);
    if (!Number.isFinite(start.getTime()) || start <= new Date() || start.getTime() === new Date(booking.startDate).getTime() || duration <= 0 || duration > 86400000) {
      return res.status(400).json({ error: 'Choose a different future time for the same service duration.' });
    }
    const recipient = providerId(booking);
    if (!recipient) return res.status(409).json({ error: 'Provider account not found.' });
    const request = { proposedStart: start, proposedEnd: new Date(start.getTime() + duration), status: 'pending', requestedAt: new Date(), respondedAt: null };
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: active }, 'rescheduleRequest.status': { $ne: 'pending' }, startDate: booking.startDate },
      { $set: { rescheduleRequest: request } }, { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'A request is already pending or the booking changed.' });
    await notify({ userId: recipient, type: 'booking', title: 'Reschedule request', message: 'Your customer requested a new appointment time. Review it in your booking notification.', data: { bookingId: booking._id, link: '/notifications' } });
    return res.json({ rescheduleRequest: updated.rescheduleRequest });
  } catch (error) {
    console.error('[requestReschedule]', error.message);
    return res.status(500).json({ error: 'Could not request a new time.' });
  }
};

export const respondReschedule = async (req, res) => {
  const lockId = new mongoose.Types.ObjectId();
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId) || !['accepted', 'declined'].includes(req.body.response)) return res.status(400).json({ error: 'Invalid response.' });
    const booking = await loadBooking(req.params.bookingId);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (providerId(booking) !== String(req.user.id)) return res.status(403).json({ error: 'Only the provider can respond.' });
    const request = booking.rescheduleRequest;
    if (request?.status !== 'pending' || !active.includes(booking.status)) return res.status(409).json({ error: 'This request is no longer pending.' });
    const changes = { 'rescheduleRequest.status': req.body.response, 'rescheduleRequest.respondedAt': new Date() };
    if (req.body.response === 'accepted') {
      const start = new Date(request.proposedStart);
      const end = new Date(request.proposedEnd);
      if (start <= new Date()) return res.status(409).json({ error: 'The proposed time has passed.' });
      const resourceType = booking.helper ? 'helper' : 'service';
      const resourceId = booking.helper?._id || booking.service?._id;
      const overlap = { [resourceType]: resourceId, _id: { $ne: booking._id }, status: { $in: ['pending', ...active, 'enroute', 'ongoing'] }, startDate: { $lt: end }, endDate: { $gt: start } };
      if (await Booking.exists(overlap)) return res.status(409).json({ error: 'That time is no longer available.' });
      const first = Math.floor(start.getTime() / 60000) * 60000;
      const last = Math.ceil(end.getTime() / 60000) * 60000;
      const ownLocks = await BookingSlotLock.find({ resourceType, resourceId, bookingId: booking._id, minute: { $gte: new Date(first), $lt: new Date(last) } }).select('minute');
      const ownMinutes = new Set(ownLocks.map((lock) => new Date(lock.minute).getTime()));
      const locks = [];
      for (let minute = first; minute < last; minute += 60000) {
        if (!ownMinutes.has(minute)) locks.push({ resourceType, resourceId, minute: new Date(minute), bookingId: lockId, expiresAt: new Date(Date.now() + 600000) });
      }
      if (locks.length) await BookingSlotLock.insertMany(locks, { ordered: true });
      if (await Booking.exists(overlap)) {
        await BookingSlotLock.deleteMany({ bookingId: lockId });
        return res.status(409).json({ error: 'That time is no longer available.' });
      }
      changes.startDate = start;
      changes.endDate = end;
      changes.remindersSent = [];
    }
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: active }, 'rescheduleRequest.status': 'pending', 'rescheduleRequest.requestedAt': request.requestedAt },
      { $set: changes }, { new: true }
    );
    if (!updated) {
      await BookingSlotLock.deleteMany({ bookingId: lockId });
      return res.status(409).json({ error: 'The booking changed. Refresh and try again.' });
    }
    if (req.body.response === 'accepted') {
      await BookingSlotLock.deleteMany({ bookingId: booking._id, $or: [{ minute: { $lt: new Date(Math.floor(new Date(updated.startDate).getTime() / 60000) * 60000) } }, { minute: { $gte: new Date(Math.ceil(new Date(updated.endDate).getTime() / 60000) * 60000) } }] }).catch(() => {});
    }
    await notify({ userId: booking.user, type: 'booking', title: 'Reschedule request ' + req.body.response, message: req.body.response === 'accepted' ? 'Your provider accepted the new appointment time.' : 'Your provider declined the new time. Your original appointment remains booked.', data: { bookingId: booking._id, link: '/upcoming-bookings' } });
    return res.json({ rescheduleRequest: updated.rescheduleRequest, startDate: updated.startDate, endDate: updated.endDate, remindersSent: updated.remindersSent });
  } catch (error) {
    await BookingSlotLock.deleteMany({ bookingId: lockId }).catch(() => {});
    if (error.code === 11000 || error.writeErrors?.some((entry) => entry.code === 11000)) return res.status(409).json({ error: 'That time is no longer available.' });
    console.error('[respondReschedule]', error.message);
    return res.status(500).json({ error: 'Could not respond to the request.' });
  }
};
