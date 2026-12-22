import crypto from 'crypto';
import mongoose from 'mongoose';
import Shop from '../models/shop.model.js';
import User from '../models/user.model.js';
import FoodOrder from '../models/foodOrder.model.js';
import TableBooking from '../models/tableBooking.model.js';
import Notification from '../models/notification.model.js';

const ORDER_STATUSES = ['Pending', 'Preparing', 'Ready for Collection', 'Completed', 'Cancelled'];
const ACTIVE_COURIER_STATUSES = ['assigned', 'picked_up', 'en_route', 'arrived'];
const COURIER_LIVE_GPS_STALE_MS = 5 * 60 * 1000;
const requireDatabase = (res) => {
  if (mongoose.connection.readyState === 1) return true;
  res.status(503).json({ success: false, message: 'Lunch ordering is temporarily unavailable. Please try again later.' });
  return false;
};
const format = (document) => ({ id: document._id.toString(), ...document.toObject() });
const validCoords = (point) => {
  if (!point || typeof point !== 'object') return false;
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  return point.lat !== null && point.lat !== undefined && point.lat !== ''
    && point.lng !== null && point.lng !== undefined && point.lng !== ''
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
};
const sanitizeCoords = (point) => (
  validCoords(point) ? { lat: Number(point.lat), lng: Number(point.lng) } : undefined
);
const haversineDistanceKm = (a, b) => {
  if (!validCoords(a) || !validCoords(b)) return null;
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(Number(b.lat) - Number(a.lat));
  const dLng = rad(Number(b.lng) - Number(a.lng));
  const val = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(Number(a.lat))) * Math.cos(rad(Number(b.lat))) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(val), Math.sqrt(1 - val));
};
const isVerifiedCourierUser = (user) => Boolean(
  user && user.accountStatus !== 'suspended' && (
    (user.offeringType === 'shuttle' && user.driverVerification?.status === 'verified')
    || user.isAdmin === true
    || user.role === 'admin'
  )
);
const formatOrder = (document) => {
  const formatted = format(document);
  const rawCourier = formatted.courier || {};
  const assignmentStatus = rawCourier.assignmentStatus || 'unassigned';
  const isAssigned = Boolean(rawCourier.courierId && assignmentStatus !== 'unassigned');
  const scheduledTs = formatted.scheduledFor ? new Date(formatted.scheduledFor).getTime() : 0;
  const isScheduled = Boolean(
    scheduledTs > Date.now() && !['Completed', 'Cancelled'].includes(formatted.status)
  );
  const scheduleState = isScheduled ? 'scheduled' : 'immediate';
  let availabilityState = 'pickup';
  if (formatted.fulfilment === 'delivery') {
    if (['Completed', 'Cancelled'].includes(formatted.status)) availabilityState = 'closed';
    else if (isAssigned) availabilityState = 'assigned';
    else if (['Preparing', 'Ready for Collection'].includes(formatted.status)) availabilityState = 'available';
    else availabilityState = 'preparing';
  }
  const liveUpdatedAt = rawCourier.liveLocation?.updatedAt
    ? new Date(rawCourier.liveLocation.updatedAt).getTime()
    : 0;
  const hasLiveCoords = validCoords(rawCourier.liveLocation);
  const liveGpsActive = Boolean(
    isAssigned
    && ACTIVE_COURIER_STATUSES.includes(assignmentStatus)
    && hasLiveCoords
    && rawCourier.liveLocation?.isLive === true
    && liveUpdatedAt > 0
    && (Date.now() - liveUpdatedAt) <= COURIER_LIVE_GPS_STALE_MS
  );
  return {
    ...formatted,
    isAssigned,
    isScheduled,
    scheduleState,
    availabilityState,
    liveGpsActive,
    courier: isAssigned
      ? {
          courierId: rawCourier.courierId,
          name: rawCourier.name || 'Assigned Courier',
          phone: rawCourier.phone || '',
          vehicleType: rawCourier.vehicleType || '',
          plateNumber: rawCourier.plateNumber || '',
          assignmentStatus,
          assignedAt: rawCourier.assignedAt || null,
          assignedBy: rawCourier.assignedBy || '',
          pickedUpAt: rawCourier.pickedUpAt || null,
          arrivedAt: rawCourier.arrivedAt || null,
          deliveredAt: rawCourier.deliveredAt || null,
          customerConfirmedAt: rawCourier.customerConfirmedAt || null,
          etaMinutes: rawCourier.etaMinutes || null,
          etaUpdatedAt: rawCourier.etaUpdatedAt || null,
          liveLocation: hasLiveCoords
            ? {
                lat: Number(rawCourier.liveLocation.lat),
                lng: Number(rawCourier.liveLocation.lng),
                accuracy: rawCourier.liveLocation.accuracy ?? null,
                heading: rawCourier.liveLocation.heading ?? null,
                isLive: liveGpsActive,
                updatedAt: rawCourier.liveLocation.updatedAt || null,
              }
            : { isLive: false },
        }
      : { assignmentStatus: 'unassigned' },
  };
};
const formatShop = (shop) => {
  const formatted = format(shop);
  const ratings = (formatted.reviews || []).map((review) => Number(review.shopRating)).filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
  return {
    ...formatted,
    ratingsCount: ratings.length,
    rating: ratings.length ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1) : '',
  };
};
const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const userId = (req) => String(req.user?.id || req.user?._id || '');
const cleanText = (value, limit = 500) => String(value || '').trim().slice(0, limit);
const isOwner = async (shop, req) => {
  const currentUid = userId(req);
  if (!currentUid || !shop) return false;
  if (String(shop.ownerId || '') === currentUid) return true;
  const user = await User.findById(currentUid).select('isAdmin role').lean();
  return Boolean(user && (user.isAdmin === true || user.role === 'admin'));
};
const cleanImage = (value, fallback = '') => {
  const image = cleanText(value, 2048);
  if (/^https?:\/\//i.test(image) || image.startsWith('/') || image.startsWith('data:image/')) return image;
  return image.length <= 16 ? image : fallback;
};
const PORTION_NAMES = ['Small', 'Medium', 'Large', 'Full plate'];
const normalizePortions = (value) => {
  if (!Array.isArray(value)) return [];
  const portions = [];
  for (const entry of value) {
    const name = PORTION_NAMES.find((option) => option.toLowerCase() === cleanText(entry?.name, 20).toLowerCase());
    const price = Number(entry?.price);
    if (!name || !Number.isFinite(price) || price <= 0 || price > 10000 || portions.some((portion) => portion.name === name)) return null;
    portions.push({ name, price: Math.round(price * 100) / 100 });
  }
  return portions;
};
const normalizeAddOns = (value) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const addOns = [];
  for (const entry of value) {
    const name = cleanText(entry?.name, 80);
    const price = Number(entry?.price);
    if (!name || !Number.isFinite(price) || price < 0 || price > 10000 || addOns.some((addOn) => addOn.name.toLowerCase() === name.toLowerCase())) return null;
    addOns.push({ name, price: Math.round(price * 100) / 100 });
  }
  return addOns;
};
const getOwnedShop = async (id, req, res) => {
  if (!validId(id)) { res.status(404).json({ success: false, message: 'Shop not found.' }); return null; }
  const shop = await Shop.findById(id);
  if (!shop) { res.status(404).json({ success: false, message: 'Shop not found.' }); return null; }
  const currentUid = userId(req);
  if (!currentUid) { res.status(403).json({ success: false, message: 'You do not manage this shop.' }); return null; }
  // Quick ownership check — avoids a DB round-trip for the common case
  if (String(shop.ownerId || '') === currentUid) return shop;
  // Fallback: check if the user is an admin in the database (JWT does not embed isAdmin/role)
  const user = await User.findById(currentUid).select('isAdmin role').lean();
  if (user && (user.isAdmin === true || user.role === 'admin')) return shop;
  res.status(403).json({ success: false, message: 'You do not manage this shop.' }); return null;
};
const createNotification = async (userId, title, message, data, type = 'booking') => {
  if (!validId(userId)) return;
  await Notification.create({ userId, type, title, message, data });
};

