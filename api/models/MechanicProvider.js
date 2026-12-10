import mongoose from 'mongoose';

const mechanicProviderSchema = new mongoose.Schema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  businessName: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, required: true, trim: true, maxlength: 800 },
  serviceArea: { type: String, required: true, trim: true, maxlength: 180 },
  vehicleTypes: [{ type: String, enum: ['car', 'bakkie', 'truck', 'motorcycle', 'other'] }],
  issueTypes: [{ type: String, enum: ['engine-no-start', 'gearbox', 'battery', 'overheating', 'brakes', 'clutch', 'electrical', 'engine-repair', 'other'] }],
  status: { type: String, enum: ['active', 'paused'], default: 'active', index: true },
}, { timestamps: true });

export default mongoose.model('MechanicProvider', mechanicProviderSchema);
