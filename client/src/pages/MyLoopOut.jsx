import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Helmet } from 'react-helmet-async';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, Search,
  AlertTriangle, Clock3, MapPin, MessageCircle, PackageCheck, RefreshCw, ShoppingBag, Sparkles,
  Star, UtensilsCrossed, X
} from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { requestCancellationReason } from '../utils/requestCancellationReason';
import { getBarberBookingDetails, isBarberBooking as isBarberBookingRecord } from '../utils/barberBookingDetails';
import { getCarWashBookingDetails, isCarWashBooking as isCarWashBookingRecord } from '../utils/carWashBookingDetails';
import { rateShop, subscribeToOrders, updateOrderStatus } from '../services/lunchService';
import RatingModal from '../components/RatingModal';
import BookingRequestDetails from '../components/BookingRequestDetails';
import { parseBookingMessageDetails } from '../utils/bookingMessageDetails';
import { isDirectPayAccommodation } from '../utils/listingDisplay';

const BOOKING_STEPS = ['Request sent', 'Confirmed', 'In progress', 'Complete'];
const FOOD_STEPS = ['Order sent', 'Preparing', 'Ready', 'Complete'];
const GOODS_STEPS = ['Requested', 'Accepted', 'Ready', 'Collected'];

const normalizedStatus = (status) => String(status || 'pending').trim().toLowerCase().replace(/[\s-]+/g, '_');
const isCancelled = (status) => ['cancelled', 'canceled', 'declined', 'rejected'].includes(normalizedStatus(status));
const isComplete = (status) => ['completed', 'complete', 'collected', 'delivered', 'done'].includes(normalizedStatus(status));
const activityCategory = (item) => {
  if (item.kind === 'booking') return item.resourceType === 'listing' ? 'stays' : item.resourceType === 'event' ? 'events' : 'helpers';
  if (item.kind === 'taxi') return 'rides';
  if (item.kind === 'moving') return 'deliveries';
  return item.kind;
};
const scheduledTime = (item) => {
  const raw = item.raw || {};
  const value = item.kind === 'booking' ? raw.startDate || raw.date
    : item.kind === 'shuttle' ? raw.shuttleRef?.departureAt || raw.shuttleRef?.departureDate
    : raw.scheduledFor || raw.scheduledAt || raw.pickupDate;
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
};
const paymentLabel = (item) => {
  if (item.directPay) return 'Payment arranged directly with the host';
  const status = item.raw?.paymentStatus;
  if (typeof status === 'string' && status.trim()) return 'Payment: ' + status.replaceAll('_', ' ');
  if (item.kind === 'shuttle' && normalizedStatus(item.status) === 'paid') return 'Payment confirmed';
  return item.price != null ? 'Payment status not recorded here' : '';
};
const isWhatsAppBookingMessage = (message) => {
  if (typeof message !== 'string' || !message.trim()) return false;
  return /https?:\/\/(?:api\.)?whatsapp\.com\/send|https?:\/\/(?:www\.)?wa\.me\//i.test(message) ||
    (/\*[^\n*]*(?:booking|service details|client details)[^\n*]*\*/i.test(message) && /\*ACTION REQUIRED\*/i.test(message));
};

function bookingStep(status) {
  const value = normalizedStatus(status);
  if (['completed', 'complete'].includes(value)) return 3;
  if (['work_completed', 'ongoing', 'in_progress', 'enroute', 'assigned'].includes(value)) return 2;
  if (['confirmed', 'approved', 'accepted'].includes(value)) return 1;
  return 0;
}

function foodStep(status) {
  const value = normalizedStatus(status);
  if (['completed', 'complete', 'collected', 'delivered', 'done'].includes(value)) return 3;
  if (['ready_for_collection', 'ready', 'out_for_delivery', 'enroute', 'driver_assigned'].includes(value)) return 2;
  if (['preparing', 'processing', 'cooking'].includes(value)) return 1;
  return 0;
}

