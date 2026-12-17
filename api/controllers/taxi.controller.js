import mongoose from 'mongoose';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import TaxiDriverAvailability from '../models/TaxiDriverAvailability.js';
import PassengerTaxiRide from '../models/PassengerTaxiRide.js';
import Shuttle from '../models/shuttle.model.js';
import User from '../models/user.model.js';
import Notification from '../models/notification.model.js';
import { errorHandler } from '../utils/error.js';
import { emitUserShuttleEvent } from '../utils/shuttleRealtime.js';

const DISPATCH_RADIUS_KM = Math.min(50, Math.max(1, Number(process.env.TAXI_DISPATCH_RADIUS_KM) || 15));
const MAX_DISPATCH_RADIUS_KM = Math.min(50, Math.max(DISPATCH_RADIUS_KM, Number(process.env.TAXI_MAX_DISPATCH_RADIUS_KM) || 35));
const MAX_DRIVER_OFFERS = 5;
const LIVE_DRIVER_WINDOW_MS = 30_000;
const TAXI_REQUEST_TTL_MS = 10 * 60 * 1000;
const DISPATCH_RETRY_STEP_MS = 45_000;
const validCoordinates = (point) => Number.isFinite(Number(point?.lat)) && Number(point.lat) >= -90 && Number(point.lat) <= 90
  && Number.isFinite(Number(point?.lng)) && Number(point.lng) >= -180 && Number(point.lng) <= 180;
const distanceKm = (a, b) => {
  const rad = (value) => value * Math.PI / 180;
  const dLat = rad(Number(b.lat) - Number(a.lat));
  const dLng = rad(Number(b.lng) - Number(a.lng));
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(Number(a.lat))) * Math.cos(rad(Number(b.lat))) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
const fareRates = () => {
  const base = Number(process.env.TAXI_BASE_FARE_RAND);
  const perKm = Number(process.env.TAXI_PER_KM_RATE_RAND);
  return Number.isFinite(base) && base >= 0 && Number.isFinite(perKm) && perKm > 0 ? { base, perKm } : null;
};
const estimateFare = (roadDistanceKm) => {
  const rates = fareRates();
  return rates ? Math.max(rates.base, Math.ceil((rates.base + roadDistanceKm * rates.perKm) * 100) / 100) : null;
};
const roadDistanceEstimate = async (pickup, destination) => {
  const baseUrl = String(process.env.TAXI_ROUTING_BASE_URL || '').trim().replace(/\/$/, '');
  if (baseUrl) {
    const routeUrl = `${baseUrl}/route/v1/driving/${Number(pickup.lng)},${Number(pickup.lat)};${Number(destination.lng)},${Number(destination.lat)}?overview=false&alternatives=false&steps=false`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(routeUrl, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (response.ok) {
        const data = await response.json();
        const metres = Number(data?.routes?.[0]?.distance);
        if (data?.code === 'Ok' && Number.isFinite(metres) && metres > 0) {
          return { distanceKmEstimate: Number((metres / 1000).toFixed(1)), distanceSource: 'routed' };
        }
      }
    } catch (error) {
      console.warn('[taxi] route service unavailable; using labelled distance approximation:', error.message);
    } finally {
      clearTimeout(timeout);
    }
  }
  const factor = Math.min(2, Math.max(1.05, Number(process.env.TAXI_DISTANCE_ESTIMATE_FACTOR) || 1.3));
  return { distanceKmEstimate: Number((distanceKm(pickup, destination) * factor).toFixed(1)), distanceSource: 'approximate' };
};
const userId = (req) => String(req.user?.id || '');
const approximateArea = (address) => {
  const parts = String(address || '').split(',').map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts.slice(-2).join(', ') : 'Nearby area';
};

const sendRideUpdate = (ride, title, message, userIds = []) => {
  const recipients = [...new Set(userIds.map(String).filter(Boolean))];
  emitUserShuttleEvent(recipients, 'taxi:updated', { rideId: String(ride._id), status: ride.status });
  return Promise.all(recipients.map((recipient) => Notification.create({
    userId: recipient,
    type: 'shuttle',
    title,
    message,
    data: { rideId: String(ride._id), status: ride.status, route: '/taxi' },
  }).catch((error) => console.warn('[taxi] notification failed:', error.message))));
};

