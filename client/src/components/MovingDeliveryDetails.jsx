import { useState } from 'react';

const prompts = ['Please confirm the pickup address.', 'Please confirm the drop-off address.', 'Please share a nearby landmark.', 'Please send the gate or unit number.'];

export default function MovingDeliveryDetails({ request, role, busy, update }) {
  const [message, setMessage] = useState('');
  const [minutes, setMinutes] = useState('');
  const [leg, setLeg] = useState('pickup');
  const active = ['accepted', 'in_progress'].includes(request.status);
  const send = async (action, details) => {
    const ok = await update(request, action, details);
    if (ok && action === 'delivery_message') setMessage('');
  };
  return (
    <section className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-gray-800" aria-label="Moving delivery details">
      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <p><strong>Pickup</strong><br />{request.pickupAddress}</p>
        <p><strong>Drop-off</strong><br />{request.dropoffAddress}
          {role === 'driver' && <><br /><a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(request.dropoffAddress)}`} target="_blank" rel="noreferrer" className="font-bold text-blue-700 dark:text-blue-300">Directions</a></>}
        </p>
      </div>
      {request.etaMinutes && active && <p className="text-xs font-bold text-blue-700 dark:text-blue-300">Driver estimate to {request.etaLeg}: {request.etaMinutes} minutes{request.etaUpdatedAt ? ` · updated ${new Date(request.etaUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</p>}
      {role === 'driver' && active && (
        <form onSubmit={(event) => { event.preventDefault(); send('delivery_eta', { minutes: Number(minutes), leg }); }} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold">Destination
            <select value={leg} onChange={(event) => setLeg(event.target.value)} className="mt-1 block min-h-10 rounded-lg border px-2 dark:bg-gray-900"><option value="pickup">Pickup</option><option value="dropoff">Drop-off</option></select>
          </label>
          <label className="text-xs font-bold">ETA in minutes
            <input required type="number" min="1" max="1440" value={minutes} onChange={(event) => setMinutes(event.target.value)} className="mt-1 block min-h-10 w-24 rounded-lg border px-2 dark:bg-gray-900" />
          </label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white">Share ETA</button>
        </form>
      )}
      {role === 'driver' && request.status === 'in_progress' && !request.collectedAt && (
        <button type="button" disabled={busy} onClick={() => send('confirm_collection', {})} className="min-h-11 rounded-lg bg-teal-700 px-3 text-sm font-bold text-white">Confirm items collected</button>
      )}
      {request.collectedAt && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Collection confirmed by driver.</p>}
      {active && (
        <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-gray-700">
          <h3 className="text-xs font-bold">Delivery messages</h3>
          {(request.deliveryMessages || []).map((entry) => <p key={entry._id || entry.createdAt} className="rounded-lg bg-white p-2 text-xs dark:bg-gray-900"><strong>{entry.senderRole === 'driver' ? 'Driver' : 'Customer'} </strong>{entry.text}</p>)}
          {role === 'driver' && <div className="flex flex-wrap gap-1.5">{prompts.map((text) => <button type="button" key={text} disabled={busy} onClick={() => send('delivery_message', { message: text })} className="min-h-10 rounded-lg border border-blue-200 px-2 text-xs font-semibold text-blue-700 dark:text-blue-300">{text}</button>)}</div>}
          <form onSubmit={(event) => { event.preventDefault(); if (message.trim()) send('delivery_message', { message }); }} className="flex gap-2">
            <input maxLength={240} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a delivery message" className="min-w-0 flex-1 rounded-lg border px-2 text-sm dark:bg-gray-900" />
            <button disabled={busy || !message.trim()} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">Send</button>
          </form>
        </div>
      )}
    </section>
  );
}
