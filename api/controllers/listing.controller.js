import jwt from 'jsonwebtoken';
import Listing from '../models/listing.model.js';
import Booking from '../models/Booking.js';
import User from '../models/user.model.js';
import { errorHandler } from '../utils/error.js';
import { createAreaNotifications } from '../utils/notificationUtils.js';
import { fuzzItemsLocation, fuzzSingleItemLocation } from '../utils/locationFuzzer.js';
import { validateListingText, validateImages } from '../utils/moderationHelper.js';
import { notifyLoopOutAdmins } from '../utils/notifyLoopOutAdmins.js';
import { normalizeRuralFeatureDetails } from '../utils/ruralFeatureDetails.js';

const PROPERTY_LISTING_TYPES = ['sale', 'rent', 'rent-short', 'rent-long', 'over', 'office', 'land', 'resort', 'guest_house', 'guesthouse', 'hotel', 'motel', 'apartment'];

const findVerifiedHostIds = () => User.distinct('_id', {
  kycStatus: 'verified',
  'faceData.verified': true,
  'kycReviewChecks.numberMatches': true,
  'kycReviewChecks.documentHasFace': true,
  'kycReviewChecks.faceMatchesSelfie': true,
  avatar: { $not: /blank-profile-picture/i },
  $and: [
    { $or: [
      { idDocumentStoragePath: { $exists: true, $nin: ['', null] } },
      { idDocumentUrl: { $exists: true, $nin: ['', null] } },
    ] },
    { $or: [
      { liveSelfieStoragePath: { $exists: true, $nin: ['', null] } },
      { liveSelfieUrl: { $exists: true, $nin: ['', null] } },
      { 'faceData.imageUrl': { $exists: true, $nin: ['', null] } },
    ] },
  ],
});

// Create Listing
export const createListing = async (req, res, next) => {
  try {

    const imageCheck = await validateImages(req.body.imageUrls);
    if (!imageCheck.valid) {
      return next(errorHandler(400, imageCheck.message));
    }

    const textCheck = validateListingText(req.body, req.user?.id);
    if (!textCheck.valid) {
      return next(errorHandler(400, textCheck.message));
    }
    const {
      imageUrls,
      videoUrl,
      name,
      description,
      near,
      rules,
      address,
      contact,
      host,
      kind,
      propertySetting,
      ruralFeatures,
      ruralFeatureDetails,
      pricingBasis,
      period,
      cancel,
      type,
      listingType,
      bedrooms,
      bathrooms,
      toilets,
      garages,
      parkingSpaces,
      regularPrice,
      pricePeriod,
      checkInTime,
      checkOutTime,
      discountPrice,
      parking,
      pool,
      wifi,
      kitchen,
      stove,
      tv,
      storage,
      security,
      furnished,
      offer,
      hot,
      pets,
      prepaid,
      fridge,
      share,
      breakfast,
      party,
      instantConfirmation,
      kidFriendly,
      wheelchairAccessible,
      parkingAvailable,
      environmentallyFriendly,
      numberOfApartments,
      numberOfRooms,
      numberOfGuests,
      totalUnits,
      roomTypes,
      bookAuthor,
      bookYear,
      bookUsageHistory,
    } = req.body;

    if (pricingBasis === 'per_person' && (!['village', 'rural', 'farm'].includes(propertySetting) || pricePeriod !== 'night')) {
      return next(errorHandler(400, 'Per-person pricing requires a village, rural or farm stay priced per night.'));
    }
    // Always assign the authenticated user as the owner — ignore client-supplied userRef
    const userRef = req.user.id;

    const listing = await Listing.create({
      imageUrls,
      videoUrl,
      name,
      description,
      near,
      rules,
      address,
      contact,
      host,
      kind,
      propertySetting: propertySetting || '',
      ruralFeatures: Array.isArray(ruralFeatures) ? ruralFeatures : [],
      ruralFeatureDetails: normalizeRuralFeatureDetails(ruralFeatureDetails, ruralFeatures),
      pricingBasis: pricingBasis || 'per_room',
      period,
      cancel,
      type,
      listingType,
      bedrooms: Math.max(1, Number(bedrooms) || 1),
      bathrooms: Math.max(1, Number(bathrooms) || 1),
      toilets: toilets !== undefined ? Math.max(0, Number(toilets) || 0) : (Number(bathrooms) || 1),
      garages: Math.max(0, Number(garages) || 0),
      parkingSpaces: Math.max(0, Number(parkingSpaces) || 0),
      regularPrice: Number(regularPrice) || 0,
      pricePeriod: pricePeriod || (
        type === 'rent' ? 'month' :
        type === 'over' ? 'night' :
        'night'
      ),
      checkInTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(checkInTime || '')) ? checkInTime : '14:00',
      checkOutTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(checkOutTime || '')) ? checkOutTime : '11:00',
      discountPrice: Number(discountPrice) || 0,
      parking: (parking !== undefined) ? (Boolean(parking) || (Number(garages) > 0) || (Number(parkingSpaces) > 0)) : ((Number(garages) > 0) || (Number(parkingSpaces) > 0)),
      pool,
      wifi,
      kitchen,
      stove,
      tv,
      storage,
      security,
      furnished,
      offer,
      userRef,
      hot,
      pets,
      prepaid,
      fridge,
      share,
      breakfast,
      party,
      instantConfirmation,
      kidFriendly,
      wheelchairAccessible,
      parkingAvailable,
      environmentallyFriendly,
      numberOfApartments: Number(numberOfApartments) || 0,
      numberOfRooms: Number(numberOfRooms) || (Number(bedrooms) || 1),
      numberOfGuests: Number(numberOfGuests) || 1,
      totalUnits: Number(totalUnits) || 1,
      roomTypes: Array.isArray(roomTypes) ? roomTypes : [],
      bookAuthor: bookAuthor || '',
      bookYear: bookYear || '',
      bookUsageHistory: bookUsageHistory || '',
    });

    try { await createAreaNotifications(listing, 'listing'); } catch(e) { console.error('[createListing] createAreaNotifications failed:', e); }

    return res.status(201).json(listing.toObject());
  } catch (error) {
    next(error);
  }
};

