import Booking from '../models/Booking.js';
import Listing from '../models/listing.model.js';
import Helper from '../models/helper.model.js';
import Service from '../models/service.model.js';
import Event from '../models/event.model.js';
import Notification from '../models/notification.model.js';
import User from '../models/user.model.js';
import Escrow from '../models/escrow.model.js';
import HelperComment from '../models/helper-comment.model.js';
import ServiceComment from '../models/service-comment.model.js';
import Comment from '../models/comment.model.js';
import EventComment from '../models/event-comment.model.js';
import ProviderLiveLocation from '../models/ProviderLiveLocation.js';
import BookingSlotLock from '../models/BookingSlotLock.js';
import { notifyLoopOutAdmins } from '../utils/notifyLoopOutAdmins.js';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { getStaySchedule, getStayGuideVisibility } from '../utils/staySchedule.js';
import { getPropertyRatePeriod } from '../utils/propertyRatePeriod.js';

const shouldSendBookingPush = async (userId, preference = 'activity.bookingUpdates') => {
  try {
    const user = await User.findById(userId).select('notificationPreferences');
    if (!user) return true;
    const [group, key] = preference.split('.');
    return user.notificationPreferences?.[group]?.[key] !== false;
  } catch {
    return true;
  }
};

export const isMonthlyRentalListing = (listing) => Boolean(listing && getPropertyRatePeriod(listing) === 'month');

export const isStayListing = (listing) => {
  if (!listing) return false;
  const type = String(listing.type || '').toLowerCase();
  const isProperty = listing.listingType === 'property'
    || ['over', 'hotel', 'motel', 'guesthouse', 'guest-house', 'guest_house', 'self_catering', 'holiday_park', 'rent', 'rent-short', 'rent-long', 'apartment'].includes(type);
  return isProperty && (
    ['hour', 'day', 'night', 'month'].includes(String(listing.pricePeriod || ''))
    || ['over', 'hotel', 'motel', 'guesthouse', 'guest-house', 'guest_house', 'self_catering', 'holiday_park', 'rent', 'rent-short', 'rent-long', 'apartment'].includes(type)
    || ['house', 'apartment', 'townhouse', 'villa', 'cottage', 'home', 'hotel', 'motel', 'guesthouse', 'guest-house', 'guest_house'].includes(String(listing.kind || '').toLowerCase())
  );
};

