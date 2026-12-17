import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bus, Clock3, X } from 'lucide-react';
import axios from 'axios';
import { resolveApiUrl } from '../../utils/apiBaseUrl';

const SESSION_KEY = 'loopout.quickTripAnnouncementSeen';

const QuickTripAnnouncement = () => {
  const navigate = useNavigate();
  const [trip, setTrip] = useState(null);
  const [now, setNow] = useState(Date.now());

  const loadQuickTrip = useCallback(async () => {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      const response = await axios.get(resolveApiUrl('/api/shuttles/get'), { params: { isQuickTrip: true, limit: 50 } });
      const now = Date.now();
      const nextTrip = (response.data?.shuttles || [])
        .filter((item) => item?.isQuickTrip && ['scheduled', 'boarding'].includes(item.currentStatus)
          && Number(item.availableSeats) > 0 && item.departureDate
          && item.departureTime)
        .map((item) => {
          const date = new Date(item.departureDate);
          const match = String(item.departureTime).match(/(\d{1,2}):(\d{2})/);
          if (match) {
            const hours = Number(match[1]);
            const minutes = Number(match[2]);
            // Shuttle departure dates are interpreted in South African local time.
            const localDate = new Date(date.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
            item.__departureAt = new Date(`${localDate}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+02:00`).getTime();
          } else item.__departureAt = NaN;
          return item;
        })
        .filter((item) => item.__departureAt > now && item.__departureAt <= now + 5 * 60 * 60 * 1000)
        .sort((a, b) => a.__departureAt - b.__departureAt)[0];
      if (!nextTrip) return;
      sessionStorage.setItem(SESSION_KEY, String(nextTrip._id));
      setTrip(nextTrip);
    } catch {
      // A failed quick-trip lookup should not interrupt the homepage.
    }
  }, []);

  useEffect(() => {
    loadQuickTrip();
    const interval = window.setInterval(loadQuickTrip, 3 * 60 * 1000);
    const clock = window.setInterval(() => setNow(Date.now()), 60 * 1000);
    const refreshOnReturn = () => { if (document.visibilityState === 'visible') loadQuickTrip(); };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.clearInterval(interval);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [loadQuickTrip]);

  if (!trip) return null;
  if (trip.__departureAt <= now) return null;
  const hoursAway = Math.max(1, Math.ceil((trip.__departureAt - now) / (60 * 60 * 1000)));
  const departureClock = new Date(trip.__departureAt).toLocaleTimeString('en-ZA', { hour: 'numeric', minute: '2-digit' });

  return (
    <aside role="status" aria-label="Quick shuttle trip available" className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[140] mx-auto max-w-xl rounded-2xl border border-amber-300 bg-white p-4 shadow-2xl dark:border-amber-800 dark:bg-gray-900 sm:top-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"><Bus className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-amber-800 dark:text-amber-300"><Clock3 className="h-3.5 w-3.5" />Quick trip · leaves in about {hoursAway} hour{hoursAway === 1 ? '' : 's'}</div>
          <p className="mt-1 text-sm font-black text-gray-950 dark:text-white">{trip.originCity} <span className="text-amber-600">→</span> {trip.destinationCity}</p>
          <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300">Departure {departureClock} · {trip.availableSeats} seat{Number(trip.availableSeats) === 1 ? '' : 's'} available</p>
          <button type="button" onClick={() => navigate(`/shuttles?quickTrip=true&shuttleId=${encodeURIComponent(trip._id)}`)} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-gray-950 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-gray-800 dark:bg-amber-400 dark:text-gray-950 dark:hover:bg-amber-300">View trip <ArrowRight className="h-3.5 w-3.5" /></button>
        </div>
        <button type="button" onClick={() => setTrip(null)} aria-label="Dismiss quick trip announcement for this session" className="rounded-full p-1.5 text-gray-500 transition hover:bg-gray-100 dark:hover:bg-gray-800"><X className="h-4 w-4" /></button>
      </div>
    </aside>
  );
};

export default QuickTripAnnouncement;