const PICKUP_AUTO_COMPLETE_MS = 2 * 60 * 60 * 1000;

export const autoCompletePickupOrders = async () => {
  if (mongoose.connection.readyState !== 1) return 0;
  const cutoff = new Date(Date.now() - PICKUP_AUTO_COMPLETE_MS);
  const overdueOrders = await FoodOrder.find({
    status: 'Ready for Collection',
    fulfilment: 'pickup',
    $or: [
      { pickupReadyAt: { $lte: cutoff } },
      { pickupReadyAt: { $exists: false }, updatedAt: { $lte: cutoff } },
    ],
  }).select('_id customerId orderCode');

  let completedCount = 0;
  for (const order of overdueOrders) {
    const completed = await FoodOrder.findOneAndUpdate(
      {
        _id: order._id,
        status: 'Ready for Collection',
        fulfilment: 'pickup',
        $or: [
          { pickupReadyAt: { $lte: cutoff } },
          { pickupReadyAt: { $exists: false }, updatedAt: { $lte: cutoff } },
        ],
      },
      { $set: { status: 'Completed', completedAt: new Date(), completionMethod: 'auto_timeout' } },
      { new: true }
    );
    if (!completed) continue;
    completedCount += 1;
    await createNotification(
      completed.customerId,
      'Pickup order closed',
      `Order #${completed.orderCode} was automatically completed two hours after it was ready for collection.`,
      { orderId: completed._id, status: completed.status }
    ).catch(() => {});
  }
  return completedCount;
};

export const getShops = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shops = await Shop.find({ ownerId: { $ne: 'guest' } }).sort({ createdAt: -1 });
    return res.json(shops.map(formatShop));
  } catch (error) { return next(error); }
};

export const getMyShops = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const user = await User.findById(currentUid).select('isAdmin role').lean();
    const isAdmin = Boolean(user && (user.isAdmin === true || user.role === 'admin'));
    const shops = await Shop.find(isAdmin ? { ownerId: { $ne: 'guest' } } : { ownerId: currentUid }).sort({ createdAt: -1 });
    return res.json(shops.map(formatShop));
  } catch (error) { return next(error); }
};

export const createShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });

    const user = await User.findById(currentUid).select('offeringType');
    if (!user || user.offeringType !== 'food') {
      return res.status(403).json({
        success: false,
        message: 'Only accounts registered as a food shop owner on sign-up can register a shop. Other accounts can only view and order.'
      });
    }

    const name = cleanText(req.body.name, 80);
    const address = cleanText(req.body.address, 180);
    const phone = cleanText(req.body.phone, 30);
    if (!name || !address || !phone) return res.status(400).json({ success: false, message: 'Shop name, address, and phone are required.' });
    if (await Shop.exists({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) return res.status(409).json({ success: false, message: 'A shop with that name already exists.' });
    const deliveryEnabled = req.body.deliveryEnabled === true;
    const deliveryFee = Number(req.body.deliveryFee);
    const deliveryRadiusKm = Number(req.body.deliveryRadiusKm);
    const coordinates = sanitizeCoords(req.body.coordinates);
    const shop = await Shop.create({ name, address, ...(coordinates ? { coordinates } : {}), phone, cuisine: cleanText(req.body.cuisine, 60) || 'General', image: cleanImage(req.body.image, '🏪') || '🏪', whatsapp: cleanText(req.body.whatsapp, 30), ownerId: userId(req), ownerName: cleanText(req.body.ownerName, 80) || 'Shop owner', isOpen: false, deliveryEnabled, deliveryFee: deliveryEnabled && Number.isFinite(deliveryFee) && deliveryFee >= 0 ? deliveryFee : 0, deliveryRadiusKm: deliveryEnabled && Number.isFinite(deliveryRadiusKm) && deliveryRadiusKm > 0 ? Math.min(deliveryRadiusKm, 100) : 0, meals: [] });
    return res.status(201).json(format(shop));
  } catch (error) { return next(error); }
};

export const updateShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shop = await getOwnedShop(req.params.id, req, res); if (!shop) return;
    for (const key of ['name', 'cuisine', 'address', 'phone', 'whatsapp']) if (req.body[key] !== undefined) shop[key] = cleanText(req.body[key], key === 'address' ? 180 : 80);
    if (req.body.image !== undefined) shop.image = cleanImage(req.body.image, shop.image || '🏪');
    if (typeof req.body.isOpen === 'boolean') shop.isOpen = req.body.isOpen;
    if (typeof req.body.deliveryEnabled === 'boolean') shop.deliveryEnabled = req.body.deliveryEnabled;
    if (req.body.deliveryFee !== undefined) {
      const fee = Number(req.body.deliveryFee);
      if (!Number.isFinite(fee) || fee < 0) return res.status(400).json({ success: false, message: 'Delivery fee must be a valid amount.' });
      shop.deliveryFee = fee;
    }
    if (req.body.deliveryRadiusKm !== undefined) {
      const radius = Number(req.body.deliveryRadiusKm);
      if (!Number.isFinite(radius) || radius < 0 || radius > 100) return res.status(400).json({ success: false, message: 'Delivery radius must be between 0 and 100 km.' });
      shop.deliveryRadiusKm = radius;
    }
    if (typeof req.body.isPromoted === 'boolean') shop.isPromoted = req.body.isPromoted;
    if (req.body.operatingHours && typeof req.body.operatingHours === 'object') shop.operatingHours = req.body.operatingHours;
    if (req.body.coordinates !== undefined) {
      const coordinates = sanitizeCoords(req.body.coordinates);
      if (coordinates) shop.coordinates = coordinates;
    }
    await shop.save(); return res.json(format(shop));
  } catch (error) { return next(error); }
};

