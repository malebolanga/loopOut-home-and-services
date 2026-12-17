import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper' },
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event' },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  moveInDate: { type: Date, default: null },
  leaseDuration: { type: String, trim: true, maxlength: 50, default: '' },
  totalPrice: { type: Number, required: true },
  // Standard booking payment fields. Online payment is deliberately not assumed:
  // each booking must say how it is paid and who can confirm receipt.
  paymentMethod: { type: String, default: 'Arrange directly with provider' },
  paymentStatus: { type: String, default: 'Not paid in LoopOut' },
  paymentConfirmedBy: { type: String, default: 'Provider confirms receipt directly' },
  refundPolicy: { type: String, default: 'No automatic refund. Contact the provider or LoopOut support if there is a dispute.' },
  paymentFailureReason: { type: String, trim: true, maxlength: 500, default: '' },
  lastPaymentAttemptAt: { type: Date, default: null },
  dispute: {
    status: { type: String, enum: ['none', 'open', 'resolved'], default: 'none' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    openedAt: { type: Date, default: null },
    openedBy: { type: String, enum: ['client', 'provider', 'admin', ''], default: '' },
    resolutionNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  status: { 
    type: String, 
    enum: ['pending', 'confirmed', 'cancelled', 'completed', 'approved', 'declined', 'assigned', 'enroute', 'ongoing', 'work_completed'],
    default: 'pending'
  },
  cancellationReason: { type: String, trim: true, maxlength: 500 },
  cancelledAt: { type: Date },
  cancelledBy: { type: String, enum: ['client', 'provider', 'admin'] },
  phone: { type: String },
  message: { type: String },
  subtype: { type: String },
  selectedServices: { type: [String], default: [] },
  numberOfGuests: { type: Number, min: 1 },
  breakfast: { type: Boolean, default: false },
  numberOfRooms: { type: Number, min: 1 },
  accommodationSelection: { type: String, enum: ['entire', 'rooms'] },
  functionType: { type: String, trim: true },
  selectedPerformer: { type: String },
  serviceDuration: { type: String, trim: true },
  selectedHaircut: { type: String, trim: true },
  beardGrooming: { type: String, trim: true },
  specialRequirements: { type: String, trim: true },
  foodProvided: { type: String, enum: ['yes', 'no'] },
  electricityProvided: { type: String, enum: ['yes', 'no'] },
  performerExperience: { type: String },
  performerImage: { type: String },
  deviceType: { type: String },
  vehicleType: { type: String, trim: true },
  vehicleMake: { type: String, trim: true },
  vehicleModel: { type: String, trim: true },
  requestLocation: { type: String },
  locationOption: { type: String, enum: ['comeToYou', 'goToThem'] },
  remindersSent: { type: [String], default: [] },
  // Legacy flag retained for old records; new reminders use remindersSent per stage.
  reminderSent: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('Booking', bookingSchema);
