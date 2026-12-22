import React, { useCallback, useEffect, useState } from 'react';
import { getFoodTableBookings, updateFoodTableBooking } from '../../services/lunchService';

const stages = ['Requested', 'Confirmed', 'On the way', 'Arrived', 'Completed'];

function TableCard({ booking, update }) {
  const [form, setForm] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const customer = booking.viewerRole === 'customer';
  const stage = stages.indexOf(booking.status);
  const send = async (action, payload = {}) => {
    setBusy(true); setError('');
    try { await updateFoodTableBooking(booking._id, action, payload); setForm(''); setReply(''); await update(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const button = (label, action, payload) => <button type="button" disabled={busy} onClick={() => send(action, payload)} className="min-h-10 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white disabled:opacity-50">{label}</button>;
  return <article className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
    <div><h3 className="font-bold text-gray-900 dark:text-white">🪑 {booking.shopName}</h3><p className="text-xs text-gray-500 dark:text-gray-400">{booking.date} · {booking.time} · {booking.guests} guests{!customer ? ` · ${booking.customerName}` : ''}</p></div>
    {stage < 0 ? <p className="text-sm font-semibold text-rose-600">{booking.status} · {booking.cancellationReason}</p> : <ol className="flex flex-wrap gap-2">{stages.map((label, index) => <li key={label} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${index <= stage ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-500 dark:bg-gray-800'}`}>{label}</li>)}</ol>}
    {customer && booking.status === 'Confirmed' && button('🚗 I’m on the way', 'on_way')}
    {!customer && <div className="flex flex-wrap gap-2">{booking.status === 'Requested' && <>{button('Confirm', 'confirm')}{button('Decline', 'decline')}</>}{['Confirmed', 'On the way'].includes(booking.status) && button('Mark arrived', 'arrived')}{booking.status === 'Arrived' && button('Complete', 'complete')}</div>}
    {customer && ['Confirmed', 'On the way'].includes(booking.status) && <div className="flex flex-wrap gap-2">{button('💬 Are we still on?', 'check_in', { prompt: 'still_on' })}{button('📍 How far are you?', 'check_in', { prompt: 'how_far' })}</div>}
    {(booking.checkIns || []).map((entry) => <div key={entry._id} className="rounded-lg bg-gray-50 p-2 text-xs dark:bg-gray-800"><p className="font-semibold dark:text-gray-200">{entry.prompt === 'still_on' ? 'Are we still on?' : 'How far are you?'}</p>{entry.respondedAt ? <p className="mt-1 text-emerald-700 dark:text-emerald-300">Shop: {entry.reply}</p> : customer ? <p className="mt-1 text-gray-500">Waiting for reply</p> : <div className="mt-2 flex gap-2"><input aria-label="Reply to customer" value={reply} maxLength={240} onChange={(e) => setReply(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 dark:bg-gray-900" />{button('Reply', 'reply', { checkInId: entry._id, reply })}</div>}</div>)}
    {booking.rescheduleRequest?.status && <p className="text-xs text-gray-600 dark:text-gray-300">New time {booking.rescheduleRequest.date} {booking.rescheduleRequest.time} · {booking.rescheduleRequest.status}</p>}
    {!customer && booking.rescheduleRequest?.status === 'pending' && <div className="flex gap-2">{button('Accept new time', 'accept_reschedule')}{button('Decline', 'decline_reschedule')}</div>}
    {customer && ['Requested', 'Confirmed', 'On the way'].includes(booking.status) && <div className="flex flex-wrap gap-3">
      {['Requested', 'Confirmed'].includes(booking.status) && booking.rescheduleRequest?.status !== 'pending' && <button onClick={() => setForm(form === 'reschedule' ? '' : 'reschedule')} className="text-xs font-bold text-blue-700 dark:text-blue-300">Request new time</button>}
      <button onClick={() => setForm(form === 'cancel' ? '' : 'cancel')} className="text-xs font-bold text-rose-700 dark:text-rose-300">Cancel booking</button>
    </div>}
    {form === 'reschedule' && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); send('reschedule', { date, time }); }}><input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border p-2 dark:bg-gray-900" /><input required type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded-lg border p-2 dark:bg-gray-900" /><button disabled={busy} className="rounded-lg bg-blue-700 px-3 text-xs font-bold text-white">Send request</button><p className="w-full text-xs text-gray-500">Your original time stays in place until the shop accepts.</p></form>}
    {form === 'cancel' && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send('cancel', { reason }); }}><input required maxLength={240} placeholder="Reason for cancellation" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border p-2 text-xs dark:bg-gray-900" /><p className="text-xs text-gray-500">The shop will be notified. Contact the shop about any payment already made.</p><button disabled={busy} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white">Confirm cancellation</button></form>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
  </article>;
}

export default function FoodTableBookings() {
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const data = await getFoodTableBookings(); setBookings(data.bookings || []); setError(''); }
    catch (err) { setError(err.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 15000); return () => window.clearInterval(timer); }, [refresh]);
  return <section className="space-y-3"><h2 className="text-lg font-bold text-gray-900 dark:text-white">🪑 Table bookings</h2>
    {loading ? <p className="text-sm text-gray-500">Loading bookings…</p> : error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : bookings.length ? bookings.map((booking) => <TableCard key={booking._id} booking={booking} update={refresh} />) : <p className="text-sm text-gray-500">No table bookings yet.</p>}
  </section>;
}