function formatDate(value) {
  if (!value) return 'Date to be confirmed';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date to be confirmed';
  return date.toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function normalizeBooking(booking) {
  const resourceType = booking.listing ? 'listing' : booking.helper ? 'helper' : booking.event ? 'event' : 'service';
  const resource = booking.listing || booking.helper || booking.service || booking.event || {};
  const owner = resource.userRef || resource.creator || {};
  const status = booking.status || 'pending';
  return {
    id: String(booking._id || booking.id || ''),
    kind: 'booking',
    raw: booking,
    title: resource.name || resource.title || 'Service booking',
    resourceType,
    resourceId: String(resource._id || booking.itemId || ''),
    image: resource.imageUrls?.[0] || resource.images?.[0] || resource.image || '',
    status,
    step: bookingStep(status),
    date: formatDate(booking.startDate || booking.date || booking.createdAt),
    location: booking.address || resource.address || resource.location || '',
    provider: owner.username || resource.ownerName || resource.name || 'Your provider',
    providerId: String(owner._id || owner.id || resource.userRef || resource.creator || ''),
    price: booking.totalPrice || booking.totalAmount || booking.price || resource.regularPrice || resource.price || null,
    needsAction: normalizedStatus(status) === 'work_completed',
    completed: isComplete(status),
    cancelled: isCancelled(status),
    isReviewed: Boolean(booking.isReviewed),
    directPay: Boolean(booking.listing && isDirectPayAccommodation(booking.listing)),
  };
}

function isInsideBookingCancellationWindow(booking) {
  const startsAt = new Date(booking?.startDate || booking?.date).getTime();
  return Number.isFinite(startsAt) && Date.now() <= startsAt - 48 * 60 * 60 * 1000;
}

function normalizeFoodOrder(order) {
  const status = order.status || 'Pending';
  const fulfillment = order.fulfilment || order.type || 'pickup';
  const items = order.items || (order.mealName ? [{ name: order.mealName, quantity: order.qty || 1 }] : []);
  return {
    id: String(order._id || order.id || order.orderId || ''),
    kind: 'food',
    raw: order,
    title: order.shopName || order.shop?.name || 'Local food order',
    image: order.shopImage || '',
    status,
    step: foodStep(status),
    date: formatDate(order.createdAt || order.date || order.scheduledFor),
    location: fulfillment === 'delivery' ? order.deliveryAddress : '',
    fulfillment,
    items,
    price: order.totalAmount || order.total || order.grandTotal || order.price || null,
    needsAction: normalizedStatus(status) === 'ready_for_collection',
    completed: isComplete(status),
    cancelled: isCancelled(status),
  };
}

function normalizeGoodsOrder(order) {
  const status = order.status || 'Requested';
  const step = ['Accepted', 'Ready for Collection', 'Completed'].indexOf(status);
  return {
    id: String(order._id || order.id || ''), kind: 'goods', raw: order,
    title: order.title || 'Marketplace item', image: order.image || '', status,
    step: status === 'Completed' ? 3 : Math.max(0, step), date: formatDate(order.createdAt),
    location: '', price: order.price, role: order.role || 'buyer',
    buyerName: order.buyer?.username || 'Buyer', sellerName: order.seller?.username || 'Seller',
    issueReports: Array.isArray(order.issueReports) ? order.issueReports : [],
    needsAction: (order.role === 'seller' && status === 'Requested') || (order.role === 'buyer' && status === 'Ready for Collection'),
    completed: status === 'Completed', cancelled: status === 'Cancelled',
  };
}

function normalizeServiceActivity(record, kind) {
  const id = String(record._id || record.id || '');
  const status = record.status || 'pending';
  const value = normalizedStatus(status);
  const quoteStatus = normalizedStatus(record.quoteStatus);
  const cancelled = isCancelled(status);
  const completed = isComplete(status) || ['service_completed', 'paid'].includes(value);
  const role = kind === 'moving' ? 'Requester' : kind === 'roadside' ? 'Customer' : '';
  let title = '';
  let date = kind === 'shuttle' ? record.shuttleRef?.departureDate || record.shuttleRef?.departureAt || record.createdAt : record.createdAt || record.requestedAt || record.scheduledFor;
  let location = '';
  let price = null;
  let pricePrefix = 'R';
  let summary = '';
  let nextStep = '';
  let needsAction = false;
  let resourceType = kind;

  if (kind === 'taxi') {
    title = `${record.pickup?.address || 'Pickup'} → ${record.destination?.address || 'Destination'}`;
    location = record.pickup?.address || '';
    price = record.fareConfirmed ?? record.fareEstimate;
    if (record.fareConfirmed == null) pricePrefix = 'Est. R';
    summary = record.status === 'searching' ? 'Taxi ride request' : record.driverRef?.username ? `Driver: ${record.driverRef.username}` : 'Taxi ride';
    if (value === 'searching') nextStep = 'LoopOut is looking for an available driver.';
    else if (value === 'accepted' || value === 'driver_arriving') nextStep = record.fareConfirmed != null && !record.fareAcceptedByPassenger ? 'Review the driver’s fare before the trip starts.' : 'Your driver is on the way.';
    else if (value === 'in_progress') nextStep = 'Your ride is in progress.';
    else if (value === 'unmatched') { nextStep = 'No driver accepted this request. Try requesting again.'; needsAction = true; }
    needsAction = value === 'unmatched' || (['accepted', 'driver_arriving'].includes(value) && record.fareConfirmed != null && !record.fareAcceptedByPassenger);
    resourceType = 'taxi';
  } else if (kind === 'shuttle') {
    title = record.shuttleRef?.destination || record.shuttleRef?.title || 'Shuttle seat booking';
    location = [record.pickupLocation, record.dropoffLocation || record.destinationStop].filter(Boolean).join(' → ');
    price = record.totalPrice;
    summary = `${Number(record.seatsBooked || 1)} seat${Number(record.seatsBooked || 1) === 1 ? '' : 's'}${record.shuttleRef?.departureTime ? ` · Departs ${record.shuttleRef.departureTime}` : ''}`;
    if (value === 'pending_approval') nextStep = 'Waiting for the shuttle driver to approve your seat.';
    else if (value === 'approved') nextStep = 'Your seat is approved. Check the ticket for payment and boarding details.';
    else if (value === 'payment_reported') nextStep = 'Your payment report is waiting for confirmation.';
    else if (value === 'paid') nextStep = 'Your booking is paid. Keep your boarding pass ready.';
    resourceType = 'shuttle';
  } else if (kind === 'moving') {
    title = `Moving delivery · ${record.itemDescription || 'Transport request'}`;
    location = [record.pickupAddress, record.dropoffAddress].filter(Boolean).join(' → ');
    price = record.finalPrice ?? record.quoteAmount;
    summary = 'Moving delivery request';
    if (value === 'pending') nextStep = 'Waiting for the driver to respond.';
    else if (value === 'accepted' && quoteStatus === 'pending') { nextStep = 'A quote is ready. Review it before the driver travels.'; needsAction = true; }
    else if (value === 'accepted' && quoteStatus === 'not_proposed') nextStep = 'The driver accepted. Waiting for their quote.';
    else if (value === 'accepted') nextStep = 'Quote approved. Coordinate pickup with your driver.';
    else if (value === 'in_progress') nextStep = 'Your moving delivery is in progress.';
    else if (value === 'declined') nextStep = 'The driver declined this request.';
    resourceType = 'moving';
  } else {
    const issue = record.description || record.issueType || 'Roadside assistance';
    title = `${record.serviceType === 'mechanic' ? 'Car mechanic' : 'Roadside tire help'} · ${issue}`;
    location = record.address || '';
    price = record.quoteAmount ?? (Number(record.budget) > 0 ? record.budget : null);
    summary = record.vehicleType ? `${record.vehicleType}${record.spareWheelStatus && record.spareWheelStatus !== 'not-applicable' ? ` · Spare wheel: ${record.spareWheelStatus}` : ''}` : 'Roadside service request';
    if (value === 'searching') nextStep = 'Looking for a nearby verified professional.';
    else if (value === 'accepted' && quoteStatus === 'pending') { nextStep = 'A quote is ready. Approve it before the provider travels.'; needsAction = true; }
    else if (value === 'accepted' && quoteStatus === 'not_submitted') nextStep = 'A professional accepted. Waiting for their quote.';
    else if (value === 'accepted' && quoteStatus === 'approved') nextStep = 'Quote approved. The professional can travel to you.';
    else if (value === 'enroute') nextStep = 'The professional is on the way.';
    else if (value === 'ongoing') nextStep = 'Your roadside service is in progress.';
    else if (value === 'unmatched') { nextStep = 'No professional accepted this request.'; needsAction = true; }
    resourceType = 'roadside';
  }

  return {
    id, kind, raw: record, title, resourceType, status, image: '',
    step: completed ? 3 : ['in_progress', 'ongoing', 'enroute', 'driver_arriving'].includes(value) ? 2 : ['accepted', 'approved', 'paid', 'payment_reported'].includes(value) ? 1 : 0,
    date: formatDate(date), location, price, pricePrefix, summary, nextStep, role, needsAction,
    completed, cancelled, isReviewed: Boolean(record.passengerRating || record.ratingStars),
  };
}

function ProgressSteps({ labels, current, cancelled = false, tone = 'rose' }) {
  if (cancelled) {
    return <p className="rounded-xl bg-gray-100 px-3 py-2 text-xs font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-300">This booking was cancelled.</p>;
  }

  const activeClass = tone === 'amber' ? 'bg-amber-500 ring-amber-500/15' : tone === 'blue' ? 'bg-blue-600 ring-blue-600/15' : 'bg-rose-500 ring-rose-500/15';
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="Progress">
      {labels.map((label, index) => {
        const passed = index < current;
        const selected = index === current;
        return (
          <li key={label} className="min-w-0 text-center">
            <span className={`mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-black ${passed ? 'bg-emerald-500 text-white' : selected ? `${activeClass} text-white ring-4` : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500'}`}>
              {passed ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span className={`block truncate text-[9px] font-bold sm:text-[10px] ${selected ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ActivityCard({ item, busy, onComplete, onRate, onOpen, onMessage, onCancel, onGoodsStatus, onReportIssue }) {
  const isFood = item.kind === 'food';
  const isGoods = item.kind === 'goods';
  const isServiceActivity = ['taxi', 'shuttle', 'moving', 'roadside'].includes(item.kind);
  const isBarberBooking = item.kind === 'booking' && isBarberBookingRecord(item.raw || {});
  const barberBookingDetails = getBarberBookingDetails(item.raw || {});
  const isCarWash = item.kind === 'booking' && isCarWashBookingRecord(item.raw || {});
  const carWashDetails = isCarWash ? getCarWashBookingDetails(item.raw || {}) : null;
  const requestMessageDetails = parseBookingMessageDetails(item.raw?.message);
  const needsRating = item.completed && (isFood ? !item.raw.isRated : item.kind === 'booking' && !item.isReviewed);
  const actionText = isServiceActivity ? (normalizedStatus(item.status) === 'unmatched' ? 'View request' : item.needsAction ? item.kind === 'taxi' ? 'Review fare' : 'Review quote' : item.kind === 'taxi' ? 'Open taxi ride' : item.kind === 'shuttle' ? 'Open boarding pass' : item.kind === 'moving' ? 'Track delivery' : 'Open service request') : item.needsAction
    ? (isFood ? (item.fulfillment === 'delivery' ? 'Confirm delivery received' : 'I collected this order') : 'Confirm complete & rate')
    : needsRating ? (isFood ? 'Rate this order' : isBarberBookingRecord(item.raw) && item.raw?.selectedPerformer ? `Rate ${item.raw.selectedPerformer}` : 'Rate your provider') : isFood ? 'View food orders' : isGoods ? 'Item request' : 'View details';

  return (
    <motion.article layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 overflow-hidden rounded-2xl bg-white p-4 dark:bg-gray-900 sm:p-5">
      <div className="flex items-start gap-3">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-2xl ${isFood ? 'bg-amber-50 dark:bg-amber-950/50' : 'bg-rose-50 dark:bg-rose-950/50'}`}>
          {item.image ? <img src={item.image} alt="" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : isFood ? <UtensilsCrossed className="h-5 w-5 text-amber-600" /> : isGoods ? <ShoppingBag className="h-5 w-5 text-rose-600" /> : <CalendarDays className="h-5 w-5 text-rose-600" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-sm font-black text-slate-900 dark:text-white">{item.title}</h2>
            <span className={`rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-wide ${isFood ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' : isServiceActivity ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'}`}>
              {isFood ? item.fulfillment === 'delivery' ? 'Delivery' : 'Collection' : isGoods ? `Marketplace · ${item.role}` : isServiceActivity ? item.kind === 'taxi' ? 'Taxi' : item.kind === 'shuttle' ? 'Shuttle' : item.kind === 'moving' ? 'Moving delivery' : 'Roadside help' : item.resourceType}
            </span>
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-gray-400">{item.date}</p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-gray-400">
            {isFood ? (item.items.length ? item.items.map((entry) => `${entry.quantity || entry.qty || 1}× ${entry.name || entry.title || 'Item'}`).join(', ') : `Order #${item.id.slice(-6).toUpperCase()}`) : isGoods ? `With ${item.role === 'seller' ? item.buyerName : item.sellerName}` : isServiceActivity ? item.summary : `With ${item.provider}`}
          </p>
        </div>
        {item.price != null && <span className="max-w-[38%] shrink-0 truncate text-right text-xs font-black text-slate-800 dark:text-gray-200">{item.pricePrefix || 'R'}{Number(item.price).toLocaleString('en-ZA', { maximumFractionDigits: 2 })}</span>}
      </div>

      {item.location && <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-gray-400"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{item.location}</span></p>}
      {paymentLabel(item) && <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{paymentLabel(item)}</p>}
      {(isBarberBooking || isCarWash || (item.kind === 'booking' && requestMessageDetails.length > 0) || (isGoods && item.issueReports.some((issue) => issue.status === 'Open'))) && (
        <details className="mt-3 rounded-xl bg-slate-50 p-3 dark:bg-gray-800/60">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">Booking details</summary>
          <div className="pt-1">

      {isBarberBooking && requestMessageDetails.length === 0 && <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl bg-blue-50/70 p-3 text-[11px] text-slate-700 dark:bg-blue-950/20 dark:text-gray-200 sm:grid-cols-2">
        <span>👤 Member: {barberBookingDetails.selectedPerformer || 'Any available member'}</span>
        {barberBookingDetails.serviceDuration && <span>⏱️ Duration: {barberBookingDetails.serviceDuration}</span>}
        {barberBookingDetails.selectedHaircut && <span>✂️ Haircut: {barberBookingDetails.selectedHaircut}</span>}
        {barberBookingDetails.beardGrooming && <span>🧔 Beard grooming: {barberBookingDetails.beardGrooming}</span>}
        {barberBookingDetails.foodProvided && <span>🍽️ Food: {barberBookingDetails.foodProvided === 'yes' ? 'Provided' : 'Not provided'}</span>}
        {barberBookingDetails.electricityProvided && <span>⚡ Electricity: {barberBookingDetails.electricityProvided === 'yes' ? 'Available' : 'Not available'}</span>}
        {barberBookingDetails.specialRequirements && <span className="truncate sm:col-span-2" title={barberBookingDetails.specialRequirements}>📝 Special request: {barberBookingDetails.specialRequirements}</span>}
      </div>}

      {isCarWash && carWashDetails && requestMessageDetails.length === 0 && <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl bg-cyan-50/70 p-3 text-[11px] text-slate-700 dark:bg-cyan-950/20 dark:text-gray-200 sm:grid-cols-2">
        {carWashDetails.vehicleType && <span>🚗 Type: {carWashDetails.vehicleType}</span>}
        {(carWashDetails.vehicleMake || carWashDetails.vehicleModel) && <span>🚘 Vehicle: {[carWashDetails.vehicleMake, carWashDetails.vehicleModel].filter(Boolean).join(' ')}</span>}
        {carWashDetails.selectedServices && <span>🧼 Package: {carWashDetails.selectedServices}</span>}
        {carWashDetails.waterSource && <span>💧 Water: {carWashDetails.waterSource}</span>}
        {carWashDetails.electricityAccess && <span>⚡ Electricity: {carWashDetails.electricityAccess === 'yes' ? 'Client provides' : 'Not required'}</span>}
        {carWashDetails.specialRequirements && <span className="truncate sm:col-span-2" title={carWashDetails.specialRequirements}>📝 Note: {carWashDetails.specialRequirements}</span>}
      </div>}

      {item.kind === 'booking' && requestMessageDetails.length > 0 && <BookingRequestDetails message={item.raw?.message} compact maxEntries={4} />}

      {isGoods && item.issueReports.some((issue) => issue.status === 'Open') && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><span className="inline-flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />Issue reported · {item.issueReports.find((issue) => issue.status === 'Open')?.category}</span><p className="mt-1 font-medium">This report is saved with the request and shared with both parties.</p></div>}
          </div>
        </details>
      )}

      <div className="mt-4 rounded-2xl bg-slate-50 p-3 dark:bg-gray-950/70">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-gray-400">{item.cancelled ? 'Status' : 'Progress'}</span>
          <span className={`min-w-0 max-w-[58%] truncate rounded-full px-2.5 py-1 text-right text-[9px] font-black uppercase tracking-wide ${item.cancelled ? 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300' : item.needsAction ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300' : item.completed ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-200 text-slate-700 dark:bg-gray-800 dark:text-gray-300'}`}>
            {item.cancelled ? 'Cancelled' : item.needsAction ? 'Needs your attention' : item.completed ? 'Complete' : String(item.status).replaceAll('_', ' ')}
          </span>
        </div>
        <ProgressSteps labels={isFood ? FOOD_STEPS : isGoods ? GOODS_STEPS : item.kind === 'taxi' ? ['Requested', 'Driver found', 'On the way', 'Complete'] : item.kind === 'shuttle' ? ['Requested', 'Approved', 'Boarding', 'Complete'] : item.kind === 'moving' || item.kind === 'roadside' ? ['Requested', 'Accepted', 'In progress', 'Complete'] : normalizedStatus(item.status) === 'work_completed' ? ['Request sent', 'Confirmed', 'Work submitted', 'Confirmed complete'] : BOOKING_STEPS} current={item.step} cancelled={item.cancelled} tone={isFood ? 'amber' : isServiceActivity ? 'blue' : 'rose'} />
      </div>

      {isServiceActivity && item.nextStep && <p className={`mt-3 rounded-xl px-3 py-2.5 text-[11px] font-semibold ${item.needsAction ? 'bg-violet-50 text-violet-800 dark:bg-violet-950/30 dark:text-violet-200' : 'bg-blue-50 text-blue-800 dark:bg-blue-950/30 dark:text-blue-200'}`}>{item.nextStep}</p>}
      {item.kind === 'booking' && item.needsAction && <p className="mt-3 text-xs font-medium text-violet-700 dark:text-violet-300">Review the work and confirm completion when it is done.</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {item.needsAction && !isServiceActivity && <p className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300"><Clock3 className="h-3.5 w-3.5 shrink-0" />{isFood && item.fulfillment !== 'delivery' ? 'Please confirm after collection. Ready orders close automatically after 2 hours.' : isFood ? 'Confirm when your delivery has arrived.' : isGoods ? item.role === 'seller' ? 'Review the buyer’s request.' : 'Confirm after you collect the item.' : 'The provider marked the work complete.'}</p>}
        {isGoods ? <div className="ml-auto flex flex-wrap justify-end gap-2">{item.role === 'seller' && item.status === 'Requested' && <button type="button" disabled={busy} onClick={() => onGoodsStatus(item, 'Accepted')} className="min-h-10 rounded-xl bg-rose-600 px-3 py-2 text-[10px] font-black uppercase text-white">Accept</button>}{item.role === 'seller' && item.status === 'Accepted' && <button type="button" disabled={busy} onClick={() => onGoodsStatus(item, 'Ready for Collection')} className="min-h-10 rounded-xl bg-rose-600 px-3 py-2 text-[10px] font-black uppercase text-white">Mark ready</button>}{item.role === 'buyer' && item.status === 'Ready for Collection' && <button type="button" disabled={busy} onClick={() => onGoodsStatus(item, 'Completed')} className="min-h-10 rounded-xl bg-rose-600 px-3 py-2 text-[10px] font-black uppercase text-white">Confirm collected</button>}{['Requested', 'Accepted'].includes(item.status) && <button type="button" disabled={busy} onClick={() => onCancel(item)} className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-[10px] font-black uppercase text-slate-600 dark:border-gray-700 dark:text-gray-300">Cancel</button>}</div> : <button type="button" disabled={busy} onClick={() => isServiceActivity ? onOpen(item) : needsRating ? onRate(item) : item.needsAction ? onComplete(item) : onOpen(item)} className={`ml-auto inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-wide transition active:scale-95 disabled:opacity-60 ${item.needsAction ? 'bg-rose-600 text-white hover:bg-rose-700' : needsRating ? 'bg-amber-500 text-white hover:bg-amber-600' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800'}`}>
          {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : needsRating ? <Star className="h-3.5 w-3.5" /> : item.needsAction ? <CheckCircle2 className="h-3.5 w-3.5" /> : isFood ? <ShoppingBag className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
          {actionText}
        </button>}
        {item.kind === 'booking' && (item.needsAction || needsRating) && <button type="button" onClick={() => onOpen(item)} className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-600 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">View details</button>}
      </div>
      {item.kind === 'booking' && !item.completed && !item.cancelled && <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        {!['ongoing', 'work_completed', 'completed', 'declined'].includes(normalizedStatus(item.status)) && <>
          <span className="mr-auto text-[10px] text-slate-500 dark:text-gray-400">{isInsideBookingCancellationWindow(item.raw) ? 'Cancel up to 48 hours before the scheduled start.' : 'The 48-hour cancellation window has closed.'}</span>
          <button type="button" disabled={!isInsideBookingCancellationWindow(item.raw) || busy} onClick={() => onCancel(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[10px] font-black uppercase text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800">{isInsideBookingCancellationWindow(item.raw) ? 'Cancel' : 'Cancel closed'}</button>
        </>}
        {item.kind === 'booking' && (item.needsAction || needsRating) && <button type="button" onClick={() => onOpen(item)} className="min-h-9 rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-gray-300 dark:hover:bg-gray-800">View details</button>}
        {item.providerId && <button type="button" onClick={() => onMessage(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[10px] font-black uppercase text-slate-600 hover:bg-slate-100 dark:text-gray-300 dark:hover:bg-gray-800"><MessageCircle className="h-3.5 w-3.5" />Message provider</button>}
      </div>}
      {isFood && ['pending', 'preparing'].includes(normalizedStatus(item.status)) && <div className="mt-2 flex flex-wrap items-center justify-end gap-2"><span className="mr-auto text-[10px] text-slate-500 dark:text-gray-400">Cancel before the shop marks your order ready.</span><button type="button" disabled={busy} onClick={() => onCancel(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[10px] font-black uppercase text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800">Cancel order</button></div>}
      {isGoods && <div className="mt-2 flex flex-wrap justify-end gap-1"><button type="button" disabled={busy} onClick={() => onMessage(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[10px] font-black uppercase text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800"><MessageCircle className="h-3.5 w-3.5" />Message {item.role === 'seller' ? 'buyer' : 'seller'}</button>{!item.cancelled && !item.issueReports.some((issue) => issue.status === 'Open') && <button type="button" disabled={busy} onClick={() => onReportIssue(item)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[10px] font-black uppercase text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-300 dark:hover:bg-amber-950/30"><AlertTriangle className="h-3.5 w-3.5" />Report a problem</button>}</div>}
    </motion.article>
  );
}

export default function MyLoopOut() {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useSelector((state) => state.user || {});
  const [bookings, setBookings] = useState([]);
  const [orders, setOrders] = useState([]);
  const [goodsOrders, setGoodsOrders] = useState([]);
  const [serviceActivities, setServiceActivities] = useState([]);
  const [serviceLoading, setServiceLoading] = useState(true);
  const [serviceError, setServiceError] = useState('');
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [bookingError, setBookingError] = useState('');
  const [orderError, setOrderError] = useState('');
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
  const [detailsBooking, setDetailsBooking] = useState(null);
  const [ratingBooking, setRatingBooking] = useState(null);
  const [ratingOrder, setRatingOrder] = useState(null);
  const [foodRating, setFoodRating] = useState(5);
  const [foodComment, setFoodComment] = useState('');
  const [foodRatingError, setFoodRatingError] = useState('');
  const [issueOrder, setIssueOrder] = useState(null);
  const [issueCategory, setIssueCategory] = useState('Item not as described');
  const [issueDetails, setIssueDetails] = useState('');
  const [issueError, setIssueError] = useState('');
  const previousStatuses = useRef(null);

  const userId = currentUser?._id || currentUser?.id;

  useEffect(() => {
    const requestedBookingId = location.state?.reviewBookingId;
    if (!requestedBookingId || bookingsLoading) return;
    const bookingToReview = bookings.find((item) => item.id === String(requestedBookingId) && item.completed && !item.isReviewed);
    if (bookingToReview) {
      setRatingBooking({ ...bookingToReview.raw, id: bookingToReview.id, type: bookingToReview.resourceType, itemId: bookingToReview.resourceId, title: bookingToReview.title, proName: bookingToReview.provider });
    } else if (bookings.some((item) => item.id === String(requestedBookingId) && item.isReviewed)) {
      setNotice('You have already reviewed this completed booking.');
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [bookings, bookingsLoading, location.pathname, location.state, navigate]);

  const loadBookings = useCallback(async (signal) => {
    if (!userId) return;
    setBookingsLoading(true);
    setBookingError('');
    try {
      const response = await authenticatedFetch(`/api/bookings/user/${userId}`, { signal });
      if (!response.ok) throw new Error('Could not load your bookings. Please try again.');
      const data = await response.json();
      const next = (Array.isArray(data) ? data : []).map(normalizeBooking).filter((item) => item.id);
      if (previousStatuses.current) {
        const changed = next.find((item) => previousStatuses.current[`booking:${item.id}`] && previousStatuses.current[`booking:${item.id}`] !== String(item.status));
        if (changed) setNotice(`Update: ${changed.title} is now ${String(changed.status).replaceAll('_', ' ')}.`);
      }
      setBookings(next);
    } catch (error) {
      if (error.name !== 'AbortError') setBookingError(error.message || 'Could not load bookings.');
    } finally {
      if (!signal?.aborted) setBookingsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setBookingsLoading(false);
      setOrdersLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    loadBookings(controller.signal);
    setOrdersLoading(true);
    const unsubscribe = subscribeToOrders((data, error) => {
      if (!active) return;
      if (error) {
        setOrderError(error.message || 'Could not load food orders.');
        setOrders([]);
      } else {
        setOrderError('');
        const next = (Array.isArray(data) ? data : [])
          .filter((order) => String(order.customerId || '') === String(userId))
          .map(normalizeFoodOrder)
          .filter((order) => order.id);
        const changed = next.find((item) => previousStatuses.current?.[`food:${item.id}`] && previousStatuses.current[`food:${item.id}`] !== String(item.status));
        if (changed) setNotice(`Update: your order from ${changed.title} is now ${changed.status}.`);
        setOrders(next);
      }
      setOrdersLoading(false);
    });

    const loadGoods = async () => {
      try {
        const response = await authenticatedFetch('/api/sell/orders');
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Could not load marketplace requests.');
        const next = (payload.data || []).map(normalizeGoodsOrder).filter((item) => item.id);
        const changed = next.find((item) => previousStatuses.current?.[`goods:${item.id}`] && previousStatuses.current[`goods:${item.id}`] !== String(item.status));
        if (changed) setNotice(`Update: ${changed.title} request is now ${changed.status}.`);
        setGoodsOrders(next);
      } catch (error) { setOrderError((current) => current || error.message); }
    };
    loadGoods();
    const goodsTimer = window.setInterval(loadGoods, 20000);
    const bookingTimer = window.setInterval(() => loadBookings(), 20000);

    return () => {
      active = false;
      controller.abort();
      if (typeof unsubscribe === 'function') unsubscribe();
      window.clearInterval(goodsTimer);
      window.clearInterval(bookingTimer);
    };
  }, [userId, loadBookings]);

  const loadServiceActivities = useCallback(async (signal) => {
    if (!userId) return;
    setServiceLoading(true);
    const endpoints = [
      ['/api/taxi/mine', 'rides', 'taxi'],
      ['/api/shuttle-bookings/my-bookings', 'bookings', 'shuttle'],
      ['/api/shuttles/moving/requests/mine?role=requester', 'requests', 'moving'],
      ['/api/work-now', 'jobs', 'roadside'],
    ];
    const results = await Promise.allSettled(endpoints.map(async ([url, key, kind]) => {
      const response = await authenticatedFetch(url, { signal });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || `Could not load ${kind} activity.`);
      const rows = Array.isArray(payload) ? payload : Array.isArray(payload[key]) ? payload[key] : Array.isArray(payload.data?.[key]) ? payload.data[key] : [];
      return rows.map((row) => normalizeServiceActivity(row, kind)).filter((item) => item.id);
    }));
    if (signal?.aborted) return;
    const next = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason?.message).filter(Boolean);
    const changed = next.find((item) => previousStatuses.current?.[`${item.kind}:${item.id}`] && previousStatuses.current[`${item.kind}:${item.id}`] !== String(item.status));
    if (changed) setNotice(`Update: ${changed.title} is now ${String(changed.status).replaceAll('_', ' ')}.`);
    setServiceActivities(next);
    setServiceError(errors.length === endpoints.length ? 'Could not load taxi, shuttle, or service requests.' : errors.length ? 'Some ride and service activity could not be refreshed.' : '');
    setServiceLoading(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) { setServiceLoading(false); return undefined; }
    const controller = new AbortController();
    loadServiceActivities(controller.signal);
    const timer = window.setInterval(() => loadServiceActivities(), 20000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [userId, loadServiceActivities]);

  const items = useMemo(() => [...bookings, ...orders, ...goodsOrders, ...serviceActivities].sort((a, b) => {
    const aDate = new Date(a.raw.createdAt || a.raw.startDate || a.raw.date || 0).getTime();
    const bDate = new Date(b.raw.createdAt || b.raw.startDate || b.raw.date || 0).getTime();
    return bDate - aDate;
  }), [bookings, orders, goodsOrders, serviceActivities]);

  useEffect(() => {
    previousStatuses.current = Object.fromEntries(items.map((item) => [`${item.kind}:${item.id}`, String(item.status)]));
  }, [items]);

  const counts = useMemo(() => ({
    all: items.length,
    needs: items.filter((item) => item.needsAction).length,
    active: items.filter((item) => !item.completed && !item.cancelled && normalizedStatus(item.status) !== 'unmatched').length,
    completed: items.filter((item) => item.completed).length,
    history: items.filter((item) => item.completed || item.cancelled).length,
  }), [items]);

  const unreviewedItems = useMemo(() => items.filter((item) => {
    if (!item.completed || item.cancelled) return false;
    return item.kind === 'food' ? !item.raw?.isRated : item.kind === 'booking' && !item.isReviewed;
  }), [items]);

  const upcomingItem = useMemo(() => items
    .filter((item) => !item.completed && !item.cancelled && !item.needsAction && scheduledTime(item) >= Date.now())
    .sort((a, b) => scheduledTime(a) - scheduledTime(b))[0], [items]);

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'all' && activityCategory(item) !== category) return false;
      if (term && ![item.title, item.provider, item.location, item.id, item.summary].some((value) => String(value || '').toLowerCase().includes(term))) return false;
      if (filter === 'needs') return item.needsAction;
      if (filter === 'upcoming') return !item.completed && !item.cancelled && scheduledTime(item) >= Date.now();
      if (filter === 'active') return !item.completed && !item.cancelled && normalizedStatus(item.status) !== 'unmatched';
      if (filter === 'history') return item.completed || item.cancelled;
      return true;
    }).sort((a, b) => {
      if (filter === 'upcoming') return (scheduledTime(a) ?? Infinity) - (scheduledTime(b) ?? Infinity);
      if (filter === 'all' && Boolean(a.needsAction) !== Boolean(b.needsAction)) return a.needsAction ? -1 : 1;
      return 0;
    });
  }, [items, filter, category, search]);

  const finishItem = async (item) => {
    setBusyId(item.id);
    setNotice('');
    try {
      if (item.kind === 'food') {
        const updated = await updateOrderStatus(item.id, 'Completed');
        setOrders((current) => current.map((entry) => entry.id === item.id ? normalizeFoodOrder({ ...entry.raw, ...updated, isRated: entry.raw.isRated }) : entry));
        setRatingOrder({ ...item, raw: { ...item.raw, ...updated } });
        setFoodRating(5);
        setFoodComment('');
        setFoodRatingError('');
      } else {
        const response = await authenticatedFetch(`/api/bookings/update/${item.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed' }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || payload.error || 'Could not close this booking.');
        setBookings((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'completed', step: 3, needsAction: false, completed: true, raw: { ...entry.raw, status: 'completed' } } : entry));
        setDetailsBooking(null);
        setRatingBooking({ ...item.raw, id: item.id, type: item.resourceType, itemId: item.resourceId, title: item.title, proName: item.provider });
      }
    } catch (error) {
      setNotice(error.message || 'Could not update this item. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  const submitFoodRating = async (event) => {
    event.preventDefault();
    if (!ratingOrder?.raw?.shopId) {
      setFoodRatingError('This order is missing its shop details.');
      return;
    }
    setBusyId(ratingOrder.id);
    setFoodRatingError('');
    try {
      await rateShop(ratingOrder.raw.shopId, {
        orderId: ratingOrder.id,
        shopRating: foodRating,
        foodRating,
        comment: foodComment,
        userName: currentUser?.username || currentUser?.name || 'Customer',
      });
      setOrders((current) => current.map((entry) => entry.id === ratingOrder.id ? { ...entry, raw: { ...entry.raw, isRated: true } } : entry));
      setRatingOrder(null);
      setNotice('Thanks for sharing your rating.');
    } catch (error) {
      setFoodRatingError(error.message || 'Could not save your rating. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  const changeGoodsStatus = async (item, status) => {
    setBusyId(item.id);
    setNotice('');
    try {
      const response = await authenticatedFetch(`/api/sell/orders/${item.id}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not update this item request.');
      setGoodsOrders((current) => current.map((entry) => entry.id === item.id ? normalizeGoodsOrder({ ...entry.raw, ...payload.data, role: entry.role }) : entry));
      setNotice(`Item request updated: ${status}.`);
    } catch (error) { setNotice(error.message || 'Could not update this item request.'); }
    finally { setBusyId(''); }
  };

  const cancelItem = async (item) => {
    const label = item.kind === 'goods' ? 'item request' : item.kind === 'food' ? 'food order' : 'booking';
    if (!window.confirm(`Cancel this ${label}?`)) return;
    const cancellationReason = item.kind === 'booking' ? requestCancellationReason() : undefined;
    if (item.kind === 'booking' && !cancellationReason) return;
    setBusyId(item.id);
    setNotice('');
    try {
      if (item.kind === 'food') {
        const response = await authenticatedFetch(`/api/lunch/orders/${item.id}/status`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'Cancelled' }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Could not cancel this food order.');
        setOrders((current) => current.map((entry) => entry.id === item.id ? normalizeFoodOrder({ ...entry.raw, ...payload }) : entry));
        setNotice('Food order cancelled.');
      } else if (item.kind === 'goods') {
        await changeGoodsStatus(item, 'Cancelled');
      } else {
        const response = await authenticatedFetch(`/api/bookings/update/${item.id}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'cancelled', cancellationReason }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || payload.error || 'Could not cancel this booking.');
        setBookings((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'cancelled', cancelled: true, needsAction: false, raw: { ...entry.raw, status: 'cancelled' } } : entry));
        setDetailsBooking(null);
        setNotice('Booking cancelled.');
      }
    } catch (error) { setNotice(error.message || `Could not cancel this ${label}.`); }
    finally { setBusyId(''); }
  };

  const messageProvider = async (item) => {
    try {
      const response = await authenticatedFetch('/api/messages/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverId: item.providerId, content: `Hi, I’m following up about my booking for ${item.title}.` }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not start a message.');
      navigate(`/messages/${payload.conversationId || payload._id}`);
    } catch (error) { setNotice(error.message || 'Could not start a message.'); }
  };

  const openGoodsConversation = async (item) => {
    setBusyId(item.id);
    setNotice('');
    try {
      const response = await authenticatedFetch(`/api/sell/orders/${item.id}/conversation`);
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.data?._id) throw new Error(payload.message || 'Could not open this item conversation.');
      navigate(`/messages/${payload.data._id}`);
    } catch (error) { setNotice(error.message || 'Could not open this item conversation.'); }
    finally { setBusyId(''); }
  };

  const submitIssueReport = async (event) => {
    event.preventDefault();
    if (!issueOrder) return;
    setBusyId(issueOrder.id);
    setIssueError('');
    try {
      const response = await authenticatedFetch(`/api/sell/orders/${issueOrder.id}/issues`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: issueCategory, details: issueDetails }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not submit the report.');
      setGoodsOrders((current) => current.map((entry) => entry.id === issueOrder.id ? normalizeGoodsOrder({ ...entry.raw, ...payload.data, role: entry.role }) : entry));
      setIssueOrder(null);
      setIssueDetails('');
      setNotice('Your problem report was saved and shared with the other party. LoopOut administrators were notified.');
    } catch (error) { setIssueError(error.message || 'Could not submit the report.'); }
    finally { setBusyId(''); }
  };

  const openItem = (item) => {
    if (item.kind === 'taxi') { navigate('/taxi'); return; }
    if (item.kind === 'shuttle') { navigate('/shuttles?tab=my-tickets'); return; }
    if (item.kind === 'moving') { navigate('/shuttles?vehicleType=moving&tab=moving-requests'); return; }
    if (item.kind === 'roadside') { navigate('/work-now?view=requested'); return; }
    if (item.kind === 'food') {
      navigate('/my-orders');
      return;
    }
    if (item.kind === 'booking') {
      setDetailsBooking(item);
      return;
    }
    if (item.resourceId) navigate(`/${item.resourceType}/${item.resourceId}`);
    else navigate('/upcoming-bookings');
  };

  const refresh = () => {
    const controller = new AbortController();
    loadBookings(controller.signal);
    loadServiceActivities(controller.signal);
  };

  const loading = bookingsLoading || ordersLoading || serviceLoading;
  const detailRaw = detailsBooking?.raw || {};
  const detailResource = detailRaw.listing || detailRaw.helper || detailRaw.service || detailRaw.event || {};
  const isBarberBooking = isBarberBookingRecord(detailRaw);
  const barberBookingDetails = getBarberBookingDetails(detailRaw);
  const isCarWash = isCarWashBookingRecord(detailRaw);
  const carWashDetails = isCarWash ? getCarWashBookingDetails(detailRaw) : null;
  const detailServices = String(detailRaw.subtype || detailRaw.functionType || '').split(/[,;]+/).map((service) => service.trim()).filter(Boolean);
  const detailProviderName = detailResource.name || detailResource.title || detailsBooking?.provider || 'Service provider';
  const detailProviderImage = detailResource.imageUrls?.[0] || detailResource.images?.[0] || detailResource.image || '';
  const requestMessageDetails = parseBookingMessageDetails(detailRaw.message);
  const detailDurationMinutes = Math.max(0, (new Date(detailRaw.endDate || 0).getTime() - new Date(detailRaw.startDate || 0).getTime()) / 60000);
  const detailDuration = detailDurationMinutes >= 1440
    ? `${Math.round(detailDurationMinutes / 1440)} day${Math.round(detailDurationMinutes / 1440) === 1 ? '' : 's'}`
    : detailDurationMinutes >= 60
      ? `${Math.round(detailDurationMinutes / 60)} hour${Math.round(detailDurationMinutes / 60) === 1 ? '' : 's'}`
      : detailDurationMinutes > 0 ? `${Math.round(detailDurationMinutes)} minutes` : '';
  const detailStart = formatDate(detailRaw.startDate || detailRaw.date);
  const detailEnd = detailRaw.endDate && new Date(detailRaw.endDate).getTime() !== new Date(detailRaw.startDate).getTime() ? formatDate(detailRaw.endDate) : '';
  const clientWorkAddress = detailRaw.requestLocation || detailRaw.clientAddress || '';
  const providerVisitAddress = detailResource.businessAddress || detailResource.address || detailResource.location || '';
  // Keep the booking details consistent with the address included in the WhatsApp request.
  const detailLocation = detailRaw.locationOption === 'comeToYou'
    ? clientWorkAddress
    : detailRaw.locationOption === 'goToThem'
      ? providerVisitAddress
      : clientWorkAddress;
  const detailMapLink = detailRaw.mapLink || (detailLocation ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(detailLocation)}` : '');
  const detailTravelLabel = detailRaw.locationOption === 'comeToYou'
    ? '🚗 Provider comes to you'
    : detailRaw.locationOption === 'goToThem'
      ? '🚶 You go to the provider'
      : '';
  const detailStatus = normalizedStatus(detailsBooking?.status);
  const detailCanCancel = Boolean(detailsBooking && !['cancelled', 'declined', 'completed', 'ongoing', 'work_completed'].includes(detailStatus) && isInsideBookingCancellationWindow(detailRaw));
  const detailMayCancel = Boolean(detailsBooking && !['cancelled', 'declined', 'completed', 'ongoing', 'work_completed'].includes(detailStatus));

  return (
    <div className="my-loopout-page min-h-screen w-full min-w-0 overflow-x-clip bg-slate-50 pb-24 text-slate-900 dark:bg-gray-950 dark:text-gray-100 md:pb-12">
      <style>{`html:has(.my-loopout-page), .my-loopout-page, .my-loopout-page * { scrollbar-width: none; -ms-overflow-style: none; } html:has(.my-loopout-page)::-webkit-scrollbar, .my-loopout-page::-webkit-scrollbar, .my-loopout-page *::-webkit-scrollbar { display: none; }`}</style>
      <Helmet><title>My LoopOut · Bookings and Orders</title><meta name="description" content="Track your LoopOut bookings, food orders, deliveries and collections in one place." /></Helmet>

      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-xl dark:border-gray-800 dark:bg-gray-950/90 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"><ArrowLeft className="h-5 w-5" /></button>
            <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-500">Your activity</p><h1 className="truncate text-lg font-black sm:text-xl">My LoopOut</h1></div>
          </div>
          <button type="button" onClick={refresh} disabled={loading} aria-label="Refresh activity" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {!userId ? (
          <section className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300"><Sparkles className="h-6 w-6" /></div>
            <h2 className="text-xl font-black">Sign in to track your activity</h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">Your bookings, rides, and service requests will appear here.</p>
            <button type="button" onClick={() => navigate('/sign-in')} className="mt-5 rounded-xl bg-rose-600 px-5 py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-rose-700">Sign in</button>
          </section>
        ) : (
          <>
            <section className="mb-5 rounded-2xl bg-white p-4 dark:bg-gray-900 sm:p-6">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">Bookings and requests</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-gray-400">Track your stays, rides, deliveries and local services.</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[['needs', 'Needs you', counts.needs], ['active', 'In progress', counts.active], ['history', 'History', counts.history]].map(([key, label, count]) =>
                  <button key={key} type="button" onClick={() => { setFilter(key); setCategory('all'); setSearch(''); }}
                    className={'rounded-xl px-2 py-3 text-center ' + (filter === key ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-slate-50 text-slate-700 dark:bg-gray-800 dark:text-gray-200')}>
                    <span className="block text-xl font-semibold">{count}</span><span className="text-xs font-medium">{label}</span>
                  </button>)}
              </div>
            </section>

            {(bookingError || orderError || serviceError || notice) && <div role="status" className={`mb-4 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${notice && !bookingError && !orderError && !serviceError ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'}`}><span>{notice || [bookingError, orderError, serviceError].filter(Boolean).join(' ')}</span>{(bookingError || orderError || serviceError) && <button type="button" onClick={refresh} className="shrink-0 underline">Retry</button>}</div>}

            {/* Notification to Review on MyLoopOut */}
            {unreviewedItems.length > 0 && (
              <div className="mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 shadow-sm dark:border-amber-900/50 dark:bg-amber-950/30">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
                    <Star className="h-5 w-5 fill-white" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      Rate &amp; review your experience with {unreviewedItems[0].provider || unreviewedItems[0].title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-gray-300">
                      You have {unreviewedItems.length} completed {unreviewedItems.length === 1 ? 'booking' : 'bookings'} waiting for your review.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const item = unreviewedItems[0];
                    if (item.kind === 'food') {
                      setFoodRating(5);
                      setFoodComment('');
                      setFoodRatingError('');
                      setRatingOrder(item);
                    } else {
                      setRatingBooking({ ...item.raw, id: item.id, type: item.resourceType, itemId: item.resourceId, title: item.title, proName: item.provider });
                    }
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-amber-600 transition active:scale-95"
                >
                  <Star className="h-3.5 w-3.5 fill-white" />
                  Review now
                </button>
              </div>
            )}

            <div className="mb-4 space-y-3">
              <label className="flex items-center gap-2 rounded-full bg-white px-4 dark:bg-gray-900">
                <Search className="h-4 w-4 shrink-0 text-slate-500" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search bookings, providers or places" aria-label="Search activity"
                  className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none dark:text-white" />
              </label>
              <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Activity status">
                {[['all', 'All activity'], ['needs', 'Needs you'], ['upcoming', 'Upcoming'], ['active', 'In progress'], ['history', 'History']].map(([key, label]) =>
                  <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                    className={'shrink-0 rounded-full px-4 py-2 text-sm font-semibold ' + (filter === key ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white text-slate-600 dark:bg-gray-900 dark:text-gray-300')}>{label}</button>)}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Activity categories">
                {[['all', 'All types'], ['stays', 'Stays'], ['food', 'Food'], ['rides', 'Rides'], ['shuttle', 'Shuttles'], ['deliveries', 'Deliveries'], ['helpers', 'Helpers'], ['roadside', 'Roadside'], ['goods', 'Marketplace'], ['events', 'Events']].map(([key, label]) =>
                  <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}
                    className={'shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ' + (category === key ? 'bg-rose-600 text-white' : 'bg-white text-slate-600 dark:bg-gray-900 dark:text-gray-300')}>{label}</button>)}
              </div>
            </div>
            {filter === 'all' && category === 'all' && !search && upcomingItem && <section className="mb-5 rounded-2xl bg-white p-4 dark:bg-gray-900">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">Next scheduled activity</p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0"><h2 className="truncate font-semibold text-slate-900 dark:text-white">{upcomingItem.title}</h2>
                  <p className="text-sm text-slate-500">{formatDate(scheduledTime(upcomingItem))}</p></div>
                <button type="button" onClick={() => openItem(upcomingItem)} className="shrink-0 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold dark:bg-gray-800">View</button>
              </div>
            </section>}

            {loading && items.length === 0 ? (
              <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((key) => <div key={key} className="h-56 animate-pulse rounded-3xl border border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900" />)}</div>
            ) : visibleItems.length === 0 ? (
              <section className="rounded-3xl border border-slate-200 bg-white px-5 py-14 text-center dark:border-gray-800 dark:bg-gray-900">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-300">{filter === 'needs' ? <CheckCircle2 className="h-7 w-7" /> : <PackageCheck className="h-7 w-7" />}</div>
                <h2 className="text-lg font-black">{filter === 'needs' ? 'You’re all caught up' : filter === 'history' ? 'No history yet' : 'No bookings or requests yet'}</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-gray-400">{filter === 'needs' ? 'We’ll show anything that needs your attention here.' : 'Your stays, rides, deliveries, and service requests will show here after you place them.'}</p>
                {(category !== 'all' || search || filter !== 'all') && <button type="button" onClick={() => { setFilter('all'); setCategory('all'); setSearch(''); }} className="mt-4 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold dark:bg-gray-800">Clear filters</button>}
                {filter === 'all' && category === 'all' && !search && <div className="mt-5 flex flex-wrap justify-center gap-2"><button onClick={() => navigate('/search')} className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white">Explore services</button><button onClick={() => navigate('/')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-black dark:border-gray-700">Browse food</button></div>}
              </section>
            ) : (
          <div className="grid items-start gap-4 md:grid-cols-2">
                <AnimatePresence initial={false}>{visibleItems.map((item) => <ActivityCard key={`${item.kind}-${item.id}`} item={item} busy={busyId === item.id} onComplete={finishItem} onRate={(entry) => entry.kind === 'food' ? (setFoodRating(5), setFoodComment(''), setFoodRatingError(''), setRatingOrder(entry)) : setRatingBooking({ ...entry.raw, id: entry.id, type: entry.resourceType, itemId: entry.resourceId, title: entry.title, proName: entry.provider })} onOpen={openItem} onMessage={item.kind === 'goods' ? openGoodsConversation : messageProvider} onCancel={cancelItem} onGoodsStatus={changeGoodsStatus} onReportIssue={(entry) => { setIssueOrder(entry); setIssueCategory('Item not as described'); setIssueDetails(''); setIssueError(''); }} />)}</AnimatePresence>
              </div>
            )}
          </>
        )}
      </main>

      <RatingModal isOpen={Boolean(ratingBooking)} onClose={() => setRatingBooking(null)} booking={ratingBooking} onReviewSubmitted={() => { const reviewedId = String(ratingBooking?.id || ratingBooking?._id || ''); setRatingBooking(null); setBookings((current) => current.map((entry) => entry.id === reviewedId ? { ...entry, isReviewed: true } : entry)); }} />

      <AnimatePresence>
        {detailsBooking && <motion.div
          className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsBooking(null); }}
        >
          <motion.section
            role="dialog" aria-modal="true" aria-labelledby="booking-details-title"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className="max-h-[90svh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900 sm:rounded-3xl"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-600">📋 Booking details · {detailsBooking.resourceType}</p>
                <h2 id="booking-details-title" className="mt-1 truncate text-xl font-black text-slate-900 dark:text-white">{detailsBooking.title}</h2>
                <p className="mt-1 text-xs font-semibold capitalize text-slate-500 dark:text-gray-400">📌 Status: {String(detailsBooking.status).replaceAll('_', ' ')}</p>
                {detailsBooking.raw?.cancellationReason && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">Cancellation reason: {detailsBooking.raw.cancellationReason}</p>}
              </div>
              <button type="button" onClick={() => setDetailsBooking(null)} aria-label="Close booking details" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-gray-800"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-5 px-5 py-5">
              <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-gray-800/70">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-2xl dark:bg-gray-700">
                  <span aria-hidden="true">👤</span>
                  {detailProviderImage && <img src={detailProviderImage} alt={`${detailProviderName} service`} className="absolute inset-0 h-full w-full object-cover" onError={(event) => event.currentTarget.remove()} />}
                </div>
                <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Service provider</p><p className="truncate text-sm font-bold text-slate-900 dark:text-white">{detailProviderName}</p>{!isBarberBooking && detailsBooking.provider && detailRaw.selectedPerformer && <p className="truncate text-xs text-slate-500 dark:text-gray-400">Account: {detailsBooking.provider}</p>}</div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-4 dark:bg-gray-800/70">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">📅 Date &amp; time</p>
                  <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">{detailStart}</p>
                  {detailEnd && <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Until {detailEnd}</p>}
                </div>
                <div className="rounded-2xl bg-slate-50 p-4 dark:bg-gray-800/70">
                  <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500"><MapPin className="h-3.5 w-3.5" />📍 Location</p>
                  {detailTravelLabel && <p className="mt-1.5 text-xs font-bold text-rose-600 dark:text-rose-300">{detailTravelLabel}</p>}
                  <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">{detailLocation || (detailRaw.locationOption === 'comeToYou' ? 'Client work address was not saved with this booking' : detailRaw.locationOption === 'goToThem' ? 'At the provider’s location' : 'Location to be confirmed with the provider')}</p>
                  {detailRaw.locationOption === 'comeToYou' && <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">The provider comes to your address</p>}
                  {detailMapLink && <a href={detailMapLink} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs font-bold text-rose-600 hover:underline dark:text-rose-300">🗺️ Open in Maps</a>}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {detailDuration && <div className="rounded-2xl bg-slate-50 p-4 dark:bg-gray-800/70"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500">⏱️ Duration</p><p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">{detailDuration}</p></div>}
                {detailRaw.phone && <div className="rounded-2xl bg-slate-50 p-4 dark:bg-gray-800/70"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500">📞 Contact</p><p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">{detailRaw.phone}</p></div>}
              </div>

              <section>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">🧰 What you booked</h3>
                {detailServices.length > 0 ? <div className="mt-2 flex flex-wrap gap-2">{detailServices.map((service, index) => <span key={`${service}-${index}`} className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{service}</span>)}</div> : <p className="mt-2 text-sm text-slate-600 dark:text-gray-300">{detailsBooking.title}</p>}
                {(detailRaw.numberOfGuests || (detailRaw.listing && detailRaw.numberOfRooms) || detailRaw.selectedPerformer || detailRaw.functionType || detailRaw.performerExperience) && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-gray-300">
                  {detailRaw.numberOfGuests && <span>👥 {detailRaw.numberOfGuests} guest{Number(detailRaw.numberOfGuests) === 1 ? '' : 's'}</span>}
                  {detailRaw.listing && detailRaw.numberOfRooms && <span>🛏️ {detailRaw.accommodationSelection === 'entire' ? `Full ${String(detailRaw.listing.kind || 'property').toLowerCase()} · ${detailRaw.numberOfRooms} bedrooms` : `${detailRaw.numberOfRooms} room${Number(detailRaw.numberOfRooms) === 1 ? '' : 's'} booked`}</span>}
                  {detailRaw.selectedPerformer && <span>👤 Requested worker: {detailRaw.selectedPerformer}</span>}
                  {detailRaw.functionType && <span>🎉 {detailRaw.functionType}</span>}
                  {detailRaw.performerExperience && <span>🏅 {detailRaw.performerExperience}</span>}
                </div>}
                {isBarberBooking && requestMessageDetails.length === 0 && <div className="mt-3 grid gap-2 rounded-xl bg-blue-50/70 p-3 text-xs text-slate-700 dark:bg-blue-950/20 dark:text-gray-200 sm:grid-cols-2">
                  <span>👤 Selected member: {barberBookingDetails.selectedPerformer || 'Any available member'}</span>
                  {(barberBookingDetails.serviceDuration || detailDuration) && <span>⏱️ Selected duration: {barberBookingDetails.serviceDuration || detailDuration}</span>}
                  {barberBookingDetails.selectedHaircut && <span>✂️ Haircut style: {barberBookingDetails.selectedHaircut}</span>}
                  {barberBookingDetails.beardGrooming && <span>🧔 Beard grooming: {barberBookingDetails.beardGrooming}</span>}
                  {barberBookingDetails.foodProvided && <span>🍽️ Food provided: {barberBookingDetails.foodProvided === 'yes' ? 'Yes' : 'No'}</span>}
                  {barberBookingDetails.electricityProvided && <span>⚡ Electricity available: {barberBookingDetails.electricityProvided === 'yes' ? 'Yes' : 'No'}</span>}
                  {barberBookingDetails.specialRequirements && <p className="whitespace-pre-wrap break-words sm:col-span-2">📝 Special request: {barberBookingDetails.specialRequirements}</p>}
                </div>}
                {isCarWash && carWashDetails && requestMessageDetails.length === 0 && <div className="mt-3 grid gap-2 rounded-xl bg-cyan-50/70 p-3 text-xs text-slate-700 dark:bg-cyan-950/20 dark:text-gray-200 sm:grid-cols-2">
                  {carWashDetails.vehicleType && <span>🚗 Vehicle type: {carWashDetails.vehicleType}</span>}
                  {(carWashDetails.vehicleMake || carWashDetails.vehicleModel) && <span>🚘 Vehicle: {[carWashDetails.vehicleMake, carWashDetails.vehicleModel].filter(Boolean).join(' ')}</span>}
                  {carWashDetails.selectedServices && <span>🧼 Wash package: {carWashDetails.selectedServices}</span>}
                  {carWashDetails.waterSource && <span>💧 Water source: {carWashDetails.waterSource}</span>}
                  {carWashDetails.electricityAccess && <span>⚡ Electricity access: {carWashDetails.electricityAccess === 'yes' ? 'Client provides' : 'Not required'}</span>}
                  {carWashDetails.specialRequirements && <p className="whitespace-pre-wrap break-words sm:col-span-2">📝 Special request: {carWashDetails.specialRequirements}</p>}
                </div>}
              </section>

              {requestMessageDetails.length > 0 && <BookingRequestDetails message={detailRaw.message} />}
              {detailRaw.message && requestMessageDetails.length === 0 && !isBarberBooking && !isCarWash && !isWhatsAppBookingMessage(detailRaw.message) && <section className="rounded-2xl border border-slate-200 p-4 dark:border-gray-700">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">📝 Notes for the provider</h3>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-gray-200">{String(detailRaw.message)}</p>
              </section>}

              {detailsBooking.price != null && <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-gray-800"><span className="text-sm font-semibold text-slate-600 dark:text-gray-300">💰 Booking total</span><span className="text-lg font-black text-slate-900 dark:text-white">R{Number(detailsBooking.price).toLocaleString('en-ZA', { maximumFractionDigits: 2 })}</span></div>}

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-gray-400">LoopOut does not collect payment for this service. Confirm the final scope and payment arrangements directly with the provider.</p>
            </div>

            <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
              {detailMayCancel && <button type="button" disabled={!detailCanCancel || busyId === detailsBooking.id} onClick={() => cancelItem(detailsBooking)} className="min-h-11 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-xs font-black uppercase tracking-wide text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">{detailCanCancel ? 'Cancel booking' : '48-hour cancellation window closed'}</button>}
              {detailsBooking.needsAction && <button type="button" disabled={busyId === detailsBooking.id} onClick={() => finishItem(detailsBooking)} className="min-h-11 flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-emerald-700 disabled:opacity-50">Complete &amp; rate</button>}
              {detailsBooking.completed && !detailsBooking.isReviewed && <button type="button" onClick={() => { setRatingBooking({ ...detailRaw, id: detailsBooking.id, type: detailsBooking.resourceType, itemId: detailsBooking.resourceId, title: detailsBooking.title, proName: detailRaw.selectedPerformer || detailsBooking.provider }); setDetailsBooking(null); }} className="min-h-11 flex-1 rounded-xl bg-amber-500 px-4 py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-amber-600">{isBarberBooking ? `Rate ${detailRaw.selectedPerformer || 'your barber'}` : 'Rate provider'}</button>}
              {detailsBooking.isReviewed && <p className="flex flex-1 items-center justify-center rounded-xl bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">✓ Review submitted for this booking</p>}
              {detailsBooking.providerId && <button type="button" onClick={() => messageProvider(detailsBooking)} className="min-h-11 rounded-xl border border-slate-200 px-4 py-3 text-xs font-black uppercase tracking-wide text-slate-600 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">Message provider</button>}
            </div>
          </motion.section>
        </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {issueOrder && <motion.div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setIssueOrder(null); }}>
          <motion.form onSubmit={submitIssueReport} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-gray-700 dark:bg-gray-900 sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-600">Marketplace support</p><h2 className="mt-1 text-xl font-black">Report a problem</h2><p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{issueOrder.title}</p></div><button type="button" onClick={() => setIssueOrder(null)} aria-label="Close report form" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-gray-800"><X className="h-5 w-5" /></button></div>
            <label className="mt-5 block text-xs font-bold text-slate-700 dark:text-gray-200">What happened?<select value={issueCategory} onChange={(event) => setIssueCategory(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-950">{['Item not as described', 'Collection problem', 'Safety concern', 'Other'].map((category) => <option key={category}>{category}</option>)}</select></label>
            <label className="mt-4 block text-xs font-bold text-slate-700 dark:text-gray-200">Details<textarea value={issueDetails} onChange={(event) => setIssueDetails(event.target.value)} rows={4} minLength={8} maxLength={1000} required className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="Tell us what happened (8–1,000 characters)." /></label>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-gray-400">Your report is saved with this request, shared with the other person, and sent to LoopOut administrators. Keep it factual and don’t include payment credentials.</p>
            {issueError && <p role="alert" className="mt-3 text-xs font-semibold text-rose-600">{issueError}</p>}
            <button type="submit" disabled={busyId === issueOrder.id || issueDetails.trim().length < 8} className="mt-4 flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-600 px-4 py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-amber-700 disabled:opacity-50">{busyId === issueOrder.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Submit report'}</button>
          </motion.form>
        </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {ratingOrder && <motion.div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setRatingOrder(null); }}>
          <motion.form onSubmit={submitFoodRating} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-gray-700 dark:bg-gray-900 sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-600">Order complete</p><h2 className="mt-1 text-xl font-black">Rate {ratingOrder.title}</h2></div><button type="button" onClick={() => setRatingOrder(null)} aria-label="Close rating" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-gray-800"><X className="h-5 w-5" /></button></div>
            <div className="my-5 flex justify-center gap-2" aria-label={`Selected rating: ${foodRating} stars`}>{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" onClick={() => setFoodRating(value)} aria-label={`Rate ${value} stars`} className="rounded-lg p-1"><Star className={`h-8 w-8 ${value <= foodRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-gray-600'}`} /></button>)}</div>
            <label className="block text-xs font-bold text-slate-700 dark:text-gray-200">Review (optional)<textarea value={foodComment} onChange={(event) => setFoodComment(event.target.value)} rows={3} maxLength={500} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="How was the food and service?" /></label>
            {foodRatingError && <p role="alert" className="mt-3 text-xs font-semibold text-rose-600">{foodRatingError}</p>}
            <button type="submit" disabled={busyId === ratingOrder.id} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-amber-600 disabled:opacity-50">{busyId === ratingOrder.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}Submit rating</button>
          </motion.form>
        </motion.div>}
      </AnimatePresence>
    </div>
  );
}
