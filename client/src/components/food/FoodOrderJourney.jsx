import React, { useState } from 'react';
import { updateFoodOrderJourney } from '../../services/lunchService';

export default function FoodOrderJourney({ order, role = 'customer', onUpdated }) {
  const [mode, setMode] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = order._id || order.id;
  if (!id) return null;
  const delivery = order.fulfilment === 'delivery';
  const courierStage = order.courier?.assignmentStatus;
  const stage = order.status === 'Completed' ? 4 : delivery && ['arrived', 'delivered'].includes(courierStage) ? 3
    : delivery && ['picked_up', 'en_route', 'delivered'].includes(courierStage) ? 2
    : ['Preparing', 'Ready for Collection'].includes(order.status) ? 1 : 0;
  const labels = delivery ? ['Requested', 'Accepted / preparing', 'On the way', 'Arrived', 'Completed'] : ['Requested', 'Accepted / preparing', 'Ready for collection', 'Collected', 'Completed'];
  const closed = ['Completed', 'Cancelled'].includes(order.status);
  const send = async (action, payload = {}) => {
    setBusy(true); setError('');
    try { const result = await updateFoodOrderJourney(id, action, payload); setMode(''); setValue(''); onUpdated?.(result.order); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const latest = (order.customerUpdates || []).at(-1);
  return <section className="space-y-3 rounded-2xl bg-gray-50 p-3 dark:bg-gray-800" aria-label="Food order timeline">
    <h4 className="text-sm font-bold text-gray-900 dark:text-white">📍 Order timeline</h4>
    {order.status === 'Cancelled' ? <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Cancelled · {order.cancellationReason || 'Order cancelled'}</p> : <ol className="flex flex-wrap gap-1.5">{labels.map((label, index) => <li key={label} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${index <= stage ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-600 dark:bg-gray-900 dark:text-gray-300'}`}>{label}</li>)}</ol>}
    {!closed && role === 'customer' && <>
      <div className="flex flex-wrap gap-2">{[['still_on', '💬 Are we still on?'], ['how_far', '📍 How far are you?']].map(([prompt, label]) => <button key={prompt} disabled={busy} onClick={() => send('check_in', { prompt })} className="rounded-lg bg-blue-700 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-50">{label}</button>)}</div>
      {latest && <p className="text-xs text-gray-600 dark:text-gray-300">{latest.respondedAt ? `Shop / courier: ${latest.reply}` : 'Waiting for a reply. You can follow up again after two minutes.'}</p>}
      {['Pending', 'Preparing'].includes(order.status) && <div className="flex flex-wrap gap-3"><button onClick={() => { setMode(mode === 'reschedule' ? '' : 'reschedule'); setValue(''); }} className="text-xs font-bold text-blue-700 dark:text-blue-300">Request different time</button><button onClick={() => { setMode(mode === 'cancel' ? '' : 'cancel'); setValue(''); }} className="text-xs font-bold text-rose-700 dark:text-rose-300">Cancel order</button></div>}
      {mode && <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); send(mode, mode === 'cancel' ? { reason: value } : { scheduledFor: new Date(value).toISOString() }); }}>
        <input required type={mode === 'cancel' ? 'text' : 'datetime-local'} maxLength={mode === 'cancel' ? 240 : undefined} placeholder="Reason for cancellation" value={value} onChange={(event) => setValue(event.target.value)} className="w-full rounded-lg border p-2 text-xs dark:bg-gray-900" />
        <p className="text-xs text-gray-500 dark:text-gray-400">{mode === 'cancel' ? 'The shop will be notified. Arrange any direct-payment refund with the shop.' : 'The original time remains until the shop accepts.'}</p>
        <button disabled={busy} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">{mode === 'cancel' ? 'Confirm cancellation' : 'Send request'}</button>
      </form>}
      {order.rescheduleRequest?.status && <p className="text-xs text-gray-600 dark:text-gray-300">New time request · {order.rescheduleRequest.scheduledFor ? new Date(order.rescheduleRequest.scheduledFor).toLocaleString('en-ZA') : ''} · {order.rescheduleRequest.status}</p>}
      {order.scheduledFor && new Date(order.scheduledFor) > new Date() && <p className="text-xs text-gray-600 dark:text-gray-300">⏰ Scheduled for {new Date(order.scheduledFor).toLocaleString('en-ZA')} · reminders before the order</p>}
    </>}
    {!closed && role !== 'customer' && <>
      {(order.customerUpdates || []).filter((entry) => !entry.respondedAt).map((entry) => <div key={entry._id} className="space-y-1"><p className="text-xs dark:text-gray-200">Customer asks · {entry.prompt === 'still_on' ? 'Are we still on?' : 'How far are you?'}</p><form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); send('reply', { checkInId: entry._id, reply: value }); }}><input required maxLength={240} value={value} onChange={(event) => setValue(event.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-xs dark:bg-gray-900" /><button disabled={busy} className="rounded-lg bg-blue-700 px-3 text-xs text-white">Reply</button></form></div>)}
      {role === 'owner' && order.rescheduleRequest?.status === 'pending' && <div className="space-y-2"><p className="text-xs dark:text-gray-300">Requested time · {new Date(order.rescheduleRequest.scheduledFor).toLocaleString('en-ZA')}</p><div className="flex gap-2"><button disabled={busy} onClick={() => send('accept_reschedule')} className="text-xs font-bold text-blue-700">Accept new time</button><button disabled={busy} onClick={() => send('decline_reschedule')} className="text-xs font-bold text-rose-700">Decline</button></div></div>}
    </>}
    {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
  </section>;
}
