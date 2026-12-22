import mongoose from 'mongoose';
import FoodOrder from '../models/foodOrder.model.js';
import Shop from '../models/shop.model.js';
import Notification from '../models/notification.model.js';

const notify = async (userId, title, message, order) => {
  if (userId && mongoose.isValidObjectId(userId)) await Notification.create({ userId, type: 'food_order', title, message, data: { orderId: order._id, link: '/food/orders' } });
};

export const updateFoodOrderJourney = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid order.' });
  const order = await FoodOrder.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  const shop = await Shop.findById(order.shopId).select('ownerId');
  const id = String(req.user.id);
  const customer = order.customerId === id;
  const owner = String(shop?.ownerId || '') === id;
  const courier = order.courier?.courierId === id;
  if (!customer && !owner && !courier) return res.status(404).json({ message: 'Order not found.' });
  const { action } = req.body;
  let recipient = customer ? shop?.ownerId : order.customerId;
  let message = '';
  if (action === 'check_in' && customer && !['Completed', 'Cancelled'].includes(order.status)) {
    if (!['still_on', 'how_far'].includes(req.body.prompt)) return res.status(400).json({ message: 'Choose a valid follow-up.' });
    const latest = order.customerUpdates.at(-1);
    if (latest && !latest.respondedAt && Date.now() - new Date(latest.requestedAt).getTime() < 120000) return res.status(409).json({ message: 'Wait two minutes before sending another follow-up.' });
    order.customerUpdates.push({ prompt: req.body.prompt });
    recipient = order.courier?.courierId || shop?.ownerId;
    message = req.body.prompt === 'still_on' ? 'The customer asks: Are we still on?' : 'The customer asks: How far are you?';
  } else if (action === 'reply' && (owner || courier) && !['Completed', 'Cancelled'].includes(order.status)) {
    const entry = order.customerUpdates.id(req.body.checkInId);
    const reply = String(req.body.reply || '').trim();
    if (!entry || entry.respondedAt || !reply || reply.length > 240) return res.status(400).json({ message: 'Enter a reply of up to 240 characters.' });
    entry.reply = reply; entry.respondedAt = new Date(); message = `The provider replied: ${reply}`;
  } else if (action === 'reschedule' && customer && ['Pending', 'Preparing'].includes(order.status)) {
    const date = new Date(req.body.scheduledFor);
    if (!Number.isFinite(date.getTime()) || date <= new Date() || order.rescheduleRequest?.status === 'pending') return res.status(409).json({ message: 'Choose a future time or wait for the pending request.' });
    order.rescheduleRequest = { scheduledFor: date, status: 'pending', requestedAt: new Date() }; message = 'The customer requested a different time.';
  } else if (['accept_reschedule', 'decline_reschedule'].includes(action) && owner && ['Pending', 'Preparing'].includes(order.status) && order.rescheduleRequest?.status === 'pending') {
    const accepted = action === 'accept_reschedule';
    if (accepted && new Date(order.rescheduleRequest.scheduledFor) <= new Date()) return res.status(409).json({ message: 'The proposed time has passed.' });
    if (accepted) { order.scheduledFor = order.rescheduleRequest.scheduledFor; order.remindersSent = []; }
    order.rescheduleRequest.status = accepted ? 'accepted' : 'declined'; order.rescheduleRequest.respondedAt = new Date();
    message = accepted ? 'The shop accepted the new time.' : 'The shop declined the new time. Your original time remains.';
  } else if (action === 'cancel' && customer && ['Pending', 'Preparing'].includes(order.status)) {
    const reason = String(req.body.reason || '').trim();
    if (!reason || reason.length > 240) return res.status(400).json({ message: 'Enter a cancellation reason of up to 240 characters.' });
    order.status = 'Cancelled'; order.cancellationReason = reason;
    if (order.courier?.liveLocation) order.courier.liveLocation.isLive = false;
    message = `The customer cancelled the order. ${reason}`;
  } else return res.status(409).json({ message: 'This action is unavailable for the current order status.' });
  await order.save();
  await notify(recipient, 'Food order update', `${order.orderCode}: ${message}`, order).catch(() => {});
  return res.json({ order: { id: order._id, ...order.toObject() } });
};

export const sendFoodOrderReminders = async (now) => {
  const orders = await FoodOrder.find({ status: { $in: ['Pending', 'Preparing'] }, scheduledFor: { $gt: now, $lte: new Date(now.getTime() + 3600000) } });
  for (const order of orders) {
    const key = (order.scheduledFor - now) / 60000 <= 15 ? '15m' : '60m';
    const claim = await FoodOrder.updateOne({ _id: order._id, remindersSent: { $ne: key }, status: { $in: ['Pending', 'Preparing'] } }, { $addToSet: { remindersSent: key } });
    if (!claim.modifiedCount) continue;
    try { await notify(order.customerId, 'Scheduled food order reminder', `${order.shopName} · order ${order.orderCode} is scheduled for ${order.scheduledFor.toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })}.`, order); }
    catch { await FoodOrder.updateOne({ _id: order._id }, { $pull: { remindersSent: key } }); }
  }
};