export const addMealToShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shop = await getOwnedShop(req.params.id, req, res); if (!shop) return;
    const name = cleanText(req.body.name, 100); const price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price <= 0 || price > 10000) return res.status(400).json({ success: false, message: 'Enter a valid meal name and price.' });
    const sides = Array.isArray(req.body.sides) ? req.body.sides.map(s => cleanText(s, 60)).filter(Boolean) : [];
    const portions = normalizePortions(req.body.portions);
    if (portions === null) return res.status(400).json({ success: false, message: 'Enter a valid price for each serving size.' });
    const itemType = ['combo', 'special'].includes(String(req.body.itemType || '').toLowerCase()) ? String(req.body.itemType).toLowerCase() : 'meal';
    const addOns = normalizeAddOns(req.body.addOns);
    if (addOns === null) return res.status(400).json({ success: false, message: 'Enter valid add-on names and prices.' });
    const meal = { id: crypto.randomUUID(), name, description: cleanText(req.body.description, 500), price: Math.round(price * 100) / 100, tag: cleanText(req.body.tag, 40), category: cleanText(req.body.category, 60), itemType, image: cleanImage(req.body.image, '🍽️') || '🍽️', isAvailable: req.body.isAvailable !== false, addOns, sides, portions };
    shop.meals.push(meal); await shop.save(); return res.status(201).json(meal);
  } catch (error) { return next(error); }
};

export const updateMealInShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shop = await getOwnedShop(req.params.id, req, res); if (!shop) return;
    const meal = shop.meals.find((entry) => entry.id === req.params.mealId); if (!meal) return res.status(404).json({ success: false, message: 'Meal not found.' });
    if (req.body.name !== undefined) meal.name = cleanText(req.body.name, 100);
    if (req.body.description !== undefined) meal.description = cleanText(req.body.description, 500);
    if (req.body.tag !== undefined) meal.tag = cleanText(req.body.tag, 40);
    if (req.body.category !== undefined) meal.category = cleanText(req.body.category, 60);
    if (req.body.itemType !== undefined) meal.itemType = ['combo', 'special'].includes(String(req.body.itemType).toLowerCase()) ? String(req.body.itemType).toLowerCase() : 'meal';
    if (req.body.image !== undefined) meal.image = cleanImage(req.body.image, meal.image || '🍽️');
    if (req.body.isAvailable !== undefined) meal.isAvailable = Boolean(req.body.isAvailable);
    if (req.body.sides !== undefined) meal.sides = Array.isArray(req.body.sides) ? req.body.sides.map(s => cleanText(s, 60)).filter(Boolean) : [];
    if (req.body.addOns !== undefined) {
      const addOns = normalizeAddOns(req.body.addOns);
      if (addOns === null) return res.status(400).json({ success: false, message: 'Enter valid add-on names and prices.' });
      meal.addOns = addOns;
    }
    if (req.body.portions !== undefined) {
      const portions = normalizePortions(req.body.portions);
      if (portions === null) return res.status(400).json({ success: false, message: 'Enter a valid price for each serving size.' });
      meal.portions = portions;
    }
    if (req.body.price !== undefined) { const price = Number(req.body.price); if (!Number.isFinite(price) || price <= 0 || price > 10000) return res.status(400).json({ success: false, message: 'Enter a valid price.' }); meal.price = Math.round(price * 100) / 100; }
    await shop.save(); return res.json(meal.toObject());
  } catch (error) { return next(error); }
};

export const deleteMealFromShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shop = await getOwnedShop(req.params.id, req, res); if (!shop) return;
    const before = shop.meals.length; shop.meals = shop.meals.filter((meal) => meal.id !== req.params.mealId);
    if (shop.meals.length === before) return res.status(404).json({ success: false, message: 'Meal not found.' });
    await shop.save(); return res.json({ success: true });
  } catch (error) { return next(error); }
};

export const getOrders = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    await autoCompletePickupOrders();
    const currentUid = userId(req);
    const ownedShops = await Shop.find({ ownerId: currentUid }).select('_id');
    const orders = await FoodOrder.find({
      $or: [
        { customerId: currentUid },
        { shopId: { $in: ownedShops.map((shop) => shop._id.toString()) } },
        { 'courier.courierId': currentUid },
      ],
    }).sort({ createdAt: -1 });
    const missingShopIds = [...new Set(orders.filter((order) => !order.shopAddress && validId(order.shopId)).map((order) => order.shopId))];
    const shops = await Shop.find({ _id: { $in: missingShopIds } }).select('address coordinates').lean();
    const shopMap = new Map(shops.map((shop) => [String(shop._id), shop]));
    return res.json(orders.map((order) => {
      const formatted = formatOrder(order);
      const shop = shopMap.get(String(order.shopId));
      return { ...formatted, shopAddress: formatted.shopAddress || shop?.address || '', shopCoordinates: formatted.shopCoordinates || shop?.coordinates || null };
    }));
  } catch (error) { return next(error); }
};

