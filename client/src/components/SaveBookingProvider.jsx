import { useEffect, useState } from 'react';
import { getWishlistBackend, toggleWishlistBackend } from '../services/wishlist.service';

export default function SaveBookingProvider({ itemId, itemType, label = 'provider' }) {
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getWishlistBackend().then((items) => {
      if (cancelled) return;
      if (Array.isArray(items)) {
        setError('');
        setSaved(items.some((item) => String(item._id) === String(itemId) && item.type === itemType));
      } else {
        setError('Could not load saved items.');
      }
    });
    return () => { cancelled = true; };
  }, [itemId, itemType, attempt]);
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await toggleWishlistBackend(itemId, itemType);
      if (!result.success) throw new Error(result.message || 'Could not update saved providers.');
      setSaved(result.isFavorite);
      await getWishlistBackend();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2">
      <button type="button" disabled={busy || saved === null} onClick={toggle} className="min-h-11 text-sm font-bold text-blue-700 disabled:opacity-50 dark:text-blue-300">
        {saved ? `Remove saved ${label}` : `Save this ${label}`}
      </button>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {saved === null && error && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="min-h-11 text-xs font-bold text-blue-700">Try again</button>}
    </div>
  );
}
