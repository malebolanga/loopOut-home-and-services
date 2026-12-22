import React, { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { Briefcase, CalendarDays, CheckCircle2, Download, MapPin, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { resolveApiUrl } from '../utils/apiBaseUrl';
import { downloadShuttleTicketPdf } from '../utils/shuttleTicketPdf';
import { formatShuttleArrival } from '../utils/shuttleArrivalEstimate';
import { showToast } from '../utils/toast';

const ShuttleTicketPage = () => {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const qrCanvasRef = useRef(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.body.scrollTop = 0;
    let cancelled = false;
    const loadTicket = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await axios.get(resolveApiUrl(`/api/shuttle-bookings/ticket/${bookingId}`), {
          headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
        });
        if (!cancelled) setTicket(response.data?.ticket || null);
      } catch (requestError) {
        if (!cancelled) setError(requestError.response?.data?.message || 'Could not open this shuttle ticket. Sign in as the passenger or driver and try again.');
      } finally {
        if (!cancelled) {
          setLoading(false);
          requestAnimationFrame(() => {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            window.setTimeout(() => {
              window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
              document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            }, 120);
          });
        }
      }
    };
    loadTicket();
    return () => { cancelled = true; };
  }, [bookingId]);

  const closeTicket = () => navigate('/shuttles?tab=bookings');
  const downloadPdf = () => {
    try {
      const qrDataUrl = qrCanvasRef.current?.toDataURL('image/png');
      downloadShuttleTicketPdf(ticket, {
        originCity: ticket.route.originCity,
        destinationCity: ticket.route.destinationCity,
        departureDate: ticket.departureDate,
        departureTime: ticket.departureTime,
        pickupStation: ticket.pickupLocation,
        dropoffStation: ticket.dropoffLocation,
        carType: ticket.vehicle.carType,
        plateNumber: ticket.vehicle.plateNumber,
      }, qrDataUrl);
      showToast('Shuttle ticket PDF downloaded.');
    } catch (downloadError) {
      console.error('Could not download shuttle ticket:', downloadError);
      showToast('Could not create the PDF. Please try again.');
    }
  };

  const departureDate = ticket?.departureDate && Number.isFinite(new Date(ticket.departureDate).getTime())
    ? new Date(ticket.departureDate).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : 'Date to be confirmed';
  const extraBagsCount = Number(ticket?.extraBagsCount) || 0;
  const luggageCharge = Number(ticket?.luggageCharge) || 0;

  return (
    <main className="min-h-screen bg-slate-50 px-3 pb-4 pt-4 dark:bg-gray-950 sm:px-5 sm:pb-7 sm:pt-6" style={{ overflowAnchor: 'none' }}>
      <Helmet><title>Shuttle Ticket | LoopOut</title><meta name="robots" content="noindex,nofollow" /></Helmet>
      <div className="mx-auto max-w-xl">
        {loading ? (
          <div className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm dark:bg-gray-900">Loading ticket…</div>
        ) : error || !ticket ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-white p-5 text-sm text-rose-800 shadow-sm dark:border-rose-900 dark:bg-gray-900 dark:text-rose-200">{error || 'Ticket not found.'}</div>
        ) : (
          <article className="overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-lg dark:border-teal-900 dark:bg-gray-900">
            <header className="bg-teal-800 px-4 py-4 text-white sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-100">LoopOut shuttle boarding pass</p>
                <button type="button" onClick={closeTicket} aria-label="Close ticket and return to shuttle bookings" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/40 bg-white px-2.5 py-1.5 text-xs font-bold text-teal-900 shadow-sm hover:bg-teal-50">
                  <X className="h-3.5 w-3.5" />Close
                </button>
              </div>
              <h1 className="mt-1 text-lg font-black leading-tight text-white">{ticket.route.originCity} to {ticket.route.destinationCity}</h1>
              <p className="mt-2 text-xs font-bold text-teal-50">Ticket code <span className="ml-1 font-mono tracking-wider">{ticket.ticketCode}</span></p>
            </header>
            <div className="space-y-4 px-4 pb-4 pt-12 sm:px-5 sm:pb-5 sm:pt-5">
              <div style={{ marginTop: 40 }} className="relative z-10 flex flex-col items-center gap-2 rounded-xl bg-slate-50 p-4 dark:bg-gray-800/70">
                <p className="text-[10px] font-semibold text-gray-600 dark:text-gray-300">Driver: scan this code in Driver Workspace</p>
                <div className="rounded-xl bg-white p-2 shadow-sm">
                  <QRCodeCanvas ref={qrCanvasRef} value={ticket.ticketCode} size={512} style={{ width: 136, height: 136, display: 'block' }} level="M" includeMargin />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" />Payment confirmed</span>
                <span>R{Number(ticket.totalPrice || 0).toFixed(2)}</span>
              </div>

              <div className="grid grid-cols-1 gap-x-4 gap-y-3 text-xs sm:grid-cols-2">
                <div><p className="text-[9px] font-bold uppercase text-gray-500">Passenger{Number(ticket.seatsBooked) === 1 ? '' : 's'}</p><p className="mt-0.5 font-semibold text-gray-900 dark:text-white">{ticket.passengerName} · {ticket.seatsBooked} seat{ticket.seatsBooked === 1 ? '' : 's'}{ticket.seatNumbers?.length ? ` · ${ticket.seatNumbers.join(', ')}` : ''}</p>{(ticket.passengerNames || []).length > 1 && <ol className="mt-1 list-inside list-decimal space-y-0.5 text-gray-700 dark:text-gray-300">{ticket.passengerNames.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ol>}</div>
                <div className="flex gap-2"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><div><p className="font-bold text-gray-900 dark:text-white">{departureDate}</p><p className="text-gray-600 dark:text-gray-300">Departs {ticket.departureTime || 'Time to be confirmed'}</p><p className="text-gray-600 dark:text-gray-300">Arrives {formatShuttleArrival(ticket.estimatedArrival)}</p></div></div>
                <div className="flex gap-2 rounded-xl bg-slate-50 p-3 dark:bg-gray-800/70"><Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><div><p className="font-bold text-gray-900 dark:text-white">Baggage</p><p className="text-gray-600 dark:text-gray-300">{ticket.seatsBooked || 1} included bag{Number(ticket.seatsBooked || 1) === 1 ? '' : 's'} · {extraBagsCount} extra bag{extraBagsCount === 1 ? '' : 's'}{luggageCharge > 0 ? ` (R${luggageCharge.toFixed(2)})` : ''}</p></div></div>
                <div className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><p className="text-gray-800 dark:text-gray-200"><strong>Pickup:</strong> {ticket.pickupLocation || 'To be confirmed'}</p></div>
                <div className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><p className="text-gray-800 dark:text-gray-200"><strong>Drop-off:</strong> {ticket.dropoffLocation || 'To be confirmed'}</p></div>
                <div className="sm:col-span-2"><p className="text-[9px] font-bold uppercase text-gray-500">Vehicle</p><p className="mt-0.5 text-gray-800 dark:text-gray-200">{ticket.vehicle.carType} · {ticket.vehicle.plateNumber}</p></div>
              </div>

              <button type="button" onClick={downloadPdf} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800"><Download className="h-4 w-4" />Download ticket PDF</button>
              <Link to={`/contact?bookingId=${bookingId}`} className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-blue-700 dark:text-blue-300">Get ticket help</Link>
            </div>
          </article>
        )}
      </div>
    </main>
  );
};

export default ShuttleTicketPage;