export const createOrder = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const { shopId, items, customerPhone, customerName, orderComments, scheduledFor, fulfilment, deliveryAddress, deliveryNotes, deliveryCoordinates } = req.body;
    if (!validId(shopId) || !Array.isArray(items) || !items.length) return res.status(400).json({ success: false, message: 'Choose a shop and at least one meal.' });
    const shop = await Shop.findById(shopId); if (!shop || !shop.isOpen) return res.status(409).json({ success: false, message: 'This shop is not accepting orders.' });
    const normalizedItems = items.map((item) => {
      if (!item || typeof item !== 'object') return null;
      const meal = shop.meals.find((entry) => entry.id === item.id);
      const quantity = Number(item.quantity);
      if (!meal || !meal.isAvailable || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return null;
      if ((item.sides !== undefined && !Array.isArray(item.sides)) || (item.addOns !== undefined && !Array.isArray(item.addOns))) return null;
      const submittedSides = Array.isArray(item.sides) ? item.sides.map(s => cleanText(s, 60)).filter(Boolean) : [];
      const availableSides = Array.isArray(meal.sides) ? meal.sides : [];
      if (submittedSides.length > 3 || submittedSides.some((side) => !availableSides.includes(side)) || new Set(submittedSides).size !== submittedSides.length) return null;
      const itemSides = submittedSides;
      const submittedAddOns = Array.isArray(item.addOns) ? item.addOns : [];
      if (submittedAddOns.length > 10) return null;
      const normalizedAddOns = submittedAddOns.map((addOn) => {
        const name = cleanText(addOn?.name, 80);
        const menuAddOn = Array.isArray(meal.addOns) ? meal.addOns.find((entry) => entry.name === name) : null;
        const addOnQuantity = Number(addOn?.quantity);
        const menuPrice = Number(menuAddOn?.price);
        if (!menuAddOn || !Number.isFinite(menuPrice) || menuPrice < 0 || !Number.isInteger(addOnQuantity) || addOnQuantity < 1 || addOnQuantity > 20) return null;
        return { name: menuAddOn.name, price: menuPrice, quantity: addOnQuantity };
      });
      if (normalizedAddOns.some((addOn) => !addOn) || new Set(normalizedAddOns.map((addOn) => addOn.name)).size !== normalizedAddOns.length) return null;
      const portionName = cleanText(item.portionName, 20);
      const selectedPortion = portionName ? meal.portions?.find((portion) => portion.name === portionName) : null;
      if ((meal.portions?.length && !selectedPortion) || (portionName && !selectedPortion)) return null;
      const itemPrice = selectedPortion?.price ?? meal.price;
      return { id: meal.id, name: selectedPortion ? `${meal.name} (${selectedPortion.name})` : meal.name, portionName: selectedPortion?.name || '', price: itemPrice, quantity, image: meal.image || '🍱', sides: itemSides, addOns: normalizedAddOns };
    });
    if (normalizedItems.some((item) => !item)) return res.status(409).json({ success: false, message: 'One or more meals are unavailable. Refresh your basket and try again.' });
    const phone = cleanText(customerPhone, 30); if (!phone) return res.status(400).json({ success: false, message: 'A contact phone number is required.' });
    const requestedFulfilment = fulfilment === 'delivery' ? 'delivery' : 'pickup';
    const cleanDeliveryAddress = cleanText(deliveryAddress, 180);
    if (requestedFulfilment === 'delivery' && shop.deliveryEnabled !== true) return res.status(409).json({ success: false, message: 'This shop currently offers collection only.' });
    if (requestedFulfilment === 'delivery' && !cleanDeliveryAddress) return res.status(400).json({ success: false, message: 'A delivery address is required for delivery orders.' });
    const subtotal = normalizedItems.reduce((sum, item) => sum + item.price * item.quantity + item.addOns.reduce((addOnSum, addOn) => addOnSum + addOn.price * addOn.quantity, 0), 0);
    const deliveryFee = requestedFulfilment === 'delivery' ? Number(shop.deliveryFee || 0) : 0;
    const total = subtotal + deliveryFee;
    const requestedTime = scheduledFor ? new Date(scheduledFor) : null;
    if (requestedTime && (Number.isNaN(requestedTime.getTime()) || requestedTime <= new Date())) return res.status(400).json({ success: false, message: 'Choose a future collection time.' });
    const cleanDeliveryCoords = requestedFulfilment === 'delivery' ? sanitizeCoords(deliveryCoordinates) : undefined;
    const cleanShopCoords = sanitizeCoords(shop.coordinates);
    const order = await FoodOrder.create({
      orderCode: `LNCH-${crypto.randomInt(100000, 1000000)}`,
      customerId: userId(req),
      customerName: cleanText(customerName, 100) || 'Customer',
      customerPhone: phone,
      shopId: shop._id.toString(),
      shopName: shop.name,
      shopAddress: shop.address || '',
      shopImage: shop.image,
      items: normalizedItems,
      total: Math.round(total * 100) / 100,
      fulfilment: requestedFulfilment,
      deliveryAddress: cleanDeliveryAddress,
      deliveryNotes: cleanText(deliveryNotes, 500),
      ...(cleanDeliveryCoords ? { deliveryCoordinates: cleanDeliveryCoords } : {}),
      ...(cleanShopCoords ? { shopCoordinates: cleanShopCoords } : {}),
      courier: { assignmentStatus: 'unassigned' },
      orderComments: cleanText(orderComments, 500),
      scheduledFor: requestedTime || undefined,
      paymentMethod: 'counter',
      paymentStatus: requestedFulfilment === 'delivery' ? 'Delivery payment pending' : 'Pay at Counter',
      status: 'Pending',
    });
    await Promise.allSettled([createNotification(userId(req), 'Food order received', `Your order #${order.orderCode} has been sent to ${shop.name}.`, { orderId: order._id, status: order.status }), createNotification(shop.ownerId, 'New food order', `Order #${order.orderCode} is waiting for your confirmation.`, { orderId: order._id, status: order.status })]);
    return res.status(201).json(formatOrder(order));
  } catch (error) { return next(error); }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const status = req.body.status; if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Invalid order status.' });
    const order = validId(req.params.id) ? await FoodOrder.findById(req.params.id) : null; if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const shop = await Shop.findById(order.shopId);
    const isShopManager = shop ? await isOwner(shop, req) : false;
    const isCustomer = order.customerId === userId(req);
    if (status === 'Cancelled') {
      if (isCustomer) {
        if (!['Pending', 'Preparing'].includes(order.status)) {
          return res.status(409).json({ success: false, message: 'You can cancel this order only before it is ready.' });
        }
      } else if (!isShopManager) {
        return res.status(403).json({ success: false, message: 'You do not manage this order.' });
      }
      if (['Completed', 'Cancelled', 'Ready for Collection'].includes(order.status)) {
        return res.status(409).json({ success: false, message: 'This order can no longer be cancelled.' });
      }
    } else if (status === 'Completed') {
      if (!isCustomer) return res.status(403).json({ success: false, message: 'Only the customer who placed this order can confirm receipt.' });
      if (order.status === 'Completed') {
        if (order.fulfilment === 'delivery' && order.courier?.courierId && !order.courier.customerConfirmedAt) {
          order.courier.customerConfirmedAt = new Date();
          await order.save();
          await createNotification(order.courier.courierId, 'Delivery receipt confirmed', `The customer confirmed receipt of order #${order.orderCode}.`, { orderId: order._id, link: '/food' }, 'food_order').catch(() => {});
        }
        return res.json(formatOrder(order));
      }
      if (order.status !== 'Ready for Collection') return res.status(409).json({ success: false, message: 'You can complete this order after the shop marks it ready.' });
      order.completionMethod = 'customer';
      order.completedAt = new Date();
      if (order.fulfilment === 'delivery' && order.courier?.courierId) order.courier.customerConfirmedAt = new Date();
    } else if (!isShopManager) {
      return res.status(403).json({ success: false, message: 'You do not manage this order.' });
    }
    const statusChanged = order.status !== status;
    if (!statusChanged) return res.json(formatOrder(order));
    order.status = status;
    if (status === 'Ready for Collection') order.pickupReadyAt = new Date();
    else if (status !== 'Completed') order.pickupReadyAt = undefined;
    if (status === 'Completed' || status === 'Cancelled') {
      if (order.courier?.liveLocation) order.courier.liveLocation.isLive = false;
      if (status === 'Completed' && order.fulfilment === 'delivery' && order.courier?.courierId && order.courier.assignmentStatus !== 'delivered') {
        order.courier.assignmentStatus = 'delivered';
        order.courier.deliveredAt = new Date();
      }
    }
    await order.save();
    if (status === 'Completed' && order.fulfilment === 'delivery' && order.courier?.courierId && order.courier.customerConfirmedAt) {
      await createNotification(order.courier.courierId, 'Delivery receipt confirmed', `The customer confirmed receipt of order #${order.orderCode}.`, { orderId: order._id, link: '/food' }, 'food_order').catch(() => {});
    }
    const isReady = status === 'Ready for Collection';
    const hasCourier = Boolean(order.courier?.courierId && order.courier?.assignmentStatus !== 'unassigned');
    const notificationTitle = isReady
      ? (order.fulfilment === 'delivery' ? 'Your food order is ready for delivery dispatch' : 'Your food is ready for collection')
      : 'Food order update';
    const notificationMessage = isReady
      ? (order.fulfilment === 'delivery'
        ? hasCourier
          ? `Order #${order.orderCode} from ${order.shopName} is ready for ${order.courier.name}. You can follow courier updates once live delivery starts.`
          : `Order #${order.orderCode} from ${order.shopName} is ready and awaiting courier assignment. Route, ETA, and courier contact appear once a driver is assigned.`
        : `Order #${order.orderCode} from ${order.shopName} is ready. You can collect it now.`)
      : `Order #${order.orderCode} is now ${status}.`;
    await createNotification(order.customerId, notificationTitle, notificationMessage, {
      orderId: order._id,
      orderCode: order.orderCode,
      status,
      link: '/food',
    }, 'food_order');
    return res.json(formatOrder(order));
  } catch (error) { return next(error); }
};

