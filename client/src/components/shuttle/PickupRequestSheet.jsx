import React, { useState, useEffect } from 'react';
import { 
  X, 
  MapPin, 
  Navigation, 
  Users, 
  Phone, 
  User, 
  Check, 
  AlertCircle, 
  CheckCircle2, 
  Bus, 
  ArrowRight, 
  Clock, 
  Sparkles,
  ShieldCheck,
  ChevronUp
} from 'lucide-react';
import axios from 'axios';
import { resolveApiUrl } from '../../utils/apiBaseUrl';
import { reverseGeocode } from '../../utils/geocoding';
import { fetchRoadRoute, formatDurationMinutes, isValidRoutePoint } from '../../utils/roadRouting';
import { openShuttleRequestWhatsApp, openWhatsAppWindowForRequest } from '../../utils/shuttleWhatsApp';
import { getFirstPricedStop, getSelectableDestinationStops, normalizeCityKey } from '../../utils/shuttleRouteUtils';

const PickupRequestSheet = ({ shuttle, isOpen, onClose, onSuccess, onUnavailable, currentUser }) => {
  const {
    _id,
    carType = 'Vehicle details not provided',
    plateNumber = '',
    pricePerSeat = null,
    availableSeats = 0,
    totalSeats = 0,
    originCity = '',
    destinationCity = '',
    routeStops = [],
    pickupStation = '',
    dropoffStation = '',
    isHouseToHouse = true,
    departureDate = null,
    departureTime = '',
    driverName = 'LoopOut driver',
    driverPhone = '',
    freeBagsPerPassenger = 1,
    extraBagPrice = 50,
  } = shuttle || {};
  const firstPricedStop = getFirstPricedStop(shuttle);

  // Form State
  const [passengerName, setPassengerName] = useState(currentUser?.name || currentUser?.username || '');
  const [additionalPassengerNames, setAdditionalPassengerNames] = useState([]);
  const [passengerPhone, setPassengerPhone] = useState(currentUser?.phone || '');
  const [pickupAddress, setPickupAddress] = useState(isHouseToHouse ? '' : (pickupStation || originCity));
  const [pickupCoords, setPickupCoords] = useState(null);
  const [dropoffAddress, setDropoffAddress] = useState(isHouseToHouse ? '' : (dropoffStation || destinationCity));
  const [selectedDestination, setSelectedDestination] = useState(firstPricedStop?.city || destinationCity);
  const [seatsCount, setSeatsCount] = useState(1);
  const [extraBagsCount, setExtraBagsCount] = useState(0);
  const [passengerNotes, setPassengerNotes] = useState('');

  // Status & Geolocation
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successBooking, setSuccessBooking] = useState(null);
  const [roadEta, setRoadEta] = useState(null);

  useEffect(() => {
    if (!isOpen || !shuttle) {
      setRoadEta(null);
      return undefined;
    }
    const startPoint = isValidRoutePoint(pickupCoords)
      ? pickupCoords
      : isValidRoutePoint(shuttle.currentCoordinates)
        ? shuttle.currentCoordinates
        : shuttle.originCoordinates;
    const endPoint = shuttle.destinationCoordinates;
    if (!isValidRoutePoint(startPoint) || !isValidRoutePoint(endPoint)) {
      setRoadEta(null);
      return undefined;
    }
    const controller = new AbortController();
    fetchRoadRoute([startPoint, endPoint], { signal: controller.signal })
      .then((route) => { if (route) setRoadEta(route); })
      .catch(() => {});
    return () => controller.abort();
  }, [isOpen, pickupCoords, shuttle]);

  // Sync with current user profile
  useEffect(() => {
    if (currentUser) {
      if (!passengerName) setPassengerName(currentUser.name || currentUser.username || '');
      if (!passengerPhone) setPassengerPhone(currentUser.phone || '');
    }
  }, [currentUser]);

  useEffect(() => {
    if (isOpen) {
      setSelectedDestination(firstPricedStop?.city || destinationCity);
    }
  }, [isOpen, shuttle?._id, firstPricedStop?.city, destinationCity]);

  if (!isOpen || !shuttle) return null;

  const destinationOptions = getSelectableDestinationStops(shuttle);
  const selectedDestinationOption = destinationOptions.find((stop) => stop.isBookable && normalizeCityKey(stop.city) === normalizeCityKey(selectedDestination))
    || destinationOptions.find((stop) => stop.isBookable)
    || { city: destinationCity, pricePerSeat };
  const selectedSeatPrice = Number(selectedDestinationOption?.pricePerSeat) || Number(pricePerSeat) || 0;

  // Read Phone GPS to auto-fill exact street pickup location
  const handleUseCurrentGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation not supported by this browser.');
      return;
    }
    setLocating(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        let streetAddress = '';

        try {
          const place = await reverseGeocode(latitude, longitude);
          if (place) {
            streetAddress = place.split(',').slice(0, 3).join(', ');
          }
        } catch (e) {
          console.warn('Reverse geocode error:', e);
        }

        if (!streetAddress) {
          streetAddress = `GPS Location: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        }

        setPickupCoords({ lat: latitude, lng: longitude });
        setPickupAddress(streetAddress);
        setLocating(false);
      },
      (err) => {
        console.warn('Geolocation failed:', err.message);
        setError('Could not access phone GPS. Please enter your pickup address manually.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // Live Price Calculation
  const seatCharge = seatsCount * selectedSeatPrice;
  const luggageCharge = extraBagsCount * (extraBagPrice || 0);
  const totalFare = seatCharge + luggageCharge;

  // Handle seat count changes
  const handleSeatsChange = (newCount) => {
    const valid = Math.max(1, Math.min(newCount, availableSeats || 15));
    setSeatsCount(valid);
    setAdditionalPassengerNames((current) => Array.from({ length: Math.max(0, valid - 1) }, (_, index) => current[index] || ''));
  };

  // Submit Pickup Request
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!passengerName.trim()) {
      setError('Please provide your full name.');
      return;
    }

    if (additionalPassengerNames.some((name) => !name.trim())) {
      setError('Please enter the full name of every passenger travelling with you.');
      return;
    }

    if (!passengerPhone.trim()) {
      setError('Please enter your phone number so the driver can contact you.');
      return;
    }

    if (!pickupAddress.trim()) {
      setError('Please provide your pickup location or use your phone GPS.');
      return;
    }

    const whatsappWindow = openWhatsAppWindowForRequest(driverPhone);
    setLoading(true);

    try {
      const payload = {
        shuttleId: _id,
        destinationStop: selectedDestinationOption.city,
        passengerName: passengerName.trim(),
        passengerNames: [passengerName.trim(), ...additionalPassengerNames.map((name) => name.trim())],
        passengerPhone: passengerPhone.trim(),
        seatsBooked: seatsCount,
        extraBagsCount,
        pickupLocation: pickupAddress.trim(),
        pickupCoordinates: pickupCoords,
        dropoffLocation: dropoffAddress.trim(),
        passengerNotes: passengerNotes.trim(),
      };

      const res = await axios.post(resolveApiUrl('/api/shuttle-bookings/request'), payload, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
        },
      });

      if (res.data?.success) {
        const booking = res.data.booking;
        openShuttleRequestWhatsApp({
          driverPhone, driverName, passengerName, passengerPhone,
          originCity, destinationCity: selectedDestinationOption.city, carType, plateNumber,
          seatsBooked: seatsCount, pickupLocation: pickupAddress.trim(), dropoffLocation: dropoffAddress.trim(),
          totalPrice: totalFare, departureDate, departureTime, ticketCode: booking?.ticketCode,
        }, whatsappWindow);
        setSuccessBooking(booking);

        if (onSuccess) onSuccess(booking);
      } else {
        whatsappWindow?.close();
        setError(res.data?.message || 'Could not submit pickup request.');
      }
    } catch (err) {
      whatsappWindow?.close();
      console.error('Pickup request error:', err, err.response?.data);
      if ([404, 409].includes(err.response?.status)) onUnavailable?.();
      setError(
        err.response?.data?.message ||
        'Unable to submit request. Please check your network and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in-quick">
      {/* Slide-Up Filler Panel ("Second page going up") */}
      <div 
        className="relative w-full max-w-xl bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border-t sm:border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col max-h-[92vh] animate-slide-up-fade"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Handle bar on mobile */}
        <div className="w-12 h-1.5 bg-gray-300 dark:bg-gray-700 rounded-full mx-auto mt-2.5 sm:hidden" />

        {/* Sheet Header */}
        <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <span>Request Shuttle Pickup</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-mono">
                  {plateNumber}
                </span>
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Driver: <span className="font-semibold text-gray-700 dark:text-gray-300">{driverName}</span> • {carType}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Confirmation State */}
        {successBooking ? (
          <div className="p-6 sm:p-8 text-center space-y-5 overflow-y-auto">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20 animate-bounce">
              <Check className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-xl font-extrabold text-gray-900 dark:text-gray-100">
                Pickup Request Sent!
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-sm mx-auto">
                {driverPhone
                  ? <>Your request is in LoopOut. WhatsApp is opening with the trip details; tap Send to message <strong>{driverName}</strong>. The driver must accept your request in LoopOut.</>
                  : <>Your request is in LoopOut. This driver has no WhatsApp number listed, so watch LoopOut notifications for a response.</>}
              </p>
            </div>

            {/* Ticket Code Box */}
            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 max-w-sm mx-auto text-left space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 uppercase font-bold">Booking Code</span>
                <span className="font-mono font-black text-teal-600 text-sm">
                  {successBooking.ticketCode}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">Pickup:</span>
                <span className="font-semibold text-gray-800 dark:text-gray-200 truncate max-w-[200px]">
                  {pickupAddress}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">Estimated Fare:</span>
                <span className="font-bold text-amber-500">R{totalFare}</span>
              </div>
            </div>

            {/* Confirmation action */}
            <div className="space-y-2.5 max-w-sm mx-auto pt-2">
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 px-5 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 font-bold text-xs transition"
              >
                Close & View on Live Map
              </button>
            </div>
          </div>
        ) : (
          /* Form Content */
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5">
            {/* Trip Route Banner */}
            <div className="p-3.5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/50 flex items-center justify-between text-xs">
              <div>
                <span className="text-teal-700 dark:text-teal-300 font-bold">
                  {originCity} ➔ {selectedDestinationOption.city}
                </span>
                <span className="text-gray-500 dark:text-gray-400 block text-[11px]">
                  {isHouseToHouse ? '🏠 House-to-House Dropoff' : 'Station Dropoff'} • {departureTime}
                </span>
                {roadEta && (
                  <span className="text-teal-700 dark:text-teal-300 font-semibold block text-[11px] mt-0.5">
                    Road estimate: {roadEta.distanceKm} km · {roadEta.isEstimated ? '~' : ''}{formatDurationMinutes(roadEta.durationMinutes)}
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="font-black text-amber-500 text-base">R{selectedSeatPrice}</span>
                <span className="text-[10px] text-gray-400 block">per seat</span>
              </div>
            </div>
            {shuttle.delayNotice?.updatedAt && shuttle.currentStatus !== 'cancelled' && (
              <div className="-mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                Driver update: delayed by {shuttle.delayNotice.minutes} min{shuttle.delayNotice.message ? ` · ${shuttle.delayNotice.message}` : ''}
              </div>
            )}

            {/* Section 1: Pickup Location with GPS Auto-fill */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-teal-600" />
                  <span>{isHouseToHouse ? 'Your home pickup address' : 'Where should the shuttle pick you up?'}</span>
                </label>

                <button
                  type="button"
                  onClick={handleUseCurrentGPS}
                  disabled={locating}
                  className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <Navigation className={`w-3 h-3 ${locating ? 'animate-spin' : ''}`} />
                  <span>{locating ? 'Finding GPS...' : '📍 Use My GPS'}</span>
                </button>
              </div>

              <input
                type="text"
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder={isHouseToHouse ? `Street address near ${originCity}` : 'Pickup station or address'}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500"
              />
              {pickupCoords ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-[11px] dark:border-teal-900 dark:bg-teal-950/30">
                  <div>
                    <p className="font-bold text-teal-800 dark:text-teal-200">Pickup pin ready · {Number(pickupCoords.lat).toFixed(5)}, {Number(pickupCoords.lng).toFixed(5)}</p>
                    <p className="mt-0.5 text-teal-700 dark:text-teal-300">The driver sees this pin after you send the request.</p>
                  </div>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${pickupCoords.lat},${pickupCoords.lng}`} target="_blank" rel="noreferrer" className="font-bold text-teal-800 underline dark:text-teal-200">Check pin</a>
                  <button type="button" onClick={() => setPickupCoords(null)} className="rounded-lg border border-teal-300 px-2 py-1 font-bold text-teal-800 dark:border-teal-700 dark:text-teal-200">Use address only</button>
                </div>
              ) : (
                <p className="text-[11px] text-gray-500">{isHouseToHouse ? 'Enter the exact pickup address. Add a GPS pin for a more precise pickup point; you can update it before sending.' : 'Enter the pickup station or add a GPS pin. You can update it before sending.'}</p>
              )}
            </div>

            {/* Section 2: Pitstop / destination selection and dropoff location */}
            <div className="space-y-2.5">
              {destinationOptions.length > 0 && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-3 dark:border-teal-900 dark:bg-teal-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                      Select your pitstop &amp; fare
                    </span>
                    <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                      {destinationOptions.length} {destinationOptions.length === 1 ? 'stop' : 'stops'} on route
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                    {destinationOptions.map((stop, idx) => {
                      const isActive = normalizeCityKey(stop.city) === normalizeCityKey(selectedDestinationOption.city);
                      return (
                        <button
                          key={`${stop.city}-${idx}`}
                          type="button"
                          disabled={!stop.isBookable}
                          onClick={() => {
                            if (!stop.isBookable) return;
                            setSelectedDestination(stop.city);
                            if (!isHouseToHouse) setDropoffAddress(stop.city);
                            else setDropoffAddress('');
                          }}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-55 ${
                            isActive
                              ? 'border-teal-600 bg-teal-600 text-white shadow-sm dark:border-teal-500 dark:bg-teal-600'
                              : 'border-gray-200 bg-white text-gray-800 hover:border-teal-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className={`block text-[10px] font-bold uppercase tracking-wide ${isActive ? 'text-teal-100' : 'text-gray-400'}`}>
                              {stop.isFinalDestination && idx === destinationOptions.length - 1 ? `Stop ${idx + 1} · Final` : `Pitstop ${idx + 1}`}
                            </span>
                            <span className="block truncate text-xs font-extrabold">{stop.city}</span>
                          </div>
                          <span className={`shrink-0 text-sm font-black ${isActive ? 'text-amber-300' : 'text-amber-600 dark:text-amber-400'}`}>
                            {stop.isBookable ? `R${stop.pricePerSeat}` : 'Fare missing'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                    Choose any stop with a driver-set fare. “Fare missing” means the driver must update that stop before passengers can book it.
                  </p>
                </div>
              )}
              <label className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHouseToHouse ? `Your home drop-off address near ${selectedDestinationOption.city}` : `Drop-off address in ${selectedDestinationOption.city}`}</span>
              </label>

              <input
                type="text"
                value={dropoffAddress}
                onChange={(e) => setDropoffAddress(e.target.value)}
                placeholder={isHouseToHouse ? `Street address near ${selectedDestinationOption.city}` : 'Drop-off station or address'}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500"
              />
              {isHouseToHouse && <p className="text-[11px] text-gray-500">Enter the exact destination address. The driver will confirm it is inside their drop-off coverage area.</p>}
            </div>

            {/* Section 3: Passenger Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Passenger Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder="Your name"
                    required
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Contact Phone (WhatsApp)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    value={passengerPhone}
                    onChange={(e) => setPassengerPhone(e.target.value)}
                    placeholder="e.g. 082 123 4567"
                    required
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            </div>
            {seatsCount > 1 && (
              <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/40">
                <p className="text-xs font-bold text-gray-900 dark:text-gray-100">Other passenger full names</p>
                {additionalPassengerNames.map((name, index) => (
                  <label key={`other-passenger-${index}`} className="block text-xs font-medium text-gray-700 dark:text-gray-300">
                    Passenger {index + 2}
                    <input type="text" value={name} onChange={(event) => setAdditionalPassengerNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder="Enter full name" required className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:ring-2 focus:ring-teal-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100" />
                  </label>
                ))}
              </div>
            )}

            {/* Section 4: Seats & Luggage */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700">
              {/* Seats Counter */}
              <div>
                <label className="block text-xs font-bold text-gray-900 dark:text-gray-100 mb-1">
                  Seats Needed
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleSeatsChange(seatsCount - 1)}
                    disabled={seatsCount <= 1}
                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 font-bold text-sm disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-extrabold text-base text-gray-900 dark:text-gray-100">
                    {seatsCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSeatsChange(seatsCount + 1)}
                    disabled={seatsCount >= (availableSeats || 15)}
                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 font-bold text-sm disabled:opacity-40"
                  >
                    +
                  </button>
                  <span className="text-xs text-gray-400">({availableSeats} open)</span>
                </div>
              </div>

              {/* Extra Bags Counter */}
              <div>
                <label className="block text-xs font-bold text-gray-900 dark:text-gray-100 mb-1">
                  Extra Luggage Bags
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setExtraBagsCount(Math.max(0, extraBagsCount - 1))}
                    disabled={extraBagsCount <= 0}
                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 font-bold text-sm disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-extrabold text-base text-gray-900 dark:text-gray-100">
                    {extraBagsCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExtraBagsCount(extraBagsCount + 1)}
                    disabled={extraBagsCount >= seatsCount * 2}
                    className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 font-bold text-sm disabled:opacity-40"
                  >
                    +
                  </button>
                  <span className="text-[11px] text-gray-400">
                    (1 free/seat • +R{extraBagPrice} extra)
                  </span>
                </div>
              </div>
            </div>

            {/* Section 5: Notes to Driver */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Note for Driver (Optional)
              </label>
              <input
                type="text"
                value={passengerNotes}
                onChange={(e) => setPassengerNotes(e.target.value)}
                placeholder="e.g. Waiting in front of the gate with 1 small suitcase"
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500"
              />
            </div>

            {/* Fare Summary Strip */}
            <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block">
                  Total Estimated Fare
                </span>
                <span className="text-[11px] text-amber-700 dark:text-amber-400">
                  {seatsCount} seat(s) x R{selectedSeatPrice}
                  {extraBagsCount > 0 && ` + ${extraBagsCount} extra bag(s) (R${luggageCharge})`}
                </span>
              </div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-400">
                R{totalFare}
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 px-6 rounded-2xl font-black text-sm sm:text-base bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 hover:from-teal-700 hover:to-emerald-700 text-white shadow-xl shadow-teal-600/30 flex items-center justify-center gap-2 transition active:scale-95"
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Bus className="w-5 h-5" />
                    <span>Submit Pickup Request</span>
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </button>
              <p className="text-[11px] text-gray-400 text-center mt-2">
                Sends your request to the driver through LoopOut.
              </p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default PickupRequestSheet;
