import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { authenticatedFetch } from '../../utils/authenticatedFetch';

const stages = ['Assigned', 'Picked up', 'On the way', 'Arrived', 'Delivered'];
const stageKeys = ['assigned', 'picked_up', 'en_route', 'arrived', 'delivered'];
const quickMessages = ['Please confirm your delivery address.', 'Please share a nearby landmark.', 'Please send your gate or unit number.'];

export default function CourierDeliveryDetails({ order }) {
  const { currentUser } = useSelector((state) => state.user);
  const uid = String(currentUser?._id || currentUser?.id || '');
  const isCourier = Boolean(uid && uid === String(order.courier?.courierId || ''));
  const isCustomer = Boolean(uid && uid === String(order.customerId || ''));
  const [messages, setMessages] = useState(order.deliveryMessages || []);
  const [message, setMessage] = useState('');
  const [minutes, setMinutes] = useState('');
  const [eta, setEta] = useState(order.courier?.etaMinutes || null);
  const [confirmed, setConfirmed] = useState(Boolean(order.courier?.customerConfirmedAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setMessages(order.deliveryMessages || []); }, [order.deliveryMessages]);
  useEffect(() => { setEta(order.courier?.etaMinutes || null); setConfirmed(Boolean(order.courier?.customerConfirmedAt)); }, [order.courier?.etaMinutes, order.courier?.customerConfirmedAt]);
  const stage = order.courier?.assignmentStatus;
  const index = stageKeys.indexOf(stage);
  const id = order.id || order._id;
  const active = ['assigned', 'picked_up', 'en_route', 'arrived'].includes(stage) && !['Completed', 'Cancelled'].includes(order.status);
  const request = async (path, method, body) => {
    setBusy(true);
    setError('');
    try {
      const response = await authenticatedFetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.error || 'Could not update delivery.');
      if (Array.isArray(data.deliveryMessages)) setMessages(data.deliveryMessages);
      if (data.courier?.etaMinutes) setEta(data.courier.etaMinutes);
      if (data.courier?.customerConfirmedAt) setConfirmed(true);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally { setBusy(false); }
  };
  const send = async (text) => {
    if (!text.trim()) return;
    if (await request(`/api/lunch/orders/${id}/courier/message`, 'POST', { message: text.trim() })) setMessage('');
  };
  return (
    <section className="space-y-3 rounded-xl bg-white p-3 dark:bg-gray-950/70" aria-label="Delivery details">
      <ol className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {stages.map((label, i) => <li key={label}>
          <div className={`h-1.5 rounded-full ${i <= index ? 'bg-emerald-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
          <span className={`mt-1 block text-[10px] font-bold ${i <= index ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-500'}`}>{label}</span>
        </li>)}
      </ol>
      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <p><strong>Pickup</strong><br />{order.shopAddress || `${order.shopName} · address to be confirmed`}
          {isCourier && order.shopAddress && <><br /><a className="font-bold text-blue-700 dark:text-blue-300" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(order.shopAddress)}`} target="_blank" rel="noreferrer">Directions</a></>}
        </p>
        <p><strong>Drop-off</strong><br />{order.deliveryAddress || 'Address to be confirmed'}
          {isCourier && order.deliveryAddress && <><br /><a className="font-bold text-blue-700 dark:text-blue-300" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(order.deliveryAddress)}`} target="_blank" rel="noreferrer">Directions</a></>}
        </p>
      </div>
      {eta && active && <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">Driver estimate: {eta} minutes{order.courier?.etaUpdatedAt ? ` · updated ${new Date(order.courier.etaUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</p>}
      {isCourier && active && (
        <form onSubmit={async (event) => { event.preventDefault(); await request(`/api/lunch/orders/${id}/courier/eta`, 'PUT', { minutes: Number(minutes) }); }} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold">Delivery ETA (minutes)
            <input required type="number" min="1" max="1440" value={minutes} onChange={(event) => setMinutes(event.target.value)} className="mt-1 block min-h-10 w-28 rounded-lg border px-2 dark:bg-gray-900" />
          </label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white">Share ETA</button>
        </form>
      )}
      {active && (isCourier || isCustomer) && (
        <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
          <h3 className="text-xs font-bold">Delivery messages</h3>
          {messages.map((entry) => <p key={entry._id || entry.createdAt} className="rounded-lg bg-gray-50 p-2 text-xs dark:bg-gray-900"><strong>{entry.senderRole === 'courier' ? 'Driver' : 'Customer'} </strong>{entry.text}</p>)}
          {isCourier && <div className="flex flex-wrap gap-1.5">{quickMessages.map((text) => <button key={text} type="button" disabled={busy} onClick={() => send(text)} className="min-h-10 rounded-lg border border-blue-200 px-2 text-xs font-semibold text-blue-700 dark:text-blue-300">{text}</button>)}</div>}
          <form onSubmit={(event) => { event.preventDefault(); send(message); }} className="flex gap-2">
            <input maxLength={240} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a delivery message" className="min-w-0 flex-1 rounded-lg border px-2 text-sm dark:bg-gray-900" />
            <button disabled={busy || !message.trim()} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">Send</button>
          </form>
        </div>
      )}
      {stage === 'delivered' && (confirmed ? <p className="text-xs font-bold text-emerald-700">Customer confirmed delivery.</p> :
        isCustomer && <button type="button" disabled={busy} onClick={() => request(`/api/lunch/orders/${id}/status`, 'PATCH', { status: 'Completed' })} className="min-h-11 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white">Confirm delivery received</button>)}
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    </section>
  );
}