export const createTableBooking = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const { shopId, date, time, guests, name, phone } = req.body; if (!validId(shopId) || !date || !time) return res.status(400).json({ success: false, message: 'Select a shop, date, and time.' });
    const shop = await Shop.findById(shopId); if (!shop || !shop.isOpen) return res.status(409).json({ success: false, message: 'This shop is not accepting bookings.' });
    const requestedAt = new Date(`${date}T${time}:00+02:00`); if (Number.isNaN(requestedAt.getTime()) || requestedAt <= new Date()) return res.status(400).json({ success: false, message: 'Choose a future booking time.' });
    const booking = await TableBooking.create({ customerId: userId(req), customerName: cleanText(name, 100), customerPhone: cleanText(phone, 30), shopId: shop._id.toString(), shopName: shop.name, date, time, scheduledAt: requestedAt, guests: String(Math.min(Math.max(Number(guests) || 1, 1), 12)), status: 'Requested' });
    await createNotification(shop.ownerId, 'New table request', `${booking.customerName} requested a table for ${booking.guests}.`, { bookingId: booking._id }); return res.status(201).json(format(booking));
  } catch (error) { return next(error); }
};

export const rateShop = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ success: false, message: 'Shop not found.' });

    const orderId = req.body.orderId;
    if (!orderId) return res.status(400).json({ success: false, message: 'A completed food order is required to leave a review.' });
    const order = validId(orderId)
      ? await FoodOrder.findById(orderId)
      : await FoodOrder.findOne({ orderCode: orderId });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (order.shopId !== shop._id.toString()) return res.status(403).json({ success: false, message: 'This order does not belong to this shop.' });
    if (order.customerId !== userId(req)) return res.status(403).json({ success: false, message: 'Only the customer who placed this order can leave a review.' });
    if (order.status !== 'Completed') return res.status(409).json({ success: false, message: 'Complete the order before leaving a review.' });
    if (order.isRated) return res.status(409).json({ success: false, message: 'This order has already been reviewed.' });

    const rating = Number(req.body.shopRating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Choose a rating from 1 to 5.' });
    }

    const requestedItemRatings = Array.isArray(req.body.itemRatings) ? req.body.itemRatings : [];
    const orderItems = order.items || [];
    const itemRatings = orderItems.map((item, itemIndex) => {
      const requested = requestedItemRatings.find((entry) => Number(entry.itemIndex) === itemIndex);
      const itemRating = Number(requested?.rating);
      if (!requested || String(requested.mealId || '') !== String(item.id || '') || !Number.isInteger(itemRating) || itemRating < 1 || itemRating > 5) return null;
      return {
        itemIndex,
        mealId: item.id || '',
        mealName: cleanText(item.name, 100),
        rating: itemRating
      };
    });
    if (!orderItems.length || itemRatings.some((entry) => !entry) || requestedItemRatings.length !== orderItems.length) {
      return res.status(400).json({ success: false, message: 'Rate every food item in this order individually.' });
    }
    const averageFoodRating = Math.round((itemRatings.reduce((sum, entry) => sum + entry.rating, 0) / itemRatings.length) * 10) / 10;

    const review = {
      id: crypto.randomUUID(),
      userName: cleanText(order.customerName, 50) || 'Customer',
      shopRating: rating,
      foodRating: averageFoodRating,
      itemRatings,
      comment: cleanText(req.body.comment, 500),
      createdAt: new Date()
    };

    const claimedOrder = await FoodOrder.findOneAndUpdate(
      { _id: order._id, customerId: userId(req), status: 'Completed', isRated: { $ne: true } },
      { $set: { isRated: true, ratingDetails: review } },
      { new: true }
    );
    if (!claimedOrder) return res.status(409).json({ success: false, message: 'This order has already been reviewed.' });

    shop.reviews = shop.reviews || [];
    shop.reviews.push(review);
    shop.ratingsCount = shop.reviews.length;
    shop.rating = (shop.reviews.reduce((sum, entry) => sum + entry.shopRating, 0) / shop.reviews.length).toFixed(1);

    try {
      await shop.save();
    } catch (saveError) {
      await FoodOrder.updateOne({ _id: claimedOrder._id, isRated: true }, { $set: { isRated: false }, $unset: { ratingDetails: 1 } });
      throw saveError;
    }

    return res.json({ success: true, review });
  } catch (error) { return next(error); }
};

export const getCourierAvailability = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const user = await User.findById(currentUid).select('offeringType driverVerification foodCourierStatus accountStatus').lean();
    if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
    return res.json({
      success: true,
      eligible: isVerifiedCourierUser(user),
      available: user.foodCourierStatus?.available === true,
      vehicleType: user.foodCourierStatus?.vehicleType || '',
      plateNumber: user.foodCourierStatus?.plateNumber || '',
      updatedAt: user.foodCourierStatus?.updatedAt || null,
    });
  } catch (error) { return next(error); }
};

