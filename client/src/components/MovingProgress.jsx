const stages = ['Requested', 'Accepted', 'At pickup', 'Collected / on the way', 'Delivered', 'Paid'];

export default function MovingProgress({ request }) {
  const status = request.status;
  if (['declined', 'cancelled'].includes(status)) return null;
  const index = status === 'paid' ? 5
    : ['service_completed', 'payment_reported'].includes(status) ? 4
        : status === 'in_progress' ? (request.collectedAt ? 3 : request.driverArrivalNotifiedAt ? 2 : 1)
        : request.driverArrivalNotifiedAt ? 2 : status === 'accepted' ? 1 : 0;
  return (
    <ol aria-label="Moving request progress" className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 sm:grid-cols-6">
      {stages.map((label, i) => (
        <li key={label}>
          <div className={`h-1.5 rounded-full ${i <= index ? 'bg-teal-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
          <span className={`mt-1 block text-[10px] font-semibold ${i <= index ? 'text-teal-700 dark:text-teal-300' : 'text-gray-500'}`}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
