import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CarFront, Clock3, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import { resolveApiUrl } from '../utils/apiBaseUrl';
import TaxiRideMap from '../components/TaxiRideMap';

const labels = {
  searching: 'Finding a driver', accepted: 'Driver accepted', driver_arriving: 'Driver on the way',
  in_progress: 'Ride in progress', completed: 'Ride complete', cancelled: 'Ride cancelled', unmatched: 'No driver found',
};

export default function TaxiRideShare() {
  const { shareToken } = useParams();
  const [ride, setRide] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadRide = async () => {
      try {
        const response = await fetch(resolveApiUrl(`/api/taxi/share/${encodeURIComponent(shareToken)}`));
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'This trip link has expired or been removed.');
        if (active) { setRide(data.ride); setError(''); }
      } catch (loadError) { if (active) setError(loadError.message); }
    };
    loadRide();
    const timer = window.setInterval(loadRide, 10_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [shareToken]);

  return <main className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-gray-950">
    <article className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-rose-100 p-3 text-rose-700"><ShieldCheck className="h-6 w-6" /></div><div><h1 className="text-xl font-black text-slate-950 dark:text-white">Shared taxi trip</h1><p className="text-xs text-slate-500">Private live trip details from LoopOut</p></div></div>
      {error ? <div role="alert" className="mt-6 rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{error}</div> : !ride ? <p className="mt-6 text-sm text-slate-500">Loading trip details…</p> : <>
        <div className="mt-6 flex items-center gap-2 rounded-xl bg-blue-50 p-3 text-sm font-bold text-blue-900 dark:bg-blue-950/40 dark:text-blue-100"><Clock3 className="h-4 w-4" />{labels[ride.status] || ride.status}</div>
        <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 p-4 text-sm dark:border-gray-700"><p className="flex gap-2"><MapPin className="h-4 w-4 shrink-0 text-rose-600" /><span><b>Pickup:</b> {ride.pickup?.address}</span></p><p className="flex gap-2"><Navigation className="h-4 w-4 shrink-0 text-blue-600" /><span><b>Destination:</b> {ride.destination?.address}</span></p></div>
        {ride.status !== 'completed' && ride.status !== 'cancelled' && <TaxiRideMap ride={ride} />}
        {ride.driver && <div className="mt-4 flex items-center gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-gray-800">{ride.driver.avatar && <img src={ride.driver.avatar} alt="" className="h-12 w-12 rounded-full object-cover" />}<div className="min-w-0 flex-1"><p className="font-bold text-slate-950 dark:text-white">{ride.driver.name}</p><p className="text-xs text-slate-500">Verified driver</p></div><CarFront className="h-5 w-5 text-emerald-700" /><div className="text-right"><p className="text-sm font-bold text-slate-900 dark:text-white">{ride.vehicle?.color} {ride.vehicle?.type}</p><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{ride.vehicle?.plate}</p></div></div>}
        {ride.driverLocation && <a className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white" href={`https://maps.google.com/?q=${ride.driverLocation.lat},${ride.driverLocation.lng}`} target="_blank" rel="noreferrer">View driver's live location</a>}
        {ride.fareConfirmed != null && <p className="mt-4 text-sm font-bold text-slate-800 dark:text-slate-200">Confirmed fare: R{Number(ride.fareConfirmed).toFixed(2)}</p>}
      </>}
      <a href="tel:112" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-rose-700 px-4 py-3 text-sm font-black text-white">Call emergency services · 112</a>
      <p className="mt-2 text-center text-[10px] text-slate-500">If there is immediate danger, call 112. LoopOut does not dispatch emergency responders.</p>
    </article>
  </main>;
}