// Delete Listing (unchanged)
// Delete Listing (Permanent Delete)
export const deleteListing = async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return next(errorHandler(404, 'Listing not found!'));
    }

    const ownerId = (listing.userRef?._id || listing.userRef)?.toString();
    let isAuthorized = Boolean(req.user?.id && ownerId && req.user.id === ownerId);

    if (!isAuthorized && req.user?.id) {
      const user = await User.findById(req.user.id).select('isAdmin role');
      if (user?.isAdmin === true || user?.role === 'admin') {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return next(errorHandler(403, 'You can only delete your own listings!'));
    }

    const activeBookingCount = await Booking.countDocuments({
      listing: listing._id,
      status: { $in: ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing', 'work_completed'] },
      endDate: { $gte: new Date() }
    });
    if (activeBookingCount) {
      return next(errorHandler(409, 'This listing has upcoming or active bookings. Cancel or complete them before deleting the listing.'));
    }

    // Permanent deletion from database
    await Listing.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Listing has been permanently deleted!'
    });
  } catch (error) {
    next(errorHandler(500, 'Failed to delete listing. Please try again.'));
  }
};

// Update Listing
export const updateListing = async (req, res, next) => {
  let listing;
  try {
    listing = await Listing.findById(req.params.id);
  } catch (e) {
    return next(e);
  }
  if (!listing) {
    return next(errorHandler(404, 'Listing not found!'));
  }

  // Fix: compare string to string (listing.userRef is an ObjectId, req.user.id is a string)
  const ownerId = (listing.userRef?._id || listing.userRef).toString();
  if (req.user.id !== ownerId) {
    return next(errorHandler(401, 'You can only update your own listings!'));
  }

  const isPropertyListing = listing.listingType === 'property'
    || ['rent', 'rent-short', 'rent-long', 'over', 'hotel', 'motel', 'land', 'resort', 'apartment', 'guest_house', 'guesthouse', 'office'].includes(String(listing.type || '').toLowerCase());
  if (isPropertyListing) {
    let host;
    try {
      host = await User.findById(req.user.id).select('+idDocumentUrl +liveSelfieUrl +idDocumentStoragePath +liveSelfieStoragePath +faceData avatar kycStatus kycReviewChecks');
    } catch (error) {
      return next(error);
    }
    const hasIdDocument = Boolean(host?.idDocumentStoragePath || host?.idDocumentUrl?.trim());
    const hasFaceScan = Boolean(host?.liveSelfieStoragePath || host?.liveSelfieUrl?.trim() || host?.faceData?.imageUrl?.trim());
    const hasProfilePicture = Boolean(host?.avatar?.trim() && !host.avatar.includes('blank-profile-picture'));
    const reviewChecks = host?.kycReviewChecks || {};
    const identityReviewed = host?.kycStatus === 'verified'
      && host?.faceData?.verified === true
      && reviewChecks.numberMatches === true
      && reviewChecks.documentHasFace === true
      && reviewChecks.faceMatchesSelfie === true;
    if (!hasIdDocument || !hasFaceScan || !hasProfilePicture || !identityReviewed) {
      return next(errorHandler(403, 'Hosts must complete administrator ID-number, document-photo, and live-selfie match review before updating a property listing.'));
    }
  }

  try {

    if (req.body.imageUrls) {
      const imageCheck = await validateImages(req.body.imageUrls);
      if (!imageCheck.valid) {
        return next(errorHandler(400, imageCheck.message));
      }
    }

    // Sanitize: only permit known listing fields; never allow overwriting userRef or _id
    const {
      imageUrls, videoUrl, name, description, near, rules, address, contact, host,
      kind, propertySetting, ruralFeatures, ruralFeatureDetails, pricingBasis, period, cancel, type, listingType, bedrooms, bathrooms, toilets, garages, parkingSpaces, regularPrice, pricePeriod, checkInTime, checkOutTime, discountPrice,
      parking, pool, wifi, kitchen, stove, tv, storage, security, furnished, offer,
      hot, pets, prepaid, fridge, share, breakfast, party,
      instantConfirmation, kidFriendly, wheelchairAccessible, parkingAvailable, environmentallyFriendly,
      operatingHours,
      numberOfApartments, numberOfRooms, numberOfGuests, totalUnits, roomTypes
    } = req.body;

    const allowedUpdate = {
      imageUrls, videoUrl, name, description, near, rules, address, contact, host,
      kind, propertySetting, ruralFeatures, ruralFeatureDetails, pricingBasis, period, cancel, type, listingType, bedrooms, bathrooms, toilets, garages, parkingSpaces, regularPrice, pricePeriod, checkInTime, checkOutTime, discountPrice,
      parking, pool, wifi, kitchen, stove, tv, storage, security, furnished, offer,
      hot, pets, prepaid, fridge, share, breakfast, party,
      instantConfirmation, kidFriendly, wheelchairAccessible, parkingAvailable, environmentallyFriendly,
      operatingHours,
      numberOfApartments, numberOfRooms, numberOfGuests, totalUnits, roomTypes
    };

    // Strip undefined values to avoid clearing existing fields unintentionally
    Object.keys(allowedUpdate).forEach(k => allowedUpdate[k] === undefined && delete allowedUpdate[k]);
    if (Array.isArray(allowedUpdate.ruralFeatureDetails)) {
      const selected = allowedUpdate.ruralFeatures ?? listing.ruralFeatures ?? [];
      allowedUpdate.ruralFeatureDetails = normalizeRuralFeatureDetails(allowedUpdate.ruralFeatureDetails, selected);
    } else if (Array.isArray(allowedUpdate.ruralFeatures)) {
      allowedUpdate.ruralFeatureDetails = normalizeRuralFeatureDetails(listing.ruralFeatureDetails, allowedUpdate.ruralFeatures);
    }
    // Strip empty strings for enum fields to avoid Mongoose validation errors
    if (allowedUpdate.pricePeriod === '') delete allowedUpdate.pricePeriod;
    const nextBasis = allowedUpdate.pricingBasis ?? listing.pricingBasis ?? 'per_room';
    const nextSetting = allowedUpdate.propertySetting ?? listing.propertySetting;
    const nextPeriod = allowedUpdate.pricePeriod ?? listing.pricePeriod;
    if (nextBasis === 'per_person' && (!['village', 'rural', 'farm'].includes(nextSetting) || nextPeriod !== 'night')) {
      return next(errorHandler(400, 'Per-person pricing requires a village, rural or farm stay priced per night.'));
    }
    if (allowedUpdate.kind === '') delete allowedUpdate.kind;
    for (const field of ['checkInTime', 'checkOutTime']) {
      if (allowedUpdate[field] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(allowedUpdate[field]))) {
        return next(errorHandler(400, 'Enter a valid check-in and checkout time.'));
      }
    }

    if (allowedUpdate.regularPrice !== undefined) {
      allowedUpdate.regularPrice = Number(allowedUpdate.regularPrice) || 0;
    }
    if (allowedUpdate.discountPrice !== undefined) {
      allowedUpdate.discountPrice = Number(allowedUpdate.discountPrice) || 0;
    }
    if (allowedUpdate.bedrooms !== undefined) {
      allowedUpdate.bedrooms = Math.max(1, Number(allowedUpdate.bedrooms) || 1);
    }
    if (allowedUpdate.bathrooms !== undefined) {
      allowedUpdate.bathrooms = Math.max(1, Number(allowedUpdate.bathrooms) || 1);
    }
    if (allowedUpdate.toilets !== undefined) {
      allowedUpdate.toilets = Math.max(0, Number(allowedUpdate.toilets) || 0);
    }
    if (allowedUpdate.garages !== undefined) {
      allowedUpdate.garages = Math.max(0, Number(allowedUpdate.garages) || 0);
    }
    if (allowedUpdate.parkingSpaces !== undefined) {
      allowedUpdate.parkingSpaces = Math.max(0, Number(allowedUpdate.parkingSpaces) || 0);
    }
    if ((allowedUpdate.garages !== undefined && allowedUpdate.garages > 0) || (allowedUpdate.parkingSpaces !== undefined && allowedUpdate.parkingSpaces > 0)) {
      allowedUpdate.parking = true;
      allowedUpdate.parkingAvailable = true;
    }
    if (allowedUpdate.kind && (allowedUpdate.kind === 'house' || allowedUpdate.kind === 'apartment') && !allowedUpdate.pricePeriod && !listing.pricePeriod) {
      allowedUpdate.pricePeriod = 'night';
    }


    const updatedListing = await Listing.findByIdAndUpdate(
      req.params.id,
      allowedUpdate,
      { new: true, runValidators: true }
    );
    res.status(200).json(updatedListing.toObject());
  } catch (error) {
    next(error);
  }
};