// Calculate price and validate dates (public - used by client before booking)
export const calculateBookingDetails = async (req, res) => {
  try {
    const { listingId, startDate, endDate } = req.body;

    if (!listingId || !startDate || !endDate) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    let item = await Listing.findById(listingId);
    if (!item) item = await Helper.findById(listingId);
    if (!item) item = await Service.findById(listingId);
    if (!item) item = await Event.findById(listingId);

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    const timeDifference = Math.max(0, end.getTime() - start.getTime());
    const numberOfUnits = Math.ceil(timeDifference / (1000 * 3600 * 24)) || 1;

    const pricePerUnit = item.regularPrice;
    const totalPrice = pricePerUnit * numberOfUnits;

    res.json({ numberOfUnits, totalPrice, pricePerUnit, currency: 'ZAR' });

  } catch (error) {
    console.error('[calculateBookingDetails] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// Create booking (requires authentication via verifyToken middleware)
export const createBooking = async (req, res) => {
  let eventTicketsReserved = 0;
  let eventBookingSaved = false;
  let activeBookingId = null;
  try {
    // Always use the authenticated user — never trust client-supplied userId
    const authenticatedUserId = req.user.id;
    const {
      listingId, helperId, serviceId, eventId, moveInDate, leaseDuration,
      startDate, endDate,
      totalPrice, price,
      selectedServices = [],
      phone, message, subtype, numberOfGuests, functionType,
      selectedPerformer, performerExperience, performerImage, numberOfRooms, accommodationSelection,
      serviceDuration, selectedHaircut, beardGrooming, specialRequirements,
      foodProvided, electricityProvided,
      breakfast,
      vehicleType, vehicleMake, vehicleModel,
      requestLocation, locationOption
    } = req.body;

    const mainId = listingId || helperId || serviceId || eventId;
    if (!mainId || !startDate || !endDate) {
      console.warn('[createBooking] validation failed: missing required fields', { mainId, startDate, endDate });
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const parsedGuestCount = numberOfGuests === '' || numberOfGuests === undefined
      ? undefined
      : Number(numberOfGuests);
    if (parsedGuestCount !== undefined && (!Number.isInteger(parsedGuestCount) || parsedGuestCount < 1)) {
      return res.status(400).json({ error: 'Number of guests must be a positive whole number.' });
    }
    const parsedRoomCount = numberOfRooms === '' || numberOfRooms === undefined ? 1 : Number(numberOfRooms);
    let bookingRoomCount = parsedRoomCount;
    if (!Number.isInteger(parsedRoomCount) || parsedRoomCount < 1) {
      return res.status(400).json({ error: 'Number of rooms must be a positive whole number.' });
    }

    const formPriceValue = totalPrice ?? price;
    const hasFormPrice = formPriceValue !== undefined && formPriceValue !== null && formPriceValue !== '';
    const formPrice = hasFormPrice ? Number(formPriceValue) : null;
    if (hasFormPrice && (!Number.isFinite(formPrice) || formPrice < 0)) {
      return res.status(400).json({ error: 'Please select a valid booking price.' });
    }
    if (accommodationSelection !== undefined && !['entire', 'rooms'].includes(accommodationSelection)) {
      return res.status(400).json({ error: 'Choose the whole property or select rooms to book.' });
    }

    // Fetch item from DB to calculate server-authoritative price fallback
    let item;
    if (listingId) item = await Listing.findById(listingId);
    else if (helperId) item = await Helper.findById(helperId);
    else if (serviceId) item = await Service.findById(serviceId);
    else if (eventId) item = await Event.findById(eventId);

    if (!item) {
      console.warn('[createBooking] validation failed: item not found', { mainId });
      return res.status(404).json({ error: 'Listing or item not found' });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      console.warn('[createBooking] validation failed: invalid date range', { startDate, endDate });
      return res.status(400).json({ error: 'Invalid date range' });
    }
    const isDateOnlyInput = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim());
    const startOfTodayUtc = new Date();
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);
    const earliestAllowedStart = isDateOnlyInput(startDate) ? startOfTodayUtc.getTime() : Date.now();
    if (start.getTime() < earliestAllowedStart) {
      return res.status(400).json({ error: 'Bookings must start today or in the future. Please choose a new date or time.' });
    }
    if (listingId && isMonthlyRentalListing(item)) {
      const parsedMoveIn = moveInDate ? new Date(moveInDate) : null;
      const moveInFloor = isDateOnlyInput(moveInDate) ? startOfTodayUtc.getTime() : Date.now();
      const validMoveInDate = Boolean(parsedMoveIn && Number.isFinite(parsedMoveIn.getTime()) && parsedMoveIn.getTime() >= moveInFloor);
      const validLeaseDuration = ['6 Months', '12 Months', '24 Months', 'Month-to-month'].includes(String(leaseDuration || ''));
      if (!validMoveInDate || !validLeaseDuration) {
        return res.status(400).json({ error: 'Choose a valid move-in date (today or later) and lease duration.' });
      }
    }
    if (helperId && item.operatingHours) {
      const weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][start.getDay()];
      const schedule = item.operatingHours[weekday];
      if (schedule?.closed) return res.status(409).json({ error: 'This provider is closed on the selected date. Choose another day.' });
      const parseMinutes = (value) => {
        const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
        return match ? Number(match[1]) * 60 + Number(match[2]) : null;
      };
      const opensAt = parseMinutes(schedule?.open);
      const closesAt = parseMinutes(schedule?.close);
      if (opensAt !== null && closesAt !== null) {
        const startsAt = start.getHours() * 60 + start.getMinutes();
        const endForSchedule = end.getTime() > start.getTime() ? end : new Date(start.getTime() + 60 * 60 * 1000);
        const endsAt = endForSchedule.getHours() * 60 + endForSchedule.getMinutes();
        if (startsAt < opensAt || endsAt > closesAt) {
          return res.status(409).json({ error: `Choose a time within the provider's hours (${schedule.open}–${schedule.close}).` });
        }
      }
    }
    const ownerId = (item.userRef?._id || item.userRef || item.creator?._id || item.creator)?.toString?.();
    if (ownerId && ownerId === authenticatedUserId) {
      return res.status(403).json({ error: 'You cannot book your own listing or service.' });
    }
    const timeDifference = Math.max(0, end.getTime() - start.getTime());
    const numberOfUnits = Math.max(1, Math.ceil(timeDifference / (1000 * 3600 * 24)));
    const ratePeriod = listingId ? getPropertyRatePeriod(item) : item.pricePeriod || 'day';
    const listedBasePrice = Number(item.regularPrice) || 0;
    const basePrice = item.offer && Number(item.discountPrice) > 0 && Number(item.discountPrice) < listedBasePrice
      ? Number(item.discountPrice)
      : listedBasePrice;
    const selectedRoom = listingId && Array.isArray(item.roomTypes) ? item.roomTypes.find((room) => room.name === subtype) : null;
    const selectedService = Array.isArray(item.serviceList) ? item.serviceList.find((service) => service.name === subtype) : null;
    const selectedPrice = Number(selectedRoom?.price ?? selectedService?.price);
    const unitPrice = Number.isFinite(selectedPrice) && selectedPrice >= 0 ? selectedPrice : basePrice;
    const directStayBooking = Boolean(listingId && isStayListing(item));
    const perPersonNightly = Boolean(listingId && item.pricingBasis === 'per_person' && ratePeriod === 'night' && ['village', 'rural', 'farm'].includes(item.propertySetting));
    const stayPrice = perPersonNightly ? {
      basis: 'per_person', unitRate: unitPrice, nights: numberOfUnits,
      guests: parsedGuestCount || 1, rooms: parsedRoomCount,
      total: unitPrice * numberOfUnits * (parsedGuestCount || 1),
    } : null;
    let resolvedTotalPrice = unitPrice;
    if (eventId) {
      resolvedTotalPrice = basePrice * (parsedGuestCount || 1);
    } else if (listingId && ['day', 'night'].includes(ratePeriod)) {
      const roomMultiplier = accommodationSelection === 'entire' ? 1 : parsedRoomCount;
      resolvedTotalPrice = perPersonNightly ? stayPrice.total : unitPrice * numberOfUnits * roomMultiplier
        + (breakfast === true ? 150 * numberOfUnits * (parsedGuestCount || 1) : 0)
        + (parsedGuestCount > 2 ? (parsedGuestCount - 2) * 200 * numberOfUnits : 0);
    } else if (listingId && ratePeriod === 'hour') {
      resolvedTotalPrice = unitPrice * Math.max(1, timeDifference / (1000 * 60 * 60));
    } else if (listingId && ratePeriod === 'week') {
      resolvedTotalPrice = unitPrice * Math.max(1, Math.ceil(timeDifference / (7 * 24 * 60 * 60 * 1000)));
    } else if (listingId && ratePeriod === 'month') {
      const rentalMonths = Math.max(1,
        (end.getFullYear() - start.getFullYear()) * 12
        + end.getMonth() - start.getMonth()
        + (end.getDate() > start.getDate() ? 1 : 0)
      );
      resolvedTotalPrice = unitPrice * rentalMonths;
    }

    // Resolve helper/service options from the saved listing. Client totals are
    // display hints only; accepting them as the amount would let a modified
    // request set any price.
    if (helperId || serviceId) {
      if (!Array.isArray(selectedServices) || selectedServices.length > 20) {
        return res.status(400).json({ error: 'Choose valid services from this provider.' });
      }
      const savedOptions = Array.isArray(item.serviceList) ? item.serviceList : [];
      const selectedNames = [...new Set(selectedServices.map((name) => String(name || '').trim()).filter(Boolean))];
      const matchedOptions = selectedNames.map((name) => savedOptions.find((option) => option.name === name));
      if (matchedOptions.some((option) => !option || !Number.isFinite(Number(option.price)) || Number(option.price) < 0)) {
        return res.status(400).json({ error: 'A selected service is no longer available. Refresh the page and review the price.' });
      }
      const optionTotal = matchedOptions.reduce((sum, option) => sum + Number(option.price), 0);
      const isChef = helperId && ['chef', 'cooking'].includes(String(item.type || '').toLowerCase());
      const selectedBase = matchedOptions.length ? optionTotal : basePrice;
      const selectedServiceTotal = isChef ? selectedBase * (parsedGuestCount || 1) : selectedBase;
      const travelFee = helperId && locationOption === 'comeToYou' ? Math.max(0, Number(item.travelFee) || 0) : 0;
      const isCarWashService = serviceId && String(item.type || '').toLowerCase() === 'carwash';
      const serviceFee = isCarWashService ? 0 : Math.round(selectedServiceTotal * 0.1);
      resolvedTotalPrice = selectedServiceTotal + travelFee + serviceFee;
      if (hasFormPrice && Math.abs(formPrice - resolvedTotalPrice) > 0.01) {
        return res.status(409).json({ error: 'The price changed. Review the updated total before requesting this booking.', totalPrice: resolvedTotalPrice });
      }
    }

    if (perPersonNightly && (!hasFormPrice || Math.abs(formPrice - resolvedTotalPrice) > 0.01)) {
      return res.status(409).json({ error: 'The nightly price changed. Refresh the listing and review the total before sending your request.', totalPrice: resolvedTotalPrice });
    }
    if (!Number.isFinite(resolvedTotalPrice) || resolvedTotalPrice < 0) {
      return res.status(400).json({ error: 'Could not calculate a valid booking price for this listing.' });
    }

    // Overlap check to prevent double-booking
    // For single-time appointments (like helpers/services where start == end), treat slot window as 1 hour
    const slotStart = new Date(startDate);
    const slotEnd = end.getTime() <= start.getTime()
      ? new Date(start.getTime() + 60 * 60 * 1000)
      : new Date(endDate);

    const bookingId = new mongoose.Types.ObjectId();
    activeBookingId = bookingId;

    const overlapQuery = {
      status: { $in: ['pending', 'confirmed', 'approved', 'ongoing', 'assigned', 'enroute'] },
      $and: [
        { startDate: { $lt: slotEnd } },
        { 
          $or: [
            { endDate: { $gt: slotStart } },
            { $and: [{ endDate: { $gte: slotStart } }, { startDate: { $lte: slotStart } }] }
          ]
        }
      ]
    };
    if (listingId) overlapQuery.listing = listingId;
    else if (helperId) overlapQuery.helper = helperId;
    else if (serviceId) overlapQuery.service = serviceId;
    else if (eventId) overlapQuery.event = eventId;

    if (listingId) {
      const roomTypes = Array.isArray(item.roomTypes) ? item.roomTypes : [];
      const selectedRoomType = subtype && roomTypes.find(room => room.name === subtype);
      const kindLower = String(item.kind || '').toLowerCase();
      const typeLower = String(item.type || '').toLowerCase();
      const isResidence = !kindLower || ['house', 'apartment', 'townhouse', 'villa', 'cottage', 'penthouse', 'home'].some(
        (k) => kindLower.includes(k) || typeLower.includes(k)
      );
      const isEntireProperty = accommodationSelection === 'entire' && isResidence;
      const inventory = Math.max(1, Number(selectedRoomType?.count || (isResidence ? (item.bedrooms || item.numberOfRooms || item.totalUnits) : (item.numberOfRooms || item.numberOfApartments || item.totalUnits || item.bedrooms)) || 1));
      const requestedRoomCount = isEntireProperty ? inventory : parsedRoomCount;
      bookingRoomCount = requestedRoomCount;
      if (requestedRoomCount > inventory) {
        return res.status(400).json({ error: `Only ${inventory} ${selectedRoomType ? 'of this room type' : 'room(s)'} are available.` });
      }
      const overlappingBookings = await Booking.find({ ...overlapQuery, ...(selectedRoomType ? { subtype } : {}) })
        .select('startDate endDate numberOfRooms accommodationSelection');
      const occupancyPoints = [slotStart.getTime(), ...overlappingBookings.map(b => new Date(b.startDate).getTime())]
        .filter(time => time >= slotStart.getTime() && time < slotEnd.getTime());
      const maxOccupied = occupancyPoints.reduce((max, time) => {
        const occupied = overlappingBookings.reduce((sum, b) => {
          const starts = new Date(b.startDate).getTime();
          const ends = new Date(b.endDate).getTime();
          const bookedCount = b.accommodationSelection === 'entire' ? inventory : Math.max(1, Number(b.numberOfRooms) || 1);
          return sum + (starts <= time && ends > time ? bookedCount : 0);
        }, 0);
        return Math.max(max, occupied);
      }, 0);
      if (maxOccupied + requestedRoomCount > inventory) {
        return res.status(400).json({ error: `Only ${Math.max(0, inventory - maxOccupied)} room(s) remain available for some of those dates.` });
      }
    } else if (!eventId) {
      const existingBooking = await Booking.findOne(overlapQuery);
      if (existingBooking) {
        console.warn('[createBooking] validation failed: time slot already reserved', { overlapQuery, existingBookingId: existingBooking._id });
        return res.status(409).json({ error: 'This time slot or date is already reserved. Please select another time.' });
      }
    }

    if (helperId || serviceId) {
      if (slotEnd.getTime() - slotStart.getTime() > 24 * 60 * 60 * 1000) {
        return res.status(400).json({ error: 'Service bookings cannot exceed 24 hours.' });
      }
      const resourceType = helperId ? 'helper' : 'service';
      const resourceId = helperId || serviceId;
      const firstMinute = Math.floor(slotStart.getTime() / 60000) * 60000;
      const lastMinute = Math.ceil(slotEnd.getTime() / 60000) * 60000;
      const locks = [];
      for (let minute = firstMinute; minute < lastMinute; minute += 60000) {
        locks.push({ resourceType, resourceId, minute: new Date(minute), bookingId, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
      }
      try {
        await BookingSlotLock.insertMany(locks, { ordered: true });
        // Recheck after acquiring the unique minute locks. This covers a
        // booking that committed between the first overlap query and lock.
        const racedBooking = await Booking.findOne(overlapQuery).select('_id');
        if (racedBooking) {
          await BookingSlotLock.deleteMany({ bookingId });
          activeBookingId = null;
          return res.status(409).json({ error: 'This time slot or date is already reserved. Please select another time.' });
        }
      } catch (lockError) {
        await BookingSlotLock.deleteMany({ bookingId }).catch(() => {});
        if (lockError?.code === 11000 || lockError?.writeErrors?.some((entry) => entry.code === 11000)) {
          return res.status(409).json({ error: 'This time slot was just reserved. Please select another time.' });
        }
        throw lockError;
      }
    }

    if (eventId) {
      const ticketCount = parsedGuestCount || 1;
      if (Number(item.capacity) > 0) {
        const reservedEvent = await Event.findOneAndUpdate(
          {
            _id: eventId,
            $expr: { $lte: [{ $add: [{ $ifNull: ['$ticketsBooked', 0] }, ticketCount] }, '$capacity'] }
          },
          { $inc: { ticketsBooked: ticketCount } },
          { new: true }
        );
        if (!reservedEvent) return res.status(409).json({ error: 'This event has reached capacity. Please choose another event.' });
        eventTicketsReserved = ticketCount;
      } else {
        await Event.findByIdAndUpdate(eventId, { $inc: { ticketsBooked: ticketCount } });
        eventTicketsReserved = ticketCount;
      }
    }

    // Create booking with user-selected price
    const newBooking = new Booking({
      _id: bookingId,
      user: authenticatedUserId,
      listing: listingId || undefined,
      helper: helperId || undefined,
      service: serviceId || undefined,
      event: eventId || undefined,
      startDate: slotStart,
      endDate: slotEnd,
      totalPrice: resolvedTotalPrice,
      ...(stayPrice ? { stayPrice } : {}),
      moveInDate: moveInDate ? new Date(moveInDate) : undefined,
      leaseDuration: typeof leaseDuration === 'string' ? leaseDuration.trim().slice(0, 50) : undefined,
      ...(directStayBooking ? {
        staySchedule: getStaySchedule(slotStart, slotEnd, item),
        paymentMethod: 'Pay directly to host after arrival and inspection',
        paymentStatus: 'Not paid in LoopOut',
        paymentConfirmedBy: 'Guest pays the full amount directly after arrival and inspection',
      } : {}),
      ...(helperId && ['beauty', 'barber', 'barbar', 'chef', 'cooking'].includes(String(item.type).toLowerCase()) ? {
        paymentMethod: String(item.type).toLowerCase() === 'beauty' ? 'Arrange directly with beauty provider' : ['chef', 'cooking'].includes(String(item.type).toLowerCase()) ? 'Arrange directly with chef' : 'Arrange directly with barber',
        paymentStatus: 'Not paid in LoopOut',
        paymentConfirmedBy: 'Provider confirms receipt directly',
      } : {}),
      phone,
      message,
      subtype,
      selectedServices: (helperId || serviceId) ? selectedServices.map((name) => String(name).trim()).filter(Boolean) : [],
      numberOfGuests: parsedGuestCount,
      breakfast: breakfast === true,
      numberOfRooms: listingId ? bookingRoomCount : undefined,
      accommodationSelection: listingId ? accommodationSelection : undefined,
      functionType,
      selectedPerformer,
      performerExperience,
      performerImage,
      serviceDuration,
      selectedHaircut,
      beardGrooming,
      specialRequirements,
      foodProvided: ['yes', 'no'].includes(foodProvided) ? foodProvided : undefined,
      electricityProvided: ['yes', 'no'].includes(electricityProvided) ? electricityProvided : undefined,
      vehicleType: typeof vehicleType === 'string' ? vehicleType.trim() : undefined,
      vehicleMake: typeof vehicleMake === 'string' ? vehicleMake.trim() : undefined,
      vehicleModel: typeof vehicleModel === 'string' ? vehicleModel.trim() : undefined,
      requestLocation: typeof requestLocation === 'string' ? requestLocation.trim().slice(0, 500) : undefined,
      locationOption: ['comeToYou', 'goToThem'].includes(locationOption) ? locationOption : undefined,
      status: 'pending'
    });

    await newBooking.save();
    activeBookingId = null;
    if (helperId || serviceId) {
      await BookingSlotLock.updateMany(
        { bookingId },
        { $set: { expiresAt: new Date(slotEnd.getTime() + 60 * 1000) } }
      ).catch((lockError) => console.error('[createBooking] Could not extend slot lock expiry:', lockError.message));
    }
    eventBookingSaved = true;

    // Increment bookingsCount
    if (listingId) await Listing.findByIdAndUpdate(listingId, { $inc: { bookingsCount: 1 } });
    if (helperId) await Helper.findByIdAndUpdate(helperId, { $inc: { bookingsCount: 1 } });
    if (serviceId) await Service.findByIdAndUpdate(serviceId, { $inc: { bookingsCount: 1 } });
    if (eventId) await Event.findByIdAndUpdate(eventId, { $inc: { bookingsCount: 1 } });

    // Notify host & guest with the selected booking price
    const itemName = item ? (item.name || item.title || 'Service') : 'Service';
    const itemType = listingId ? 'listing' : helperId ? 'helper' : serviceId ? 'service' : 'event';
    const itemId = listingId || helperId || serviceId || eventId;
    const hostUserId = item ? (item.userRef?._id || item.userRef || item.creator?._id || item.creator) : null;
    const bookingDatesText = directStayBooking
      ? (isMonthlyRentalListing(item)
        ? `Move-in ${newBooking.moveInDate ? newBooking.moveInDate.toLocaleDateString('en-ZA') : start.toLocaleDateString('en-ZA')} · ${newBooking.leaseDuration || 'lease term to be agreed'}`
        : `Stay ${start.toLocaleDateString('en-ZA')} to ${end.toLocaleDateString('en-ZA')} · ${numberOfUnits} night${numberOfUnits === 1 ? '' : 's'}`)
      : '';
    const bookingAddress = newBooking.requestLocation;
    const bookingLocationOption = newBooking.locationOption;
    const bookingMapLink = bookingAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(bookingAddress)}` : undefined;

    try {
      if (hostUserId && await shouldSendBookingPush(hostUserId)) {
        await new Notification({
          userId: hostUserId,
          type: 'booking',
          title: directStayBooking ? (isMonthlyRentalListing(item) ? 'New Rental Inquiry' : 'New Stay Request') : 'New Booking Request',
          message: directStayBooking
            ? `New request for "${itemName}": ${bookingDatesText}. Requested amount: ZAR ${resolvedTotalPrice.toLocaleString()}. Review and accept or decline in LoopOut. The guest pays the full amount directly after arrival and inspecting the accommodation.`
            : `You have a new booking request for "${itemName}" - ZAR ${resolvedTotalPrice.toLocaleString()}`,
          data: {
            bookingId: newBooking._id,
            itemType,
            itemId,
            price: resolvedTotalPrice,
            totalPrice: resolvedTotalPrice,
            startDate: newBooking.startDate,
            endDate: newBooking.endDate,
            numberOfRooms: newBooking.numberOfRooms,
            numberOfGuests: newBooking.numberOfGuests,
            leaseDuration: newBooking.leaseDuration,
            paymentMethod: newBooking.paymentMethod,
            vehicleType: newBooking.vehicleType,
            vehicleMake: newBooking.vehicleMake,
            vehicleModel: newBooking.vehicleModel,
            requestLocation: bookingAddress,
            clientAddress: bookingAddress,
            locationOption: bookingLocationOption,
            mapLink: bookingMapLink
          }
        }).save();
      }
    } catch (notifErr) {
      console.error('Failed to create host notification:', notifErr);
    }

    try {
      if (authenticatedUserId && await shouldSendBookingPush(authenticatedUserId)) {
        await new Notification({
          userId: authenticatedUserId,
          type: 'booking',
          title: directStayBooking ? (isMonthlyRentalListing(item) ? 'Rental Inquiry Sent' : 'Stay Request Sent') : 'Booking Request Placed',
          message: directStayBooking
            ? (isMonthlyRentalListing(item)
              ? `Your rental inquiry for "${itemName}" was sent to the host. Wait for them to accept, then agree lease and payment terms directly.`
              : `Your stay request for "${itemName}" was sent to the host. It is not confirmed until the host accepts your dates. Pay the full amount directly after arrival and inspection; do not send a deposit before seeing the property.`)
            : `Your booking request for "${itemName}" has been submitted (ZAR ${resolvedTotalPrice.toLocaleString()}).`,
          data: {
            bookingId: newBooking._id,
            itemType,
            itemId,
            price: resolvedTotalPrice,
            totalPrice: resolvedTotalPrice,
            vehicleType: newBooking.vehicleType,
            vehicleMake: newBooking.vehicleMake,
            vehicleModel: newBooking.vehicleModel,
            requestLocation: bookingAddress,
            clientAddress: bookingAddress,
            locationOption: bookingLocationOption,
            mapLink: bookingMapLink
          }
        }).save();
      }
    } catch (notifErr) {
      console.error('Failed to create guest notification:', notifErr);
    }

    res.status(201).json({
      message: 'Booking request created. Host has been notified.',
      booking: newBooking,
      serverTotalPrice: resolvedTotalPrice
    });

  } catch (error) {
    if (activeBookingId) await BookingSlotLock.deleteMany({ bookingId: activeBookingId }).catch(() => {});
    if (eventTicketsReserved > 0 && !eventBookingSaved) {
      await Event.updateOne({ _id: req.body.eventId }, { $inc: { ticketsBooked: -eventTicketsReserved } }).catch(() => {});
    }
    console.error('[createBooking] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// Get booked dates (public - used by calendar availability display)
export const getBookedDates = async (req, res) => {
  try {
    const { listingId } = req.params;
    if (!listingId || !mongoose.Types.ObjectId.isValid(listingId)) {
      return res.json([]);
    }

    const bookings = await Booking.find({
      $or: [
        { listing: listingId },
        { helper: listingId },
        { service: listingId },
        { event: listingId }
      ],
      status: { $in: ['pending', 'confirmed', 'approved', 'ongoing', 'assigned', 'enroute'] }
    }).select('startDate endDate status');

    const bookedDates = bookings.map(b => ({
      start: b.startDate,
      end: b.endDate,
      status: b.status
    }));
    res.json(bookedDates);
  } catch (error) {
    console.error('[getBookedDates] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// Get bookings for a host (requires authentication; only own bookings accessible)
export const getHostBookings = async (req, res) => {
  try {
    const { hostId } = req.params;

    if (!hostId || hostId === 'undefined' || hostId === 'null') {
      return res.status(400).json({ error: 'Valid Host ID is required' });
    }

    if (req.user.id !== hostId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!mongoose.Types.ObjectId.isValid(hostId)) {
      return res.status(400).json({ error: 'Valid Host ID is required' });
    }

    const listings = await Listing.find({ userRef: hostId });
    const helpers = await Helper.find({ userRef: hostId });
    const services = await Service.find({ $or: [{ userRef: hostId }, { creator: hostId }] });
    const events = await Event.find({ userRef: hostId });

    const listingIds = listings.map(l => l._id);
    const helperIds = helpers.map(h => h._id);
    const serviceIds = services.map(s => s._id);
    const eventIds = events.map(e => e._id);

    const bookings = await Booking.find({
      $or: [
        { listing: { $in: listingIds } },
        { helper: { $in: helperIds } },
        { service: { $in: serviceIds } },
        { event: { $in: eventIds } }
      ]
    })
      // Return only fields the host dashboard renders. Populating a User
      // without a projection would expose private profile fields to the API.
      .populate({ path: 'listing', select: 'name title kind type listingType pricePeriod checkInTime checkOutTime bedrooms imageUrls address regularPrice userRef totalUnits numberOfRooms numberOfApartments roomTypes', populate: { path: 'userRef', select: 'username avatar location' } })
      .populate({ path: 'helper', select: 'name title imageUrls address regularPrice userRef', populate: { path: 'userRef', select: 'username avatar location' } })
      .populate({ path: 'service', select: 'name title imageUrls address regularPrice price userRef creator', populate: [{ path: 'userRef', select: 'username avatar location' }, { path: 'creator', select: 'username avatar location' }] })
      .populate({ path: 'event', select: 'name title imageUrls address regularPrice userRef', populate: { path: 'userRef', select: 'username avatar location' } })
      .populate('user', 'username avatar location')
      .sort({ createdAt: -1 });

    return res.json(bookings);
  } catch (error) {
    console.error('[HOST BOOKINGS] Error:', error.message);
    return res.status(500).json({ error: 'Server error', message: error.message });
  }
};

// Get bookings for a user (requires authentication; only own bookings accessible)
export const getUserBookings = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId || userId === 'undefined' || userId === 'null') {
      return res.status(400).json({ error: 'Valid User ID is required' });
    }

    if (req.user.id !== userId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ error: 'Valid User ID is required' });
    }

    let bookings;
    try {
      bookings = await Booking.find({ user: userId })
        .populate({ path: 'listing', select: 'name title kind type listingType pricePeriod checkInTime checkOutTime bedrooms imageUrls address businessAddress location regularPrice userRef contact phone', populate: { path: 'userRef', select: 'username avatar phone' } })
        .populate({ path: 'helper', select: 'name title type imageUrls address businessAddress location regularPrice userRef contact phone', populate: { path: 'userRef', select: 'username avatar phone' } })
        .populate({ path: 'service', select: 'name title type imageUrls address businessAddress location price userRef creator contact phone', populate: [{ path: 'userRef', select: 'username avatar phone' }, { path: 'creator', select: 'username avatar phone' }] })
        .populate({ path: 'event', select: 'name title imageUrls address businessAddress location price userRef contact phone', populate: { path: 'userRef', select: 'username avatar phone' } })
        .populate('user', 'username avatar email phone')
        .sort({ createdAt: -1 })
        .lean();
    } catch (populateErr) {
      console.error('[BOOKINGS] Populate error, falling back to plain query:', populateErr.message);
      bookings = await Booking.find({ user: userId }).sort({ createdAt: -1 }).lean();
    }

    const bookingIds = bookings.map((booking) => booking._id).filter(Boolean);
    const [listingReviews, helperReviews, serviceReviews, eventReviews] = await Promise.all([
      Comment.find({ bookingId: { $in: bookingIds } }).select('bookingId').lean(),
      HelperComment.find({ bookingId: { $in: bookingIds } }).select('bookingId').lean(),
      ServiceComment.find({ bookingId: { $in: bookingIds } }).select('bookingId').lean(),
      EventComment.find({ bookingId: { $in: bookingIds } }).select('bookingId').lean(),
    ]);
    const reviewedBookingIds = new Set([...listingReviews, ...helperReviews, ...serviceReviews, ...eventReviews].map((review) => String(review.bookingId)));

    return res.json(bookings.map((booking) => ({ ...booking,
      ...(booking.listing ? getStayGuideVisibility(booking, booking.listing) : {}),
      isReviewed: reviewedBookingIds.has(String(booking._id)) })));
  } catch (error) {
    console.error('[BOOKINGS] getUserBookings error:', error.message);
    return res.status(500).json({ error: 'Server error', details: error.message });
  }
};

// Get single booking by ID (requires authentication; only host or booking owner may view)
export const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findById(id)
      .populate({ path: 'listing', populate: { path: 'userRef' } })
      .populate({ path: 'helper', populate: { path: 'userRef' } })
      .populate({ path: 'service', populate: [{ path: 'userRef' }, { path: 'creator' }] })
      .populate('user', 'username email avatar phone')
      .populate({ path: 'event', populate: { path: 'userRef' } });

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const item = booking.listing || booking.helper || booking.service || booking.event;
    const hostId = item?.userRef?._id?.toString() || item?.userRef?.toString() || item?.creator?._id?.toString() || item?.creator?.toString();
    const bookingUserId = booking.user?._id?.toString() || booking.user?.toString();
    const callerId = req.user.id;

    if (callerId !== hostId && callerId !== bookingUserId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const isReviewed = booking.listing
      ? Boolean(await Comment.exists({ bookingId: booking._id }))
      : booking.helper
        ? Boolean(await HelperComment.exists({ bookingId: booking._id }))
        : booking.service
          ? Boolean(await ServiceComment.exists({ bookingId: booking._id }))
          : booking.event
            ? Boolean(await EventComment.exists({ bookingId: booking._id }))
            : false;
    res.json({ ...booking.toObject(),
      ...(isStayListing(booking.listing) ? getStayGuideVisibility(booking, booking.listing, callerId === hostId || req.user.isAdmin) : {}),
      isReviewed });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const getServiceBookingProviderId = (booking) => {
  const resource = booking?.helper || booking?.service;
  return String(resource?.userRef?._id || resource?.userRef || resource?.creator?._id || resource?.creator || '');
};

export const setCustomerBookingReminders = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId) || typeof req.body.enabled !== 'boolean') {
      return res.status(400).json({ error: 'Choose a valid reminder setting.' });
    }
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.bookingId, user: req.user.id, status: { $in: ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing'] }, startDate: { $gt: new Date() } },
      { $set: { customerRemindersEnabled: req.body.enabled } }, { new: true }
    );
    if (!booking) return res.status(404).json({ error: 'Upcoming booking not found.' });
    return res.json({ customerRemindersEnabled: booking.customerRemindersEnabled });
  } catch (error) {
    return res.status(500).json({ error: 'Could not update booking reminders.' });
  }
};

export const sendServiceArrivalUpdate = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const minutes = Number(req.body.minutes);
    const message = String(req.body.message || '').trim();
    if (!mongoose.isValidObjectId(bookingId) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || message.length > 240) {
      return res.status(400).json({ error: 'Enter an arrival estimate from 1 to 1,440 minutes and a note of up to 240 characters.' });
    }
    const booking = await Booking.findById(bookingId).populate('helper', 'name userRef').populate('service', 'name title userRef creator');
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (!(booking.helper || booking.service) || getServiceBookingProviderId(booking) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Only the assigned provider can send an arrival update.' });
    }
    if (!['confirmed', 'approved', 'assigned', 'enroute'].includes(booking.status)) {
      return res.status(409).json({ error: 'Arrival updates are available for accepted bookings before arrival.' });
    }
    const sentAt = new Date();
    const arrivalUpdate = { estimatedArrivalAt: new Date(sentAt.getTime() + minutes * 60000), message, sentAt };
    booking.arrivalUpdate = arrivalUpdate;
    await booking.save();
    await Notification.create({
      userId: booking.user, type: 'booking', title: 'Provider running late',
      message: `Your provider estimates arrival in ${minutes} minute${minutes === 1 ? '' : 's'}.${message ? ` ${message}` : ''}`,
      data: { bookingId: booking._id, link: '/upcoming-bookings' },
    });
    return res.json({ arrivalUpdate });
  } catch (error) {
    console.error('[sendServiceArrivalUpdate]', error.message);
    return res.status(500).json({ error: 'Could not send the arrival update. Please try again.' });
  }
};

export const confirmServiceArrival = async (req, res) => {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ error: 'Invalid booking.' });
    const booking = await Booking.findById(bookingId)
      .populate({ path: 'helper', select: 'name userRef' })
      .populate({ path: 'service', select: 'name title userRef creator' });
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (String(booking.user) !== String(req.user.id)) return res.status(403).json({ error: 'Only the customer can confirm arrival.' });
    if (!(booking.helper || booking.service) || !['ongoing', 'work_completed'].includes(booking.status)) {
      return res.status(409).json({ error: 'Arrival can be confirmed after the provider starts the service.' });
    }
    const updated = await Booking.findOneAndUpdate(
      { _id: bookingId, user: req.user.id, status: { $in: ['ongoing', 'work_completed'] }, 'serviceMilestones.arrivalConfirmedAt': null },
      { $set: { 'serviceMilestones.arrivalConfirmedAt': new Date() } }, { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Arrival was already confirmed or the booking changed.' });
    const provider = getServiceBookingProviderId(booking);
    if (provider) await Notification.create({
      userId: provider, type: 'booking', title: 'Arrival confirmed',
      message: 'The customer confirmed arrival for your service booking.',
      data: { bookingId: booking._id, link: '/calendar' },
    }).catch((error) => console.error('[confirmServiceArrival] notification:', error.message));
    return res.json({ serviceMilestones: updated.serviceMilestones });
  } catch (error) {
    console.error('[confirmServiceArrival]', error.message);
    return res.status(500).json({ error: 'Could not confirm arrival.' });
  }
};

export const requestBookingCheckIn = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const prompt = String(req.body.prompt || '');
    if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ error: 'Invalid booking.' });
    if (!['still_on', 'how_far'].includes(prompt)) return res.status(400).json({ error: 'Choose a valid check-in message.' });
    const booking = await Booking.findById(bookingId).populate({ path: 'helper', select: 'name userRef' }).populate({ path: 'service', select: 'name title userRef creator' });
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (String(booking.user) !== String(req.user.id)) return res.status(403).json({ error: 'Only the customer can check in on this booking.' });
    if (!(booking.helper || booking.service) || !['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(booking.status)) {
      return res.status(409).json({ error: 'Check-ins are available after the service provider accepts the booking.' });
    }
    const startAt = new Date(booking.startDate).getTime();
    const endAt = new Date(booking.endDate || booking.startDate).getTime();
    const now = Date.now();
    if (!Number.isFinite(startAt) || startAt > now + 24 * 60 * 60 * 1000 || endAt < now - 6 * 60 * 60 * 1000) {
      return res.status(409).json({ error: 'Check-ins open in the 24 hours before the service and remain available for up to 6 hours after its scheduled end.' });
    }
    const latest = booking.checkIns?.[booking.checkIns.length - 1];
    if (latest && !latest.respondedAt && now - new Date(latest.requestedAt).getTime() < 2 * 60 * 1000) {
      return res.status(429).json({ error: 'Your check-in was sent recently. Give the provider a moment to respond, then you can follow up again.' });
    }
    const providerId = getServiceBookingProviderId(booking);
    if (!providerId) return res.status(409).json({ error: 'The service provider account could not be found for this booking.' });
    const itemName = booking.helper?.name || booking.service?.name || booking.service?.title || 'service booking';
    booking.checkIns.push({ requestedBy: req.user.id, prompt, requestedAt: new Date() });
    const checkIn = booking.checkIns[booking.checkIns.length - 1];
    await booking.save();
    const promptLabel = prompt === 'still_on' ? 'Are we still on for this service?' : 'How far are you from the service location?';
    await Notification.create({
      userId: providerId,
      type: 'booking',
      title: 'Customer check-in',
      message: `${req.user.username || 'Your customer'} asks: “${promptLabel}” for ${itemName}. Reply in Notifications or your booking details.`,
      data: { bookingId: booking._id, checkInId: checkIn._id, link: '/notifications' },
    });
    return res.json({ checkIns: booking.checkIns, checkIn });
  } catch (error) {
    console.error('[requestBookingCheckIn] error:', error.message);
    return res.status(500).json({ error: 'Could not send a check-in. Please try again.' });
  }
};

export const respondToBookingCheckIn = async (req, res) => {
  try {
    const { bookingId, checkInId } = req.params;
    const response = String(req.body.response || '');
    const responseNote = String(req.body.note || '').trim().slice(0, 240);
    if (!mongoose.isValidObjectId(bookingId) || !mongoose.isValidObjectId(checkInId)) return res.status(400).json({ error: 'Invalid booking check-in.' });
    if (!['still_on', 'on_the_way', 'running_late'].includes(response)) return res.status(400).json({ error: 'Choose a valid response.' });
    const booking = await Booking.findById(bookingId).populate({ path: 'helper', select: 'name userRef' }).populate({ path: 'service', select: 'name title userRef creator' });
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (getServiceBookingProviderId(booking) !== String(req.user.id)) return res.status(403).json({ error: 'Only the provider for this booking can reply.' });
    const checkIn = booking.checkIns.id(checkInId);
    if (!checkIn || checkIn.respondedAt || String(checkIn.requestedBy) !== String(booking.user)) return res.status(409).json({ error: 'This check-in has already been answered or is no longer available.' });
    if (!['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(booking.status)) return res.status(409).json({ error: 'This service booking is no longer active.' });
    checkIn.response = response;
    checkIn.responseNote = responseNote;
    checkIn.respondedAt = new Date();
    await booking.save();
    const responseLabels = { still_on: 'Yes, we are still on.', on_the_way: 'I am on the way.', running_late: 'I am running late.' };
    const itemName = booking.helper?.name || booking.service?.name || booking.service?.title || 'your service';
    await Notification.create({
      userId: booking.user,
      type: 'booking',
      title: 'Provider replied to your check-in',
      message: `${responseLabels[response]}${responseNote ? ` ${responseNote}` : ''} · ${itemName}`,
      data: { bookingId: booking._id, checkInId: checkIn._id, link: '/upcoming-bookings' },
    });
    return res.json({ checkIns: booking.checkIns, checkIn });
  } catch (error) {
    console.error('[respondToBookingCheckIn] error:', error.message);
    return res.status(500).json({ error: 'Could not send the provider reply. Please try again.' });
  }
};

const LIVE_LOCATION_BOOKING_STATUSES = ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'];
const LIVE_LOCATION_MAX_AGE_MS = 2 * 60 * 1000;

const getServiceBookingForLocation = async (bookingId) => Booking.findById(bookingId)
  .populate({ path: 'helper', select: 'userRef' })
  .populate({ path: 'service', select: 'userRef creator' })
  .populate({ path: 'user', select: '_id' });

const getLocationParticipantRole = (booking, userId) => {
  if (!booking || (!booking.helper && !booking.service)) return null;
  const serviceItem = booking.helper || booking.service;
  const providerId = serviceItem?.userRef?._id?.toString()
    || serviceItem?.userRef?.toString()
    || serviceItem?.creator?._id?.toString()
    || serviceItem?.creator?.toString();
  const customerId = booking.user?._id?.toString() || booking.user?.toString();
  if (String(userId) === providerId) return 'provider';
  if (String(userId) === customerId) return 'customer';
  return null;
};

// Live coordinates are available only to the customer and provider on an active service booking.
export const getProviderLocation = async (req, res) => {
  try {
    const booking = await getServiceBookingForLocation(req.params.bookingId);
    const role = getLocationParticipantRole(booking, req.user.id);
    if (!booking || !role) return res.status(404).json({ error: 'Booking not found' });

    if (!LIVE_LOCATION_BOOKING_STATUSES.includes(booking.status)) {
      await ProviderLiveLocation.deleteOne({ booking: booking._id });
      return res.json({ sharing: false, status: booking.status });
    }
    const location = await ProviderLiveLocation.findOne({ booking: booking._id }).lean();
    const isFresh = location?.expiresAt && new Date(location.expiresAt).getTime() > Date.now()
      && location.updatedAt && Date.now() - new Date(location.updatedAt).getTime() <= LIVE_LOCATION_MAX_AGE_MS;
    if (!location || !isFresh) {
      if (location) await ProviderLiveLocation.deleteOne({ _id: location._id });
      return res.json({ sharing: false, status: booking.status });
    }
    return res.json({
      sharing: true,
      status: booking.status,
      updatedAt: location.updatedAt,
      ...(role === 'customer' ? {
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
      } : {}),
    });
  } catch (error) {
    console.error('[getProviderLocation] error:', error.message);
    return res.status(500).json({ error: 'Unable to load live location' });
  }
};

// Only the provider on an accepted service booking can publish coordinates.
export const updateProviderLocation = async (req, res) => {
  try {
    const { latitude, longitude, accuracy } = req.body || {};
    const lat = Number(latitude);
    const lng = Number(longitude);
    const accuracyMeters = accuracy === undefined ? undefined : Number(accuracy);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
    }
    if (accuracyMeters !== undefined && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > 100000)) {
      return res.status(400).json({ error: 'Invalid location accuracy.' });
    }

    const booking = await getServiceBookingForLocation(req.params.bookingId);
    if (!booking) return res.status(404).json({ error: 'Service booking not found.' });
    if (getLocationParticipantRole(booking, req.user.id) !== 'provider') {
      return res.status(403).json({ error: 'Only the service provider can share this location.' });
    }
    if (!LIVE_LOCATION_BOOKING_STATUSES.includes(booking.status)) {
      return res.status(409).json({ error: 'Location sharing is available only for an accepted, active booking.' });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + LIVE_LOCATION_MAX_AGE_MS);
    await ProviderLiveLocation.findOneAndUpdate(
      { booking: booking._id },
      { $set: {
      provider: req.user.id,
      customer: booking.user?._id || booking.user,
      latitude: lat,
      longitude: lng,
      accuracy: accuracyMeters,
      updatedAt: now,
      expiresAt,
      }, $setOnInsert: { booking: booking._id, startedAt: now } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.json({ sharing: true, updatedAt: now });
  } catch (error) {
    console.error('[updateProviderLocation] error:', error.message);
    return res.status(500).json({ error: 'Unable to update live location' });
  }
};

// Providers can stop sharing at any time; clear coordinates immediately.
export const stopProviderLocation = async (req, res) => {
  try {
    const booking = await getServiceBookingForLocation(req.params.bookingId);
    if (!booking) return res.status(404).json({ error: 'Service booking not found.' });
    if (getLocationParticipantRole(booking, req.user.id) !== 'provider') {
      return res.status(403).json({ error: 'Only the service provider can stop this location share.' });
    }
    await ProviderLiveLocation.deleteOne({ booking: booking._id });
    return res.json({ sharing: false });
  } catch (error) {
    console.error('[stopProviderLocation] error:', error.message);
    return res.status(500).json({ error: 'Unable to stop live location sharing' });
  }
};

// Update booking status (requires authentication; only host or booking owner may update)
export const updateBookingStatus = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { status } = req.body;
    const cancellationReason = typeof req.body.cancellationReason === 'string'
      ? req.body.cancellationReason.trim().slice(0, 500)
      : '';

    const booking = await Booking.findById(bookingId)
      .populate({ path: 'listing', populate: { path: 'userRef' } })
      .populate({ path: 'helper', populate: { path: 'userRef' } })
      .populate({ path: 'service', populate: [{ path: 'userRef' }, { path: 'creator' }] })
      .populate({ path: 'event', populate: { path: 'userRef' } })
      .populate('user');

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const item = booking.listing || booking.helper || booking.service || booking.event;
    const hostId = item?.userRef?._id?.toString() || item?.userRef?.toString() || item?.creator?._id?.toString() || item?.creator?.toString();
    const bookingUserId = booking.user?._id?.toString() || booking.user?.toString();
    const callerId = req.user.id;

    if (callerId !== hostId && callerId !== bookingUserId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const isGuest = callerId === bookingUserId;
    const isStayBooking = isStayListing(booking.listing);
    const isMonthlyRental = isMonthlyRentalListing(booking.listing);
    const allowedByGuest = ['cancelled', 'completed'];
    const allowedByHost = ['confirmed', 'approved', 'declined', 'cancelled', 'assigned', 'enroute', 'ongoing', 'work_completed', ...(isStayBooking ? ['completed'] : [])];
    if (!req.user.isAdmin) {
      const allowedStatuses = isGuest ? allowedByGuest : allowedByHost;
      if (!allowedStatuses.includes(status)) {
        return res.status(403).json({ error: 'You are not allowed to set that booking status.' });
      }
    }

    const previousStatus = booking.status;
    if (isStayBooking && status === 'work_completed') {
      return res.status(409).json({ error: 'Use the stay check-in and checkout process to complete this booking.' });
    }
    if (status === 'cancelled' && !cancellationReason) {
      return res.status(400).json({ error: 'Please provide a reason for cancelling this booking.' });
    }
    if (status === 'work_completed' && (isGuest || !['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(previousStatus))) {
      return res.status(409).json({ error: 'Only the provider can mark an active booking as work completed.' });
    }
    if (status === 'work_completed' && (booking.helper || booking.service) && previousStatus !== 'ongoing') {
      return res.status(409).json({ error: 'Mark arrival and start the service before finishing it.' });
    }
    if (status === 'completed' && isStayBooking) {
      if (callerId !== hostId) return res.status(403).json({ error: 'Only the host can check the guest out.' });
      if (!booking.stayMilestones?.hostCheckedInAt) {
        return res.status(409).json({ error: 'The host must check the guest in before checking them out.' });
      }
      const checkout = booking.staySchedule?.checkOutAt || getStaySchedule(booking.startDate, booking.endDate, booking.listing).checkOutAt;
      if (!['confirmed', 'approved'].includes(previousStatus) || !checkout || new Date(checkout).getTime() > Date.now()) {
        return res.status(409).json({ error: 'Checkout is available after the agreed checkout time.' });
      }
    } else if (status === 'completed' && (!isGuest || previousStatus !== 'work_completed')) {
      return res.status(409).json({ error: 'The client can confirm completion only after the provider marks the work complete.' });
    }
    if (['confirmed', 'approved'].includes(status) && !isGuest && previousStatus !== 'pending') {
      return res.status(409).json({ error: 'Only pending bookings can be confirmed.' });
    }
    if (['assigned', 'enroute', 'ongoing'].includes(status) && (isGuest || !['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(previousStatus))) {
      return res.status(409).json({ error: 'This booking cannot move to that service status.' });
    }
    // Guests may cancel only up to 48 hours before the scheduled start.
    // Providers can still cancel when they are unable to fulfil a booking.
    if (status === 'cancelled' && callerId === bookingUserId && !req.user.isAdmin) {
      if (isMonthlyRental && previousStatus !== 'pending') {
        return res.status(409).json({ error: 'The host has accepted this rental inquiry. Follow the lease and cancellation terms agreed directly with the host.' });
      }
      if (previousStatus === 'pending' && (isMonthlyRental || new Date(booking.startDate) > new Date())) {
        // An unaccepted request can be withdrawn before its scheduled start.
      } else {
        const startsAt = new Date(booking.startDate);
        const cancellationDeadline = startsAt.getTime() - (48 * 60 * 60 * 1000);
        if (!Number.isFinite(startsAt.getTime()) || Date.now() > cancellationDeadline) {
          return res.status(409).json({ error: 'This booking can only be cancelled at least 48 hours before its scheduled start.' });
        }
        if (['cancelled', 'declined', 'completed', 'ongoing', 'work_completed'].includes(previousStatus)) {
          return res.status(409).json({ error: 'This booking can no longer be cancelled.' });
        }
      }
    }
    booking.status = status;
    if (status === 'completed' && isStayBooking) booking.set('stayMilestones.hostCheckedOutAt', new Date());
    if ((booking.helper || booking.service) && previousStatus !== status) {
      const milestone = {
        confirmed: 'acceptedAt', approved: 'acceptedAt', enroute: 'enrouteAt',
        ongoing: 'arrivedAt', work_completed: 'workFinishedAt', completed: 'completionConfirmedAt',
      }[status];
      if (milestone && !booking.serviceMilestones?.[milestone]) booking.set(`serviceMilestones.${milestone}`, new Date());
    }
    if (status === 'cancelled') {
      booking.cancellationReason = cancellationReason;
      booking.cancelledAt = new Date();
      booking.cancelledBy = req.user.isAdmin ? 'admin' : isGuest ? 'client' : 'provider';
    }
    await booking.save();
    if (['completed', 'cancelled', 'declined', 'work_completed'].includes(status)) {
      await ProviderLiveLocation.deleteOne({ booking: booking._id });
      await BookingSlotLock.deleteMany({ bookingId: booking._id }).catch((lockError) => console.error('[updateBookingStatus] Could not release slot locks:', lockError.message));
    }

    // If client closes and completes work, automatically release any held escrow to the provider
    if (status === 'completed' && isGuest && previousStatus === 'work_completed') {
      try {
        await Escrow.updateMany(
          { bookingId: booking._id, status: 'held' },
          { status: 'released', releasedAt: new Date() }
        );
      } catch (escrowErr) {
        console.error('[updateBookingStatus] Failed to release escrow:', escrowErr);
      }
    }
    if (booking.event && ['cancelled', 'declined'].includes(status) && !['cancelled', 'declined', 'completed'].includes(previousStatus)) {
      await Event.updateOne({ _id: booking.event }, { $inc: { ticketsBooked: -Math.max(1, Number(booking.numberOfGuests) || 1) } });
    }

    const itemName = item?.name || item?.title || 'Service';

    const itemType = booking.listing ? 'listing' : booking.helper ? 'helper' : booking.service ? 'service' : 'event';
    const itemId = booking.listing?._id || booking.listing || booking.helper?._id || booking.helper || booking.service?._id || booking.service || booking.event?._id || booking.event;

    // Notify relevant party of status change
    if (status !== previousStatus) {
      try {
        let recipientId;
        let title = 'Booking Update';
        const statusLabels = {
          pending: 'waiting for provider response', confirmed: 'confirmed', approved: 'confirmed',
          declined: 'declined', cancelled: 'cancelled', assigned: 'a provider has been assigned',
          enroute: 'the provider is on the way', ongoing: 'in progress', work_completed: 'finished by the provider', completed: 'completed'
        };
        let messageText = `Your booking for "${itemName}" is now ${statusLabels[status] || 'updated'}.`;

        if (status === 'cancelled') {
          title = 'Booking Cancelled';
          if (isGuest) {
            recipientId = hostId;
            messageText = `Client ${booking.user?.username || 'User'} cancelled their booking for "${itemName}". Reason: ${cancellationReason}`;
          } else {
            recipientId = bookingUserId;
            messageText = `Your booking for "${itemName}" was cancelled by the provider. Reason: ${cancellationReason}`;
          }
        } else if (status === 'confirmed' || status === 'approved') {
          title = isStayBooking ? (isMonthlyRental ? 'Rental Inquiry Accepted' : 'Stay Confirmed') : '📅 Booking Confirmed';
          recipientId = bookingUserId;
          messageText = isMonthlyRental
            ? `The host accepted your rental inquiry for "${itemName}". Agree on the lease, deposit, payment schedule, and move-in details directly with the host. LoopOut does not collect rent.`
            : isStayBooking
              ? `Your stay dates for "${itemName}" are confirmed. Pay the full amount directly to the host after you arrive and inspect the accommodation. Do not send a deposit before seeing the property; LoopOut does not collect accommodation payments.`
              : `Your appointment for "${itemName}" has been confirmed! View your schedule on the Calendar.`;

          // Also notify the service provider / host so both parties receive the calendar confirmation
          if (hostId && hostId.toString() !== bookingUserId?.toString() && await shouldSendBookingPush(hostId)) {
            try {
              await new Notification({
                userId: hostId,
                type: 'booking',
                title: '📅 Appointment Confirmed',
                message: `Appointment for "${itemName}" with ${booking.user?.username || 'client'} is confirmed on your Calendar schedule.`,
                data: { bookingId: booking._id, itemType, itemId, status: 'confirmed', price: booking.totalPrice, totalPrice: booking.totalPrice, isCalendar: true, link: '/calendar' }
              }).save();
            } catch (hostNotifErr) {
              console.error('Failed to notify host of calendar confirmation:', hostNotifErr);
            }
          }
        } else if (status === 'declined') {
          title = 'Booking Declined';
          recipientId = bookingUserId;
          messageText = `Your booking request for "${itemName}" was declined by the host.`;
        } else if (status === 'assigned') {
          title = 'Provider Assigned';
          recipientId = bookingUserId;
          messageText = `A provider has been assigned to your booking for "${itemName}".`;
        } else if (status === 'enroute') {
          title = '🚗 Provider En Route';
          recipientId = bookingUserId;
          messageText = `Your provider is en route to your location for "${itemName}".`;
        } else if (status === 'ongoing') {
          title = '🔨 Work In Progress';
          recipientId = bookingUserId;
          messageText = `Work has begun on your booking for "${itemName}".`;
        } else if (status === 'work_completed') {
          title = '✅ Work Completed by Provider';
          recipientId = bookingUserId;
          messageText = `Your provider marked "${itemName}" finished. Review the work, pay the provider directly, and confirm completion in your booking.`;
        } else if (status === 'completed') {
          // If guest closed it, notify host of payment/completion
          if (callerId === bookingUserId) {
            if (hostId && await shouldSendBookingPush(hostId, booking.helper || booking.service ? 'activity.bookingUpdates' : 'activity.paymentReceipts')) {
              await new Notification({
                userId: hostId,
                type: 'booking',
                title: booking.helper || booking.service ? 'Completion confirmed' : 'Booking completed',
              message: `Client ${booking.user?.username || 'User'} confirmed completion for "${itemName}".`,
                data: { bookingId: booking._id, itemType, itemId, status: 'completed', price: booking.totalPrice, totalPrice: booking.totalPrice }
              }).save();
            }
          }
          title = isStayBooking && !isGuest ? 'Host checked you out' : 'Booking Completed - Rate & Review';
          recipientId = bookingUserId;
          messageText = isStayBooking && !isGuest
            ? `Your host checked you out of "${itemName}". You can now leave a review.`
            : `Your booking for "${itemName}" is completed! Please leave a review to share your experience.`;
        } else {
          recipientId = bookingUserId;
        }

        if (recipientId && await shouldSendBookingPush(recipientId)) {
          await new Notification({
            userId: recipientId,
            type: status === 'completed' ? 'review' : 'booking',
            title,
            message: messageText,
            data: { bookingId: booking._id, itemType, itemId, status, price: booking.totalPrice, totalPrice: booking.totalPrice, canReview: status === 'completed',
              ...((isStayBooking && status === 'completed') || booking.helper || booking.service ? { route: `/calendar?bookingId=${booking._id}` } : {}) }
          }).save();

        }
      } catch (notifErr) {
        console.error('Failed to create status update notification:', notifErr);
      }
    }

    res.json({ ...booking.toObject(),
      ...(isStayBooking ? getStayGuideVisibility(booking, booking.listing, callerId === hostId || req.user.isAdmin) : {}) });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

// Helper for populating user locations and checking for mutual friends
const getRecentBookersWithMutual = async (bookings, req) => {
  const recentBookers = [];
  const seenUsers = new Set();

  for (const booking of bookings) {
    if (booking.user && !seenUsers.has(booking.user._id.toString())) {
      recentBookers.push(booking.user);
      seenUsers.add(booking.user._id.toString());
    }
    if (recentBookers.length >= 5) break;
  }

  const token = req.cookies?.access_token || req.headers?.authorization?.split(' ')[1];
  let userContactsSet = new Set();
  let hasContactsEnabled = false;

  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const currentUser = await User.findById(decoded.id).select('contacts accessContacts');
      if (currentUser && currentUser.accessContacts && currentUser.contacts?.length > 0) {
        hasContactsEnabled = true;
        const normalize = (contact) => String(typeof contact === 'string' ? contact : contact?.phone || '').replace(/\D/g, '').slice(-9);
        userContactsSet = new Set(currentUser.contacts.map(normalize));
      }
    } catch (err) {
      // Ignore token decode errors — mutual contacts is optional
    }
  }

  return recentBookers.map(u => {
    let isMutual = false;
    if (hasContactsEnabled && u.phone) {
      const normalize = (p) => String(p || '').replace(/\D/g, '').slice(-9);
      const normPhone = normalize(u.phone);
      isMutual = normPhone.length >= 9 && userContactsSet.has(normPhone);
    }
    return { _id: u._id, username: u.username, avatar: u.avatar, location: u.location || '', isMutual };
  });
};

// Get booking summary for a specific helper
export const getHelperBookingSummary = async (req, res) => {
  try {
    const { helperId } = req.params;
    const bookings = await Booking.find({ helper: helperId })
      .populate('user', 'username avatar phone location')
      .sort({ createdAt: -1 });

    const count = bookings.length;
    const deviceStats = { Mobile: 0, Desktop: 0 };
    const locationStats = {};

    bookings.forEach(b => {
      if (b.deviceType) deviceStats[b.deviceType] = (deviceStats[b.deviceType] || 0) + 1;
      if (b.requestLocation) locationStats[b.requestLocation] = (locationStats[b.requestLocation] || 0) + 1;
    });

    const recentBookers = await getRecentBookersWithMutual(bookings, req);
    res.json({ count, recentBookers, analytics: { deviceStats, locationStats } });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

// Get booking summary for a specific service
export const getServiceBookingSummary = async (req, res) => {
  try {
    const { serviceId } = req.params;
    const bookings = await Booking.find({ service: serviceId })
      .populate('user', 'username avatar phone location')
      .sort({ createdAt: -1 });

    const count = bookings.length;
    const deviceStats = { Mobile: 0, Desktop: 0 };
    const locationStats = {};

    bookings.forEach(b => {
      if (b.deviceType) deviceStats[b.deviceType] = (deviceStats[b.deviceType] || 0) + 1;
      if (b.requestLocation) locationStats[b.requestLocation] = (locationStats[b.requestLocation] || 0) + 1;
    });

    const recentBookers = await getRecentBookersWithMutual(bookings, req);
    res.json({ count, recentBookers, analytics: { deviceStats, locationStats } });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

// Get booking summary for a specific listing
export const getListingBookingSummary = async (req, res) => {
  try {
    const { listingId } = req.params;
    const bookings = await Booking.find({ listing: listingId })
      .populate('user', 'username avatar phone location')
      .sort({ createdAt: -1 });

    const count = bookings.length;
    const deviceStats = { Mobile: 0, Desktop: 0 };
    const locationStats = {};

    bookings.forEach(b => {
      if (b.deviceType) deviceStats[b.deviceType] = (deviceStats[b.deviceType] || 0) + 1;
      if (b.requestLocation) locationStats[b.requestLocation] = (locationStats[b.requestLocation] || 0) + 1;
    });

    const recentBookers = await getRecentBookersWithMutual(bookings, req);
    res.json({ count, recentBookers, analytics: { deviceStats, locationStats } });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

export const openBookingDispute = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    if (!reason) {
      return res.status(400).json({ error: 'Describe what went wrong before submitting a dispute.' });
    }

    const booking = await Booking.findById(bookingId)
      .populate({ path: 'listing', select: 'name title userRef' })
      .populate({ path: 'helper', select: 'name title userRef' })
      .populate({ path: 'service', select: 'name title userRef creator' })
      .populate({ path: 'event', select: 'name title userRef' })
      .populate('user', 'username email');
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const item = booking.listing || booking.helper || booking.service || booking.event;
    const hostId = item?.userRef?._id?.toString() || item?.userRef?.toString() || item?.creator?._id?.toString() || item?.creator?.toString();
    const bookingUserId = booking.user?._id?.toString() || booking.user?.toString();
    const callerId = String(req.user.id || '');
    if (callerId !== hostId && callerId !== bookingUserId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const openedBy = req.user.isAdmin ? 'admin' : callerId === bookingUserId ? 'client' : 'provider';
    booking.dispute = {
      status: 'open',
      reason,
      openedAt: new Date(),
      openedBy,
      resolutionNote: '',
    };
    await booking.save();

    await Escrow.updateMany(
      { bookingId: booking._id, status: 'held' },
      { $set: { status: 'disputed' } }
    );

    const itemName = item?.name || item?.title || 'Booking';
    const recipientId = callerId === bookingUserId ? hostId : bookingUserId;
    if (recipientId && recipientId !== callerId) {
      await Notification.create({
        userId: recipientId,
        type: 'booking',
        title: 'Booking dispute opened',
        message: `A dispute was opened on "${itemName}": ${reason}. Visit Upcoming Bookings or Contact Support to resolve.`,
        data: { bookingId: booking._id, status: 'disputed', link: '/upcoming-bookings' },
      }).catch(() => {});
    }

    await notifyLoopOutAdmins({
      title: 'Booking payment dispute opened',
      message: `${openedBy} opened a dispute on "${itemName}" (${booking._id}): ${reason}`,
      data: { adminAlertType: 'booking_dispute', bookingId: String(booking._id), route: '/upcoming-bookings' },
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      booking,
      supportRoute: '/contact',
      helpRoute: '/help-center',
    });
  } catch (error) {
    console.error('[openBookingDispute] error:', error.message);
    return res.status(500).json({ error: 'Unable to open booking dispute' });
  }
};

export const recoverBookingPayment = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const action = req.body?.action === 'retry_checkout' ? 'retry_checkout' : req.body?.action === 'switch_direct' ? 'switch_direct' : '';
    if (!action) {
      return res.status(400).json({ error: 'Choose retry_checkout or switch_direct to recover payment.' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const bookingUserId = booking.user?.toString();
    if (String(req.user.id || '') !== bookingUserId && !req.user.isAdmin) {
      return res.status(403).json({ error: 'Only the booking owner can recover payment.' });
    }
    if (['cancelled', 'declined', 'completed'].includes(booking.status)) {
      return res.status(409).json({ error: 'Cannot recover payment on a closed booking.' });
    }

    if (action === 'switch_direct') {
      booking.paymentMethod = 'Arrange directly with provider';
      booking.paymentStatus = 'Arrange directly — recovered from failed checkout';
      booking.paymentConfirmedBy = 'Provider confirms receipt directly';
    } else {
      booking.paymentStatus = 'Pending retry checkout';
    }
    booking.paymentFailureReason = '';
    booking.lastPaymentAttemptAt = new Date();
    await booking.save();

    return res.status(200).json({ success: true, booking, nextAction: action });
  } catch (error) {
    console.error('[recoverBookingPayment] error:', error.message);
    return res.status(500).json({ error: 'Unable to update payment recovery option' });
  }
};

export const getEventBookingSummary = async (req, res) => {
  try {
    const { eventId } = req.params;
    const bookings = await Booking.find({ event: eventId })
      .populate('user', 'username avatar phone location')
      .sort({ createdAt: -1 });

    const count = bookings.length;
    const deviceStats = { Mobile: 0, Desktop: 0 };
    const locationStats = {};

    bookings.forEach(b => {
      if (b.deviceType) deviceStats[b.deviceType] = (deviceStats[b.deviceType] || 0) + 1;
      if (b.requestLocation) locationStats[b.requestLocation] = (locationStats[b.requestLocation] || 0) + 1;
    });

    const recentBookers = await getRecentBookersWithMutual(bookings, req);
    res.json({ count, recentBookers, analytics: { deviceStats, locationStats } });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};
