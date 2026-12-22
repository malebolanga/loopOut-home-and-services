import { Link } from 'react-router-dom';

export default function BookingSupportSummary({ booking }) {
  if (!booking?._id || ['cancelled', 'declined', 'completed'].includes(booking.status)) return null;
  return (
    <section className="my-3 rounded-xl bg-slate-50 p-3 dark:bg-gray-800" aria-label="Payment and support">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-slate-800 dark:text-white">Payment</h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{booking.paymentStatus || 'Payment status unavailable'}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{booking.paymentMethod || 'Payment method not specified'}</p>
        </div>
        <Link to={`/contact?bookingId=${encodeURIComponent(booking._id)}`} className="inline-flex min-h-11 items-center rounded-lg bg-white px-3 text-xs font-bold text-blue-700 dark:bg-gray-900 dark:text-blue-300">Get booking help</Link>
      </div>
    </section>
  );
}