const isVerifiedTaxiVehicle = (vehicle, driverId) => vehicle
  && String(vehicle.driverRef) === String(driverId)
  && vehicle.active === true
  && vehicle.serviceType === 'local'
  && vehicle.driverVerificationStatus === 'verified'
  && Number(vehicle.totalSeats) >= 3
  && Number(vehicle.totalSeats) <= 7
  && !['en_route', 'arrived', 'completed', 'cancelled'].includes(vehicle.currentStatus);

const dispatchTaxiRide = async (ride) => {
  if (!ride || ride.status !== 'searching') return 0;
  const now = new Date();
  const ageMs = Math.max(0, now.getTime() - new Date(ride.createdAt || now).getTime());
  const radius = Math.min(MAX_DISPATCH_RADIUS_KM, DISPATCH_RADIUS_KM * (1 + Math.floor(ageMs / DISPATCH_RETRY_STEP_MS) * 0.5));
  const excluded = [...(ride.offeredTo || []), ...(ride.declinedBy || [])].map(String);
  const availability = await TaxiDriverAvailability.find({
    online: true,
    activeRideRef: null,
    updatedAt: { $gte: new Date(now.getTime() - LIVE_DRIVER_WINDOW_MS) },
    driverRef: { $nin: excluded },
  }).populate({ path: 'vehicleRef', select: 'driverRef carType carColor plateNumber totalSeats serviceType active currentStatus driverVerificationStatus' }).lean();
  const candidates = availability
    .filter((driver) => driver.vehicleRef && isVerifiedTaxiVehicle(driver.vehicleRef, driver.driverRef))
    .map((driver) => ({ driver, distance: distanceKm(ride.pickup, driver.coordinates) }))
    .filter((candidate) => Number.isFinite(candidate.distance) && candidate.distance <= radius)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_DRIVER_OFFERS);
  if (!candidates.length) {
    await PassengerTaxiRide.updateOne({ _id: ride._id, status: 'searching' }, { $inc: { dispatchAttempts: 1 } });
    return 0;
  }

  const driverIds = candidates.map(({ driver }) => driver.driverRef);
  const update = { $addToSet: { offeredTo: { $each: driverIds } }, $set: { lastOfferedAt: now }, $inc: { matchedDriverCount: driverIds.length, dispatchAttempts: 1 } };
  if (!ride.matchedAt) update.$set.matchedAt = now;
  const current = await PassengerTaxiRide.findOneAndUpdate({ _id: ride._id, status: 'searching' }, update, { new: true });
  if (!current) return 0;
  await Promise.all(candidates.map(({ driver, distance }) => Notification.create({
    userId: driver.driverRef,
    type: 'shuttle',
    title: 'Nearby taxi request',
    message: `A passenger needs a ride ${distance.toFixed(1)} km from your current location. Open Taxi Dispatch to respond.`,
    data: { rideId: String(ride._id), route: '/taxi' },
  }).catch((error) => console.warn('[taxi] driver notification failed:', error.message))));
  emitUserShuttleEvent(driverIds, 'taxi:updated', { rideId: String(ride._id), status: 'searching' });
  return candidates.length;
};

let dispatchSweepRunning = false;
export const dispatchPendingTaxiRides = async () => {
  if (dispatchSweepRunning) return;
  dispatchSweepRunning = true;
  try {
    const now = new Date();
    const expired = await PassengerTaxiRide.find({ status: 'searching', createdAt: { $lte: new Date(now.getTime() - TAXI_REQUEST_TTL_MS) } }).limit(100).lean();
    for (const ride of expired) {
      const updated = await PassengerTaxiRide.findOneAndUpdate({ _id: ride._id, status: 'searching' }, { $set: { status: 'unmatched' } }, { new: true });
      if (updated) await sendRideUpdate(updated, 'No driver found', 'We could not find an available driver for this request. You can try again when more drivers are online.', [ride.passengerRef]);
    }
    const pending = await PassengerTaxiRide.find({ status: 'searching', createdAt: { $gt: new Date(now.getTime() - TAXI_REQUEST_TTL_MS) } }).sort({ createdAt: 1 }).limit(100);
    for (const ride of pending) await dispatchTaxiRide(ride);
  } catch (error) {
    console.error('[taxi] dispatch sweep failed:', error.message);
  } finally {
    dispatchSweepRunning = false;
  }
};

