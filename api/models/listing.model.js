import mongoose from 'mongoose';
import { hideSuspendedOwnerContent } from '../utils/hideSuspendedOwnerContent.js';

const listingSchema = new mongoose.Schema(
  {
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true },
    description: { type: String, required: true },
    near: { type: String, required: true },
    rules: { type: String, required: false },
    address: { type: String, required: true },
    contact: { type: Number, required: true },
    host: { type: String, required: true },
    kind: { type: String, required: true },
    propertySetting: { type: String, enum: ['', 'village', 'rural', 'farm', 'suburban', 'urban'], default: '' },
    ruralFeatures: { type: [{ type: String, enum: ['Cattle', 'Goats', 'Chickens', 'Sheep', 'Crop fields', 'Gardens', 'Village views', 'Farm activities', 'Nature trails', 'Wildlife viewing', 'Starry skies', 'Solar lighting', 'Natural daylight', 'Camping area', 'River or dam nearby', 'Mountain views', 'Outdoor seating', 'Campfire area', 'Hiking', 'Birdwatching', 'Fishing', 'Farm tours', 'Village walks', 'Stargazing'] }], default: [] },
    ruralFeatureDetails: [{
      feature: { type: String, required: true, maxlength: 60 },
      description: { type: String, trim: true, maxlength: 500, default: '' },
      photos: { type: [String], default: [], validate: value => value.length <= 12 && value.every(url => typeof url === 'string' && url.length <= 2048 && /^(https?:\/\/|\/)/i.test(url)) },
    }],
    pricingBasis: { type: String, enum: ['per_room', 'per_person'], default: 'per_room' },
    period: { type: String, required: false }, // fixed typo
    cancel: { type: String, required: true },
    regularPrice: { type: Number, required: true },
    pricePeriod: { type: String, enum: ['hour', 'day', 'night', 'month'], default: undefined },
    discountPrice: { type: Number, required: true },
    bathrooms: { type: Number, required: true },
    bedrooms: { type: Number, required: true },
    toilets: { type: Number, default: 0, min: 0 },
    garages: { type: Number, default: 0, min: 0 },
    parkingSpaces: { type: Number, default: 0, min: 0 },
    furnished: { type: Boolean, required: true },
    wifi: { type: Boolean, required: true },
    parking: { type: Boolean, required: true },
    pool: { type: Boolean, required: true },
    kitchen: { type: Boolean, required: true },
    stove: { type: Boolean, required: true },
    tv: { type: Boolean, required: true },
    storage: { type: Boolean, required: true },
    security: { type: Boolean, required: true },
    hot: { type: Boolean, required: true },
    pets: { type: Boolean, required: true },
    prepaid: { type: Boolean, required: true },
    fridge: { type: Boolean, required: true },
    share: { type: Boolean, required: true },
    breakfast: { type: Boolean, required: true },
    party: { type: Boolean, required: true },
    instantConfirmation: { type: Boolean, default: false },
    kidFriendly: { type: Boolean, default: false },
    wheelchairAccessible: { type: Boolean, default: false },
    parkingAvailable: { type: Boolean, default: false },
    environmentallyFriendly: { type: Boolean, default: false },
    type: { type: String, required: true },
    listingType: { type: String, default: 'services' },
    offer: { type: Boolean, required: true },
    imageUrls: { type: [String], required: true },
    videoUrl: { type: String },
    userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    latitude: { type: Number, required: false },
    longitude: { type: Number, required: false },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Review' }],
    comments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Comment' }],
    isPromoted: { type: Boolean, default: false },
    promotionPackage: { type: String, enum: ['standard', 'premium'], default: undefined },
    bookingsCount: { type: Number, default: 0 },
    bookAuthor: { type: String, required: false },
    bookYear: { type: String, required: false },
    bookUsageHistory: { type: String, required: false },
    numberOfUsed: { type: Number, required: false },
    checkInTime: { type: String, required: false, default: '14:00' },
    checkOutTime: { type: String, required: false, default: '11:00' },
    numberOfApartments: { type: Number, default: 0 },
    numberOfRooms: { type: Number, default: 1 },
    numberOfGuests: { type: Number, default: 1 },
    totalUnits: { type: Number, default: 1 },
    roomTypes: [
      {
        name: { type: String },
        count: { type: Number, default: 1 },
        price: { type: Number },
        capacity: { type: Number, default: 1 },
        description: { type: String },
        image: { type: String },
        imageUrls: { type: [String], default: [] }
      }
    ],
    operatingHours: {
      monday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      tuesday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      wednesday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      thursday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      friday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      saturday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: false } },
      sunday: { open: { type: String, default: '08:00' }, close: { type: String, default: '19:00' }, closed: { type: Boolean, default: true } }
    }
  },
  { timestamps: true }
);

// ── Indexes ───────────────────────────────────────────────────────────────
// Homepage feed: sort newest-first (covers the default getListings query)
listingSchema.index({ createdAt: -1 });
// Filter by property type (rent / sale / hotel …)
listingSchema.index({ type: 1 });
// Compound: type + createdAt → satisfies filtered + sorted feed in one pass
listingSchema.index({ type: 1, createdAt: -1 });
listingSchema.index({ regularPrice: 1, createdAt: -1 });
// Promoted listings banner/carousel
listingSchema.index({ isPromoted: 1, createdAt: -1 });
// Owner's listing management page
listingSchema.index({ userRef: 1, createdAt: -1 });
hideSuspendedOwnerContent(listingSchema, [{ field: 'userRef' }]);

const Listing = mongoose.model('Listing', listingSchema);
export default Listing;
