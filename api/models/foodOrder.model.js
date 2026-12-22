import mongoose from 'mongoose';

const itemRatingSchema = new mongoose.Schema({
  itemIndex: Number,
  mealId: String,
  mealName: String,
  rating: { type: Number, min: 1, max: 5 }
}, { _id: false });

const orderItemSchema = new mongoose.Schema({
  id: { type: String },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, default: 1 },
  image: { type: String, default: '🍱' },
  sides: { type: [String], default: [] },
  addOns: [{ name: { type: String, required: true }, price: { type: Number, required: true }, quantity: { type: Number, default: 1 } }],
  portionName: { type: String, default: '' }
}, { _id: false });

const foodOrderSchema = new mongoose.Schema({
  orderCode: { type: String, required: true, index: true },
  customerId: { type: String, default: 'guest' },
  customerName: { type: String, default: 'Valued Customer' },
  customerPhone: { type: String, default: '' },
  shopId: { type: String, required: true },
  shopName: { type: String, required: true },
  shopAddress: { type: String, default: '' },
  shopImage: { type: String, default: '🍱' },
  items: [orderItemSchema],
  total: { type: Number, required: true },
  fulfilment: { type: String, enum: ['pickup', 'delivery'], default: 'pickup' },
  deliveryAddress: { type: String, default: '' },
  deliveryNotes: { type: String, default: '' },
  deliveryCoordinates: {
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 }
  },
  shopCoordinates: {
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 }
  },
  courier: {
    courierId: { type: String, default: '' },
    name: { type: String, default: '' },
    phone: { type: String, default: '' },
    vehicleType: { type: String, default: '' },
    plateNumber: { type: String, default: '' },
    assignmentStatus: {
      type: String,
      enum: ['unassigned', 'assigned', 'picked_up', 'en_route', 'arrived', 'delivered'],
      default: 'unassigned'
    },
    assignedAt: { type: Date },
    assignedBy: { type: String, default: '' },
    pickedUpAt: { type: Date },
    arrivedAt: { type: Date },
    deliveredAt: { type: Date },
    arrivalNotifiedAt: { type: Date },
    customerConfirmedAt: { type: Date },
    etaMinutes: { type: Number, min: 1, max: 1440 },
    etaUpdatedAt: { type: Date },
    liveLocation: {
      lat: { type: Number, min: -90, max: 90 },
      lng: { type: Number, min: -180, max: 180 },
      accuracy: { type: Number },
      heading: { type: Number },
      isLive: { type: Boolean, default: false },
      updatedAt: { type: Date }
    }
  },
  deliveryMessages: [{
    senderId: { type: String, required: true },
    senderRole: { type: String, enum: ['courier', 'customer'], required: true },
    text: { type: String, required: true, maxlength: 240 },
    createdAt: { type: Date, default: Date.now },
  }],
  scheduledFor: { type: Date },
  customerUpdates: [{
    prompt: { type: String, enum: ['still_on', 'how_far'], required: true },
    requestedAt: { type: Date, default: Date.now },
    reply: { type: String, trim: true, maxlength: 240, default: '' }, respondedAt: Date,
  }],
  rescheduleRequest: {
    scheduledFor: Date, status: { type: String, enum: ['', 'pending', 'accepted', 'declined'], default: '' },
    requestedAt: Date, respondedAt: Date,
  },
  cancellationReason: { type: String, trim: true, maxlength: 240, default: '' },
  remindersSent: { type: [String], default: [] },
  orderComments: { type: String, default: '' },
  paymentMethod: { type: String, default: 'counter' },
  paymentStatus: { type: String, default: 'Pay at Counter / Cash' },
  status: { 
    type: String, 
    enum: ['Pending', 'Preparing', 'Ready for Collection', 'Completed', 'Cancelled'],
    default: 'Pending'
  },
  pickupReadyAt: { type: Date },
  completedAt: { type: Date },
  completionMethod: { type: String, enum: ['customer', 'courier', 'auto_timeout'], default: undefined },
  isRated: { type: Boolean, default: false },
  ratingDetails: {
    shopRating: Number,
    foodRating: Number,
    itemRatings: { type: [itemRatingSchema], default: [] },
    comment: String,
    createdAt: Date
  }
}, { timestamps: true });

foodOrderSchema.index({ status: 1, fulfilment: 1, pickupReadyAt: 1 });

const FoodOrder = mongoose.model('FoodOrder', foodOrderSchema);
export default FoodOrder;