export const setCourierAvailability = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const user = await User.findById(currentUid).select('offeringType driverVerification isAdmin role accountStatus foodCourierStatus');
    if (!isVerifiedCourierUser(user)) {
      return res.status(403).json({ success: false, message: 'Only verified LoopOut drivers can go available for food deliveries.' });
    }
    const available = req.body.available === true;
    const vehicleType = req.body.vehicleType !== undefined
      ? cleanText(req.body.vehicleType, 40)
      : (user.foodCourierStatus?.vehicleType || 'Car');
    const plateNumber = req.body.plateNumber !== undefined
      ? cleanText(req.body.plateNumber, 24).toUpperCase()
      : (user.foodCourierStatus?.plateNumber || '');
    user.foodCourierStatus = {
      available,
      vehicleType,
      plateNumber,
      updatedAt: new Date(),
    };
    await user.save();
    return res.json({
      success: true,
      eligible: true,
      available: user.foodCourierStatus.available,
      vehicleType: user.foodCourierStatus.vehicleType,
      plateNumber: user.foodCourierStatus.plateNumber,
      updatedAt: user.foodCourierStatus.updatedAt,
    });
  } catch (error) { return next(error); }
};

export const getAvailableCouriers = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const actor = await User.findById(currentUid).select('offeringType isAdmin role').lean();
    if (!actor || (actor.offeringType !== 'food' && actor.isAdmin !== true && actor.role !== 'admin')) {
      return res.status(403).json({ success: false, message: 'Only food shop managers can view available couriers.' });
    }
    const couriers = await User.find({
      accountStatus: { $ne: 'suspended' },
      offeringType: 'shuttle',
      'driverVerification.status': 'verified',
      'foodCourierStatus.available': true,
    })
      .select('username name phone foodCourierStatus')
      .sort({ 'foodCourierStatus.updatedAt': -1 })
      .limit(30)
      .lean();
    return res.json({
      success: true,
      couriers: couriers.map((courier) => ({
        id: courier._id.toString(),
        name: cleanText(courier.name || courier.username || 'Verified Driver', 80),
        vehicleType: cleanText(courier.foodCourierStatus?.vehicleType || 'Vehicle', 40),
        plateNumber: cleanText(courier.foodCourierStatus?.plateNumber || '', 24),
        hasPhone: Boolean(courier.phone),
        updatedAt: courier.foodCourierStatus?.updatedAt || null,
      })),
    });
  } catch (error) { return next(error); }
};

export const getCourierJobs = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const user = await User.findById(currentUid).select('offeringType driverVerification isAdmin role accountStatus').lean();
    if (!isVerifiedCourierUser(user)) {
      return res.status(403).json({ success: false, message: 'Only verified LoopOut drivers can view courier delivery jobs.' });
    }
    const [openOrders, assignedOrders] = await Promise.all([
      FoodOrder.find({
        fulfilment: 'delivery',
        status: { $in: ['Preparing', 'Ready for Collection'] },
        'courier.assignmentStatus': { $in: ['unassigned', null] },
      }).sort({ createdAt: -1 }).limit(30),
      FoodOrder.find({
        fulfilment: 'delivery',
        'courier.courierId': currentUid,
      }).sort({ updatedAt: -1 }).limit(30),
    ]);
    const shopIds = [...new Set([...openOrders, ...assignedOrders].map((ord) => ord.shopId).filter((id) => validId(id)))];
    const shops = shopIds.length ? await Shop.find({ _id: { $in: shopIds } }).select('name address phone coordinates').lean() : [];
    const shopById = new Map(shops.map((shop) => [shop._id.toString(), shop]));

    const availableJobs = openOrders.map((order) => {
      const formatted = formatOrder(order);
      const shop = shopById.get(formatted.shopId);
      return {
        id: formatted.id,
        orderCode: formatted.orderCode,
        shopId: formatted.shopId,
        shopName: formatted.shopName,
        shopImage: formatted.shopImage,
        shopAddress: shop?.address || '',
        shopCoordinates: formatted.shopCoordinates || sanitizeCoords(shop?.coordinates) || null,
        deliveryAddress: formatted.deliveryAddress,
        deliveryNotes: formatted.deliveryNotes,
        deliveryCoordinates: formatted.deliveryCoordinates || null,
        itemCount: Array.isArray(formatted.items) ? formatted.items.length : 0,
        total: formatted.total,
        status: formatted.status,
        scheduledFor: formatted.scheduledFor || null,
        isScheduled: formatted.isScheduled,
        scheduleState: formatted.scheduleState,
        availabilityState: formatted.availabilityState,
        createdAt: formatted.createdAt,
      };
    });

    const myJobs = assignedOrders.map((order) => {
      const formatted = formatOrder(order);
      const shop = shopById.get(formatted.shopId);
      return {
        ...formatted,
        shopAddress: shop?.address || '',
        shopPhone: shop?.phone || '',
        shopCoordinates: formatted.shopCoordinates || sanitizeCoords(shop?.coordinates) || null,
      };
    });

    return res.json({ success: true, availableJobs, myJobs });
  } catch (error) { return next(error); }
};

export const claimCourierJob = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const currentUid = userId(req);
    if (!currentUid || !validId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid delivery job request.' });
    const driver = await User.findById(currentUid).select('username name phone offeringType driverVerification foodCourierStatus isAdmin role accountStatus').lean();
    if (!isVerifiedCourierUser(driver)) {
      return res.status(403).json({ success: false, message: 'Only verified LoopOut drivers can claim delivery jobs.' });
    }
    const driverPhone = cleanText(driver.phone, 30);
    if (!driverPhone) {
      return res.status(400).json({ success: false, message: 'Add a contact phone number to your profile before accepting deliveries.' });
    }
    const driverName = cleanText(driver.name || driver.username || 'Verified Courier', 80);
    const vehicleType = cleanText(req.body.vehicleType || driver.foodCourierStatus?.vehicleType || 'Vehicle', 40);
    const plateNumber = cleanText(req.body.plateNumber || driver.foodCourierStatus?.plateNumber || '', 24).toUpperCase();

    const claimed = await FoodOrder.findOneAndUpdate(
      {
        _id: req.params.id,
        fulfilment: 'delivery',
        status: { $in: ['Preparing', 'Ready for Collection'] },
        $or: [
          { 'courier.assignmentStatus': 'unassigned' },
          { 'courier.assignmentStatus': { $exists: false } },
          { courier: { $exists: false } },
        ],
      },
      {
        $set: {
          courier: {
            courierId: currentUid,
            name: driverName,
            phone: driverPhone,
            vehicleType,
            plateNumber,
            assignmentStatus: 'assigned',
            assignedAt: new Date(),
            assignedBy: currentUid,
            liveLocation: { isLive: false },
          },
        },
      },
      { new: true }
    );
    if (!claimed) {
      return res.status(409).json({ success: false, message: 'This delivery order has already been assigned or is not ready for dispatch.' });
    }
    const shop = validId(claimed.shopId) ? await Shop.findById(claimed.shopId).select('ownerId').lean() : null;
    await Promise.allSettled([
      createNotification(claimed.customerId, 'Courier assigned to your order', `${driverName} has accepted delivery for order #${claimed.orderCode}. You can now view courier contact and track delivery once pickup starts.`, { orderId: claimed._id, orderCode: claimed.orderCode, link: '/food' }, 'food_order'),
      shop?.ownerId ? createNotification(shop.ownerId, 'Courier claimed delivery', `${driverName} accepted delivery for order #${claimed.orderCode}.`, { orderId: claimed._id, orderCode: claimed.orderCode, link: '/food' }, 'food_order') : Promise.resolve(),
    ]);
    return res.json(formatOrder(claimed));
  } catch (error) { return next(error); }
};

