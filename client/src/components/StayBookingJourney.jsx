import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { getPropertyRatePeriod, isDirectPayAccommodation } from '../utils/listingDisplay';

const questionLabel = (prompt) => prompt === 'still_on' ? 'Are we still on?' : 'How do I check in?';
const dateLabel = (date) => date ? new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const guideMethods = { in_person: 'Meet the host', lockbox: 'Lockbox', keypad: 'Keypad', other: 'Other arrangement' };
const emptyGuide = { method: 'in_person', arrivalInstructions: '', checkoutInstructions: '' };

const scheduledCheckout = (booking) => {
  if (booking.staySchedule?.checkOutAt) return new Date(booking.staySchedule.checkOutAt);
  const end = new Date(booking.endDate);
  if (!Number.isFinite(end.getTime())) return end;
  if (getPropertyRatePeriod(booking.listing) === 'hour' || !end.toISOString().endsWith('T00:00:00.000Z')) return end;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(booking.listing?.checkOutTime || '') ? booking.listing.checkOutTime : '11:00';
  return new Date(`${end.toISOString().slice(0, 10)}T${time}:00+02:00`);
};

export default function StayBookingJourney({ booking, viewerRole, onUpdated }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDates, setShowDates] = useState(false);
  const [date, setDate] = useState('');
  const [replyId, setReplyId] = useState('');
  const [reply, setReply] = useState('');
  const [editingGuide, setEditingGuide] = useState(false);
  const [guideDraft, setGuideDraft] = useState(emptyGuide);
  const updateRef = useRef(onUpdated);
  const version = useRef(0);
  useEffect(() => { updateRef.current = onUpdated; }, [onUpdated]);
  const isStay = Boolean(booking?.listing && isDirectPayAccommodation(booking.listing) && ['hour', 'day', 'night', 'month'].includes(getPropertyRatePeriod(booking.listing)));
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
        if (!cancelled && current === version.current) updateRef.current?.({ status: data.status, startDate: data.startDate, endDate: data.endDate, stayMilestones: data.stayMilestones, staySchedule: data.staySchedule, stayGuide: data.stayGuide, stayGuideAvailableAt: data.stayGuideAvailableAt, rescheduleRequest: data.rescheduleRequest, checkIns: data.checkIns });
      } catch { /* Keep the last known state visible. */ }
    };
    const timer = window.setInterval(refresh, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [isStay, booking?._id, booking?.status]);
  if (!isStay) return null;
  const guest = viewerRole === 'customer';
  const milestones = booking.stayMilestones || {};
  const request = booking.rescheduleRequest;
  const closed = ['cancelled', 'declined'].includes(booking.status);
  const send = async (payload) => {
    version.current += 1;
    setBusy(true); setError('');
    try {
      const res = await authenticatedFetch(`/api/bookings/${booking._id}/stay-journey`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update this stay.');
      onUpdated?.(data); setShowDates(false); setDate(''); setReplyId(''); setReply(''); setEditingGuide(false);
    } catch (err) { setError(err.message); }
    finally { version.current += 1; setBusy(false); }
  };
  const openConversation = async () => {
    const participant = guest ? booking.listing?.userRef : booking.user;
    const id = participant?._id || participant;
    if (!id) { setError('Contact details are unavailable for this stay.'); return; }
    setBusy(true); setError('');
    try {
      const res = await authenticatedFetch(`/api/messages/conversation/${id}`);
      const conversation = await res.json();
      if (!res.ok || !conversation._id) throw new Error('Could not open the conversation.');
      navigate(`/messages/${conversation._id}`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const openGuideEditor = () => {
    setGuideDraft({ ...emptyGuide, ...booking.stayGuide });
    setEditingGuide(true);
  };
  const proposeDate = (event) => {
    event.preventDefault();
    const original = new Date(booking.startDate).toISOString();
    send({ action: 'reschedule', startDate: `${date}${original.slice(10)}` });
  };
  const completeStay = async () => {
    setBusy(true); setError('');
    try {
      const res = await authenticatedFetch(`/api/bookings/update/${booking._id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'completed' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not complete this stay.');
      onUpdated?.({ status: data.status, stayMilestones: data.stayMilestones });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const timeLabel = (value) => new Date(value).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' });
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-800">
      <h3 className="font-semibold">Stay updates</h3>
      {booking.stayPrice?.basis === 'per_person' && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Agreed rate · R{booking.stayPrice.unitRate} per person × {booking.stayPrice.guests} guests × {booking.stayPrice.nights} nights = R{Number(booking.stayPrice.total).toLocaleString('en-ZA')}. This amount is saved with the request.</p>}
      {closed ? <p className="text-sm">This stay was {booking.status}.</p> : <ol className="space-y-1 text-sm">
        {[
          ['Requested', true],
          ['Host accepted', active || booking.status === 'completed'],
          ['On the way', Boolean(milestones.onTheWayAt)],
          ['Arrived', Boolean(milestones.arrivedAt)],
          ['Host checked guest in', Boolean(milestones.hostCheckedInAt)],
          ['Host checked guest out', Boolean(milestones.hostCheckedOutAt)],
        ].map(([label, done]) => <li key={label} className={done ? 'font-semibold text-slate-900' : 'text-slate-500'}><span className="mr-2" aria-hidden="true">{done ? '●' : '○'}</span>{label}</li>)}
      </ol>}
      {milestones.hostCheckedInAt && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
        <p className="font-semibold">Host recorded check-in</p>
        <p>{timeLabel(milestones.hostCheckedInAt)}</p>
        {milestones.hostCheckedOutAt && <p className="mt-2">Checked out {timeLabel(milestones.hostCheckedOutAt)}</p>}
      </div>}
      {!closed && <p className="text-xs text-slate-600">Agreed checkout · {timeLabel(scheduledCheckout(booking))}</p>}
      {(active || booking.status === 'completed') && <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
        <h4 className="font-semibold">Arrival and checkout guide</h4>
        {booking.stayGuide?.updatedAt ? <>
          <p><strong>Check-in method</strong> · {guideMethods[booking.stayGuide.method] || 'Other arrangement'}</p>
          <p className="whitespace-pre-wrap"><strong>Arrival</strong><br />{booking.stayGuide.arrivalInstructions || 'Ask your host for arrival directions.'}</p>
          <p className="whitespace-pre-wrap"><strong>Checkout</strong><br />{booking.stayGuide.checkoutInstructions || 'Message the host for checkout arrangements.'}</p>
        </> : guest && booking.stayGuideAvailableAt && new Date(booking.stayGuideAvailableAt) > new Date()
          ? <p>Detailed instructions become available {timeLabel(booking.stayGuideAvailableAt)}.</p>
          : <p>{guest ? 'Your host has not added a guide yet. You can message them.' : 'Add directions and checkout instructions for this guest.'}</p>}
        {!guest && active && !editingGuide && <button type="button" className={button} onClick={openGuideEditor}>{booking.stayGuide?.updatedAt ? 'Edit guide' : 'Add guide'}</button>}
        {!guest && active && editingGuide && <form className="space-y-3" onSubmit={e => { e.preventDefault(); send({ action: 'save_guide', guide: guideDraft }); }}>
          <label className="block">Check-in method
            <select className="mt-1 w-full rounded-lg border p-2" value={guideDraft.method} onChange={e => setGuideDraft({ ...guideDraft, method: e.target.value })}>
              {Object.entries(guideMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {[['arrivalInstructions', 'Directions and arrival instructions'], ['checkoutInstructions', 'Checkout instructions']].map(([field, label]) => <label key={field} className="block">{label}
            <textarea className="mt-1 w-full rounded-lg border p-2" maxLength={1500} rows={3} value={guideDraft[field]} onChange={e => setGuideDraft({ ...guideDraft, [field]: e.target.value })} />
          </label>)}
          <p className="text-xs text-slate-600">Share entry codes directly with the guest in chat when needed.</p>
          <div className="flex gap-2"><button disabled={busy} className={button}>Save guide</button><button type="button" className={button} onClick={() => setEditingGuide(false)}>Cancel</button></div>
        </form>}
      </div>}
      {(active || booking.status === 'completed') && <button type="button" disabled={busy} className={button} onClick={openConversation}>Message {guest ? 'host' : 'guest'}</button>}
      {active && guest && <div className="flex flex-wrap gap-2">
        {!milestones.onTheWayAt && !milestones.arrivedAt && <button disabled={busy} className={button} onClick={() => send({ action: 'on_way' })}>I’m on the way</button>}
        {['still_on', 'how_far'].map(prompt => <button key={prompt} disabled={busy || booking.checkIns?.some(c => c.prompt === prompt && !c.respondedAt)} className={button} onClick={() => send({ action: 'follow_up', prompt })}>{questionLabel(prompt)}</button>)}
        {!milestones.arrivedAt && request?.status !== 'pending' && new Date(booking.startDate) > new Date() && <button className={button} onClick={() => setShowDates(!showDates)}>Request new date</button>}
      </div>}
      {active && !guest && !milestones.hostCheckedInAt && <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => send({ action: 'check_in' })}>Check guest in</button>}
      {active && !guest && milestones.hostCheckedInAt && scheduledCheckout(booking).getTime() <= Date.now() && <button disabled={busy} className={button} onClick={completeStay}>Check guest out</button>}
      {active && !guest && !milestones.hostCheckedInAt && <p className="text-xs text-slate-600">Check the guest in when they arrive. Checkout becomes available at the agreed time.</p>}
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