// Get Listing
const getOptionalViewerId = (req) => {
  try {
    const authHeader = req.headers?.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || req.cookies?.access_token;
    if (!token || !process.env.JWT_SECRET) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded?.id || decoded?._id || null;
  } catch {
    return null;
  }
};

// Get Single Listing
export const getListing = async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id).populate('userRef');
    if (!listing) {
      return next(errorHandler(404, 'Listing not found!'));
    }

    const isPropertyListing = listing.listingType === 'property'
      || PROPERTY_LISTING_TYPES.includes(String(listing.type || '').toLowerCase());
    if (isPropertyListing) {
      const hostId = listing.userRef?._id || listing.userRef;
      const host = hostId ? await User.findById(hostId).select('kycStatus +faceData kycReviewChecks') : null;
      const reviewChecks = host?.kycReviewChecks || {};
      const identityReviewed = host?.kycStatus === 'verified'
        && host?.faceData?.verified === true
        && reviewChecks.numberMatches === true
        && reviewChecks.documentHasFace === true
        && reviewChecks.faceMatchesSelfie === true;
      if (!identityReviewed) {
        const viewerId = getOptionalViewerId(req);
        const isOwner = viewerId && hostId && String(viewerId) === String(hostId);
        let isAdmin = false;
        if (!isOwner && viewerId) {
          const viewer = await User.findById(viewerId).select('isAdmin role');
          isAdmin = Boolean(viewer?.isAdmin || viewer?.role === 'admin');
        }
        if (!isOwner && !isAdmin) {
          return next(errorHandler(404, 'This property listing is unavailable while the host identity review is incomplete.'));
        }
      }
    }
    
    const viewerId = getOptionalViewerId(req);
    const hostId = listing.userRef?._id || listing.userRef;
    let listingPayload = listing.toObject();

    // Check if the user is the owner (if authenticated)
    // For now we fuzz for all public responses to be safe
    res.status(200).json(fuzzSingleItemLocation(listingPayload));

  } catch (error) {
    next(error);
  }
};