export const assignCourierToOrder = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!validId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found.' });
    const order = await FoodOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const shop = validId(order.shopId) ? await Shop.findById(order.shopId) : null;
    if (!shop || !(await isOwner(shop, req))) {
      return res.status(403).json({ success: false, message: 'Only this shop’s manager can assign a courier.' });
    }
    if (order.fulfilment !== 'delivery') {
      return res.status(409).json({ success: false, message: 'Couriers can only be assigned to delivery orders.' });
    }
    if (['Completed', 'Cancelled'].includes(order.status)) {
      return res.status(409).json({ success: false, message: 'Cannot assign a courier to a finished order.' });
    }

    const currentUid = userId(req);
    let courierPayload;
    if (req.body.courierId && validId(req.body.courierId)) {
      const courierUser = await User.findById(req.body.courierId).select('username name phone offeringType driverVerification foodCourierStatus isAdmin role accountStatus').lean();
      if (!isVerifiedCourierUser(courierUser)) {
        return res.status(400).json({ success: false, message: 'Selected driver is not a verified courier.' });
      }
      const phone = cleanText(courierUser.phone || req.body.phone, 30);
      if (!phone) return res.status(400).json({ success: false, message: 'Selected courier has no contact phone number.' });
      courierPayload = {
        courierId: courierUser._id.toString(),
        name: cleanText(courierUser.name || courierUser.username || 'Verified Courier', 80),
        phone,
        vehicleType: cleanText(courierUser.foodCourierStatus?.vehicleType || req.body.vehicleType || 'Vehicle', 40),
        plateNumber: cleanText(courierUser.foodCourierStatus?.plateNumber || req.body.plateNumber || '', 24).toUpperCase(),
      };
    } else {
      const name = cleanText(req.body.name, 80);
      const phone = cleanText(req.body.phone, 30);
      if (!name || !phone) {
        return res.status(400).json({ success: false, message: 'Select a verified courier or enter your driver’s name and phone number.' });
      }
      courierPayload = {
        courierId: currentUid,
        name,
        phone,
        vehicleType: cleanText(req.body.vehicleType || 'Shop courier', 40),
        plateNumber: cleanText(req.body.plateNumber || '', 24).toUpperCase(),
      };
    }

    order.courier = {
      ...courierPayload,
      assignmentStatus: 'assigned',
      assignedAt: new Date(),
      assignedBy: currentUid,
      liveLocation: { isLive: false },
    };
    if (order.status === 'Pending') order.status = 'Preparing';
    await order.save();

    await Promise.allSettled([
      createNotification(order.customerId, 'Driver assigned to your food order', `${courierPayload.name} has been assigned to deliver order #${order.orderCode}.`, { orderId: order._id, orderCode: order.orderCode, link: '/food' }, 'food_order'),
      courierPayload.courierId !== currentUid
        ? createNotification(courierPayload.courierId, 'New food delivery assignment', `${shop.name} assigned order #${order.orderCode} (${order.deliveryAddress || 'delivery'}) to you.`, { orderId: order._id, orderCode: order.orderCode, link: '/food' }, 'food_order')
        : Promise.resolve(),
    ]);
    return res.json(formatOrder(order));
  } catch (error) { return next(error); }
};

export const updateCourierDeliveryStatus = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!validId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found.' });
    const order = await FoodOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (order.fulfilment !== 'delivery') {
      return res.status(409).json({ success: false, message: 'Only delivery orders have courier status updates.' });
    }
    const currentUid = userId(req);
    const shop = validId(order.shopId) ? await Shop.findById(order.shopId) : null;
    const isShopManager = shop ? await isOwner(shop, req) : false;
    const isAssignedCourier = Boolean(order.courier?.courierId && order.courier.courierId === currentUid);
    if (!isShopManager && !isAssignedCourier) {
      return res.status(403).json({ success: false, message: 'Only the assigned courier or shop owner can update delivery progress.' });
    }

    const nextCourierStatus = String(req.body.assignmentStatus || '').trim();
    if (!['unassigned', 'assigned', 'picked_up', 'en_route', 'arrived', 'delivered'].includes(nextCourierStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid delivery status.' });
    }
    if (order.status === 'Cancelled' || (order.status === 'Completed' && nextCourierStatus !== 'delivered')) {
      return res.status(409).json({ success: false, message: 'This order is already closed.' });
    }

    if (nextCourierStatus === 'unassigned') {
      if (['picked_up', 'en_route', 'arrived', 'delivered'].includes(order.courier?.assignmentStatus)) {
        return res.status(409).json({ success: false, message: 'Cannot unassign a courier after pickup.' });
      }
      order.courier = { assignmentStatus: 'unassigned' };
      await order.save();
      return res.json(formatOrder(order));
    }

    if (!order.courier?.courierId) {
      return res.status(409).json({ success: false, message: 'Assign a courier before updating delivery progress.' });
    }
    const currentStage = order.courier.assignmentStatus;
    if (nextCourierStatus === currentStage) return res.json(formatOrder(order));
    const allowedNext = { assigned: 'picked_up', picked_up: 'en_route', en_route: 'arrived', arrived: 'delivered' };
    if (allowedNext[currentStage] !== nextCourierStatus) {
      return res.status(409).json({ success: false, message: 'Update delivery stages in order: pickup, on the way, arrival, then delivery.' });
    }

    order.courier.assignmentStatus = nextCourierStatus;
    if (nextCourierStatus === 'picked_up') {
      order.courier.pickedUpAt = order.courier.pickedUpAt || new Date();
      if (order.status === 'Pending' || order.status === 'Preparing') {
        order.status = 'Ready for Collection';
        order.pickupReadyAt = order.pickupReadyAt || new Date();
      }
    } else if (nextCourierStatus === 'en_route') {
      order.courier.pickedUpAt = order.courier.pickedUpAt || new Date();
      if (order.status === 'Pending' || order.status === 'Preparing') {
        order.status = 'Ready for Collection';
        order.pickupReadyAt = order.pickupReadyAt || new Date();
      }
    } else if (nextCourierStatus === 'arrived') {
      order.courier.arrivedAt = order.courier.arrivedAt || new Date();
      order.courier.arrivalNotifiedAt = order.courier.arrivalNotifiedAt || new Date();
    } else if (nextCourierStatus === 'delivered') {
      order.courier.deliveredAt = new Date();
      if (order.courier.liveLocation) order.courier.liveLocation.isLive = false;
      order.status = 'Completed';
      order.completedAt = order.completedAt || new Date();
      order.completionMethod = order.completionMethod || 'courier';
    }

    await order.save();
    const customerMessages = {
      picked_up: `${order.courier.name} collected order #${order.orderCode} from ${order.shopName}.`,
      en_route: `${order.courier.name} is on the way with order #${order.orderCode}.`,
      arrived: `${order.courier.name} has arrived at your delivery point with order #${order.orderCode}.`,
      delivered: `Order #${order.orderCode} has been marked delivered.`,
    };
    if (customerMessages[nextCourierStatus]) {
      await createNotification(
        order.customerId,
        nextCourierStatus === 'arrived' ? 'Courier arrived' : 'Delivery update',
        customerMessages[nextCourierStatus],
        { orderId: order._id, orderCode: order.orderCode, assignmentStatus: nextCourierStatus, link: '/food' },
        'food_order'
      ).catch(() => {});
    }
    return res.json(formatOrder(order));
  } catch (error) { return next(error); }
};

