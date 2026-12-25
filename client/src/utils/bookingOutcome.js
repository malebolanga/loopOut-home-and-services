/**
 * Derives clear user-facing state, next action, cancellation eligibility,
 * payment failure recovery, and dispute/support links for any booking.
 */
const HOURS_48_MS = 48 * 60 * 60 * 1000;

export const SUPPORT_ROUTES = {
  contact: '/contact',
  helpCenter: '/help-center',
};

export const getBookingOutcomeSummary = (booking = {}, now = new Date()) => {
  const status = String(booking.status || 'pending').toLowerCase();
  const paymentStatus = String(booking.paymentStatus || '');
  const paymentFailureReason = String(booking.paymentFailureReason || booking.raw?.paymentFailureReason || '').trim();
  const paymentArrangedDirectly = /directly with (provider|host)/i.test(String(booking.paymentMethod || booking.raw?.paymentMethod || ''))
    || /not paid in loopout/i.test(String(booking.paymentStatus || booking.raw?.paymentStatus || ''));
  const isStay = booking.isStay === true || booking.raw?.isStay === true;
  const isMonthlyRental = booking.isMonthlyRental === true || booking.raw?.isMonthlyRental === true;
  const dispute = booking.dispute || booking.raw?.dispute || { status: 'none' };
  const isDisputed = dispute?.status === 'open';
  const hasPaymentFailure =
    Boolean(paymentFailureReason) ||
    /payment failed|cancelled/i.test(paymentStatus);

  const rawStart = booking.startDate || booking.date || booking.raw?.startDate || booking.raw?.date || booking.createdAt;
  const startsAt = new Date(rawStart);
  const hasValidStart = Number.isFinite(startsAt.getTime());
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const isClosed = ['cancelled', 'declined', 'completed'].includes(status);
  const canSelfCancelStatus = !['cancelled', 'declined', 'completed', 'ongoing', 'work_completed'].includes(status);
  const within48Hours = hasValidStart && nowMs > startsAt.getTime() - HOURS_48_MS;
  const canCancel = status === 'pending' && hasValidStart && nowMs < startsAt.getTime()
    ? true
    : isMonthlyRental
    ? status === 'pending'
    : canSelfCancelStatus && hasValidStart && !within48Hours;

  let cancelDisabledReason = '';
  if (!canCancel && canSelfCancelStatus) {
    cancelDisabledReason = isMonthlyRental
      ? 'Once the host accepts a rental inquiry, follow the lease and cancellation terms agreed directly with the host.'
      : 'Self-cancellation closes within 48 hours of start time. Message the provider or contact LoopOut support to request changes.';
  }

  if (isDisputed) {
    return {
      stateLabel: 'Dispute open',
      tone: 'rose',
      badgeClass: 'text-rose-700 bg-rose-50 border-rose-200',
      nextAction: 'Your dispute has been logged and support was notified. Keep messages and payment proof ready while reviewing with the provider or support.',
      canCancel,
      cancelDisabledReason,
      hasPaymentFailure,
      isDisputed: true,
      canDispute: false,
      supportRoute: SUPPORT_ROUTES.contact,
      helpRoute: SUPPORT_ROUTES.helpCenter,
    };
  }

  if (hasPaymentFailure && !isClosed) {
    return {
      stateLabel: 'Payment failed — action needed',
      tone: 'rose',
      badgeClass: 'text-rose-700 bg-rose-50 border-rose-200',
      nextAction: paymentFailureReason || 'Online checkout did not complete. Retry checkout, switch to paying the provider directly, or contact support.',
      canCancel,
      cancelDisabledReason,
      hasPaymentFailure: true,
      isDisputed: false,
      canDispute: true,
      supportRoute: SUPPORT_ROUTES.contact,
      helpRoute: SUPPORT_ROUTES.helpCenter,
    };
  }

  switch (status) {
    case 'pending':
      return {
        stateLabel: isMonthlyRental ? 'Rental inquiry sent · awaiting host' : isStay ? 'Stay request sent · awaiting host' : 'Request sent · awaiting confirmation',
        tone: 'amber',
        badgeClass: 'text-amber-700 bg-amber-50 border-amber-200',
        nextAction: paymentArrangedDirectly
          ? 'Your request is sent and waiting for the host to accept your dates. It is not confirmed yet. LoopOut has not collected payment; arrange payment directly with the host after they accept.'
          : 'Waiting for the host or service provider to confirm availability. You can contact them or cancel (up to 48h before start).',
        canCancel,
        cancelDisabledReason,
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'confirmed':
    case 'approved':
      return {
        stateLabel: isMonthlyRental ? 'Host accepted · finalize lease' : isStay ? 'Stay confirmed' : 'Confirmed',
        tone: 'emerald',
        badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        nextAction: paymentArrangedDirectly
          ? isMonthlyRental
            ? 'The host accepted your rental inquiry. Agree and sign the lease, deposit, payment schedule, and move-in arrangements directly with the host. LoopOut does not collect rent.'
            : 'Your dates are confirmed. Pay the full amount directly to the host after arrival and after you have inspected the accommodation. Do not send money before seeing the property; LoopOut does not collect accommodation payments.'
          : 'Booking confirmed. Verify payment instructions and pickup/check-in timing with your provider before arrival.',
        canCancel,
        cancelDisabledReason,
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'assigned':
    case 'enroute':
      return {
        stateLabel: status === 'enroute' ? 'Provider on the way' : 'Provider assigned',
        tone: 'blue',
        badgeClass: 'text-blue-700 bg-blue-50 border-blue-200',
        nextAction: 'Stay reachable by phone or WhatsApp and check the live ETA below.',
        canCancel,
        cancelDisabledReason,
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'ongoing':
      return {
        stateLabel: 'In progress',
        tone: 'blue',
        badgeClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
        nextAction: 'Service is currently underway. If something goes wrong, contact the provider or open a dispute with support.',
        canCancel: false,
        cancelDisabledReason: 'Service is already in progress.',
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'work_completed':
      return {
        stateLabel: 'Work finished — review & close',
        tone: 'blue',
        badgeClass: 'text-purple-700 bg-purple-50 border-purple-200',
        nextAction: 'Inspect the finished work, close the job to release any held escrow payment, or open a dispute if there is an issue.',
        canCancel: false,
        cancelDisabledReason: '',
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'completed':
      return {
        stateLabel: 'Completed',
        tone: 'slate',
        badgeClass: 'text-slate-700 bg-slate-100 border-slate-200',
        nextAction: 'This booking is complete. You can leave a rating or open a support dispute if any payment issue remains.',
        canCancel: false,
        cancelDisabledReason: '',
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'cancelled':
      return {
        stateLabel: 'Cancelled',
        tone: 'slate',
        badgeClass: 'text-rose-700 bg-rose-50 border-rose-200',
        nextAction: booking.cancellationReason
          ? `Cancelled: ${booking.cancellationReason}. Contact LoopOut support if you need help resolving a refund.`
          : 'This booking was cancelled. Contact the provider or LoopOut support if a payment still needs to be settled.',
        canCancel: false,
        cancelDisabledReason: '',
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    case 'declined':
      return {
        stateLabel: 'Declined by provider',
        tone: 'slate',
        badgeClass: 'text-slate-700 bg-slate-100 border-slate-200',
        nextAction: 'This provider could not accept the request. Search nearby alternatives or contact support if a payment was attempted.',
        canCancel: false,
        cancelDisabledReason: '',
        hasPaymentFailure: false,
        isDisputed: false,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
    default:
      return {
        stateLabel: status,
        tone: 'slate',
        badgeClass: 'text-slate-700 bg-slate-100 border-slate-200',
        nextAction: 'Review booking details or contact support if anything looks unclear.',
        canCancel,
        cancelDisabledReason,
        hasPaymentFailure,
        isDisputed,
        canDispute: true,
        supportRoute: SUPPORT_ROUTES.contact,
        helpRoute: SUPPORT_ROUTES.helpCenter,
      };
  }
};
