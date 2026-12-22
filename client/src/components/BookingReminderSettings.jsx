import React, { useState } from 'react';
import { authenticatedFetch } from '../utils/authenticatedFetch';

export default function BookingReminderSettings({ booking, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabled = booking.customerRemindersEnabled !== false;
  const start = new Date(booking.startDate);
  if (!booking._id || !Number.isFinite(start.getTime()) || start <= new Date() || !['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(booking.status)) return null;
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await authenticatedFetch(`/api/bookings/${booking._id}/reminders`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !enabled }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update reminders.');
      onUpdated?.(data);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <section className="my-3 rounded-2xl bg-blue-50 p-4 dark:bg-blue-950/30">
    <div className="flex items-center justify-between gap-3">
      <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Appointment reminders</h3><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{enabled ? 'On for this booking, subject to your notification settings.' : 'Off for this booking.'}</p></div>
      <button type="button" role="switch" aria-checked={enabled} disabled={busy} onClick={toggle} className={`relative h-7 w-12 shrink-0 rounded-full ${enabled ? 'bg-blue-600' : 'bg-slate-400'} disabled:opacity-60`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-transform ${enabled ? 'left-1 translate-x-5' : 'left-1'}`} /><span className="sr-only">Appointment reminders</span></button>
    </div>
    {enabled && <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">Reminders may arrive before {start.toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}.</p>}
    {error && <p role="alert" className="mt-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
  </section>;
}