export const sendCourierMessage = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const order = validId(req.params.id) ? await FoodOrder.findById(req.params.id) : null;
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    const uid = userId(req);
    const role = uid === order.courier?.courierId ? 'courier' : uid === order.customerId ? 'customer' : '';
    if (!role || order.fulfilment !== 'delivery' || !['assigned', 'picked_up', 'en_route', 'arrived'].includes(order.courier?.assignmentStatus) || ['Completed', 'Cancelled'].includes(order.status)) {
      return res.status(409).json({ message: 'Delivery messaging is available to the customer and assigned courier during an active delivery.' });
    }
    const message = cleanText(req.body.message, 241);
    if (!message || message.length > 240) return res.status(400).json({ message: 'Enter a message of up to 240 characters.' });
    const updated = await FoodOrder.findByIdAndUpdate(order._id, {
      $push: { deliveryMessages: { $each: [{ senderId: uid, senderRole: role, text: message, createdAt: new Date() }], $slice: -40 } },
    }, { new: true });
    const recipient = role === 'courier' ? order.customerId : order.courier.courierId;
    await createNotification(recipient, 'Delivery message', `Order #${order.orderCode}: ${message}`, {
      orderId: order._id, link: role === 'courier' ? '/food/orders' : '/food',
    }, 'food_order').catch(() => {});
    return res.json(formatOrder(updated));
  } catch (error) { return next(error); }
};

export const updateCourierEta = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const minutes = Number(req.body.minutes);
    if (!validId(req.params.id) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      return res.status(400).json({ message: 'Enter an ETA from 1 to 1,440 minutes.' });
    }
    const order = await FoodOrder.findOneAndUpdate({
      _id: req.params.id, fulfilment: 'delivery', 'courier.courierId': userId(req),
      'courier.assignmentStatus': { $in: ['assigned', 'picked_up', 'en_route', 'arrived'] },
      status: { $nin: ['Completed', 'Cancelled'] },
    }, { $set: { 'courier.etaMinutes': minutes, 'courier.etaUpdatedAt': new Date() } }, { new: true });
    if (!order) return res.status(409).json({ message: 'Only the assigned courier can update an active delivery ETA.' });
    await createNotification(order.customerId, 'Delivery ETA updated', `The driver estimates ${minutes} minutes for order #${order.orderCode}.`, { orderId: order._id, link: '/food/orders' }, 'food_order').catch(() => {});
    return res.json(formatOrder(order));
  } catch (error) { return next(error); }
};

export const updateCourierLiveLocation = async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!validId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found.' });
    const order = await FoodOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    const currentUid = userId(req);
    const shop = validId(order.shopId) ? await Shop.findById(order.shopId).select('ownerId').lean() : null;
    const isAssignedCourier = Boolean(order.courier?.courierId && order.courier.courierId === currentUid);
    const isDispatchingShopOwner = Boolean(
      shop && String(shop.ownerId || '') === currentUid && order.courier?.assignedBy === currentUid
    );
    if (!isAssignedCourier && !isDispatchingShopOwner) {
      return res.status(403).json({ success: false, message: 'Only the assigned courier can share live GPS for this job.' });
    }
    if (
      order.fulfilment !== 'delivery'
      || !ACTIVE_COURIER_STATUSES.includes(order.courier?.assignmentStatus)
      || ['Completed', 'Cancelled'].includes(order.status)
    ) {
      return res.status(409).json({ success: false, message: 'Live GPS can only be shared during an active assigned delivery job.' });
    }

    if (req.body.isLive === false) {
      if (!order.courier.liveLocation) order.courier.liveLocation = {};
      order.courier.liveLocation.isLive = false;
      order.courier.liveLocation.updatedAt = new Date();
      await order.save();
      return res.json(formatOrder(order));
    }

    const coords = sanitizeCoords(req.body);
    if (!coords) {
      return res.status(400).json({ success: false, message: 'Valid GPS coordinates are required.' });
    }
    const accuracy = req.body.accuracy !== undefined && req.body.accuracy !== null ? Number(req.body.accuracy) : undefined;
    if (accuracy !== undefined && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 250)) {
      return res.status(400).json({ success: false, message: 'Phone GPS signal is too weak to broadcast yet.' });
    }
    const heading = req.body.heading !== undefined && req.body.heading !== null && Number.isFinite(Number(req.body.heading))
      ? Number(req.body.heading)
      : undefined;

    order.courier.liveLocation = {
      lat: coords.lat,
      lng: coords.lng,
      ...(accuracy !== undefined ? { accuracy: Math.round(accuracy) } : {}),
      ...(heading !== undefined ? { heading } : {}),
      isLive: true,
      updatedAt: new Date(),
    };
    if (order.courier.assignmentStatus === 'assigned' || order.courier.assignmentStatus === 'picked_up') {
      order.courier.assignmentStatus = 'en_route';
      order.courier.pickedUpAt = order.courier.pickedUpAt || new Date();
    }

    let sendArrivalAlert = false;
    if (validCoords(order.deliveryCoordinates)) {
      const distKm = haversineDistanceKm(coords, order.deliveryCoordinates);
      if (distKm !== null && distKm <= 0.15 && !order.courier.arrivalNotifiedAt) {
        order.courier.arrivalNotifiedAt = new Date();
        order.courier.arrivedAt = order.courier.arrivedAt || new Date();
        order.courier.assignmentStatus = 'arrived';
        sendArrivalAlert = true;
      }
    }

    await order.save();
    if (sendArrivalAlert) {
      await createNotification(
        order.customerId,
        'Courier arrived nearby',
        `${order.courier.name || 'Your courier'} is arriving at your delivery address for order #${order.orderCode}.`,
        { orderId: order._id, orderCode: order.orderCode, assignmentStatus: 'arrived', link: '/food' },
        'food_order'
      ).catch(() => {});
    }
    return res.json(formatOrder(order));
  } catch (error) { return next(error); }
};