export const getTaxiDriverVehicles = async (req, res, next) => {
  try {
    const user = await User.findById(userId(req)).select('+driverVerification offeringType').lean();
    if (!user) return next(errorHandler(404, 'Account not found.'));
    const verified = user.offeringType === 'shuttle'
      && user.driverVerification?.status === 'verified'
      && user.driverVerification?.idDocumentUrl
      && user.driverVerification?.facePhotoUrl
      && user.driverVerification?.licenceDocumentUrl;
    if (!verified) return res.json({ eligible: false, vehicles: [], availability: { online: false } });
    const vehicles = await Shuttle.find({
      driverRef: user._id,
      active: true,
      serviceType: 'local',
      driverVerificationStatus: 'verified',
      totalSeats: { $gte: 3, $lte: 7 },
      currentStatus: { $nin: ['en_route', 'arrived', 'completed', 'cancelled'] },
    }).select('carType carColor plateNumber totalSeats serviceType driverVerificationStatus active currentStatus').lean();
    const availability = await TaxiDriverAvailability.findOne({ driverRef: user._id }).select('online vehicleRef updatedAt activeRideRef').lean();
    res.json({ eligible: true, vehicles, availability: availability || { online: false } });
  } catch (error) { next(error); }
};

export const updateTaxiDriverAvailability = async (req, res, next) => {
  try {
    const driverId = userId(req);
    const online = req.body?.online === true;
    const existing = await TaxiDriverAvailability.findOne({ driverRef: driverId });
    if (!online) {
      if (existing?.activeRideRef) return next(errorHandler(409, 'Finish or cancel your active taxi ride before going offline.'));
      const availability = await TaxiDriverAvailability.findOneAndUpdate(
        { driverRef: driverId },
        { $set: { online: false, updatedAt: new Date() }, $unset: { coordinates: 1 } },
        { new: true }
      );
      return res.json({ availability: availability || { online: false } });
    }

    const { vehicleId, coordinates } = req.body || {};
    if (!validCoordinates(coordinates)) return next(errorHandler(400, 'Allow GPS access to go online for taxi requests.'));
    if (Number(coordinates.accuracy) > 100) return next(errorHandler(400, 'Wait for a more accurate GPS location before going online.'));
    if (!mongoose.isValidObjectId(vehicleId)) return next(errorHandler(400, 'Choose an approved local taxi vehicle.'));

    const [user, vehicle] = await Promise.all([
      User.findById(driverId).select('+driverVerification offeringType').lean(),
      Shuttle.findById(vehicleId).lean(),
    ]);
    if (!user || user.offeringType !== 'shuttle' || user.driverVerification?.status !== 'verified'
      || !user.driverVerification?.idDocumentUrl || !user.driverVerification?.facePhotoUrl || !user.driverVerification?.licenceDocumentUrl) {
      return next(errorHandler(403, 'Taxi rides are available to drivers with approved identity and licence checks.'));
    }
    if (!isVerifiedTaxiVehicle(vehicle, driverId)) return next(errorHandler(403, 'Choose an approved local vehicle with 3 to 7 seats.'));
    if (existing?.activeRideRef) return next(errorHandler(409, 'Complete your current taxi ride before changing vehicles.'));

    const availability = await TaxiDriverAvailability.findOneAndUpdate(
      { driverRef: driverId },
      { $set: {
        driverRef: driverId,
        vehicleRef: vehicle._id,
        online: true,
        coordinates: { lat: Number(coordinates.lat), lng: Number(coordinates.lng), accuracy: Number(coordinates.accuracy) || null },
        updatedAt: new Date(),
      } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).select('-coordinates');
    res.json({ availability });
  } catch (error) { next(error); }
};

export const updateTaxiDriverLocation = async (req, res, next) => {
  try {
    const coordinates = req.body?.coordinates;
    if (!validCoordinates(coordinates)) return next(errorHandler(400, 'Provide valid GPS coordinates.'));
    if (Number(coordinates.accuracy) > 100) return next(errorHandler(400, 'GPS is too imprecise to share yet.'));
    const availability = await TaxiDriverAvailability.findOneAndUpdate(
      { driverRef: userId(req), online: true },
      { $set: { coordinates: { lat: Number(coordinates.lat), lng: Number(coordinates.lng), accuracy: Number(coordinates.accuracy) || null }, updatedAt: new Date() } },
      { new: true }
    ).select('-coordinates');
    if (!availability) return next(errorHandler(409, 'Go online before sharing taxi GPS.'));
    if (availability.activeRideRef) {
      const ride = await PassengerTaxiRide.findById(availability.activeRideRef).select('passengerRef status').lean();
      if (ride && !['completed', 'cancelled', 'unmatched'].includes(ride.status)) {
        emitUserShuttleEvent(ride.passengerRef, 'taxi:location', { rideId: String(ride._id), coordinates: { lat: Number(coordinates.lat), lng: Number(coordinates.lng), updatedAt: new Date().toISOString() } });
      }
    }
    res.json({ success: true, updatedAt: availability.updatedAt });
  } catch (error) { next(error); }
};

export const createPassengerTaxiRide = async (req, res, next) => {
  try {
    const passengerId = userId(req);
    const { pickup, destination, paymentMethod = 'cash' } = req.body || {};
    if (!['cash', 'eft'].includes(paymentMethod)) return next(errorHandler(400, 'Choose cash or EFT as the direct payment method.'));
    if (!pickup?.address?.trim() || !destination?.address?.trim() || !validCoordinates(pickup) || !validCoordinates(destination)) {
      return next(errorHandler(400, 'Add a pickup point and destination with valid map locations.'));
    }
    const pendingRide = await PassengerTaxiRide.findOne({ passengerRef: passengerId, status: { $in: ['searching', 'accepted', 'driver_arriving', 'in_progress'] } }).select('_id').lean();
    if (pendingRide) return next(errorHandler(409, 'You already have an active ride request. Open it to see the latest status.'));
    const directKm = distanceKm(pickup, destination);
    if (!Number.isFinite(directKm) || directKm < 0.1 || directKm > 150) return next(errorHandler(400, 'Choose a destination between 100 metres and 150 kilometres away.'));
    const { distanceKmEstimate, distanceSource } = await roadDistanceEstimate(pickup, destination);
    const fareEstimate = estimateFare(distanceKmEstimate);
    if (fareEstimate === null) return next(errorHandler(503, 'Taxi fare rates have not been configured yet.'));

    const ride = await PassengerTaxiRide.create({
      passengerRef: passengerId,
      offeredTo: [],
      pickup: { address: pickup.address.trim().slice(0, 300), lat: Number(pickup.lat), lng: Number(pickup.lng) },
      destination: { address: destination.address.trim().slice(0, 300), lat: Number(destination.lat), lng: Number(destination.lng) },
      distanceKmEstimate,
      distanceSource,
      fareEstimate,
      paymentMethod,
      pickupCode: String(randomInt(0, 1_000_000)).padStart(6, '0'),
      status: 'searching',
    });
    const matchedDrivers = await dispatchTaxiRide(ride);
    const currentRide = await PassengerTaxiRide.findById(ride._id).lean();
    res.status(201).json({ ride: currentRide, matchedDrivers, searchingUntil: new Date(Date.now() + TAXI_REQUEST_TTL_MS) });
  } catch (error) { next(error); }
};

export const estimatePassengerTaxiFare = async (req, res, next) => {
  try {
    const { pickup, destination } = req.body || {};
    if (!validCoordinates(pickup) || !validCoordinates(destination)) return next(errorHandler(400, 'Choose a pickup and destination on the map.'));
    const directKm = distanceKm(pickup, destination);
    if (!Number.isFinite(directKm) || directKm < 0.1 || directKm > 150) return next(errorHandler(400, 'Choose a destination between 100 metres and 150 kilometres away.'));
    const { distanceKmEstimate, distanceSource } = await roadDistanceEstimate(pickup, destination);
    const fareEstimate = estimateFare(distanceKmEstimate);
    if (fareEstimate === null) return next(errorHandler(503, 'Taxi fare rates have not been configured yet.'));
    const rates = fareRates();
    res.json({ distanceKmEstimate, distanceSource, fareEstimate, fareUnit: 'ZAR', baseFare: rates.base, perKmRate: rates.perKm, dispatchRadiusKm: DISPATCH_RADIUS_KM, maxDispatchRadiusKm: MAX_DISPATCH_RADIUS_KM });
  } catch (error) { next(error); }
};

export const listPassengerTaxiRides = async (req, res, next) => {
  try {
    const id = userId(req);
    const rides = await PassengerTaxiRide.find({ $or: [{ passengerRef: id }, { offeredTo: id }, { driverRef: id }] }).select('+pickupCode')
      .sort({ createdAt: -1 }).limit(50)
      .populate('passengerRef', 'username avatar')
      .populate('driverRef', 'username avatar phone')
      .populate('vehicleRef', 'carType carColor plateNumber totalSeats driverRating driverRatingCount completedTrips');
    const safeRides = await Promise.all(rides.map(async (ride) => {
      const result = ride.toObject();
      delete result.pickupCodeHash;
      const isPassenger = String(result.passengerRef?._id || result.passengerRef) === id;
      const isAssignedDriver = String(result.driverRef?._id || result.driverRef || '') === id;
      if (!isPassenger) delete result.pickupCode;
      if (!isPassenger && !isAssignedDriver) {
        result.pickup = { address: approximateArea(ride.pickup?.address), lat: null, lng: null };
        result.destination = { address: approximateArea(ride.destination?.address), lat: null, lng: null };
        result.passengerRef = { username: result.passengerRef?.username || 'Passenger' };
      }
      if (!isPassenger && !isAssignedDriver && result.status === 'searching' && (result.offeredTo || []).some((person) => String(person?._id || person) === id)) {
        const presence = await TaxiDriverAvailability.findOne({ driverRef: id, online: true }).select('coordinates updatedAt').lean();
        result.distanceToPickupKm = presence && Date.now() - new Date(presence.updatedAt).getTime() <= LIVE_DRIVER_WINDOW_MS
          ? Number(distanceKm(ride.pickup, presence.coordinates).toFixed(1))
          : null;
      }
      if (result.driverRef && (isPassenger || isAssignedDriver)) {
        const presence = await TaxiDriverAvailability.findOne({ driverRef: result.driverRef._id || result.driverRef }).select('coordinates updatedAt online').lean();
        result.driverLocation = presence?.online && Date.now() - new Date(presence.updatedAt).getTime() <= LIVE_DRIVER_WINDOW_MS
          ? { ...presence.coordinates, updatedAt: presence.updatedAt }
          : null;
      } else {
        result.driverLocation = null;
      }
      return result;
    }));
    res.json({ rides: safeRides });
  } catch (error) { next(error); }
};

export const respondToPassengerTaxiRide = async (req, res, next) => {
  try {
    const id = userId(req);
    const { action, fareConfirmed } = req.body || {};
    const ride = await PassengerTaxiRide.findOne({ _id: req.params.rideId, status: 'searching', offeredTo: id });
    if (!ride) return next(errorHandler(409, 'This taxi request is no longer available.'));
    if (action === 'accept') {
      const user = await User.findById(id).select('+driverVerification offeringType').lean();
      const vehicle = await Shuttle.findById((await TaxiDriverAvailability.findOne({ driverRef: id }).select('vehicleRef').lean())?.vehicleRef).lean();
      if (!user || user.offeringType !== 'shuttle' || user.driverVerification?.status !== 'verified' || !isVerifiedTaxiVehicle(vehicle, id)) {
        return next(errorHandler(403, 'Only approved taxi drivers can accept this ride.'));
      }
      const availability = await TaxiDriverAvailability.findOneAndUpdate(
        { driverRef: id, online: true, activeRideRef: null, updatedAt: { $gte: new Date(Date.now() - LIVE_DRIVER_WINDOW_MS) } },
        { $set: { activeRideRef: ride._id } }, { new: true }
      );
      if (!availability) return next(errorHandler(409, 'You are offline or already handling another ride.'));
      const acceptedFare = Number(fareConfirmed);
      if (!Number.isFinite(acceptedFare) || acceptedFare <= 0 || acceptedFare > ride.fareEstimate * 1.5) {
        await TaxiDriverAvailability.updateOne({ _id: availability._id, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
        return next(errorHandler(400, 'Confirm a fare up to 50% above the estimate.'));
      }
      const updated = await PassengerTaxiRide.findOneAndUpdate(
        { _id: ride._id, status: 'searching', driverRef: null },
        { $set: { driverRef: id, vehicleRef: vehicle._id, fareConfirmed: Math.round(acceptedFare * 100) / 100, status: 'accepted', acceptedAt: new Date() } },
        { new: true }
      );
      if (!updated) {
        await TaxiDriverAvailability.updateOne({ _id: availability._id, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
        return next(errorHandler(409, 'Another driver already accepted this ride.'));
      }
      await sendRideUpdate(updated, 'Driver accepted your ride', 'Review the driver details and confirmed fare before confirming the pickup.', [updated.passengerRef, id]);
      return res.json({ ride: updated });
    }
    if (action !== 'decline') return next(errorHandler(400, 'Choose accept or decline.'));
    ride.declinedBy.addToSet(id);
    await ride.save();
    const allOfferedDriversDeclined = ride.offeredTo.length
      && ride.offeredTo.every((driverId) => ride.declinedBy.some((declinedId) => String(declinedId) === String(driverId)));
    if (allOfferedDriversDeclined) {
      const additionalMatches = await dispatchTaxiRide(ride);
      if (additionalMatches) await sendRideUpdate(ride, 'Still looking for a driver', 'The first nearby drivers were unavailable. We have sent your request to more approved drivers.', [ride.passengerRef]);
    }
    return res.json({ ride });
  } catch (error) { next(error); }
};

export const confirmPassengerTaxiFare = async (req, res, next) => {
  try {
    const approved = req.body?.approved === true;
    const ride = await PassengerTaxiRide.findOneAndUpdate(
      { _id: req.params.rideId, passengerRef: userId(req), status: 'accepted' },
      approved ? { $set: { fareAcceptedByPassenger: true } } : { $set: { status: 'cancelled' } },
      { new: true }
    );
    if (!ride) return next(errorHandler(409, 'This fare is no longer awaiting your decision.'));
    if (!approved) {
      await TaxiDriverAvailability.updateOne({ driverRef: ride.driverRef, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
      await sendRideUpdate(ride, 'Passenger declined the fare', 'The passenger declined the confirmed fare. You are available for another request.', [ride.driverRef]);
    } else {
      await sendRideUpdate(ride, 'Fare confirmed', 'The passenger confirmed your fare. Head to the pickup point.', [ride.driverRef]);
    }
    res.json({ ride });
  } catch (error) { next(error); }
};

export const updatePassengerTaxiRideStatus = async (req, res, next) => {
  try {
    const { status, pickupCode } = req.body || {};
    const id = userId(req);
    const ride = await PassengerTaxiRide.findOne({ _id: req.params.rideId, driverRef: id }).select('+pickupCode');
    if (!ride) return next(errorHandler(404, 'Taxi ride not found.'));
    if (status === 'driver_arriving' && ride.status === 'accepted' && ride.fareAcceptedByPassenger) {
      ride.status = status;
    } else if (status === 'in_progress' && ride.status === 'driver_arriving') {
      if (String(pickupCode || '') !== ride.pickupCode) {
        ride.pickupCodeAttempts += 1;
        if (ride.pickupCodeAttempts >= 5) {
          ride.status = 'cancelled';
          await ride.save();
          await TaxiDriverAvailability.updateOne({ driverRef: id, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
          await sendRideUpdate(ride, 'Ride cancelled', 'The ride was cancelled after too many incorrect pickup code attempts. Request another ride if needed.', [ride.passengerRef]);
          return next(errorHandler(403, 'Too many incorrect codes. This ride was cancelled for safety.'));
        }
        await ride.save();
        return next(errorHandler(403, `Pickup code does not match. ${5 - ride.pickupCodeAttempts} attempts remain.`));
      }
      ride.status = status;
      ride.startedAt = new Date();
    } else if (status === 'completed' && ride.status === 'in_progress') {
      ride.status = status;
      ride.completedAt = new Date();
    } else {
      return next(errorHandler(409, 'This ride cannot move to that status yet.'));
    }
    await ride.save();
    if (ride.status === 'completed') await TaxiDriverAvailability.updateOne({ driverRef: id, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
    const titles = { driver_arriving: 'Driver is on the way', in_progress: 'Your ride has started', completed: 'Ride complete' };
    const messages = { driver_arriving: 'Your driver is travelling to the pickup point.', in_progress: 'Your taxi trip is in progress.', completed: 'Your trip is complete.' };
    await sendRideUpdate(ride, titles[status], messages[status], [ride.passengerRef]);
    res.json({ ride });
  } catch (error) { next(error); }
};

export const cancelPassengerTaxiRide = async (req, res, next) => {
  try {
    const ride = await PassengerTaxiRide.findOneAndUpdate(
      { _id: req.params.rideId, passengerRef: userId(req), status: { $in: ['searching', 'accepted', 'driver_arriving'] } },
      { $set: { status: 'cancelled' } }, { new: true }
    );
    if (!ride) return next(errorHandler(409, 'This ride can no longer be cancelled here.'));
    if (ride.driverRef) await TaxiDriverAvailability.updateOne({ driverRef: ride.driverRef, activeRideRef: ride._id }, { $set: { activeRideRef: null } });
    await sendRideUpdate(ride, 'Taxi request cancelled', 'The passenger cancelled the ride request.', [ride.driverRef, ...ride.offeredTo]);
    res.json({ ride });
  } catch (error) { next(error); }
};

export const confirmTaxiPayment = async (req, res, next) => {
  try {
    const id = userId(req);
    const { paid } = req.body || {};
    if (paid !== true) return next(errorHandler(400, 'Confirm only after the direct payment has been made or received.'));
    const ride = await PassengerTaxiRide.findOne({ _id: req.params.rideId, status: 'completed', $or: [{ passengerRef: id }, { driverRef: id }] });
    if (!ride) return next(errorHandler(404, 'Completed taxi ride not found.'));
    const passenger = String(ride.passengerRef) === id;
    const field = passenger ? 'passengerPaymentConfirmedAt' : 'driverPaymentConfirmedAt';
    if (!ride[field]) {
      ride[field] = new Date();
      await ride.save();
      await sendRideUpdate(ride, 'Taxi payment status updated', passenger ? 'The passenger marked the direct payment as paid.' : 'The driver marked the direct payment as received.', [passenger ? ride.driverRef : ride.passengerRef]);
    }
    res.json({ ride });
  } catch (error) { next(error); }
};

export const rateTaxiRide = async (req, res, next) => {
  try {
    const { rating, feedback = '' } = req.body || {};
    const score = Number(rating);
    if (!Number.isInteger(score) || score < 1 || score > 5) return next(errorHandler(400, 'Choose a rating from 1 to 5 stars.'));
    const ride = await PassengerTaxiRide.findOneAndUpdate(
      { _id: req.params.rideId, passengerRef: userId(req), status: 'completed', passengerRating: null },
      { $set: { passengerRating: score, passengerFeedback: String(feedback).trim().slice(0, 500) } },
      { new: true }
    );
    if (!ride) return next(errorHandler(409, 'This ride cannot be rated again.'));
    if (ride.vehicleRef) {
      await Shuttle.updateOne({ _id: ride.vehicleRef }, [{ $set: {
        driverRating: { $divide: [{ $add: [{ $multiply: [{ $ifNull: ['$driverRating', 0] }, { $ifNull: ['$driverRatingCount', 0] }] }, score] }, { $add: [{ $ifNull: ['$driverRatingCount', 0] }, 1] }] },
        driverRatingCount: { $add: [{ $ifNull: ['$driverRatingCount', 0] }, 1] },
      } }]);
    }
    res.json({ ride });
  } catch (error) { next(error); }
};

export const createTaxiRideShareLink = async (req, res, next) => {
  try {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const ride = await PassengerTaxiRide.findOneAndUpdate(
      { _id: req.params.rideId, passengerRef: userId(req), status: { $in: ['accepted', 'driver_arriving', 'in_progress'] } },
      { $set: { shareTokenHash: createHash('sha256').update(token).digest('hex'), shareExpiresAt: expiresAt } },
      { new: true }
    ).select('_id');
    if (!ride) return next(errorHandler(409, 'Trip sharing is available after a driver accepts and ends 24 hours after creation.'));
    const appUrl = String(process.env.APP_URL || req.get('origin') || 'https://loopout.co.za').replace(/\/$/, '');
    res.json({ url: `${appUrl}/taxi/share/${token}`, expiresAt });
  } catch (error) { next(error); }
};

export const getTaxiRideShare = async (req, res, next) => {
  try {
    const tokenHash = createHash('sha256').update(String(req.params.shareToken || '')).digest('hex');
    const ride = await PassengerTaxiRide.findOne({ shareTokenHash: tokenHash, shareExpiresAt: { $gt: new Date() } })
      .populate('driverRef', 'username avatar')
      .populate('vehicleRef', 'carType carColor plateNumber driverRating driverRatingCount')
      .lean();
    if (!ride) return res.status(404).json({ success: false, message: 'This trip link has expired or been removed.' });
    let driverLocation = null;
    if (ride.driverRef && ['accepted', 'driver_arriving', 'in_progress'].includes(ride.status)) {
      const presence = await TaxiDriverAvailability.findOne({ driverRef: ride.driverRef._id, online: true }).select('coordinates updatedAt').lean();
      if (presence && Date.now() - new Date(presence.updatedAt).getTime() <= LIVE_DRIVER_WINDOW_MS) {
        driverLocation = { ...presence.coordinates, updatedAt: presence.updatedAt };
      }
    }
    res.json({
      ride: {
        status: ride.status,
        pickup: ride.pickup,
        destination: ride.destination,
        distanceKmEstimate: ride.distanceKmEstimate,
        fareConfirmed: ride.fareConfirmed,
        createdAt: ride.createdAt,
        driver: ride.driverRef ? { name: ride.driverRef.username || 'Verified taxi driver', avatar: ride.driverRef.avatar } : null,
        vehicle: ride.vehicleRef ? { type: ride.vehicleRef.carType, color: ride.vehicleRef.carColor, plate: ride.vehicleRef.plateNumber } : null,
        driverLocation,
      },
    });
  } catch (error) { next(error); }
};

export const getTaxiDispatchMetrics = async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const [summary = {}] = await PassengerTaxiRide.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: {
        _id: null,
        requests: { $sum: 1 },
        matchedRequests: { $sum: { $cond: [{ $ne: ['$matchedAt', null] }, 1, 0] } },
        acceptedRequests: { $sum: { $cond: [{ $ne: ['$acceptedAt', null] }, 1, 0] } },
        completedTrips: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        unmatchedRequests: { $sum: { $cond: [{ $eq: ['$status', 'unmatched'] }, 1, 0] } },
        averageMatchWaitSeconds: { $avg: { $cond: [{ $ne: ['$matchedAt', null] }, { $divide: [{ $subtract: ['$matchedAt', '$createdAt'] }, 1000] }, null] } },
        averageAcceptanceWaitSeconds: { $avg: { $cond: [{ $ne: ['$acceptedAt', null] }, { $divide: [{ $subtract: ['$acceptedAt', '$createdAt'] }, 1000] }, null] } },
        averageTripSeconds: { $avg: { $cond: [{ $ne: ['$completedAt', null] }, { $divide: [{ $subtract: ['$completedAt', '$startedAt'] }, 1000] }, null] } },
        averageDriversOffered: { $avg: '$matchedDriverCount' },
      } },
      { $project: { _id: 0, requests: 1, matchedRequests: 1, acceptedRequests: 1, completedTrips: 1, unmatchedRequests: 1, averageMatchWaitSeconds: { $round: ['$averageMatchWaitSeconds', 1] }, averageAcceptanceWaitSeconds: { $round: ['$averageAcceptanceWaitSeconds', 1] }, averageTripSeconds: { $round: ['$averageTripSeconds', 1] }, averageDriversOffered: { $round: ['$averageDriversOffered', 1] } } },
    ]);
    const areaBreakdown = await PassengerTaxiRide.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $project: {
        area: { $let: {
          vars: { addressParts: { $split: [{ $ifNull: ['$pickup.address', ''] }, ','] } },
          in: { $cond: [
            { $gte: [{ $size: '$$addressParts' }, 2] },
            { $toLower: { $trim: { input: { $arrayElemAt: ['$$addressParts', { $subtract: [{ $size: '$$addressParts' }, 2] }] } } } },
            'Other area',
          ] },
        } },
        matched: { $ne: ['$matchedAt', null] },
        accepted: { $ne: ['$acceptedAt', null] },
        completed: { $eq: ['$status', 'completed'] },
        unmatched: { $eq: ['$status', 'unmatched'] },
      } },
      { $group: {
        _id: '$area',
        requests: { $sum: 1 },
        matchedRequests: { $sum: { $cond: ['$matched', 1, 0] } },
        acceptedRequests: { $sum: { $cond: ['$accepted', 1, 0] } },
        completedTrips: { $sum: { $cond: ['$completed', 1, 0] } },
        unmatchedRequests: { $sum: { $cond: ['$unmatched', 1, 0] } },
      } },
      { $sort: { requests: -1, _id: 1 } },
      { $limit: 8 },
      { $project: { _id: 0, area: '$_id', requests: 1, matchedRequests: 1, acceptedRequests: 1, completedTrips: 1, unmatchedRequests: 1 } },
    ]);
    const onlineDrivers = await TaxiDriverAvailability.countDocuments({ online: true, updatedAt: { $gte: new Date(Date.now() - LIVE_DRIVER_WINDOW_MS) } });
    res.json({ days, since, onlineDrivers, areaBreakdown, ...summary });
  } catch (error) { next(error); }
};
