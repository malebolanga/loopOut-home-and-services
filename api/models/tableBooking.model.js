import mongoose from 'mongoose';

const tableBookingSchema = new mongoose.Schema({
  customerId: { type: String, default: 'guest' },
  customerName: { type: String, required: true },
  customerPhone: { type: String, default: '' },
  shopId: { type: String, required: true },
  shopName: { type: String, required: true },
  date: { type: String, required: true },
  time: { type: String, required: true },
  guests: { type: String, default: '2' },
  status: { type: String, enum: ['Requested', 'Confirmed', 'On the way', 'Arrived', 'Completed', 'Cancelled', 'Declined'], default: 'Requested' },
  scheduledAt: Date,
  milestones: { confirmedAt: Date, onTheWayAt: Date, arrivedAt: Date, completedAt: Date, cancelledAt: Date },
  cancellationReason: { type: String, trim: true, maxlength: 240, default: '' },
  rescheduleRequest: {
    date: String, time: String, scheduledAt: Date,
    status: { type: String, enum: ['', 'pending', 'accepted', 'declined'], default: '' },
    requestedAt: Date, respondedAt: Date,
  },
  checkIns: [{
    prompt: { type: String, enum: ['still_on', 'how_far'], required: true },
    requestedAt: { type: Date, default: Date.now },
    reply: { type: String, trim: true, maxlength: 240, default: '' }, respondedAt: Date,
  }],
  remindersSent: { type: [String], default: [] }
}, { timestamps: true });

const TableBooking = mongoose.model('TableBooking', tableBookingSchema);
export default TableBooking;