// Get Listings (unchanged)
export const getListings = async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 9;
    const startIndex = parseInt(req.query.startIndex) || 0;
    let offer = req.query.offer;

    if (offer === undefined || offer === 'false') {
      offer = { $in: [false, true] };
    }

    let furnished = req.query.furnished;

    if (furnished === undefined || furnished === 'false') {
      furnished = { $in: [false, true] };
    }

    let parking = req.query.parking;

    if (parking === undefined || parking === 'false') {
      parking = { $in: [false, true] };
    }

    let pool = req.query.pool;

    if (pool === undefined || pool === 'false') {
      pool = { $in: [false, true] };
    }

    let wifi = req.query.wifi;

    if (wifi === undefined || wifi === 'false') {
      wifi = { $in: [false, true] };
    }

    let kitchen = req.query.kitchen;

    if (kitchen === undefined || kitchen === 'false') {
      kitchen = { $in: [false, true] };
    }

    let stove = req.query.stove;

    if (stove === undefined || stove === 'false') {
      stove = { $in: [false, true] };
    }

    let tv = req.query.tv;

    if (tv === undefined || tv === 'false') {
      tv = { $in: [false, true] };
    }

    let storage = req.query.storage;

    if (storage === undefined || storage === 'false') {
      storage = { $in: [false, true] };
    }

    let security = req.query.security;

    if (security === undefined || security === 'false') {
      security = { $in: [false, true] };
    }

    let hot = req.query.hot;

    if (hot === undefined || hot === 'false') {
      hot = { $in: [false, true] };
    }

    let pets = req.query.pets;

    if (pets === undefined || pets === 'false') {
      pets = { $in: [false, true] };
    }

    let prepaid = req.query.prepaid;

    if (prepaid === undefined || prepaid === 'false') {
      prepaid = { $in: [false, true] };
    }

    let fridge = req.query.fridge;

    if (fridge === undefined || fridge === 'false') {
      fridge = { $in: [false, true] };
    }

    let share = req.query.share;

    if (share === undefined || share === 'false') {
      share = { $in: [false, true] };
    }

    let breakfast = req.query.breakfast;
    if (breakfast === undefined || breakfast === 'false') {
      breakfast = { $in: [false, true] };
    }

    let party = req.query.party;
    if (party === undefined || party === 'false') {
      party = { $in: [false, true] };
    }


    let type = req.query.type;

    if (type === undefined || type === 'all') {
      type = { $in: ['sale', 'rent', 'over', 'office', 'land', 'resort', 'guest_house', 'hotel', 'apartment', 'guesthouse'] };
    }

    const searchTerm = req.query.searchTerm || '';
    const address = req.query.address || '';
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);
    const requestedPricePeriod = String(req.query.pricePeriod || '');
    const pricePeriod = ['hour', 'day', 'night', 'month'].includes(requestedPricePeriod) ? requestedPricePeriod : '';
    const price = {};
    if (Number.isFinite(minPrice)) price.$gte = minPrice;
    if (Number.isFinite(maxPrice)) price.$lte = maxPrice;

    let bedrooms = req.query.bedrooms;
    if (bedrooms === undefined || bedrooms === '0') {
      bedrooms = { $gte: 0 };
    } else {
      bedrooms = Number(bedrooms);
    }

    let bathrooms = req.query.bathrooms;
    if (bathrooms === undefined || bathrooms === '0') {
      bathrooms = { $gte: 0 };
    } else {
      bathrooms = Number(bathrooms);
    }

    const sort = req.query.sort || 'createdAt';

    const order = req.query.order || 'desc';

    const filter = {
      offer,
      furnished,
      parking,
      pool,
      wifi,
      kitchen,
      stove,
      tv,
      storage,
      security,
      hot,
      pets,
      prepaid,
      fridge,
      share,
      breakfast,
      party,
      type,
      ...(pricePeriod && { pricePeriod }),
      ...(req.query.propertySetting === 'rural_village' ? { propertySetting: { $in: ['village', 'rural', 'farm'] } } : {}),
      bedrooms,
      bathrooms,
      ...(Object.keys(price).length && { regularPrice: price }),
    };

    if (searchTerm && searchTerm.trim() !== '') {
      filter.$or = [
        { name: { $regex: searchTerm.trim(), $options: 'i' } },
        { description: { $regex: searchTerm.trim(), $options: 'i' } },
        { address: { $regex: searchTerm.trim(), $options: 'i' } }
      ];
    }

    const requestedTypes = Array.isArray(type?.$in) ? type.$in : [type];
    if (requestedTypes.some((listingType) => PROPERTY_LISTING_TYPES.includes(String(listingType || '').toLowerCase()))) {
      const verifiedHostIds = await findVerifiedHostIds();
      filter.$and = [
        ...(filter.$and || []),
        { $or: [
          { listingType: { $ne: 'property' }, type: { $nin: PROPERTY_LISTING_TYPES } },
          { userRef: { $in: verifiedHostIds } },
        ] },
      ];
    }

    if (address && address.trim() !== '') {
      filter.address = { $regex: address.trim(), $options: 'i' };
    }

    const listings = await Listing.find(filter)
      .sort({ [sort]: order })
      .limit(limit)
      .skip(startIndex)
      .populate('userRef', 'username avatar');

    return res.status(200).json(fuzzItemsLocation(listings));
  } catch (error) {
    next(error);
  }
};

