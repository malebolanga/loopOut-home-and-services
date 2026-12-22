import { useEffect, useState } from 'react';
import { authenticatedFetch } from '../utils/authenticatedFetch';

const ACTIVE_SERVICE_STATUSES = new Set(['confirmed', 'approved', 'assigned', 'enroute', 'ongoing']);
const promptLabels = { still_on: 'Are we still on?', how_far: 'How far are you?' };
const responseLabels = { still_on: 'Yes, we’re still on.', on_the_way: 'I’m on the way.', running_late: 'I’m running late.' };

export default function BookingCheckIn({ booking, viewerRole, onUpdated }) {
  const [busyKey, setBusyKey] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const checkIns = Array.isArray(booking?.checkIns) ? booking.checkIns : [];
  const latest = checkIns[checkIns.length - 1];
  const isServiceBooking = Boolean(booking?.helper || booking?.service);
  const startAt = new Date(booking?.startDate || 0).getTime();
  const endAt = new Date(booking?.endDate || booking?.startDate || 0).getTime();
  const isWithinCheckInWindow = Number.isFinite(startAt) && startAt <= now + 24 * 60 * 60 * 1000 && endAt >= now - 6 * 60 * 60 * 1000;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!isServiceBooking || !ACTIVE_SERVICE_STATUSES.has(booking?.status) || !isWithinCheckInWindow || !['customer', 'provider'].includes(viewerRole)) return null;
  if (viewerRole === 'provider' && checkIns.length === 0) return null;

  const updateBookingCheckIns = (nextCheckIns) => {
    onUpdated?.({ checkIns: nextCheckIns });
  };

  const sendPrompt = async (prompt) => {
    setBusyKey(prompt);
    setError('');
    try {
      const response = await authenticatedFetch(`/api/bookings/${booking._id}/check-ins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not send your check-in.');
      updateBookingCheckIns(data.checkIns || []);
    } catch (err) {
      setError(err.message || 'Could not send your check-in.');
    } finally {
      setBusyKey('');
    }
  };

  const sendReply = async (checkIn, responseValue) => {
    setBusyKey(String(checkIn._id));
    setError('');
    try {
      const response = await authenticatedFetch(`/api/bookings/${booking._id}/check-ins/${checkIn._id}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: responseValue, note }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not send your reply.');
      setNote('');
      updateBookingCheckIns(data.checkIns || []);
    } catch (err) {
      setError(err.message || 'Could not send your reply.');
    } finally {
      setBusyKey('');
    }
  };

  const canAskAgain = !latest?.respondedAt && latest
    ? now - new Date(latest.requestedAt).getTime() >= 2 * 60 * 1000
    : true;
  const pendingReplies = checkIns.filter((checkIn) => !checkIn.respondedAt);

  return (
    <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900/50 dark:bg-rose-950/20" aria-label="Booking check-ins">
      <h3 className="text-sm font-black text-slate-900 dark:text-white">Quick check-in</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        {viewerRole === 'customer' ? 'Confirm the appointment or ask how far your provider is.' : 'Reply to the customer so they know the appointment is still on or you are on the way.'}
      </p>
      {viewerRole === 'customer' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busyKey !== '' || !canAskAgain} onClick={() => sendPrompt('still_on')} className="min-h-10 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50">
            {busyKey === 'still_on' ? 'Sending…' : 'Are we still on?'}
          </button>
          <button type="button" disabled={busyKey !== '' || !canAskAgain} onClick={() => sendPrompt('how_far')} className="min-h-10 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 disabled:opacity-50 dark:border-rose-900 dark:bg-gray-900 dark:text-rose-300">
            {busyKey === 'how_far' ? 'Sending…' : 'How far are you?'}
          </button>
        </div>
      )}
      {viewerRole === 'customer' && latest && !latest.respondedAt && !canAskAgain && <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Your message was sent. You can send another check-in after two minutes if the provider has not replied.</p>}
      {viewerRole === 'customer' && latest?.respondedAt && (
        <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-gray-900 dark:text-emerald-200">
          Provider: {responseLabels[latest.response] || 'Replied'}{latest.responseNote ? ` ${latest.responseNote}` : ''}
        </p>
      )}
      {viewerRole === 'provider' && pendingReplies.map((checkIn) => (
        <div key={checkIn._id} className="mt-3 rounded-xl bg-white p-3 dark:bg-gray-900">
          <p className="text-xs font-bold text-slate-800 dark:text-white">Customer asks: {promptLabels[checkIn.prompt] || 'Booking check-in'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busyKey !== ''} onClick={() => sendReply(checkIn, 'still_on')} className="min-h-10 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Yes, still on</button>
            <button type="button" disabled={busyKey !== ''} onClick={() => sendReply(checkIn, 'on_the_way')} className="min-h-10 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">I’m on the way</button>
            <button type="button" disabled={busyKey !== ''} onClick={() => sendReply(checkIn, 'running_late')} className="min-h-10 rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50 dark:border-amber-900 dark:text-amber-200">Running late</button>
          </div>
          <label className="mt-2 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">Optional timing note
            <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} placeholder="For example, about 10 minutes away" className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-gray-700 dark:bg-gray-950" />
          </label>
        </div>
      ))}
      {viewerRole === 'provider' && !pendingReplies.length && latest?.respondedAt && <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-200">Reply sent: {responseLabels[latest.response] || 'Updated'}{latest.responseNote ? ` ${latest.responseNote}` : ''}</p>}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
    </section>
  );
}
