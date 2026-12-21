import React, { useState, useEffect } from 'react';
import { 
  Bus, 
  MapPin, 
  Phone, 
  MessageSquare, 
  Star, 
  Share2, 
  ShieldCheck, 
  ArrowRight, 
  Users, 
  Clock, 
  Zap, 
  Home as HomeIcon,
  Navigation,
  Car,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  Sparkles,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  CalendarDays
} from 'lucide-react';
import { formatDurationMinutes } from '../../utils/roadRouting';
import { formatShuttleArrival } from '../../utils/shuttleArrivalEstimate';
import { getFirstPricedStop, normalizeRouteStopsList, toPositiveFare } from '../../utils/shuttleRouteUtils';
import SafetyModal from './SafetyModal';

const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const hasFreshLiveGps = (coordinates) => {
  const updatedAt = coordinates?.updatedAt ? new Date(coordinates.updatedAt).getTime() : 0;
  const ageMs = Date.now() - updatedAt;
  return coordinates?.isLive === true && Number.isFinite(updatedAt) && updatedAt > 0 && ageMs >= 0 && ageMs <= 60_000;
};

const UberDriverCard = ({
  shuttle,
  allShuttles = [],
  routeMetrics = null,
  onSelectShuttle,
  onRequestPickup,
  currentUser,
  userLocation,
  onOpenDriverWorkspace,
  onOpenPassengerList,
  onClose
}) => {
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  // Control: isExpanded toggles between "small info at bottom" and "100% full card info"
  const [isExpanded, setIsExpanded] = useState(false);
  // Control: isVisible toggles fade-in and fade-out
  const [isVisible, setIsVisible] = useState(true);

  // Auto fade-in and reset to visible whenever selected vehicle changes
  useEffect(() => {
    if (shuttle?._id) {
      setIsVisible(true);
    }
  }, [shuttle?._id]);

  const isCurrentDriver = Boolean(shuttle && currentUser && String(shuttle.driverRef?._id || shuttle.driverRef) === String(currentUser._id || currentUser.id));
  useEffect(() => {
    // The map card stays customer-focused, even when its owner is viewing it.
    // Trip actions and passenger details live in Driver Workspace.
    setIsExpanded(false);
  }, [shuttle?._id]);

  if (!shuttle) {
    return (
      <div className="w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md rounded-t-3xl border-t border-gray-200 dark:border-gray-800 p-4 shadow-xl text-center animate-in fade-in duration-300">
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-300">
          <Bus className="w-4 h-4 text-teal-600 animate-pulse" />
          <span>👆 Tap any vehicle on the live map above to view driver and request pickup.</span>
        </div>
      </div>
    );
  }

  const {
    _id,
    driverName = '',
    driverPhone = '',
    driverAvatar = '',
    driverVerificationStatus = 'pending',
    carType = '',
    plateNumber = '',
    carColor = '',
    carImages = [],
    pricePerSeat = null,
    totalSeats = 0,
    availableSeats = 0,
    originCity = '',
    destinationCity = '',
    routeStops = [],
    departureProvince = '',
    destinationProvince = '',
    pickupStation = '',
    dropoffStation = '',
    isHouseToHouse = false,
    leavesWhenFull = true,
    departureTime = '',
    departureDate,
    estimatedArrival = '',
    currentStatus = 'scheduled',
    currentCoordinates,
    features = [],
    freeBagsPerPassenger = 1,
    extraBagPrice = 50,
    driverRating: rawRating = 0,
    driverRatingCount = 0,
    completedTrips = 0,
  } = shuttle;
  const orderedRouteStops = normalizeRouteStopsList(routeStops);
  const firstPricedStop = getFirstPricedStop(shuttle);
  const firstStopFare = firstPricedStop?.pricePerSeat ?? toPositiveFare(pricePerSeat);

  const isDriverLiveGprs = hasFreshLiveGps(currentCoordinates);
  const gpsAccuracy = currentCoordinates?.accuracy;

  const displayImage = (carImages && carImages.length > 0) ? carImages[0] : '';
  const driverPhoto = driverAvatar || '';
  const driverDisplayName = driverName || 'Driver details available after approval';
  const vehicleDisplayName = carType || 'Vehicle details unavailable';

  // Use real rating from bookings
  const hasRatings = driverRatingCount > 0;
  const displayRating = hasRatings ? Number(rawRating).toFixed(1) : null;
  const displayTrips = completedTrips > 0 ? completedTrips : null;

  const bookedSeats = Math.max(0, totalSeats - availableSeats);
  const occupancyPercent = totalSeats > 0 ? Math.round((bookedSeats / totalSeats) * 100) : 0;
  const isSoldOut = availableSeats <= 0;
  const canRequestSeat = ['scheduled', 'boarding'].includes(currentStatus);
  const isUnavailable = isSoldOut || !canRequestSeat;

  // Live Distance to Passenger (for 2km Proximity alert)
  let distanceToUserKm = null;
  if (userLocation && isDriverLiveGprs && currentCoordinates?.lat && currentCoordinates?.lng) {
    distanceToUserKm = calculateDistanceKm(
      Number(currentCoordinates.lat),
      Number(currentCoordinates.lng),
      Number(userLocation.lat),
      Number(userLocation.lng)
    );
  }

  // Clean phone for tel: and WhatsApp
  const cleanPhone = (driverPhone || '').replace(/[^0-9+]/g, '');

  const activeMetrics = routeMetrics && String(routeMetrics.shuttleId) === String(_id) ? routeMetrics : null;

  // Share Trip handler
  const handleShareTrip = async () => {
    const shareUrl = `${window.location.origin}/shuttles?shuttleId=${_id}`;
    const shareText = `🚖 Tracking Shuttle Trip on LoopOut!\nRoute: ${originCity || 'Origin'} ➔ ${destinationCity || 'Destination'}\nVehicle: ${vehicleDisplayName}${plateNumber ? ` (${plateNumber})` : ''}\nLive tracking: ${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `LoopOut Shuttle - ${originCity} to ${destinationCity}`,
          text: shareText,
          url: shareUrl,
        });
      } catch {
        // User cancelled Web Share sheet
      }
    } else {
      await navigator.clipboard.writeText(shareText);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    }
  };

  const currentIndex = allShuttles.findIndex((s) => String(s._id) === String(_id));
  const hasMultiple = allShuttles.length > 1;

  const handlePrevShuttle = () => {
    if (!hasMultiple) return;
    const prevIdx = (currentIndex - 1 + allShuttles.length) % allShuttles.length;
    if (onSelectShuttle) onSelectShuttle(allShuttles[prevIdx]);
  };

  const handleNextShuttle = () => {
    if (!hasMultiple) return;
    const nextIdx = (currentIndex + 1) % allShuttles.length;
    if (onSelectShuttle) onSelectShuttle(allShuttles[nextIdx]);
  };

  // If user faded out the card, show a sleek floating control pill to fade back in
  if (!isVisible) {
    return (
      <div className="w-full flex justify-center px-3 pb-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
        <button
          type="button"
          onClick={() => setIsVisible(true)}
          className="px-5 py-2.5 rounded-full bg-gray-950/95 dark:bg-white/95 text-white dark:text-gray-950 font-bold text-xs shadow-2xl backdrop-blur-md border border-gray-700 dark:border-gray-200 flex items-center gap-2.5 hover:scale-105 active:scale-95 transition"
          title="Fade In Shuttle Card Info"
        >
          <Eye className="w-4 h-4 text-teal-400 dark:text-teal-600" />
          <span>Show Driver Info ({plateNumber})</span>
          <ChevronUp className="w-3.5 h-3.5 opacity-80" />
        </button>
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-t-3xl border-t border-slate-200/90 bg-white shadow-[0_-10px_35px_rgba(15,23,42,0.14)] transition-all duration-300 dark:border-gray-800 dark:bg-gray-900 animate-slide-up-fade">
      {/* ── TOP CONTROL BAR: Drag handle, Car Switcher & Expand/Close Controls ── */}
      <div className="flex w-full items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-2 dark:border-gray-800 dark:bg-gray-800/60">
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto py-0.5 no-scrollbar">
          <div className="h-1 w-7 shrink-0 rounded-full bg-slate-300 dark:bg-gray-600" />
          <span className="shrink-0 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-gray-400">
            {isExpanded ? 'Full details' : 'Trip details'}
          </span>

          {hasMultiple && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1 py-0.5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
              <button
                type="button"
                onClick={handlePrevShuttle}
                className="rounded-full p-1 text-slate-600 transition hover:bg-slate-100 hover:text-teal-600 active:scale-90 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-teal-400"
                title="Previous shuttle"
                aria-label="Previous shuttle"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <span className="px-1 font-mono text-[10px] font-black text-slate-800 dark:text-gray-200">
                {currentIndex >= 0 ? currentIndex + 1 : 1}/{allShuttles.length}
              </span>

              <button
                type="button"
                onClick={handleNextShuttle}
                className="rounded-full p-1 text-slate-600 transition hover:bg-slate-100 hover:text-teal-600 active:scale-90 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-teal-400"
                title="Next shuttle"
                aria-label="Next shuttle"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {hasMultiple && (
            <div className="flex shrink-0 items-center gap-1.5">
              {allShuttles.map((s, idx) => {
                const isCurr = String(s._id) === String(_id);
                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => onSelectShuttle && onSelectShuttle(s)}
                    className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold transition active:scale-95 ${
                      isCurr
                        ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-white dark:bg-white dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
                    }`}
                    title={`Select car ${idx + 1}: ${s.plateNumber} (${s.originCity} → ${s.destinationCity})`}
                  >
                    <span className="font-mono">{s.plateNumber}</span>
                    <span className="text-[9px] opacity-80">· {s.availableSeats} left</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-100 active:scale-95 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            title={isExpanded ? 'Collapse to compact card' : 'Show full trip details'}
          >
            {isExpanded ? (
              <>
                <ChevronDown className="h-3.5 w-3.5 text-teal-600" />
                <span>Less</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5 text-teal-600" />
                <span>Details</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (onClose) {
                onClose();
              } else {
                setIsVisible(false);
              }
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            title="Back to all shuttle results"
            aria-label="Back to all shuttle results"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* ── MODE 1: REDESIGNED COMPACT BOTTOM CARD (COLLAPSED) ── */}
      {!isExpanded && (
        <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-6 sm:py-3.5 animate-in fade-in duration-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Left: Driver Identity, Route & Compact Status Chips */}
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="relative shrink-0 pt-0.5">
                {driverPhoto ? (
                  <img
                    src={driverPhoto}
                    alt={driverDisplayName}
                    className="h-12 w-12 rounded-2xl border-2 border-teal-500/80 object-cover shadow-sm"
                  />
                ) : (
                  <span
                    aria-label="Driver photo unavailable"
                    className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-teal-500/80 bg-teal-50 text-teal-700 shadow-sm dark:bg-teal-950/40 dark:text-teal-300"
                  >
                    <Users className="h-5 w-5" />
                  </span>
                )}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-gray-900 ${
                    isDriverLiveGprs ? 'bg-blue-500' : 'bg-emerald-500'
                  }`}
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                {/* Row 1: Driver Name + Rating + Plate */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="truncate text-sm font-black text-slate-900 dark:text-white">
                    {driverDisplayName}
                  </span>
                  <span
                    title={hasRatings ? `${displayRating} driver rating` : 'New driver: no ratings yet'}
                    aria-label={hasRatings ? `${displayRating} driver rating` : 'New driver: no ratings yet'}
                    className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                  >
                    <Star className={`h-3 w-3 text-amber-400 ${hasRatings ? 'fill-amber-400' : ''}`} />
                    <span>{displayRating || 'New'}</span>
                  </span>
                  {plateNumber && (
                    <span className="rounded-md border border-slate-900 bg-yellow-300 px-1.5 py-0.5 font-mono text-[10px] font-black tracking-wide text-slate-950">
                      {plateNumber}
                    </span>
                  )}
                  {isSoldOut && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                      Full
                    </span>
                  )}
                </div>

                {/* Row 2: Route Corridor (Always visible on mobile & desktop) */}
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <span className="truncate">{originCity}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                  <span className="truncate">{destinationCity}</span>
                </div>

                {/* Row 3: Compact Meta Pills (Seats, Departure, Live ETA) */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    title={`${availableSeats} available out of ${totalSeats} seats`}
                    aria-label={`${availableSeats} available out of ${totalSeats} seats`}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <Users className="h-3 w-3" />
                    <span>{availableSeats}/{totalSeats || '—'} seats</span>
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 dark:bg-gray-800 dark:text-slate-300">
                    <Clock className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                    <span className="truncate max-w-[140px]">
                      {leavesWhenFull ? 'When full' : (departureTime || 'Flexible')}
                    </span>
                  </span>

                  {!canRequestSeat && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      <span>{currentStatus === 'arrived' ? 'Arrived' : 'Departed'}</span>
                    </span>
                  )}

                  {isDriverLiveGprs && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-ping" />
                      <span>LIVE</span>
                    </span>
                  )}

                  {(activeMetrics?.pickupMinutes || distanceToUserKm !== null) && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                        (activeMetrics?.pickupDistanceKm ?? distanceToUserKm ?? 99) <= 2.0
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                          : 'bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300'
                      }`}
                    >
                      <Navigation className="h-3 w-3" />
                      <span>
                        {activeMetrics?.pickupMinutes
                          ? `${activeMetrics.pickupEstimated ? '~' : ''}${formatDurationMinutes(activeMetrics.pickupMinutes)} · ${activeMetrics.pickupDistanceKm} km`
                          : `${distanceToUserKm.toFixed(1)} km`}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right / Bottom Action Bar: Clear Price + Primary Request CTA */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5 dark:border-gray-800 sm:shrink-0 sm:border-t-0 sm:pt-0">
              <div className="sm:text-right">
                <div className="text-xl font-black leading-none text-slate-950 dark:text-white">
                  {firstStopFare === null ? (
                    <span className="text-sm font-bold text-slate-400">Fare unavailable</span>
                  ) : (
                    <>
                      <span className="text-teal-600 dark:text-teal-400">R{firstStopFare}</span>
                    </>
                  )}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {firstPricedStop?.city
                    ? firstPricedStop.isFinalDestination
                      ? `to ${firstPricedStop.city}`
                      : `from Stop 1 · ${firstPricedStop.city}`
                    : 'choose stop on request'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => (isCurrentDriver ? onOpenDriverWorkspace?.() : onRequestPickup?.(shuttle))}
                disabled={!isCurrentDriver && isUnavailable}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-extrabold shadow-md transition active:scale-95 sm:px-5 sm:text-sm ${
                  !isCurrentDriver && isUnavailable
                    ? 'cursor-not-allowed bg-slate-200 text-slate-400 shadow-none dark:bg-gray-800 dark:text-gray-500'
                    : 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-teal-600/20 hover:brightness-105'
                }`}
              >
                {isCurrentDriver ? <ShieldCheck className="h-4 w-4" /> : <Bus className="h-4 w-4" />}
                <span>{isCurrentDriver ? 'Manage' : isSoldOut ? 'Sold Out' : !canRequestSeat ? (currentStatus === 'arrived' ? 'Arrived' : 'Departed') : 'Request seat'}</span>
                {!isCurrentDriver && !isUnavailable && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODE 2: 100% FULL CARD INFO (EXPANDED) ── */}
      {isExpanded && (
        <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 space-y-4 max-h-[78vh] overflow-y-auto no-scrollbar animate-slide-up-fade">
          {/* Top Row: Driver Profile & Face + Car Number Plate */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Driver Face & Details */}
            <div className="flex w-full min-w-0 items-center gap-3 sm:flex-1">
              <div className="relative shrink-0">
                {driverPhoto ? <img src={driverPhoto} alt={driverDisplayName} className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-teal-500 shadow-md ring-2 ring-teal-500/20" /> : <span aria-label="Driver photo unavailable" className="flex w-14 h-14 sm:w-16 sm:h-16 items-center justify-center rounded-full border-2 border-teal-500 bg-teal-50 text-teal-700 shadow-md ring-2 ring-teal-500/20"><Users className="w-6 h-6" /></span>}
                {isDriverLiveGprs && <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-gray-900" title="Sharing live GPS" />}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-gray-100 truncate">
                    {driverDisplayName}
                  </h3>
                  {driverVerificationStatus === 'verified' ? (
                    <span title="Driver identity documents verified" aria-label="Driver identity documents verified" className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300"><ShieldCheck className="h-3.5 w-3.5" /></span>
                  ) : <span title="Driver documents pending" aria-label="Driver documents pending" className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"><Clock className="h-3.5 w-3.5" /></span>}
                  {/* Live GPRS badge */}
                  {!canRequestSeat && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      <span>{currentStatus === 'arrived' ? 'Arrived' : 'Departed'}</span>
                    </span>
                  )}

                  {isDriverLiveGprs && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping inline-block" />
                      🛰️ LIVE GPS{gpsAccuracy ? ` ~${gpsAccuracy}m` : ''}
                    </span>
                  )}
                </div>

                {/* Rating & Trip count — real data from bookings */}
                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mt-0.5 flex-wrap">
                  {hasRatings ? (
                    <span className="flex items-center gap-1 font-bold text-amber-500">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{displayRating}</span>
                      <span className="font-normal text-gray-400">({driverRatingCount} review{driverRatingCount !== 1 ? 's' : ''})</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 font-semibold text-teal-600 dark:text-teal-400">
                      <Star className="w-3.5 h-3.5 text-teal-500" />
                      <span>New Driver</span>
                    </span>
                  )}
                  <span>•</span>
                  {displayTrips !== null ? (
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      {displayTrips.toLocaleString()} completed trip{displayTrips !== 1 ? 's' : ''}
                    </span>
                  ) : (
                    <span className="text-gray-400 italic">No trips yet</span>
                  )}
                </div>

                <div className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                  <span title="Driver identity verified" aria-label="Driver identity verified" className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"><ShieldCheck className="h-3.5 w-3.5" /></span>
                  <span title={`${totalSeats || 0}-seat vehicle`} aria-label={`${totalSeats || 0}-seat vehicle`} className="inline-flex h-6 items-center gap-1 rounded-full bg-slate-100 px-2 text-slate-700 dark:bg-gray-800 dark:text-gray-200"><Users className="h-3.5 w-3.5" /><span>{totalSeats || '—'}</span></span>
                  <span title="Contact is shared after approval" aria-label="Contact is shared after approval" className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-300"><Phone className="h-3.5 w-3.5" /></span>
                </div>
              </div>
            </div>

            {/* Car Number Plate Badge & Rate */}
            <div className="flex w-full shrink-0 items-center justify-between gap-3 text-left sm:w-auto sm:flex-col sm:items-end sm:text-right">
              <div className="inline-block px-3 py-1 rounded-lg bg-yellow-300 text-gray-950 border-2 border-gray-900 shadow font-mono font-black text-xs sm:text-sm tracking-wider">
                {plateNumber}
              </div>
              <div className="text-right sm:mt-1">
                <span className="text-2xl font-black text-amber-500">
                  {firstStopFare === null ? 'Fare unavailable' : `R${firstStopFare}`}
                </span>
                <span className="block max-w-[15rem] text-[11px] font-medium text-gray-400 -mt-0.5 sm:max-w-[12rem]">
                  {firstPricedStop?.city
                    ? `${firstPricedStop.isFinalDestination ? firstPricedStop.city : `1st pitstop: ${firstPricedStop.city}`} · choose stop on request`
                    : 'select a destination to confirm fare'}
                </span>
              </div>
            </div>
          </div>

          {/* Safety & Share My Trip Actions Bar */}
          <div className={`grid ${isCurrentDriver ? 'grid-cols-3' : 'grid-cols-2'} gap-2 pt-1 border-t border-gray-100 dark:border-gray-800`}>
            <button
              type="button"
              onClick={handleShareTrip}
              className="py-2 px-2 rounded-xl text-[10px] sm:text-xs font-bold bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 flex items-center justify-center gap-1 transition active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 text-blue-500" />
              <span>{copiedShare ? '✓ Link Copied!' : 'Share My Trip'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSafetyModal(true)}
              className="py-2 px-2 rounded-xl text-[10px] sm:text-xs font-bold bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center justify-center gap-1 transition active:scale-95"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              <span>Safety & Emergency</span>
            </button>
            {isCurrentDriver && (
              <button
                type="button"
                onClick={onOpenPassengerList}
                aria-label="Open passenger list in Driver Workspace"
                className="py-2 px-2 rounded-xl text-[10px] sm:text-xs font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center gap-1 transition active:scale-95"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Passenger list</span>
              </button>
            )}
          </div>

          {/* Car Name & Visual Strip */}
          <div className="relative rounded-2xl overflow-hidden bg-gray-900 text-white p-4 flex items-center justify-between gap-4">
            <div className="z-10">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400">
                Assigned Shuttle Vehicle
              </span>
              <h4 className="text-base sm:text-lg font-extrabold leading-tight">
                {vehicleDisplayName}
              </h4>
              <div className="text-xs text-gray-300 mt-1 flex items-center gap-2">
                {carColor && <span>Color: {carColor}</span>}
                {carColor && plateNumber && <span>•</span>}
                {plateNumber && <span className="font-mono">{plateNumber}</span>}
              </div>
            </div>

            <div className="flex w-24 h-16 sm:w-28 sm:h-20 items-center justify-center rounded-xl overflow-hidden shrink-0 border border-white/20 bg-slate-800 shadow-md">
              {displayImage ? <img src={displayImage} alt={vehicleDisplayName} className="w-full h-full object-cover" /> : <Car className="w-8 h-8 text-slate-400" aria-label="Vehicle photo unavailable" />}
            </div>
          </div>

          {/* Route In Another Location / Different Locations & House to House */}
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
              <span>Trip details</span>
              <span className="text-teal-600 font-bold">
                {isHouseToHouse ? 'House-to-house' : 'Station to station'}
              </span>
            </div>

            <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
              <div className="w-2.5 h-2.5 rounded-full bg-teal-500 shrink-0" />
              <span>{originCity || 'Origin'}{pickupStation ? ` (${pickupStation})` : ''}</span>
              <span className="text-amber-500 font-extrabold">➔</span>
              <span>{destinationCity}</span>
            </div>

            {orderedRouteStops.length > 0 && (
              <div className="ml-4 border-l-2 border-dashed border-teal-300 pl-3 text-xs text-gray-700 dark:border-teal-700 dark:text-gray-200">
                <span className="font-bold">Pitstops:</span>{' '}
                {orderedRouteStops.map((stop, index) => (
                  <span key={`${stop.city}-${index}`}>
                    {index > 0 && <span className="text-gray-400"> → </span>}
                    <span className="font-semibold">{stop.city}</span>
                    {stop.pricePerSeat ? <span className="text-amber-600 dark:text-amber-400 font-bold"> (R{stop.pricePerSeat})</span> : ''}
                  </span>
                ))}
              </div>
            )}

            <p className="text-xs text-gray-600 dark:text-gray-300 font-medium pl-4">
              {dropoffStation ? (isHouseToHouse ? dropoffStation : `Dropoff: ${dropoffStation}`) : 'Drop-off details are not available.'}
            </p>

            <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-200/60 dark:border-gray-700/60 text-gray-500">
              <span className="flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-300">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {leavesWhenFull ? (departureTime || 'Departs when full') : (departureTime || 'Departure time not provided')}
                </span>
              </span>

              {activeMetrics?.routeMinutes && (
                <span className="font-semibold text-teal-700 dark:text-teal-300">
                  Road ETA: {activeMetrics.routeEstimated ? '~' : ''}{formatDurationMinutes(activeMetrics.routeMinutes)} ({activeMetrics.routeDistanceKm} km)
                </span>
              )}
              {estimatedArrival && !activeMetrics?.routeMinutes && <span className="font-semibold text-slate-600 dark:text-slate-300">Planned arrival: {formatShuttleArrival(estimatedArrival)}</span>}

              {currentCoordinates?.address && (
                <span className={`flex items-center gap-1 text-[11px] truncate max-w-[180px] ${isDriverLiveGprs ? 'text-blue-600 dark:text-blue-400 font-bold' : ''}`} title={currentCoordinates.address}>
                  <Navigation className={`w-3 h-3 shrink-0 ${isDriverLiveGprs ? 'text-blue-500 animate-pulse' : 'text-blue-500'}`} />
                  <span>{isDriverLiveGprs ? '🛰️ Live now: ' : 'Last saved: '}{currentCoordinates.address}</span>
                </span>
              )}
            </div>
          </div>

          {isCurrentDriver && (
            <button
              type="button"
              onClick={onOpenDriverWorkspace}
              className="w-full rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-sm font-semibold text-amber-950 transition hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100 dark:hover:bg-amber-950/50"
            >
              Manage departure, passengers and trip status in Driver Workspace <ChevronRight className="inline h-4 w-4" />
            </button>
          )}

          {/* Available Seats Bar */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-600" />
                <span>Available Space in Vehicle</span>
              </span>
              <span className={`font-black ${isSoldOut ? 'text-red-500' : 'text-emerald-700 dark:text-emerald-300'}`}>
                {isSoldOut ? 'Sold Out' : `${availableSeats} of ${totalSeats} seats open`}
              </span>
            </div>

            <div className="w-full bg-gray-200 dark:bg-gray-700 h-2.5 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  isSoldOut
                    ? 'bg-red-500'
                    : occupancyPercent > 80
                    ? 'bg-amber-500'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                }`}
                style={{ width: `${occupancyPercent}%` }}
              />
            </div>

            <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center justify-between">
              <span>🧳 1 bag FREE per passenger</span>
              <span>Extra bag: R{extraBagPrice}</span>
            </div>
          </div>

          {/* Click Here to Request Pickup Button at the Bottom */}
          <button
            type="button"
            onClick={() => isCurrentDriver ? onOpenDriverWorkspace?.() : onRequestPickup?.(shuttle)}
            disabled={!isCurrentDriver && isUnavailable}
            className={`w-full py-4 px-6 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl active:scale-[0.98] transition-all duration-200 ${
              !isCurrentDriver && isUnavailable
                ? 'bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed shadow-none'
                : 'bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 text-white shadow-teal-600/30 hover:brightness-105'
            }`}
          >
            {isCurrentDriver ? <ShieldCheck className="w-5 h-5" /> : <Bus className="w-5 h-5" />}
            <span>
              {isCurrentDriver
                ? 'Open Driver Workspace'
                : isSoldOut
                ? 'This shuttle is fully booked'
                : !canRequestSeat
                ? currentStatus === 'arrived'
                  ? 'This shuttle has arrived'
                  : 'This shuttle has already departed'
                : 'Choose destination & request seat'}
            </span>
            {(isCurrentDriver || !isUnavailable) && <ArrowRight className="w-5 h-5 ml-1" />}
          </button>
        </div>
      )}

      {/* Safety & Emergency Modal */}
      <SafetyModal
        isOpen={showSafetyModal}
        onClose={() => setShowSafetyModal(false)}
        shuttle={shuttle}
      />
    </div>
  );
};

export default UberDriverCard;
