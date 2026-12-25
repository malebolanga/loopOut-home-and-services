import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import SaveBookingProvider from './SaveBookingProvider';

const stages = [
  ['Requested', 'createdAt'], ['Accepted', 'acceptedAt'], ['On the way', 'enrouteAt'], ['Arrived / started', 'arrivedAt'],
  ['Work finished', 'workFinishedAt'], ['Completion confirmed', 'completionConfirmedAt'],
];
const stageIndex = { pending: 0, confirmed: 1, approved: 1, assigned: 1, enroute: 2, ongoing: 3, work_completed: 4, completed: 5 };
const nextAction = {
  confirmed: ['enroute', 'Mark on the way'],
  approved: ['enroute', 'Mark on the way'],
  assigned: ['enroute', 'Mark on the way'],
  enroute: ['ongoing', 'Mark arrived / start service'],
  ongoing: ['work_completed', 'Mark work complete'],
};
const displayDate = (value) => new Date(value).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });

export default function ServiceBookingJourney({ booking, viewerRole, onUpdated, onCompletionConfirmed }) {
  const navigate = useNavigate();
  const [showReschedule, setShowReschedule] = useState(false);
  const [newTime, setNewTime] = useState('');
  const [showLate, setShowLate] = useState(false);
  const [lateMinutes, setLateMinutes] = useState('15');
  const [lateMessage, setLateMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const updatedRef = useRef(onUpdated);
  const mutationRef = useRef(0);
  useEffect(() => { updatedRef.current = onUpdated; }, [onUpdated]);
  const isService = Boolean(booking?.helper || booking?.service);
  const isOpen = ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing', 'work_completed'].includes(booking?.status);
  useEffect(() => {
    if (!booking?._id || !isService || !isOpen || !['customer', 'provider'].includes(viewerRole)) return undefined;
    let cancelled = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      const version = mutationRef.current;
      if (version % 2 !== 0) return;
      try {
        const response = await authenticatedFetch(`/api/bookings/${booking._id}`);
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && version === mutationRef.current) updatedRef.current?.({
          status: data.status, startDate: data.startDate, endDate: data.endDate,
          serviceMilestones: data.serviceMilestones, rescheduleRequest: data.rescheduleRequest, checkIns: data.checkIns, arrivalUpdate: data.arrivalUpdate,
        });
      } catch { /* Keep the last known progress visible. */ }
    };
    const timer = window.setInterval(refresh, 15_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [booking?._id, isService, isOpen, viewerRole]);
  const index = stageIndex[booking?.status];
  if (!(booking?.helper || booking?.service) || index === undefined || !['customer', 'provider'].includes(viewerRole)) return null;
  const request = booking.rescheduleRequest;
  const canReschedule = ['confirmed', 'approved', 'assigned'].includes(booking.status) && new Date(booking.startDate) > new Date();
  const action = nextAction[booking.status];
  const paymentDue = ['work_completed', 'completed'].includes(booking.status);
  const payment = booking.servicePayment || {};
  const openConversation = async () => {
    const participant = viewerRole === 'customer' ? (booking.helper?.userRef || booking.service?.userRef || booking.service?.creator) : booking.user;
    const id = participant?._id || participant;
    if (!id) { setError('Contact details are unavailable for this booking.'); return; }
    setBusy(true); setError('');
    try {
      const response = await authenticatedFetch(`/api/messages/conversation/${id}`);
      const data = await response.json();
      if (!response.ok || !data._id) throw new Error('Could not open the conversation.');
      navigate(`/messages/${data._id}`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const send = async (path, body) => {
    mutationRef.current += 1;
    setBusy(true);
    setError('');
    try {
      const response = await authenticatedFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update this booking.');
      onUpdated?.(data);
      if (data.arrivalUpdate) { setShowLate(false); setLateMessage(''); }
      if (body.status === 'completed') onCompletionConfirmed?.();
      setShowReschedule(false);
      setNewTime('');
    } catch (err) {
      setError(err.message || 'Could not update this booking.');
    } finally {
      mutationRef.current += 1;
      setBusy(false);
    }
  };
  return (
    <section className="my-4 rounded-2xl bg-slate-50 p-4 dark:bg-gray-800" aria-label="Service booking progress">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Booking progress</h3>
      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Confirm the price and payment terms with the provider. Pay the provider directly after the work is finished. LoopOut does not collect this payment.</p>
      <ol className="mt-3 space-y-2">
        {stages.map(([stage, timeKey], i) => (
          <li key={stage} className="flex items-center gap-2.5">
            <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${i <= index ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-gray-700'}`} />
            <span className={`text-xs font-semibold ${i <= index ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}`}>{stage}</span>
            {(timeKey === 'createdAt' ? booking.createdAt : booking.serviceMilestones?.[timeKey]) && <time dateTime={timeKey === 'createdAt' ? booking.createdAt : booking.serviceMilestones[timeKey]} className="ml-auto text-[11px] text-slate-500 dark:text-slate-400">{displayDate(timeKey === 'createdAt' ? booking.createdAt : booking.serviceMilestones[timeKey])}</time>}
          </li>
        ))}
      </ol>
      {viewerRole === 'provider' && booking.status === 'pending' && (
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={busy} onClick={() => send(`/api/bookings/update/${booking._id}`, { status: 'confirmed' })} className="min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white">Accept request</button>
          <button type="button" disabled={busy} onClick={() => send(`/api/bookings/update/${booking._id}`, { status: 'declined' })} className="min-h-11 rounded-xl border border-rose-300 px-4 text-sm font-bold text-rose-700 dark:text-rose-300">Decline</button>
        </div>
      )}
      {booking.arrivalUpdate?.estimatedArrivalAt && ['confirmed', 'approved', 'assigned', 'enroute'].includes(booking.status) && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Latest arrival estimate · {displayDate(booking.arrivalUpdate.estimatedArrivalAt)}{booking.arrivalUpdate.message ? ` · ${booking.arrivalUpdate.message}` : ''}</p>
      )}
      {viewerRole === 'provider' && ['confirmed', 'approved', 'assigned', 'enroute'].includes(booking.status) && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowLate(!showLate)} className="min-h-11 rounded-xl border border-amber-300 px-3 text-sm font-bold text-amber-800 dark:text-amber-200">{showLate ? 'Cancel update' : 'Running late'}</button>
          {showLate && <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); send(`/api/bookings/${booking._id}/arrival-update`, { minutes: Number(lateMinutes), message: lateMessage }); }}>
            <label className="block text-xs font-semibold">Minutes until arrival<input required type="number" min="1" max="1440" value={lateMinutes} onChange={(event) => setLateMinutes(event.target.value)} className="mt-1 block w-full rounded-lg border p-2 dark:bg-gray-900" /></label>
            <label className="block text-xs font-semibold">Optional note<input maxLength={240} value={lateMessage} onChange={(event) => setLateMessage(event.target.value)} className="mt-1 block w-full rounded-lg border p-2 dark:bg-gray-900" /></label>
            <button disabled={busy} className="min-h-10 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white">Send arrival estimate</button>
          </form>}
        </div>
      )}
      {booking.status === 'work_completed' && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Provider marked work complete. Customer confirmation is still needed.</p>}
      {paymentDue && <div className="mt-3 space-y-2 rounded-xl bg-white p-3 text-sm dark:bg-gray-900">
        <h4 className="font-bold">Service payment</h4>
        <p>Agreed booking total · R{Number(booking.totalPrice || 0).toLocaleString('en-ZA')}</p>
        <p role="status" className="text-xs font-semibold">{payment.receivedAt ? 'Provider confirmed receipt' : payment.reportedPaidAt ? 'Customer reported payment · waiting for provider receipt' : 'Payment due directly to the provider'}</p>
        {!payment.receivedAt && viewerRole === 'customer' && !payment.reportedPaidAt && <button type="button" disabled={busy} onClick={() => send(`/api/bookings/${booking._id}/service-payment`, { action: 'report_paid' })} className="min-h-11 rounded-xl border border-slate-300 px-3 text-xs font-bold">I paid the provider</button>}
        {!payment.receivedAt && viewerRole === 'provider' && <button type="button" disabled={busy} onClick={() => send(`/api/bookings/${booking._id}/service-payment`, { action: 'confirm_received' })} className="min-h-11 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white">Confirm payment received</button>}
        <p className="text-xs text-slate-500">These updates record what each party reports. No money is transferred in LoopOut.</p>
      </div>}
      {booking.serviceMilestones?.arrivalConfirmedAt && <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Customer confirmed arrival.</p>}
      {isOpen && new Date(booking.endDate) < new Date() && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">The scheduled time has passed. Confirm the outcome or <Link className="font-bold text-blue-700 dark:text-blue-300" to={`/contact?bookingId=${booking._id}`}>get booking help</Link>.</p>
      )}
      {viewerRole === 'customer' && ['ongoing', 'work_completed'].includes(booking.status) && !booking.serviceMilestones?.arrivalConfirmedAt && (
        <button type="button" disabled={busy} onClick={() => send(`/api/bookings/${booking._id}/confirm-arrival`, {})} className="mt-2 min-h-11 rounded-xl border border-emerald-300 px-3 text-sm font-bold text-emerald-700 dark:text-emerald-300">Confirm arrival</button>
      )}
      {viewerRole === 'customer' && booking.status === 'work_completed' && (
        <button type="button" disabled={busy} onClick={() => send(`/api/bookings/update/${booking._id}`, { status: 'completed' })} className="mt-2 min-h-11 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white">Confirm work completed</button>
      )}
      {viewerRole === 'provider' && action && (
        <button disabled={busy} type="button" onClick={() => send(`/api/bookings/update/${booking._id}`, { status: action[0] })} className="mt-3 min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-50">{action[1]}</button>
      )}
      <button type="button" disabled={busy} onClick={openConversation} className="mt-3 min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-bold text-blue-700 dark:text-blue-300">Message {viewerRole === 'customer' ? 'provider' : 'customer'}</button>
      {request?.status && (
        <p className="mt-3 rounded-xl bg-white p-3 text-xs text-slate-700 dark:bg-gray-900 dark:text-slate-200">
          New time {request.status}: {displayDate(request.proposedStart)}
        </p>
      )}
      {viewerRole === 'provider' && request?.status === 'pending' && canReschedule && (
        <div className="mt-2 flex gap-2">
          {['accepted', 'declined'].map((response) => <button key={response} type="button" disabled={busy} onClick={() => send(`/api/bookings/${booking._id}/reschedule/respond`, { response })} className="min-h-10 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white disabled:opacity-50">{response === 'accepted' ? 'Accept new time' : 'Decline new time'}</button>)}
        </div>
      )}
      {viewerRole === 'customer' && canReschedule && request?.status !== 'pending' && (
        <>
          <button type="button" onClick={() => setShowReschedule(!showReschedule)} className="mt-3 min-h-11 text-sm font-bold text-blue-700 dark:text-blue-300">{showReschedule ? 'Cancel' : 'Request a different time'}</button>
          {showReschedule && (
            <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); if (newTime) send(`/api/bookings/${booking._id}/reschedule`, { startDate: new Date(newTime).toISOString() }); }}>
              <label className="block text-xs font-semibold">New appointment time
                <input required type="datetime-local" value={newTime} onChange={(event) => setNewTime(event.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:bg-gray-900" />
              </label>
              <p className="text-xs text-slate-500">Your original booking stays in place until the provider accepts.</p>
              <button disabled={busy} className="min-h-10 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white disabled:opacity-50">Send request</button>
            </form>
          )}
        </>
      )}
      {viewerRole === 'customer' && (booking.helper?._id || booking.service?._id) && (
        <SaveBookingProvider key={booking.helper?._id || booking.service?._id} itemId={booking.helper?._id || booking.service?._id} itemType={booking.helper ? 'helper' : 'service'} />
      )}
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    </section>
  );
}