// Get Similar Listings
export const getSimilarListings = async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
      return next(errorHandler(404, 'Listing not found!'));
    }

    const similarFilter = {
      _id: { $ne: req.params.id },
      type: listing.type,
      // Optional: try to match address/city if possible
    };
    if (listing.listingType === 'property' || PROPERTY_LISTING_TYPES.includes(String(listing.type || '').toLowerCase())) {
      similarFilter.userRef = { $in: await findVerifiedHostIds() };
    }
    const similarListings = await Listing.find(similarFilter)
      .limit(4)
      .sort({ createdAt: -1 });

    res.status(200).json(fuzzItemsLocation(similarListings));
  } catch (error) {
    next(error);
  }
};

// Get distinct property kinds for a given type
export const getKinds = async (req, res, next) => {
  try {
    const { type } = req.query;
    const query = type ? { type } : {};
    const kinds = await Listing.distinct('kind', query);
    res.status(200).json(kinds);
  } catch (error) {
    next(error);
  }
};

export const reportListing = async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id).select('name address userRef').lean();
    if (!listing) {
      return next(errorHandler(404, 'Listing not found!'));
    }

    const reason = String(req.body?.reason || '').trim().slice(0, 120);
    const details = String(req.body?.details || '').trim().slice(0, 500);
    if (!reason) {
      return next(errorHandler(400, 'Please select a reason for your report.'));
    }

    await notifyLoopOutAdmins({
      title: 'Listing reported by user',
      message: `Report on "${listing.name}" (${listing._id}): ${reason}${details ? ` — ${details}` : ''}`,
      data: {
        listingId: String(listing._id),
        reporterId: String(req.user?.id || ''),
        reason,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Thank you. Your report has been sent to LoopOut moderation for review.',
    });
  } catch (error) {
    return next(error);
  }
};


