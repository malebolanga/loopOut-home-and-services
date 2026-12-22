import React, { useState } from 'react';
import { authenticatedFetch } from '../utils/authenticatedFetch';

export default function ProviderBookingFeedback({ booking }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const type = booking.helper ? 'helper' : 'service';
  const id = booking[type]?._id || booking[type];
  if (!id) return null;
  const toggle = async () => {
    setOpen(!open);
    if (open || result || loading) return;
    setLoading(true);
    setError('');
    try {
      const response = await authenticatedFetch(`/api/${type}-comments/${id}?limit=5`);
      if (!response.ok) throw new Error('Could not load customer feedback.');
      setResult(await response.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  return <section className="my-3 rounded-2xl bg-amber-50 p-3 dark:bg-amber-950/30">
    <button type="button" onClick={toggle} aria-expanded={open} className="text-sm font-bold text-amber-900 dark:text-amber-200">{open ? 'Hide' : 'View'} customer feedback</button>
    {open && <div className="mt-2 space-y-2 text-xs text-slate-700 dark:text-slate-200">
      {loading ? <p>Loading feedback…</p> : error ? <p role="alert">{error} <button type="button" onClick={() => { setOpen(false); setError(''); }} className="font-bold underline">Retry</button></p> : result && <>
        <p className="font-bold">{result.totalComments ? `${Number(result.ratings?.overall || 0).toFixed(1)} / 5 · ${result.totalComments} reviews` : 'No customer reviews yet'}</p>
        {(result.comments || []).map((comment) => <article key={comment._id} className="rounded-xl bg-white p-3 dark:bg-gray-900"><p className="font-bold">{comment.userName || 'Customer'}{comment.rating ? ` · ${comment.rating} / 5` : ''}</p><p className="mt-1 break-words">{comment.content}</p></article>)}
      </>}
    </div>}
  </section>;
}
