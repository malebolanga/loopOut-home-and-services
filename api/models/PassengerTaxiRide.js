import mongoose from 'mongoose';

const ridePointSchema = new mongoose.Schema({
  address: { type: String, required: true, trim: true, maxlength: 300 },
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
}, { _id: false });

const passengerTaxiRideSchema = new mongoose.Schema({
  passengerRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  offeredTo: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  declinedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  driverRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  vehicleRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Shuttle', default: null },
  pickup: { type: ridePointSchema, required: true },
  destination: { type: ridePointSchema, required: true },
  distanceKmEstimate: { type: Number, required: true, min: 0.1 },
  distanceSource: { type: String, enum: ['routed', 'approximate'], default: 'approximate' },
  fareEstimate: { type: Number, required: true, min: 0 },
  fareConfirmed: { type: Number, default: null, min: 0 },
  status: {
    type: String,
    enum: ['searching', 'accepted', 'driver_arriving', 'in_progress', 'completed', 'cancelled', 'unmatched'],
    default: 'searching',
    index: true,
  },
  fareAcceptedByPassenger: { type: Boolean, default: false },
  paymentMethod: { type: String, enum: ['cash', 'eft'], default: 'cash' },
  passengerPaymentConfirmedAt: { type: Date, default: null },
  driverPaymentConfirmedAt: { type: Date, default: null },
  passengerRating: { type: Number, min: 1, max: 5, default: null },
  passengerFeedback: { type: String, trim: true, maxlength: 500, default: '' },
  matchedAt: { type: Date, default: null },
  acceptedAt: { type: Date, default: null },
  matchedDriverCount: { type: Number, default: 0, min: 0 },
  dispatchAttempts: { type: Number, default: 0, min: 0 },
  lastOfferedAt: { type: Date, default: null },
  shareTokenHash: { type: String, default: null, select: false },
  shareExpiresAt: { type: Date, default: null, select: false },
  pickupCode: { type: String, required: true, select: false },
  pickupCodeAttempts: { type: Number, default: 0, min: 0, max: 5 },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

passengerTaxiRideSchema.index({ passengerRef: 1, createdAt: -1 });
passengerTaxiRideSchema.index({ offeredTo: 1, status: 1, createdAt: -1 });
passengerTaxiRideSchema.index({ driverRef: 1, status: 1, createdAt: -1 });

export default mongoose.models.PassengerTaxiRide
  || mongoose.model('PassengerTaxiRide', passengerTaxiRideSchema);
