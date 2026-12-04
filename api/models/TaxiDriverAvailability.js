import mongoose from 'mongoose';

const taxiDriverAvailabilitySchema = new mongoose.Schema({
  driverRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  vehicleRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Shuttle', required: true },
  online: { type: Boolean, default: false, index: true },
  coordinates: {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, default: null, min: 0 },
  },
  updatedAt: { type: Date, default: Date.now, index: true },
  activeRideRef: { type: mongoose.Schema.Types.ObjectId, ref: 'PassengerTaxiRide', default: null, index: true },
}, { timestamps: true });

export default mongoose.models.TaxiDriverAvailability
  || mongoose.model('TaxiDriverAvailability', taxiDriverAvailabilitySchema);
