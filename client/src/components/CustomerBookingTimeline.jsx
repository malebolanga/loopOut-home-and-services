import React, { useEffect, useRef } from 'react';
import { authenticatedFetch } from '../utils/authenticatedFetch';

export default function CustomerBookingTimeline({ booking, onUpdated }) {
  const updateRef = useRef(onUpdated);
  useEffect(() => { updateRef.current = onUpdated; }, [onUpdated]);
  const isService = Boolean(booking.helper || booking.service);
  const closed = ['completed', 'cancelled', 'declined'].includes(booking.status);
  useEffect(() => {
    if (isService || closed || !booking._id) return undefined;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await authenticatedFetch(`/api/bookings/${booking._id}`);
        if (response.ok) {
          const data = await response.json();
          if (active) updateRef.current?.({ status: data.status, startDate: data.startDate, endDate: data.endDate, cancellationReason: data.cancellationReason });
        }
      } catch { /* Keep the last known status visible. */ }
    };
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [booking._id, isService, closed]);
  if (isService) return null;
  const stage = { pending: 0, confirmed: 1, approved: 1, assigned: 1, enroute: 2, ongoing: 2, work_completed: 2, completed: 2 }[booking.status] ?? -1;
  const labels = ['Requested', 'Confirmed', 'Completed'];
  return <section className="my-3 rounded-2xl bg-slate-50 p-4 dark:bg-gray-800" aria-label="Booking timeline">
    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Booking timeline</h3>
    {stage < 0 ? <p className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">{booking.status === 'declined' ? 'Request declined' : 'Booking cancelled'}</p> :
      <ol className="mt-3 space-y-2">{labels.map((label, index) => <li key={label} className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"><span className={`h-3 w-3 rounded-full ${index <= stage ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-gray-600'}`} />{label}</li>)}</ol>}
    {booking.cancellationReason && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{booking.cancellationReason}</p>}
  </section>;
}
