import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Notification from '../models/notification.model.js';

export async function recordServicePayment(req, res) {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ error: 'Invalid booking.' });
    const booking = await Booking.findById(bookingId)
      .populate('helper', 'userRef creator')
      .populate('service', 'userRef creator');
    const item = booking?.helper || booking?.service;
    if (!item) return res.status(404).json({ error: 'Service booking not found.' });
    const providerId = String(item.userRef || item.creator || '');
    const customerId = String(booking.user);
    const action = req.body?.action;
    const customer = String(req.user.id) === customerId;
    const provider = String(req.user.id) === providerId;
    if (!((action === 'report_paid' && customer && !provider) || (action === 'confirm_received' && provider && !customer)))
      return res.status(403).json({ error: 'This payment action is unavailable for your account.' });
    if (!['work_completed', 'completed'].includes(booking.status))
      return res.status(409).json({ error: 'Payment can be recorded after the provider finishes the work.' });
    const field = action === 'report_paid' ? 'reportedPaidAt' : 'receivedAt';
    const updated = await Booking.findOneAndUpdate(
      { _id: bookingId, status: { $in: ['work_completed', 'completed'] }, [`servicePayment.${field}`]: null },
      { $set: { [`servicePayment.${field}`]: new Date() } }, { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'This payment update was already recorded or the booking changed.' });
    await Notification.create({
      userId: customer ? providerId : customerId, type: 'booking',
      title: customer ? 'Customer reported payment' : 'Provider confirmed payment',
      message: customer ? 'The customer marked the direct payment as sent. Confirm only after receiving it.' : 'Your provider confirmed receipt of the direct payment.',
      data: { bookingId, route: `/calendar?bookingId=${bookingId}` },
    }).catch(error => console.error('[service payment notification]', error.message));
    return res.json({ servicePayment: updated.servicePayment });
  } catch (error) {
    console.error('[service payment]', error.message);
    return res.status(500).json({ error: 'Could not record the payment update.' });
  }
}
