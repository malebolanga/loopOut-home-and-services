import mongoose from 'mongoose';

const onDemandJobSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  serviceType: { type: String, required: true, trim: true, lowercase: true, index: true },
  vehicleType: { type: String, trim: true, maxlength: 40 },
  issueType: { type: String, trim: true, maxlength: 80 },
  spareWheelStatus: { type: String, enum: ['available', 'not-available', 'not-sure', 'not-applicable'], default: 'not-applicable' },
  wheelLockKeyStatus: { type: String, enum: ['available', 'not-available', 'not-sure', 'not-applicable'], default: 'not-applicable' },
  description: { type: String, required: true, trim: true, maxlength: 1200 },
  address: { type: String, required: true, trim: true, maxlength: 500 },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  scheduledFor: { type: Date, required: true },
  budget: { type: Number, min: 0, default: 0 },
  radiusKm: { type: Number, min: 1, max: 50, default: 15 },
  offeredTo: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  declinedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  quoteAmount: { type: Number, min: 0 },
  quoteNote: { type: String, trim: true, maxlength: 500 },
  quoteStatus: { type: String, enum: ['not_submitted', 'pending', 'approved', 'rejected'], default: 'not_submitted' },
  quoteSubmittedAt: { type: Date },
  quoteReviewedAt: { type: Date },
  milestones: {
    acceptedAt: Date, enrouteAt: Date, arrivedAt: Date, completedAt: Date, cancelledAt: Date,
  },
  cancellationReason: { type: String, trim: true, maxlength: 240, default: '' },
  checkIns: [{
    prompt: { type: String, enum: ['still_on', 'how_far'], required: true },
    requestedAt: { type: Date, default: Date.now },
    response: { type: String, enum: ['', 'still_on', 'on_the_way', 'running_late'], default: '' },
    etaMinutes: { type: Number, min: 1, max: 1440 },
    note: { type: String, trim: true, maxlength: 240, default: '' },
    respondedAt: Date,
  }],
  status: { type: String, enum: ['searching', 'accepted', 'enroute', 'ongoing', 'completed', 'cancelled', 'unmatched'], default: 'searching', index: true },
}, { timestamps: true });

onDemandJobSchema.index({ customer: 1, createdAt: -1 });
onDemandJobSchema.index({ offeredTo: 1, status: 1, createdAt: -1 });

export default mongoose.model('OnDemandJob', onDemandJobSchema);
