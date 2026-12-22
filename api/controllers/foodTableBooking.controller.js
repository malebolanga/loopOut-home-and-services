import mongoose from 'mongoose';
import TableBooking from '../models/tableBooking.model.js';
import Shop from '../models/shop.model.js';
import Notification from '../models/notification.model.js';

const uid = (req) => String(req.user.id);
const notify = async (userId, title, message, booking) => {
  if (userId) await Notification.create({ userId, type: 'booking', title, message, data: { tableBookingId: booking._id, link: '/food?view=tables' } });
};
const parseTime = (date, time) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) return null;
  const value = new Date(`${date}T${time}:00+02:00`);
  return Number.isFinite(value.getTime()) && value.getTime() > Date.now() ? value : null;
};
const load = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  const booking = await TableBooking.findById(req.params.id);
  if (!booking) return null;
  const shop = await Shop.findById(booking.shopId).select('ownerId');
  return { booking, owner: String(shop?.ownerId || '') === uid(req), customer: booking.customerId === uid(req), ownerId: shop?.ownerId };
};

export const listFoodTableBookings = async (req, res) => {
  const shops = await Shop.find({ ownerId: uid(req) }).select('_id').lean();
  const bookings = await TableBooking.find({ $or: [{ customerId: uid(req) }, { shopId: { $in: shops.map((shop) => String(shop._id)) } }] }).sort({ createdAt: -1 }).lean();
  const owned = new Set(shops.map((shop) => String(shop._id)));
  return res.json({ bookings: bookings.map((booking) => ({ ...booking, viewerRole: booking.customerId === uid(req) ? 'customer' : owned.has(booking.shopId) ? 'owner' : '' })) });
};

