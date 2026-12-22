import React, { useState } from 'react';

const steps = ['Requested', 'Provider accepted', 'Quote approved', 'On the way', 'Arrived / working', 'Completed'];
const stepEmojis = ['📨', '🤝', '🧾', '🚗', '🛞', '✅'];
const replyLabels = { still_on: 'Yes, we are still on.', on_the_way: 'Provider is on the way.', running_late: 'Provider is running late.' };

export default function RoadsideRequestProgress({ job, role, api, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [eta, setEta] = useState('');
  const [note, setNote] = useState('');
  const stage = job.status === 'completed' ? 5 : job.status === 'ongoing' ? 4 : job.status === 'enroute' ? 3
    : job.quoteStatus === 'approved' ? 2 : job.acceptedBy ? 1 : 0;
  const closed = ['cancelled', 'unmatched', 'completed'].includes(job.status);
  const checkIns = job.checkIns || [];
  const latest = checkIns[checkIns.length - 1];
  const waiting = latest && !latest.respondedAt && Date.now() - new Date(latest.requestedAt).getTime() < 120000;

  const send = async (path, body) => {
    setBusy(true); setError(''); setMessage('');
    try {
      await api(`/api/work-now/${job._id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setMessage(path === 'cancel' ? 'Request cancelled.' : 'Message sent.');
      setCancelOpen(false); setNote(''); setEta('');
      await onUpdated();
    } catch (err) { setError(err.message || 'Could not update this request.'); }
    finally { setBusy(false); }
  };
  return <section className="my-3 rounded-2xl bg-slate-50 p-3 dark:bg-gray-800" aria-label="Roadside request timeline">
    <h4 className="text-sm font-bold text-slate-900 dark:text-white">Request timeline</h4>
    {['cancelled', 'unmatched'].includes(job.status) ? <p className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">{job.status === 'cancelled' ? `Cancelled${job.cancellationReason ? ` · ${job.cancellationReason}` : ''}` : 'No provider accepted yet'}</p> :
      <ol className="mt-3 space-y-1.5">{steps.map((label, index) => <li key={label} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"><span className={`h-2.5 w-2.5 rounded-full ${index <= stage ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />{job.serviceType === 'tyre' && <span aria-hidden="true" className="text-base">{stepEmojis[index]}</span>}{label}</li>)}</ol>}
    {role === 'customer' && !closed && job.acceptedBy && <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={busy || Boolean(waiting)} onClick={() => send('check-ins', { prompt: 'still_on' })} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">{job.serviceType === 'tyre' && <span aria-hidden="true">💬 </span>}Are we still on?</button>
      <button type="button" disabled={busy || Boolean(waiting)} onClick={() => send('check-ins', { prompt: 'how_far' })} className="min-h-10 rounded-lg border border-blue-300 px-3 text-xs font-bold text-blue-700 dark:text-blue-300 disabled:opacity-50">{job.serviceType === 'tyre' && <span aria-hidden="true">📍 </span>}How far are you?</button>
    </div>}
    {role === 'customer' && waiting && <p className="mt-2 text-xs text-slate-500">Waiting for the provider to reply. You can follow up again after two minutes.</p>}
    {role === 'customer' && latest?.respondedAt && <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-900">{replyLabels[latest.response]}{latest.etaMinutes ? ` Estimated arrival in ${latest.etaMinutes} min.` : ''} {latest.note}</p>}
    {role === 'provider' && !closed && checkIns.filter((entry) => !entry.respondedAt).map((entry) => <div key={entry._id} className="mt-3 rounded-xl bg-white p-3 dark:bg-gray-900">
      <p className="text-xs font-bold dark:text-white">Customer asks · {entry.prompt === 'still_on' ? 'Are we still on?' : 'How far are you?'}</p>
      <label className="mt-2 block text-xs dark:text-slate-200">Minutes until arrival (optional)<input type="number" min="1" max="1440" value={eta} onChange={(event) => setEta(event.target.value)} className="mt-1 block w-full rounded-lg border p-2 dark:bg-gray-950" /></label>
      <label className="mt-2 block text-xs dark:text-slate-200">Note (optional)<input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1 block w-full rounded-lg border p-2 dark:bg-gray-950" /></label>
      <div className="mt-2 flex flex-wrap gap-2">{[['still_on', 'Still on'], ['on_the_way', 'On the way'], ['running_late', 'Running late']].map(([response, label]) => <button type="button" key={response} disabled={busy || (response === 'on_the_way' && job.status !== 'enroute')} onClick={() => send(`check-ins/${entry._id}/respond`, { response, etaMinutes: eta, note })} className="min-h-10 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">{label}</button>)}</div>
    </div>)}
    {role === 'customer' && ['searching', 'unmatched', 'accepted'].includes(job.status) && <div className="mt-3">
      <button type="button" onClick={() => setCancelOpen(!cancelOpen)} className="text-xs font-bold text-rose-700 dark:text-rose-300">{cancelOpen ? 'Keep request' : 'Cancel request'}</button>
      {cancelOpen && <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); if (reason.trim()) send('cancel', { reason: reason.trim() }); }}>
        <label className="block text-xs font-semibold dark:text-white">Reason for cancellation<input required maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 block w-full rounded-lg border p-2 dark:bg-gray-950" /></label>
        <p className="text-xs text-slate-500">The provider will be notified. Contact them or support if travel has already started.</p>
        <button disabled={busy || !reason.trim()} className="min-h-10 rounded-lg bg-rose-700 px-3 text-xs font-bold text-white disabled:opacity-50">Confirm cancellation</button>
      </form>}
    </div>}
    {message && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{message}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
  </section>;
}
