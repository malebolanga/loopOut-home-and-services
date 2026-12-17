import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Banknote, CarFront, Clock3, MapPin, Navigation, Power, Share2, ShieldCheck, X } from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { resolveApiUrl } from '../utils/apiBaseUrl';
import { geocodeAddress, reverseGeocodeArea } from '../utils/geocoding';
import { subscribeAuthenticatedSse } from '../utils/sseClient';
import TaxiRideMap from '../components/TaxiRideMap';
import { fetchRoadRoute, formatDurationMinutes } from '../utils/roadRouting';

const ACTIVE_STATUSES = ['searching', 'accepted', 'driver_arriving', 'in_progress'];
const STATUS_LABELS = {
  searching: 'Finding a nearby driver',
  accepted: 'Driver accepted',
  driver_arriving: 'Driver on the way',
  in_progress: 'Ride in progress',
  completed: 'Ride complete',
  cancelled: 'Cancelled',
  unmatched: 'No driver accepted',
};

const api = async (path, options = {}) => {
  const response = await authenticatedFetch(resolveApiUrl(path), options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Could not complete this action.');
  return data;
};

const coordsFromBrowser = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error('Location is unavailable on this device.'));
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
    (error) => reject(new Error(error.code === 1 ? 'Allow location access to use this feature.' : 'Could not get your location. Check GPS and try again.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
  );
});

const idOf = (value) => String(value?._id || value || '');