export const updateFoodTableBooking = async (req, res) => {
  const context = await load(req);
  if (!context || (!context.customer && !context.owner)) return res.status(404).json({ message: 'Table booking not found.' });
  const { booking, customer, owner, ownerId } = context;
  const { action } = req.body;
  const reason = String(req.body.reason || '').trim();
  const now = new Date();
  let recipient = customer ? ownerId : booking.customerId;
  let message = '';
  if (action === 'cancel' && customer && ['Requested', 'Confirmed', 'On the way'].includes(booking.status)) {
    if (!reason || reason.length > 240) return res.status(400).json({ message: 'Enter a cancellation reason of up to 240 characters.' });
    booking.status = 'Cancelled'; booking.cancellationReason = reason; booking.set('milestones.cancelledAt', now); message = `Table booking cancelled. ${reason}`;
  } else if (action === 'confirm' && owner && booking.status === 'Requested') {
    booking.status = 'Confirmed'; booking.set('milestones.confirmedAt', now); message = 'Your table request was confirmed.';
  } else if (action === 'decline' && owner && booking.status === 'Requested') {
    booking.status = 'Declined'; message = 'The shop declined your table request.';
  } else if (action === 'on_way' && customer && booking.status === 'Confirmed') {
    booking.status = 'On the way'; booking.set('milestones.onTheWayAt', now); message = 'The customer is on the way.';
  } else if (action === 'arrived' && owner && ['Confirmed', 'On the way'].includes(booking.status)) {
    booking.status = 'Arrived'; booking.set('milestones.arrivedAt', now); message = 'Your table arrival was recorded.';
  } else if (action === 'complete' && owner && booking.status === 'Arrived') {
    booking.status = 'Completed'; booking.set('milestones.completedAt', now); message = 'Your table booking is complete.';
  } else if (action === 'reschedule' && customer && ['Requested', 'Confirmed'].includes(booking.status)) {
    const proposed = parseTime(req.body.date, req.body.time);
    if (!proposed || booking.rescheduleRequest?.status === 'pending') return res.status(409).json({ message: 'Choose a future time or wait for the pending request.' });
    booking.rescheduleRequest = { date: req.body.date, time: req.body.time, scheduledAt: proposed, status: 'pending', requestedAt: now };
    message = 'The customer requested a different table time.';
  } else if (['accept_reschedule', 'decline_reschedule'].includes(action) && owner && booking.rescheduleRequest?.status === 'pending' && ['Requested', 'Confirmed'].includes(booking.status)) {
    const accepted = action === 'accept_reschedule';
    if (accepted && new Date(booking.rescheduleRequest.scheduledAt) <= now) return res.status(409).json({ message: 'The proposed time has passed.' });
    if (accepted) {
      booking.date = booking.rescheduleRequest.date; booking.time = booking.rescheduleRequest.time;
      booking.scheduledAt = booking.rescheduleRequest.scheduledAt; booking.remindersSent = [];
    }
    booking.rescheduleRequest.status = accepted ? 'accepted' : 'declined'; booking.rescheduleRequest.respondedAt = now;
    message = accepted ? 'Your new table time was accepted.' : 'The new time was declined. Your original time remains.';
  } else if (action === 'check_in' && customer && ['Confirmed', 'On the way'].includes(booking.status)) {
    if (!['still_on', 'how_far'].includes(req.body.prompt)) return res.status(400).json({ message: 'Choose a valid follow-up.' });
    const latest = booking.checkIns.at(-1);
    if (latest && !latest.respondedAt && now - latest.requestedAt < 120000) return res.status(409).json({ message: 'Wait two minutes before sending another follow-up.' });
    booking.checkIns.push({ prompt: req.body.prompt, requestedAt: now }); message = 'The customer sent a table booking follow-up.';
  } else if (action === 'reply' && owner && ['Confirmed', 'On the way'].includes(booking.status)) {
    const entry = booking.checkIns.id(req.body.checkInId);
    const reply = String(req.body.reply || '').trim();
    if (!entry || entry.respondedAt || !reply || reply.length > 240) return res.status(400).json({ message: 'Enter a reply of up to 240 characters.' });
    entry.reply = reply; entry.respondedAt = now; message = `The shop replied: ${reply}`;
  } else return res.status(409).json({ message: 'This action is unavailable for the current booking status.' });
  await booking.save();
  await notify(recipient, 'Table booking update', message, booking).catch(() => {});
  return res.json({ booking });
};

export const sendFoodTableReminders = async (now) => {
  const localDate = new Date(now.getTime() + 2 * 3600000).toISOString().slice(0, 10);
  const legacy = await TableBooking.find({ scheduledAt: null, date: { $gte: localDate }, status: { $in: ['Requested', 'Confirmed', 'On the way'] } }).select('_id date time');
  for (const booking of legacy) {
    const scheduledAt = parseTime(booking.date, booking.time);
    if (scheduledAt) await TableBooking.updateOne({ _id: booking._id, scheduledAt: null }, { $set: { scheduledAt } });
  }
  const bookings = await TableBooking.find({ status: { $in: ['Requested', 'Confirmed', 'On the way'] }, scheduledAt: { $gt: now, $lte: new Date(now.getTime() + 3600000) } });
  for (const booking of bookings) {
    const minutes = (booking.scheduledAt - now) / 60000;
    const key = minutes <= 15 ? '15m' : '60m';
    if (booking.remindersSent.includes(key)) continue;
    const claim = await TableBooking.updateOne({ _id: booking._id, remindersSent: { $ne: key }, status: { $in: ['Requested', 'Confirmed', 'On the way'] } }, { $addToSet: { remindersSent: key } });
    if (!claim.modifiedCount) continue;
    try { await notify(booking.customerId, 'Table booking reminder', `${booking.shopName} · ${booking.date} at ${booking.time}. ${booking.status === 'Requested' ? 'Your request is awaiting confirmation.' : 'Your booking is confirmed.'}`, booking); }
    catch { await TableBooking.updateOne({ _id: booking._id }, { $pull: { remindersSent: key } }); }
  }
};
