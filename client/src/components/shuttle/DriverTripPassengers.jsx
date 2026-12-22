import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { BrowserQRCodeReader } from '@zxing/browser';
import { CheckCircle2, Loader2, MapPin, Navigation, Phone, RefreshCw, Users } from 'lucide-react';
import { resolveApiUrl } from '../../utils/apiBaseUrl';

const mapUrl = (value, coordinates, fallback) => {
  const hasCoordinates = coordinates?.lat !== null && coordinates?.lat !== undefined
    && coordinates?.lng !== null && coordinates?.lng !== undefined
    && Number.isFinite(Number(coordinates.lat)) && Number.isFinite(Number(coordinates.lng));
  const destination = hasCoordinates
    ? `${Number(coordinates.lat)},${Number(coordinates.lng)}`
    : [value, fallback].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
};

const DriverTripPassengers = ({ shuttle, onTripFinished }) => {
  const [passengers, setPassengers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [arriving, setArriving] = useState(false);
  const [changingStage, setChangingStage] = useState(false);
  const [tripCompleted, setTripCompleted] = useState(shuttle.currentStatus === 'completed');
  const [tripCancelled, setTripCancelled] = useState(shuttle.currentStatus === 'cancelled');
  const [delayEditorOpen, setDelayEditorOpen] = useState(false);
  const [delayMinutes, setDelayMinutes] = useState('15');
  const [delayMessage, setDelayMessage] = useState('');
  const [reportingDelay, setReportingDelay] = useState(false);
  const [cancellationEditorOpen, setCancellationEditorOpen] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellingTrip, setCancellingTrip] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualTicketCode, setManualTicketCode] = useState('');
  const [scanError, setScanError] = useState('');
  const [verification, setVerification] = useState(null);
  const [verifyingTicket, setVerifyingTicket] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderNotice, setReminderNotice] = useState(null);
  const scannerVideoRef = useRef(null);
  const [error, setError] = useState('');
  const tripEnded = tripCompleted || tripCancelled;
  const passengerCount = passengers.reduce((count, booking) => count + (Number(booking.seatsBooked) || 1), 0);
  const checkedInCount = passengers.reduce((count, booking) => count + (booking.checkedInAt ? Number(booking.seatsBooked) || 1 : 0), 0);

  const sendDepartureReminder = async () => {
    if (sendingReminder) return;
    setSendingReminder(true);
    setReminderNotice(null);
    try {
      const response = await axios.post(resolveApiUrl(`/api/shuttles/${shuttle._id}/departure-reminder`), {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      const { sent = 0, failed = 0 } = response.data;
      setReminderNotice({ error: failed > 0, text: `${sent} reminder${sent === 1 ? '' : 's'} sent.${failed ? ` ${failed} could not be sent. Try again.` : sent === 0 ? ' No new paid bookings need a reminder.' : ''}` });
    } catch (requestError) {
      setReminderNotice({ error: true, text: requestError.response?.data?.message || 'Could not send departure reminders.' });
    } finally {
      setSendingReminder(false);
    }
  };

  const advanceStage = async (currentStatus) => {
    if (changingStage) return;
    setChangingStage(true);
    setReminderNotice(null);
    try {
      const response = await axios.put(resolveApiUrl(`/api/shuttles/update-location/${shuttle._id}`), { currentStatus }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      if (!response.data?.success) throw new Error('Could not update trip status.');
      onTripFinished?.(response.data.shuttle);
    } catch (requestError) {
      setReminderNotice({ error: true, text: requestError.response?.data?.message || requestError.message || 'Could not update trip status.' });
    } finally {
      setChangingStage(false);
    }
  };

  const refreshPassengers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(resolveApiUrl('/api/shuttle-bookings/driver-bookings'), {
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      if (!response.data?.success) throw new Error('Could not load this trip’s passengers.');
      const activePassengers = (response.data.bookings || []).filter((booking) => {
        const bookingShuttleId = booking.shuttleRef?._id || booking.shuttleRef;
        return String(bookingShuttleId) === String(shuttle._id)
          && booking.status === 'paid'
          && booking.shuttleRef?.currentStatus !== 'completed'
          && booking.shuttleRef?.currentStatus !== 'cancelled';
      });
      setPassengers(activePassengers);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not load trip passengers.');
    } finally {
      setLoading(false);
    }
  }, [shuttle._id]);

  useEffect(() => {
    setTripCompleted(shuttle.currentStatus === 'completed');
    setTripCancelled(shuttle.currentStatus === 'cancelled');
    refreshPassengers();
  }, [refreshPassengers, shuttle.currentStatus]);

  const markArrived = async () => {
    if (tripCompleted || arriving || shuttle.currentStatus === 'arrived') return;
    setArriving(true);
    setError('');
    try {
      const response = await axios.put(resolveApiUrl(`/api/shuttles/update-location/${shuttle._id}`), {
        currentStatus: 'arrived',
      }, { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } });
      if (!response.data?.success) throw new Error(response.data?.message || 'Could not mark arrived.');
      onTripFinished?.(response.data.shuttle);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not mark arrived.');
    } finally {
      setArriving(false);
    }
  };

  const finishTrip = async () => {
    if (tripCompleted || finishing) return;
    if (!confirmFinish) {
      setConfirmFinish(true);
      return;
    }
    setFinishing(true);
    setError('');
    try {
      const response = await axios.put(resolveApiUrl(`/api/shuttles/update-location/${shuttle._id}`), {
        currentStatus: 'completed',
        isLive: false,
      }, { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } });
      if (!response.data?.success) throw new Error(response.data?.message || 'Could not finish this trip.');
      setTripCompleted(true);
      setConfirmFinish(false);
      setPassengers([]);
      onTripFinished?.(response.data.shuttle);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not finish this trip.');
    } finally {
      setFinishing(false);
    }
  };

  const reportDelay = async (event) => {
    event.preventDefault();
    if (reportingDelay || tripEnded) return;
    setReportingDelay(true);
    setError('');
    try {
      const response = await axios.put(resolveApiUrl(`/api/shuttles/update-location/${shuttle._id}`), {
        delayMinutes: Number(delayMinutes),
        delayMessage: delayMessage.trim(),
      }, { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } });
      if (!response.data?.success) throw new Error(response.data?.message || 'Could not report this delay.');
      setDelayEditorOpen(false);
      setDelayMessage('');
      onTripFinished?.(response.data.shuttle);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not report this delay.');
    } finally {
      setReportingDelay(false);
    }
  };

  const cancelTrip = async (event) => {
    event.preventDefault();
    if (cancellingTrip || tripEnded || cancellationReason.trim().length < 5) return;
    setCancellingTrip(true);
    setError('');
    try {
      const response = await axios.put(resolveApiUrl(`/api/shuttles/update-location/${shuttle._id}`), {
        currentStatus: 'cancelled',
        cancellationReason: cancellationReason.trim(),
        isLive: false,
      }, { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } });
      if (!response.data?.success) throw new Error(response.data?.message || 'Could not cancel this trip.');
      setTripCancelled(true);
      setCancellationEditorOpen(false);
      setPassengers([]);
      onTripFinished?.(response.data.shuttle);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not cancel this trip.');
    } finally {
      setCancellingTrip(false);
    }
  };

  const verifyTicketValue = useCallback(async (rawValue) => {
    const value = String(rawValue || '').trim();
    const ticketCode = value.match(/SHTL-[A-Z0-9]{6,12}/i)?.[0]?.toUpperCase() || '';
    const bookingId = value.match(/(?:shuttle-ticket\/)([a-f\d]{24})/i)?.[1] || '';
    if (!ticketCode && !bookingId) {
      setScanError('This QR is not a LoopOut shuttle ticket.');
      return;
    }
    setVerifyingTicket(true);
    setScanError('');
    setVerification(null);
    try {
      const response = await axios.post(resolveApiUrl('/api/shuttle-bookings/verify-ticket'), { ticketCode, bookingId, shuttleId: shuttle._id }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      if (!response.data?.success || !response.data?.valid) throw new Error('This ticket could not be verified.');
      setVerification(response.data);
      setManualTicketCode('');
      await refreshPassengers();
    } catch (requestError) {
      setScanError(requestError.response?.data?.message || requestError.message || 'Could not verify this ticket.');
    } finally {
      setVerifyingTicket(false);
    }
  }, [refreshPassengers, shuttle._id]);

  useEffect(() => {
    if (!scannerOpen) return undefined;
    let active = true;
    let scannerControls = null;
    const reader = new BrowserQRCodeReader();
    reader.decodeFromVideoDevice(undefined, scannerVideoRef.current, (result, _error, controls) => {
      if (!active || !result) return;
      active = false;
      controls?.stop();
      setScannerOpen(false);
      verifyTicketValue(result.getText());
    }).then((controls) => {
      scannerControls = controls;
      if (!active) controls.stop();
    }).catch((scannerError) => {
      if (active) setScanError(scannerError?.message || 'Camera scan is unavailable. Enter the ticket code below.');
    });
    return () => {
      active = false;
      scannerControls?.stop();
    };
  }, [scannerOpen, verifyTicketValue]);

  return (
    <section className="min-w-0 overflow-x-hidden rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 dark:border-teal-900 dark:bg-teal-950/20" aria-labelledby="trip-passengers-title">
      <div className="mb-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div>
          <h4 id="trip-passengers-title" className="flex items-center gap-1.5 text-sm font-bold text-gray-900 dark:text-white"><Users className="h-4 w-4 text-teal-700" />Passengers on this trip <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] text-teal-900 dark:bg-teal-900 dark:text-teal-100">{passengers.length}</span></h4>
          <p className="mt-1 text-[11px] text-gray-600 dark:text-gray-300">Confirmed paid passengers for {shuttle.originCity} → {shuttle.destinationCity}.</p>
          <p className="mt-1 text-xs font-semibold text-teal-800 dark:text-teal-200">{checkedInCount} of {passengerCount} seats checked in</p>
          <p className="mt-1 text-[11px] text-gray-600 dark:text-gray-300">Trip status · {{ scheduled: 'Scheduled', boarding: 'Boarding', en_route: 'On the road', arrived: 'Arrived', completed: 'Completed', cancelled: 'Cancelled' }[shuttle.currentStatus] || 'Unknown'}</p>
        </div>
        <div className="grid w-full grid-cols-2 items-center gap-1.5 sm:flex sm:w-auto sm:shrink-0 sm:flex-wrap sm:justify-end">
          {!tripEnded && ['scheduled', 'boarding'].includes(shuttle.currentStatus) && (
            <button type="button" disabled={changingStage} onClick={() => advanceStage(shuttle.currentStatus === 'scheduled' ? 'boarding' : 'en_route')} className="rounded-lg bg-teal-700 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60">
              {changingStage ? 'Updating…' : shuttle.currentStatus === 'scheduled' ? 'Open boarding' : 'Mark departed'}
            </button>
          )}
          {!tripEnded && shuttle.currentStatus === 'en_route' && (
            <button type="button" onClick={markArrived} disabled={arriving} className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-1.5 text-[10px] font-bold text-white hover:bg-blue-700 disabled:opacity-60">
              <MapPin className="h-3.5 w-3.5" />{arriving ? 'Marking…' : 'Mark arrived'}
            </button>
          )}
          {!tripEnded && shuttle.currentStatus === 'arrived' && (
            <button type="button" onClick={finishTrip} disabled={finishing} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60 ${confirmFinish ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-gray-900 hover:bg-gray-700 dark:bg-gray-700 dark:hover:bg-gray-600'}`}>
              <CheckCircle2 className="h-3.5 w-3.5" />{finishing ? 'Finishing…' : confirmFinish ? 'Confirm finish' : 'Finish trip'}
            </button>
          )}
          {!tripEnded && ['scheduled', 'boarding', 'en_route'].includes(shuttle.currentStatus) && (
            <>
              {['scheduled', 'boarding'].includes(shuttle.currentStatus) && <button type="button" onClick={sendDepartureReminder} disabled={sendingReminder || loading || !passengers.length} className="min-w-0 rounded-lg border border-teal-300 bg-white px-2 py-1.5 text-[10px] font-bold text-teal-900 disabled:opacity-50 dark:bg-gray-900 dark:text-teal-200">{sendingReminder ? 'Sending…' : 'Remind passengers'}</button>}
              <button type="button" onClick={() => { setScannerOpen((open) => !open); setScanError(''); setVerification(null); }} className="min-w-0 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1.5 text-[10px] font-bold text-teal-900 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-200">Scan ticket</button>
              <button type="button" onClick={() => { setDelayEditorOpen((open) => !open); setCancellationEditorOpen(false); }} className="min-w-0 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Report delay</button>
              <button type="button" onClick={() => { setCancellationEditorOpen((open) => !open); setDelayEditorOpen(false); }} className="min-w-0 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1.5 text-[10px] font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">Cancel trip</button>
            </>
          )}
          {confirmFinish && !finishing && (
            <button type="button" onClick={() => setConfirmFinish(false)} className="rounded-lg px-2 py-1 text-[10px] font-bold text-gray-600 hover:bg-gray-200 dark:text-gray-300">Cancel</button>
          )}
          <button type="button" onClick={refreshPassengers} title="Refresh passengers" aria-label="Refresh passengers" className="justify-self-end rounded-lg p-1.5 text-gray-500 hover:bg-white dark:hover:bg-gray-800 sm:justify-self-auto"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>

      {reminderNotice && <p role={reminderNotice.error ? 'alert' : 'status'} className={`mb-3 rounded-lg px-3 py-2 text-xs font-semibold ${reminderNotice.error ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>{reminderNotice.text}</p>}

      {scannerOpen && !tripEnded && <div className="mb-3 rounded-xl border border-teal-200 bg-white p-3 dark:border-teal-900 dark:bg-gray-900"><div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs font-bold text-teal-900 dark:text-teal-200">Scan passenger boarding pass</p><button type="button" onClick={() => setScannerOpen(false)} className="rounded-lg px-2 py-1 text-[10px] font-bold text-gray-600 dark:text-gray-300">Close</button></div><video ref={scannerVideoRef} autoPlay muted playsInline className="max-h-64 w-full rounded-xl bg-black object-cover" /><p className="mt-2 text-[10px] text-gray-500">Point the camera at the QR. The QR contains the printed ticket code, not a localhost link. You can also enter the code manually.</p>{shuttle.currentStatus !== 'boarding' && <p className="mt-1 text-[10px] font-bold text-amber-800 dark:text-amber-200">Set the shuttle to Boarding Now before verification can check the passenger in.</p>}</div>}
      {!tripEnded && ['scheduled', 'boarding', 'en_route'].includes(shuttle.currentStatus) && <form onSubmit={(event) => { event.preventDefault(); verifyTicketValue(manualTicketCode); }} className="mb-3 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3 sm:flex-row dark:border-gray-700 dark:bg-gray-900"><label className="flex-1 text-[10px] font-semibold text-gray-600 dark:text-gray-300">Ticket code<input value={manualTicketCode} onChange={(event) => setManualTicketCode(event.target.value.toUpperCase())} placeholder="SHTL-ABC123" className="mt-1 w-full rounded-lg border px-3 py-2 text-xs font-mono uppercase dark:border-gray-700 dark:bg-gray-950" /></label><button type="submit" disabled={verifyingTicket || !manualTicketCode.trim()} className="self-end rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{verifyingTicket ? 'Checking…' : 'Verify ticket'}</button></form>}
      {scanError && <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{scanError}</div>}
      {verification?.ticket && <div role="status" className={`mb-3 rounded-xl border p-3 text-xs ${verification.alreadyCheckedIn ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200' : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'}`}><p className="font-black">{verification.alreadyCheckedIn ? 'Ticket was already checked in' : 'Ticket verified · passenger checked in'}</p><p className="mt-1 font-semibold">{verification.ticket.passengerName} · {verification.ticket.route} · {verification.ticket.seatsBooked} seat{verification.ticket.seatsBooked === 1 ? '' : 's'} · {verification.ticket.ticketCode}</p>{verification.ticket.passengerNames?.length > 1 && <ol className="mt-1 list-inside list-decimal font-semibold">{verification.ticket.passengerNames.map((name, index) => <li key={`${verification.ticket.ticketCode}-passenger-${index}`}>{name}</li>)}</ol>}{verification.ticket.pickupLocation && <p className="mt-1">Pickup: {verification.ticket.pickupLocation}</p>}</div>}

      {delayEditorOpen && !tripEnded && <form onSubmit={reportDelay} className="mb-3 rounded-xl border border-amber-200 bg-white p-3 dark:border-amber-900 dark:bg-gray-900"><p className="text-xs font-bold text-amber-900 dark:text-amber-200">Tell passengers about the delay</p><div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_auto]"><label className="text-[10px] font-semibold text-gray-600 dark:text-gray-300">Minutes<input type="number" min="1" max="1440" required value={delayMinutes} onChange={(event) => setDelayMinutes(event.target.value)} className="mt-1 w-full rounded-lg border px-2 py-2 text-xs dark:border-gray-700 dark:bg-gray-950" /></label><label className="text-[10px] font-semibold text-gray-600 dark:text-gray-300">Optional update<input maxLength={240} value={delayMessage} onChange={(event) => setDelayMessage(event.target.value)} placeholder="Traffic near the pickup point" className="mt-1 w-full rounded-lg border px-2 py-2 text-xs dark:border-gray-700 dark:bg-gray-950" /></label><button type="submit" disabled={reportingDelay} className="self-end rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{reportingDelay ? 'Sending…' : 'Send update'}</button></div></form>}
      {cancellationEditorOpen && !tripEnded && <form onSubmit={cancelTrip} className="mb-3 rounded-xl border border-rose-200 bg-white p-3 dark:border-rose-900 dark:bg-gray-900"><p className="text-xs font-bold text-rose-900 dark:text-rose-200">Cancel this shuttle trip</p><p className="mt-1 text-[10px] text-gray-600 dark:text-gray-300">Passengers will be notified. Paid fares are not refunded automatically; contact passengers and LoopOut support to arrange refunds.</p><label className="mt-2 block text-[10px] font-semibold text-gray-600 dark:text-gray-300">Reason<textarea required minLength={5} maxLength={240} value={cancellationReason} onChange={(event) => setCancellationReason(event.target.value)} placeholder="Explain why the trip cannot run" className="mt-1 w-full rounded-lg border px-2 py-2 text-xs dark:border-gray-700 dark:bg-gray-950" rows={2} /></label><div className="mt-2 flex justify-end gap-2"><button type="button" onClick={() => setCancellationEditorOpen(false)} className="rounded-lg px-3 py-2 text-xs font-bold text-gray-600 dark:text-gray-300">Keep trip</button><button type="submit" disabled={cancellingTrip || cancellationReason.trim().length < 5} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{cancellingTrip ? 'Cancelling…' : 'Confirm cancellation'}</button></div></form>}

      {tripCompleted ? <div className="rounded-xl bg-white/80 p-4 text-center dark:bg-gray-900/70"><p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">Trip completed · passenger list cleared</p><p className="mt-1 text-[11px] text-gray-500">Edit the departure schedule to prepare this vehicle for its next trip.</p></div>
        : tripCancelled ? <div className="rounded-xl bg-white/80 p-4 text-center dark:bg-gray-900/70"><p className="text-xs font-bold text-rose-800 dark:text-rose-200">Trip cancelled · passengers notified</p><p className="mt-1 text-[11px] text-gray-500">{shuttle.cancellationReason || 'Contact passengers about any payment arrangements.'}</p></div>
        : loading ? <div className="flex items-center gap-2 py-4 text-xs text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Loading passengers…</div>
        : error ? <div className="rounded-xl bg-white p-3 text-xs text-rose-700 dark:bg-gray-900 dark:text-rose-300"><p>{error}</p><button type="button" onClick={refreshPassengers} className="mt-1 font-bold underline">Try again</button></div>
          : passengers.length === 0 ? <div className="rounded-xl bg-white/80 p-4 text-center dark:bg-gray-900/70"><p className="text-xs font-semibold text-gray-800 dark:text-gray-100">No confirmed passengers on this car yet</p><p className="mt-1 text-[11px] text-gray-500">Passengers appear here after their payment is confirmed. Completed trips clear this list.</p></div>
            : <ol className="space-y-2">
              {passengers.map((booking, index) => (
                <li key={booking._id} className="min-w-0 overflow-hidden rounded-xl border border-teal-100 bg-white p-3 dark:border-teal-900/70 dark:bg-gray-900">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-white"><span className="mr-1.5 inline-grid h-5 w-5 place-items-center rounded-full bg-teal-100 text-[10px] text-teal-800 dark:bg-teal-950 dark:text-teal-200">{index + 1}</span>{booking.passengerName || 'Passenger'}</p>
                      <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-gray-800/70">
                        <p className="text-[9px] font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">Full passenger list</p>
                        <ol className="mt-1 list-inside list-decimal space-y-0.5 break-words text-xs font-semibold text-gray-800 dark:text-gray-100 [overflow-wrap:anywhere]">
                          {(booking.passengerNames?.length ? booking.passengerNames : [booking.passengerName || 'Passenger']).map((name, passengerIndex) => (
                            <li key={`${booking._id}-passenger-${passengerIndex}`}>{name}</li>
                          ))}
                        </ol>
                      </div>
                      {booking.passengerPhone ? <a href={`tel:${booking.passengerPhone}`} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 underline dark:text-teal-300"><Phone className="h-3 w-3" />{booking.passengerPhone}</a> : <p className="mt-1 text-[11px] text-gray-500">No phone number on booking</p>}
                      {booking.ticketCode && <p className="mt-1 font-mono text-[10px] font-bold tracking-wider text-gray-600 dark:text-gray-300">Ticket code: {booking.ticketCode}</p>}
                      <p className={`mt-1 text-[10px] font-bold ${booking.checkedInAt ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-500'}`}>{booking.checkedInAt ? `Ticket checked in at ${new Date(booking.checkedInAt).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}` : 'Ticket not checked in'}</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-gray-100 px-2 py-1 text-[10px] font-bold text-gray-700 dark:bg-gray-800 dark:text-gray-200">{booking.seatsBooked} seat{booking.seatsBooked === 1 ? '' : 's'}{booking.seatNumbers?.length ? ` · ${booking.seatNumbers.join(', ')}` : ''}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <a href={mapUrl(booking.pickupLocation || shuttle.pickupStation, booking.pickupCoordinates, shuttle.originCity)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-left hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70">
                      <MapPin className="h-4 w-4 shrink-0 text-emerald-700" />
                      <span className="min-w-0 flex-1"><span className="block text-[9px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Pickup · open map</span><span className="block truncate text-[11px] font-semibold text-gray-800 dark:text-gray-100">{booking.pickupLocation || shuttle.pickupStation || 'Pickup address not provided'}</span></span>
                      <Navigation className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    </a>
                    <a href={mapUrl(booking.dropoffLocation || shuttle.dropoffStation, null, shuttle.destinationCity)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-left hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:hover:bg-amber-950/60">
                      <MapPin className="h-4 w-4 shrink-0 text-amber-700" />
                      <span className="min-w-0 flex-1"><span className="block text-[9px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">Drop-off · open map</span><span className="block truncate text-[11px] font-semibold text-gray-800 dark:text-gray-100">{booking.dropoffLocation || shuttle.dropoffStation || 'Destination not provided'}</span></span>
                      <Navigation className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    </a>
                  </div>
                </li>
              ))}
            </ol>}
    </section>
  );
};

export default DriverTripPassengers;