export default function TaxiDispatch() {
  const { currentUser } = useSelector((state) => state.user);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [pickupAddress, setPickupAddress] = useState(searchParams.get('pickup') || '');
  const [destinationAddress, setDestinationAddress] = useState(searchParams.get('destination') || '');
  const [pickupPoint, setPickupPoint] = useState(null);
  const [destinationPoint, setDestinationPoint] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [estimatedRoute, setEstimatedRoute] = useState(null);
  const [rides, setRides] = useState([]);
  const [driverInfo, setDriverInfo] = useState({ eligible: false, vehicles: [], availability: { online: false } });
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [fareInputs, setFareInputs] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shareNotice, setShareNotice] = useState('');
  const [dispatchMetrics, setDispatchMetrics] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const locationWatchRef = useRef(null);
  const lastLocationSentAtRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!currentUser) return;
    try {
      const [rideData, vehicleData] = await Promise.all([
        api('/api/taxi/mine'),
        api('/api/taxi/driver/vehicles'),
      ]);
      setRides(rideData.rides || []);
      setDriverInfo(vehicleData);
      if (!selectedVehicleId && vehicleData.availability?.vehicleRef) {
        setSelectedVehicleId(idOf(vehicleData.availability.vehicleRef));
      } else if (!selectedVehicleId && vehicleData.vehicles?.length) {
        setSelectedVehicleId(idOf(vehicleData.vehicles[0]));
      }
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [currentUser, selectedVehicleId]);

  useEffect(() => {
    if (!currentUser) return undefined;
    refresh();
    const timer = window.setInterval(refresh, 8000);
    const unsubscribe = subscribeAuthenticatedSse('/api/shuttle-bookings/stream', {
      'taxi:updated': refresh,
      'taxi:location': (payload) => {
        setRides((current) => current.map((ride) => String(ride._id) === String(payload?.rideId)
          ? { ...ride, driverLocation: payload.coordinates }
          : ride));
      },
    }, { fallbackPoll: refresh, fallbackIntervalMs: 12000 });
    return () => { window.clearInterval(timer); unsubscribe(); };
  }, [currentUser, refresh]);

  useEffect(() => {
    const adminEmails = ['malebolanga3@gmail.com', 'admin@loopout.co.za'];
    if (!adminEmails.includes(String(currentUser?.email || '').trim().toLowerCase())) return undefined;
    let active = true;
    const loadMetrics = async () => {
      try {
        const data = await api('/api/taxi/admin/metrics?days=30');
        if (active) setDispatchMetrics(data);
      } catch (metricsError) {
        if (active) setError(metricsError.message);
      }
    };
    loadMetrics();
    const timer = window.setInterval(loadMetrics, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [currentUser?.email]);

  const myRides = useMemo(() => rides.filter((ride) => idOf(ride.passengerRef) === idOf(currentUser)), [rides, currentUser]);
  const driverOffers = useMemo(() => rides.filter((ride) => ride.status === 'searching'
    && (ride.offeredTo || []).some((person) => idOf(person) === idOf(currentUser))
    && !(ride.declinedBy || []).some((person) => idOf(person) === idOf(currentUser))), [rides, currentUser]);
  const activePassengerRide = myRides.find((ride) => ACTIVE_STATUSES.includes(ride.status));
  const activeDriverRide = rides.find((ride) => idOf(ride.driverRef) === idOf(currentUser) && ACTIVE_STATUSES.includes(ride.status));

  useEffect(() => {
    if (!driverInfo.availability?.online) {
      if (locationWatchRef.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(locationWatchRef.current);
      locationWatchRef.current = null;
      return undefined;
    }
    if (!navigator.geolocation) {
      setError('This device cannot share driver GPS.');
      return undefined;
    }
    locationWatchRef.current = navigator.geolocation.watchPosition(async ({ coords }) => {
      if (Date.now() - lastLocationSentAtRef.current < 8000 || navigator.onLine === false) return;
      if (!Number.isFinite(coords.accuracy) || coords.accuracy > 100) return;
      lastLocationSentAtRef.current = Date.now();
      try {
        await api('/api/taxi/driver/location', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ coordinates: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy } }),
        });
      } catch (locationError) {
        setError(locationError.message);
      }
    }, () => setError('Allow GPS access to receive taxi requests.'), { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    return () => {
      if (locationWatchRef.current !== null) navigator.geolocation.clearWatch(locationWatchRef.current);
      locationWatchRef.current = null;
    };
  }, [driverInfo.availability?.online]);

  const resolveRidePoints = async () => {
    const pickupText = pickupAddress.trim();
    const destinationText = destinationAddress.trim();
    if (!pickupText || !destinationText) throw new Error('Enter both a pickup and destination.');
    const resolvedPickup = pickupPoint?.address === pickupText ? pickupPoint : await geocodeAddress(`${pickupText}, South Africa`);
    if (!resolvedPickup) throw new Error('Could not find that pickup. Add a nearby street or suburb.');
    const resolvedDestination = destinationPoint?.address === destinationText ? destinationPoint : await geocodeAddress(`${destinationText}, South Africa`);
    if (!resolvedDestination) throw new Error('Could not find that destination. Add a nearby street or suburb.');
    const points = {
      pickup: { address: pickupText, lat: resolvedPickup.lat, lng: resolvedPickup.lng },
      destination: { address: destinationText, lat: resolvedDestination.lat, lng: resolvedDestination.lng },
    };
    setPickupPoint(points.pickup);
    setDestinationPoint(points.destination);
    return points;
  };

  const estimateRide = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice(''); setEstimate(null); setEstimatedRoute(null);
    try {
      const points = await resolveRidePoints();
      const [data, route] = await Promise.all([
        api('/api/taxi/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(points) }),
        fetchRoadRoute([points.pickup, points.destination]),
      ]);
      setEstimate({ ...data, points });
      setEstimatedRoute(route);
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const requestRide = async () => {
    if (!estimate) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await api('/api/taxi/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...estimate.points, paymentMethod }) });
      setNotice(data.matchedDrivers
        ? `Request sent to ${data.matchedDrivers} nearby approved ${data.matchedDrivers === 1 ? 'driver' : 'drivers'}. We’ll keep searching and expand the area for up to 10 minutes.`
        : 'No approved drivers are nearby yet. Your request is active; we’ll keep searching and expand the area for up to 10 minutes.');
      setEstimate(null);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const useCurrentPickup = async () => {
    setBusy(true); setError('');
    try {
      const coords = await coordsFromBrowser();
      const address = await reverseGeocodeArea(coords.lat, coords.lng);
      const label = address || `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
      setPickupAddress(label);
      setPickupPoint({ address: label, lat: coords.lat, lng: coords.lng });
      setEstimate(null);
      setEstimatedRoute(null);
    } catch (locationError) { setError(locationError.message); }
    finally { setBusy(false); }
  };

  const setAvailability = async (online) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const coordinates = online ? await coordsFromBrowser() : null;
      const data = await api('/api/taxi/driver/availability', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online, vehicleId: selectedVehicleId, coordinates }),
      });
      setDriverInfo((current) => ({ ...current, availability: data.availability }));
      setNotice(online ? 'You are online for nearby taxi requests.' : 'You are offline. Your taxi location is no longer shared.');
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const respondToRide = async (ride, action) => {
    setBusy(true); setError('');
    try {
      const fareConfirmed = Number(fareInputs[ride._id] ?? ride.fareEstimate);
      await api(`/api/taxi/${ride._id}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, fareConfirmed }) });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const confirmFare = async (ride, approved) => {
    setBusy(true); setError('');
    try {
      await api(`/api/taxi/${ride._id}/confirm-fare`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approved }) });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const updateRideStatus = async (ride, status, pickupCode) => {
    setBusy(true); setError('');
    try {
      await api(`/api/taxi/${ride._id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, pickupCode }) });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const cancelRide = async (ride) => {
    setBusy(true); setError('');
    try {
      await api(`/api/taxi/${ride._id}/cancel`, { method: 'POST' });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const shareRide = async (ride) => {
    setBusy(true); setError(''); setShareNotice('');
    try {
      const { url } = await api(`/api/taxi/${ride._id}/share`, { method: 'POST' });
      const text = `Track my LoopOut taxi trip: ${url}`;
      if (navigator.share) await navigator.share({ title: 'My LoopOut taxi trip', text, url });
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareNotice('Trip link copied. It expires 24 hours after you create it.');
      } else {
        window.prompt('Copy this trip link to share it:', url);
      }
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setError(shareError.message || 'Could not create your trip link.');
    } finally { setBusy(false); }
  };

  const textRideToContact = async (ride, contact) => {
    setBusy(true); setError('');
    try {
      const { url } = await api(`/api/taxi/${ride._id}/share`, { method: 'POST' });
      const digits = String(contact?.phone || contact || '').replace(/[^\d+]/g, '');
      if (!digits) throw new Error('This trusted contact has no phone number saved.');
      const body = `I'm on a LoopOut taxi trip. Track the trip here: ${url}`;
      window.location.href = `sms:${digits}?body=${encodeURIComponent(body)}`;
    } catch (shareError) { setError(shareError.message || 'Could not prepare a trip message.'); }
    finally { setBusy(false); }
  };

  const confirmPayment = async (ride) => {
    setBusy(true); setError('');
    try {
      await api(`/api/taxi/${ride._id}/payment-confirmation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paid: true }) });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  const rateRide = async (ride, rating) => {
    setBusy(true); setError('');
    try {
      await api(`/api/taxi/${ride._id}/rating`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rating }) });
      await refresh();
      setNotice('Thanks for rating your taxi ride.');
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };

  if (!currentUser) return <main className="min-h-screen px-5 py-20 text-center"><h1 className="text-2xl font-black">Request a taxi</h1><p className="mt-2 text-sm text-slate-500">Sign in to request a ride or accept local taxi requests.</p><button type="button" onClick={() => navigate('/sign-in')} className="mt-5 rounded-xl bg-rose-600 px-5 py-3 font-bold text-white">Sign in</button></main>;

  const renderRideProgress = (ride, role) => {
    const driverId = idOf(ride.driverRef);
    const isDriver = role === 'driver';
    const rideStatusLabel = ride.status === 'accepted'
      ? (isDriver ? (ride.fareAcceptedByPassenger ? 'Fare approved · start toward pickup' : 'Waiting for passenger fare approval') : (ride.fareAcceptedByPassenger ? 'Fare approved · driver preparing pickup' : 'Review driver fare'))
      : STATUS_LABELS[ride.status] || ride.status;
    return <article key={ride._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-wider text-rose-600">{rideStatusLabel}</p><h3 className="mt-1 text-base font-black text-slate-900 dark:text-white">{ride.pickup?.address} <span className="text-slate-400">→</span> {ride.destination?.address}</h3></div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-gray-800 dark:text-gray-200">Estimate R{Number(ride.fareEstimate).toFixed(2)}</span>
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <p className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Navigation className="h-4 w-4 text-rose-500" />About {ride.distanceKmEstimate} km</p>
        {ride.fareConfirmed !== null && ride.fareConfirmed !== undefined && <p className="flex items-center gap-2 font-bold text-slate-900 dark:text-white"><Banknote className="h-4 w-4 text-emerald-600" />Driver fare R{Number(ride.fareConfirmed).toFixed(2)}</p>}
      </div>
      {ride.driverRef && <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-gray-800">
        {ride.driverRef.avatar && <img src={ride.driverRef.avatar} alt="" className="h-11 w-11 rounded-full object-cover" />}
        <div className="min-w-0 flex-1"><p className="font-bold text-slate-900 dark:text-white">{ride.driverRef.username || 'Verified taxi driver'}</p><p className="text-xs text-slate-500">{ride.vehicleRef?.carColor || ''} {ride.vehicleRef?.carType || 'Local taxi'} · {ride.vehicleRef?.plateNumber || 'Vehicle details'}</p></div>
        {ride.vehicleRef?.driverRatingCount > 0 && <span className="text-xs font-bold">★ {Number(ride.vehicleRef.driverRating).toFixed(1)}</span>}
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800"><ShieldCheck className="h-3 w-3" />Checked</span>
      </div>}
      {ride.status !== 'searching' && ride.status !== 'unmatched' && ride.status !== 'cancelled' && <TaxiRideMap ride={ride} />}
      {!isDriver && ride.status === 'searching' && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">{ride.matchedDriverCount > 0 ? `${ride.matchedDriverCount} nearby approved driver${ride.matchedDriverCount === 1 ? ' has' : 's have'} been notified.` : 'No nearby approved drivers have matched yet.'} We’ll keep searching for up to 10 minutes. This is not a confirmed ride; the driver must accept and you must approve the final fare.</p>}
      {!isDriver && ride.status === 'unmatched' && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">No driver accepted this request, so no ride was confirmed. Try a nearby pickup point or request again when more drivers are online.</p>}
      {ride.status === 'accepted' && !isDriver && !ride.fareAcceptedByPassenger && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30"><p className="text-sm font-bold">Confirm the driver's fare before pickup</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">The driver can adjust the estimate. Your ride will not start until you accept the final fare.</p><div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => confirmFare(ride, true)} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white">Accept R{Number(ride.fareConfirmed || 0).toFixed(2)}</button><button type="button" disabled={busy} onClick={() => confirmFare(ride, false)} className="rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-bold">Decline</button></div></div>}
      {!isDriver && ride.pickupCode && ['accepted', 'driver_arriving'].includes(ride.status) && <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-center dark:border-blue-900 dark:bg-blue-950/30"><p className="text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-200">Share this code only when your driver arrives</p><p className="mt-1 text-2xl font-black tracking-[.4em] text-slate-950 dark:text-white">{ride.pickupCode}</p></div>}
      {!isDriver && ACTIVE_STATUSES.includes(ride.status) && <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/20"><p className="text-sm font-black text-slate-900 dark:text-white">Ride safety</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Call emergency services on 112 if you are in immediate danger. LoopOut does not dispatch emergency responders. Trusted contacts are not notified automatically; choose one below and send the prepared text.</p><div className="mt-3 grid grid-cols-2 gap-2"><a href="tel:112" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-rose-700 px-3 py-2 text-sm font-bold text-white">Call 112</a><button type="button" disabled={busy} onClick={() => shareRide(ride)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-sm font-bold text-rose-800 disabled:opacity-60 dark:border-rose-800 dark:text-rose-200"><Share2 className="h-4 w-4" />Share trip</button></div>{Array.isArray(currentUser.contacts) && currentUser.contacts.length > 0 ? <div className="mt-3 space-y-2">{currentUser.contacts.map((contact, index) => <button key={`${contact?.phone || contact}-${index}`} type="button" disabled={busy} onClick={() => textRideToContact(ride, contact)} className="flex min-h-10 w-full items-center justify-between rounded-lg bg-white px-3 text-xs font-bold text-slate-800 dark:bg-gray-900 dark:text-white"><span>{contact?.name || 'Trusted contact'}</span><span className="text-rose-700">Prepare text</span></button>)}</div> : <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">No trusted contacts saved. <button type="button" onClick={() => navigate('/settings?tab=guardian')} className="font-bold underline">Add one in Guardian Safety settings.</button></p>}{shareNotice && <p role="status" className="mt-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">{shareNotice}</p>}<p className="mt-2 text-[10px] text-slate-500">The private tracking link works without an account and expires after 24 hours. You review and send texts yourself.</p></div>}
      {isDriver && ride.status === 'accepted' && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">Waiting for the passenger to confirm your fare.</p>}
      {isDriver && ride.status === 'accepted' && ride.fareAcceptedByPassenger && <button type="button" disabled={busy} onClick={() => updateRideStatus(ride, 'driver_arriving')} className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white">I’m on my way</button>}
      {isDriver && ride.status === 'driver_arriving' && <div className="mt-4 space-y-2"><p className="text-xs text-slate-500">Ask the passenger for the pickup code shown in their app.</p><input aria-label="Passenger pickup code" inputMode="numeric" maxLength={6} value={fareInputs[`code:${ride._id}`] || ''} onChange={(event) => setFareInputs((current) => ({ ...current, [`code:${ride._id}`]: event.target.value.replace(/\D/g, '').slice(0, 6) }))} placeholder="6-digit pickup code" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-center text-lg font-black tracking-[.35em] dark:border-gray-700 dark:bg-gray-950" /><button type="button" disabled={busy || (fareInputs[`code:${ride._id}`] || '').length !== 6} onClick={() => updateRideStatus(ride, 'in_progress', fareInputs[`code:${ride._id}`])} className="w-full rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-60">Verify code & start ride</button></div>}
      {isDriver && ride.status === 'in_progress' && <button type="button" disabled={busy} onClick={() => updateRideStatus(ride, 'completed')} className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white">Complete ride</button>}
      {!isDriver && ACTIVE_STATUSES.includes(ride.status) && ride.status !== 'in_progress' && <button type="button" disabled={busy} onClick={() => cancelRide(ride)} className="mt-4 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900 dark:text-rose-300">Cancel request</button>}
      {ride.status === 'completed' && isDriver && <p className="mt-3 text-xs text-slate-500">Fare was confirmed by the passenger before pickup.</p>}
      {ride.status === 'completed' && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-gray-700 dark:bg-gray-800"><p className="text-sm font-bold text-slate-900 dark:text-white">Payment · {String(ride.paymentMethod || 'cash').toUpperCase()} directly to the driver</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">LoopOut does not collect or hold taxi payments. Mark payment only after it is made or received.</p><div className="mt-3 flex flex-wrap gap-2 text-xs">{isDriver && <>{!ride.driverPaymentConfirmedAt ? <button type="button" disabled={busy} onClick={() => confirmPayment(ride)} className="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white">Confirm payment received</button> : <span className="rounded-lg bg-blue-100 px-3 py-2 font-bold text-blue-800">Driver marked received</span>}</>}{!isDriver && idOf(ride.passengerRef) === idOf(currentUser) && <>{!ride.passengerPaymentConfirmedAt ? <button type="button" disabled={busy} onClick={() => confirmPayment(ride)} className="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white">Confirm I paid</button> : <span className="rounded-lg bg-emerald-100 px-3 py-2 font-bold text-emerald-800">Passenger marked paid</span>}</>}{isDriver && ride.passengerPaymentConfirmedAt && <span className="rounded-lg bg-emerald-100 px-3 py-2 font-bold text-emerald-800">Passenger marked paid</span>}{!isDriver && ride.driverPaymentConfirmedAt && <span className="rounded-lg bg-blue-100 px-3 py-2 font-bold text-blue-800">Driver marked received</span>}</div></div>}
      {driverId && !isDriver && ride.status === 'completed' && <div className="mt-3"><p className="text-xs font-bold text-slate-700 dark:text-slate-200">{ride.passengerRating ? `Your rating: ${ride.passengerRating} / 5` : 'How was your ride?'}</p>{!ride.passengerRating && <div className="mt-2 flex gap-2" aria-label="Rate driver">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" disabled={busy} onClick={() => rateRide(ride, rating)} aria-label={`${rating} stars`} className="rounded-lg border border-slate-200 px-3 py-2 text-lg text-amber-500 hover:bg-amber-50 disabled:opacity-50 dark:border-gray-700">★</button>)}</div>}</div>}
    </article>;
  };

  return <main className="min-h-screen bg-slate-50 px-4 py-6 pb-28 dark:bg-gray-950 sm:px-6 sm:py-8">
    <div className="mx-auto max-w-5xl space-y-6">
      {dispatchMetrics && <section aria-label="Taxi dispatch performance, last 30 days" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-black text-slate-900 dark:text-white">Taxi coverage · last {dispatchMetrics.days} days</h2><span className="text-xs text-slate-500">{dispatchMetrics.onlineDrivers || 0} drivers online now</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{[["Requests", dispatchMetrics.requests || 0], ["Matched", dispatchMetrics.matchedRequests || 0], ["Accepted", dispatchMetrics.acceptedRequests || 0], ["Completed", dispatchMetrics.completedTrips || 0], ["Unmatched", dispatchMetrics.unmatchedRequests || 0]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-gray-800"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-lg font-black text-slate-950 dark:text-white">{value}</p></div>)}</div>
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">Matched: {dispatchMetrics.requests ? `${Math.round((dispatchMetrics.matchedRequests || 0) / dispatchMetrics.requests * 100)}%` : '—'} · Accepted: {dispatchMetrics.requests ? `${Math.round((dispatchMetrics.acceptedRequests || 0) / dispatchMetrics.requests * 100)}%` : '—'} · Completed: {dispatchMetrics.requests ? `${Math.round((dispatchMetrics.completedTrips || 0) / dispatchMetrics.requests * 100)}%` : '—'}</p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Average time to match: {dispatchMetrics.averageMatchWaitSeconds == null ? '—' : `${Math.ceil(dispatchMetrics.averageMatchWaitSeconds / 60)} min`} · To driver acceptance: {dispatchMetrics.averageAcceptanceWaitSeconds == null ? '—' : `${Math.ceil(dispatchMetrics.averageAcceptanceWaitSeconds / 60)} min`}</p>
        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-gray-800"><h3 className="text-xs font-black text-slate-900 dark:text-white">Pickup areas with the most requests</h3><p className="mt-1 text-[10px] text-slate-500">Area names come from the pickup addresses entered by riders.</p>
          {dispatchMetrics.areaBreakdown?.length ? <div className="mt-2 space-y-2">{dispatchMetrics.areaBreakdown.map((area) => <div key={area.area} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs"><span className="min-w-0 truncate font-semibold capitalize text-slate-700 dark:text-slate-200">{area.area || 'Other area'}</span><span className="text-right text-[10px] text-slate-500 sm:text-xs">{area.requests} requests · {area.acceptedRequests} accepted · {area.completedTrips} completed · {area.unmatchedRequests} unmatched</span></div>)}</div> : <p className="mt-2 text-xs text-slate-500">No taxi requests have been recorded in this period.</p>}
        </div>
      </section>}
      <header className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-rose-950 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-rose-300">LoopOut · Local rides</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Request a taxi</h1><p className="mt-2 max-w-2xl text-sm text-slate-300">See an estimated fare, request a nearby approved driver, and confirm the driver's final fare before pickup.</p></div><button type="button" onClick={() => navigate('/shuttles')} className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10">Scheduled shuttles</button></div>
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-white/10 p-3 text-xs leading-relaxed text-slate-200"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />Only drivers with approved ID and licence checks and approved local vehicles can receive requests. Exact pickup details are shared with matched drivers so they can accept.</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error" className="float-right"><X className="h-4 w-4" /></button></div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</div>}

      {!activePassengerRide && <section className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
        <form onSubmit={estimateRide} className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
          <div><h2 className="text-lg font-black text-slate-900 dark:text-white">Where are you going?</h2><p className="mt-1 text-xs text-slate-500">Choose nearby streets or suburbs for a more accurate match.</p></div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Pickup<input required maxLength={300} value={pickupAddress} onChange={(event) => { setPickupAddress(event.target.value); setPickupPoint(null); setEstimate(null); setEstimatedRoute(null); }} placeholder="Street, suburb or landmark" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950" /></label>
          <button type="button" disabled={busy} onClick={useCurrentPickup} className="-mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/30"><MapPin className="h-4 w-4" />Use my current location</button>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Destination<input required maxLength={300} value={destinationAddress} onChange={(event) => { setDestinationAddress(event.target.value); setDestinationPoint(null); setEstimate(null); setEstimatedRoute(null); }} placeholder="Street, suburb or landmark" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950" /></label>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Pay the driver directly<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"><option value="cash">Cash</option><option value="eft">EFT / instant transfer</option></select><span className="mt-1 block text-[10px] font-normal text-slate-500">LoopOut does not process taxi payments.</span></label>
          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Your exact pickup and destination are sent to nearby approved drivers. The fare is an estimate; you approve the driver's final amount before the ride begins.</p>
          <button disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-950"><Banknote className="h-4 w-4" />{busy ? 'Estimating…' : 'Get fare estimate'}</button>
          {estimate && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Estimated trip</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">About {estimate.distanceKmEstimate} km · {estimate.distanceSource === 'routed' ? 'road route distance' : 'approximate distance'}</p>{estimatedRoute && <p className="mt-1 text-xs font-bold text-slate-700 dark:text-slate-200">About {formatDurationMinutes(estimatedRoute.durationMinutes)} driving time{estimatedRoute.isEstimated ? ' · approximate' : ''}</p>}</div><p className="text-2xl font-black text-slate-950 dark:text-white">R{Number(estimate.fareEstimate).toFixed(2)}</p></div><p className="mt-2 text-[10px] text-slate-500">Estimate: R{Number(estimate.baseFare).toFixed(2)} base + R{Number(estimate.perKmRate).toFixed(2)}/km. {estimate.distanceSource === 'routed' ? 'Based on a driving route.' : 'Route service unavailable, so this uses an approximate distance.'} Driver confirms the final fare before pickup.</p><button type="button" disabled={busy || !!activePassengerRide} onClick={requestRide} className="mt-4 min-h-12 w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Requesting…' : 'Request this taxi'}</button></div>}
        </form>

        <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
          <div className="flex items-start gap-3"><div className={`rounded-xl p-3 ${driverInfo.availability?.online ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300'}`}><CarFront className="h-5 w-5" /></div><div className="min-w-0 flex-1"><h2 className="font-black text-slate-900 dark:text-white">Drive local taxi rides</h2><p className="mt-1 text-xs text-slate-500">Available to transport drivers with approved checks and a local taxi vehicle with 3–7 seats.</p></div></div>
          {driverInfo.eligible && driverInfo.vehicles.length > 0 ? <>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Taxi vehicle<select value={selectedVehicleId} disabled={driverInfo.availability?.online} onChange={(event) => setSelectedVehicleId(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm disabled:opacity-70 dark:border-gray-700 dark:bg-gray-950">{driverInfo.vehicles.map((vehicle) => <option key={vehicle._id} value={vehicle._id}>{vehicle.carColor} {vehicle.carType} · {vehicle.plateNumber}</option>)}</select></label>
            <button type="button" disabled={busy || (!driverInfo.availability?.online && !selectedVehicleId)} onClick={() => setAvailability(!driverInfo.availability?.online)} className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-black text-white disabled:opacity-60 ${driverInfo.availability?.online ? 'bg-slate-800 hover:bg-slate-900' : 'bg-emerald-600 hover:bg-emerald-700'}`}><Power className="h-4 w-4" />{busy ? 'Updating…' : driverInfo.availability?.online ? 'Go offline' : 'Go online for taxi rides'}</button>
            <p className="text-[10px] leading-relaxed text-slate-400">Your live location is shared only while you are online. When a ride is accepted, it is shared with that passenger until the ride ends.</p>
          </> : <div className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:bg-gray-800 dark:text-slate-300">{driverInfo.eligible ? 'No approved local taxi vehicle is linked to your account yet. Add an approved local vehicle with 3–7 seats in Transport Driver.' : 'Complete driver identity and licence checks, then add an approved local taxi vehicle to receive passenger requests.'}</div>}
        </section>
      </section>}

      {activePassengerRide && <section className="space-y-3"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-black text-slate-900 dark:text-white">Your ride</h2><p className="mt-1 text-xs text-slate-500">Status updates refresh automatically.</p></div><span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 dark:bg-blue-950/40 dark:text-blue-200"><Clock3 className="h-3.5 w-3.5" />{STATUS_LABELS[activePassengerRide.status]}</span></div>{renderRideProgress(activePassengerRide, 'passenger')}</section>}

      {driverInfo.eligible && <section className="space-y-3"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-black text-slate-900 dark:text-white">Taxi requests for you</h2><p className="mt-1 text-xs text-slate-500">Accept a request and confirm your fare before the passenger confirms.</p></div><span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">{driverOffers.length} requests</span></div>
      {driverOffers.map((ride) => <article key={ride._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-rose-600">{Number.isFinite(Number(ride.distanceToPickupKm)) ? `${Number(ride.distanceToPickupKm).toFixed(1)} km to pickup` : 'Nearby request'}</p><h3 className="mt-1 text-base font-black text-slate-900 dark:text-white">{ride.pickup.address} <span className="text-slate-400">→</span> {ride.destination.address}</h3><p className="mt-1 text-xs text-slate-500">Estimated trip: {ride.distanceKmEstimate} km · Fare estimate R{Number(ride.fareEstimate).toFixed(2)} · Passenger plans to pay by {(ride.paymentMethod || 'cash').toUpperCase()} directly</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">Approved rider request</span></div><label className="mt-4 block max-w-xs text-xs font-bold text-slate-600 dark:text-slate-300">Confirm your fare (R)<input type="number" min="1" max={Number(ride.fareEstimate) * 1.5} step="0.50" value={fareInputs[ride._id] ?? ride.fareEstimate} onChange={(event) => setFareInputs((current) => ({ ...current, [ride._id]: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950" /></label><div className="mt-4 flex gap-2"><button type="button" disabled={busy || !driverInfo.availability?.online} onClick={() => respondToRide(ride, 'accept')} className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">Accept & confirm fare</button><button type="button" disabled={busy} onClick={() => respondToRide(ride, 'decline')} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 dark:border-gray-700 dark:text-gray-300">Decline</button></div></article>)}
        {!driverOffers.length && <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 shadow-sm dark:bg-gray-900">{driverInfo.availability?.online ? 'You are online. New requests will appear here.' : 'Go online to receive nearby passenger requests.'}</p>}
      </section>}

      {activeDriverRide && <section className="space-y-3"><h2 className="text-xl font-black text-slate-900 dark:text-white">Ride you accepted</h2>{renderRideProgress(activeDriverRide, 'driver')}</section>}

      {(myRides.some((ride) => !ACTIVE_STATUSES.includes(ride.status)) || driverInfo.eligible) && <section className="space-y-3"><h2 className="text-lg font-black text-slate-900 dark:text-white">Recent taxi rides</h2><div className="grid gap-3 md:grid-cols-2">{[...myRides.filter((ride) => !ACTIVE_STATUSES.includes(ride.status)), ...rides.filter((ride) => idOf(ride.driverRef) === idOf(currentUser) && !ACTIVE_STATUSES.includes(ride.status))].slice(0, 6).map((ride) => renderRideProgress(ride, idOf(ride.driverRef) === idOf(currentUser) ? 'driver' : 'passenger'))}</div></section>}
    </div>
  </main>;
}
