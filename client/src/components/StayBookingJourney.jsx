import { useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { getPropertyRatePeriod, isDirectPayAccommodation } from '../utils/listingDisplay';

const questionLabel = (prompt) => prompt === 'still_on' ? 'Are we still on?' : 'How do I check in?';
const dateLabel = (date) => date ? new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';

export default function StayBookingJourney({ booking, viewerRole, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDates, setShowDates] = useState(false);
  const [date, setDate] = useState('');
  const [replyId, setReplyId] = useState('');
  const [reply, setReply] = useState('');
  const updateRef = useRef(onUpdated);
  const version = useRef(0);
  useEffect(() => { updateRef.current = onUpdated; }, [onUpdated]);
  const isStay = Boolean(booking?.listing && isDirectPayAccommodation(booking.listing) && ['day', 'night', 'month'].includes(getPropertyRatePeriod(booking.listing)));
  const active = ['confirmed', 'approved'].includes(booking?.status);
  useEffect(() => {
    if (!isStay || !booking?._id || !['pending', 'confirmed', 'approved'].includes(booking.status)) return undefined;
    let cancelled = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || version.current % 2) return;
      const current = version.current;
      try {
        const res = await authenticatedFetch(`/api/bookings/${booking._id}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && current === version.current) updateRef.current?.({ status: data.status, startDate: data.startDate, endDate: data.endDate, stayMilestones: data.stayMilestones, rescheduleRequest: data.rescheduleRequest, checkIns: data.checkIns });
      } catch { /* Keep the last known state visible. */ }
    };
    const timer = window.setInterval(refresh, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [isStay, booking?._id, booking?.status]);
  if (!isStay) return null;
  const guest = viewerRole === 'customer';
  const milestones = booking.stayMilestones || {};
  const request = booking.rescheduleRequest;
  const stage = booking.status === 'completed' ? 4 : milestones.arrivedAt ? 3 : milestones.onTheWayAt ? 2 : active ? 1 : 0;
  const closed = ['cancelled', 'declined'].includes(booking.status);
  const send = async (payload) => {
    version.current += 1;
    setBusy(true); setError('');
    try {
      const res = await authenticatedFetch(`/api/bookings/${booking._id}/stay-journey`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update this stay.');
      onUpdated?.(data); setShowDates(false); setDate(''); setReplyId(''); setReply('');
    } catch (err) { setError(err.message); }
    finally { version.current += 1; setBusy(false); }
  };
  const proposeDate = (event) => {
    event.preventDefault();
    const original = new Date(booking.startDate).toISOString();
    send({ action: 'reschedule', startDate: `${date}${original.slice(10)}` });
  };
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-800">
      <h3 className="font-semibold">Stay updates</h3>
      {closed ? <p className="text-sm">This stay was {booking.status}.</p> : <ol className="space-y-1 text-sm">
        {['Requested', 'Host accepted', 'On the way', 'Arrived', 'Completed'].map((label, index) => <li key={label} className={index <= stage ? 'font-semibold text-slate-900' : 'text-slate-500'}><span className="mr-2" aria-hidden="true">{index <= stage ? '●' : '○'}</span>{label}</li>)}
      </ol>}
      {active && guest && <div className="flex flex-wrap gap-2">
        {!milestones.onTheWayAt && !milestones.arrivedAt && <button disabled={busy} className={button} onClick={() => send({ action: 'on_way' })}>I’m on the way</button>}
        {!milestones.arrivedAt && <button disabled={busy} className={button} onClick={() => send({ action: 'arrived' })}>Mark arrived</button>}
        {['still_on', 'how_far'].map(prompt => <button key={prompt} disabled={busy || booking.checkIns?.some(c => c.prompt === prompt && !c.respondedAt)} className={button} onClick={() => send({ action: 'follow_up', prompt })}>{questionLabel(prompt)}</button>)}
        {!milestones.arrivedAt && request?.status !== 'pending' && new Date(booking.startDate) > new Date() && <button className={button} onClick={() => setShowDates(!showDates)}>Request new date</button>}
      </div>}
      {active && !guest && !milestones.arrivedAt && <button disabled={busy} className={button} onClick={() => send({ action: 'arrived' })}>Confirm guest arrived</button>}
      {showDates && <form onSubmit={proposeDate} className="space-y-2"><label className="block text-sm">New check-in date<input required type="date" value={date} onChange={e => setDate(e.target.value)} className="mt-1 block rounded-lg border p-2" /></label><p className="text-xs text-slate-600">The stay length stays the same. Your current dates remain booked until the host accepts.</p><button disabled={busy} className={button}>Send date request</button></form>}
      {request?.status && <div className="rounded-lg bg-slate-50 p-3 text-sm"><strong>Date change {request.status}</strong><p>{dateLabel(request.proposedStart)} – {dateLabel(request.proposedEnd)}</p>
        {active && !guest && request.status === 'pending' && <div className="mt-2 flex gap-2">{['accepted', 'declined'].map(response => <button key={response} disabled={busy} className={button} onClick={() => send({ action: 'respond_reschedule', response })}>{response === 'accepted' ? 'Accept' : 'Decline'}</button>)}</div>}
      </div>}
      {(booking.checkIns || []).map(item => <div key={item._id} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold">{questionLabel(item.prompt)}</p><p className="text-slate-600">{item.respondedAt ? item.responseNote : 'Waiting for host reply'}</p>
        {active && !guest && !item.respondedAt && (replyId === item._id ? <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); send({ action: 'reply', checkInId: item._id, note: reply }); }}><input required maxLength={240} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply" className="w-full rounded-lg border p-2" /><button disabled={busy} className={button}>Send reply</button></form> : <button className={`${button} mt-2`} onClick={() => setReplyId(item._id)}>Reply</button>)}
      </div>)}
      <p className="text-xs text-slate-600">Arrange payment directly with the host. LoopOut does not collect the stay payment.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
