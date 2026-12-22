import React, { useEffect, useState, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Helmet } from 'react-helmet-async';
import {
  CalendarDaysIcon,
  MapPinIcon,
  PhoneIcon,
  ChatBubbleLeftRightIcon,
  ChevronLeftIcon,
  ClockIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  SparklesIcon
} from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { getBookingOutcomeSummary, SUPPORT_ROUTES } from '../utils/bookingOutcome';
import RatingModal from '../components/RatingModal';
import BookingLiveLocation from '../components/BookingLiveLocation';
import BookingCheckIn from '../components/BookingCheckIn';
import ServiceBookingJourney from '../components/ServiceBookingJourney';
import StayBookingJourney from '../components/StayBookingJourney';
import BookingReminderSettings from '../components/BookingReminderSettings';
import CustomerBookingTimeline from '../components/CustomerBookingTimeline';
import SaveBookingProvider from '../components/SaveBookingProvider';
import { getPropertyRatePeriod, isDirectPayAccommodation } from '../utils/listingDisplay';

export default function UpcomingBookings() {
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.user);

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [ratingBooking, setRatingBooking] = useState(null);
  const [closingId, setClosingId] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);

  // Filters & Search
  const [filterType, setFilterType] = useState('all');
  const [filterOutcome, setFilterOutcome] = useState('active');
  const [filterUrgency, setFilterUrgency] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!currentUser?._id) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const fetchBookings = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await authenticatedFetch(`/api/bookings/user/${currentUser._id}`, {
          signal: controller.signal
        });

        if (!res.ok) throw new Error('Failed to load upcoming bookings');
        const data = await res.json();

        const now = new Date();
        now.setHours(0, 0, 0, 0);

        const formatted = (Array.isArray(data) ? data : [])
          .sort((a, b) => new Date(a.startDate || a.date || a.createdAt) - new Date(b.startDate || b.date || b.createdAt))
          .map((b) => {
            const due = new Date(b.startDate || b.date || b.createdAt);
            const dayKey = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
            const type = b.listing ? 'listing' : b.helper ? 'helper' : b.event ? 'event' : 'service';
            const targetItem = b.listing || b.helper || b.service || b.event || {};
            const ratePeriod = type === 'listing' ? getPropertyRatePeriod(targetItem) : '';
            const isStay = type === 'listing' && isDirectPayAccommodation(targetItem) && ['day', 'night', 'month'].includes(ratePeriod);
            const isMonthlyRental = isStay && ratePeriod === 'month';
            const effectiveDue = isStay && due < now ? now : due;
            const diffDays = Math.round((dayKey(effectiveDue) - dayKey(now)) / 86400000);
            const isToday = diffDays === 0;
            const isTomorrow = diffDays === 1;
            const urgency = isToday ? 'today' : isTomorrow ? 'tomorrow' : diffDays <= 3 ? 'soon' : 'upcoming';

            const checkout = new Date(b.endDate || b.startDate || b.date || b.createdAt);
            const awaitingOutcome = ['helper', 'service'].includes(type) && checkout < new Date() &&
              ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing', 'work_completed'].includes(b.status);
            const dateLabel = isStay
              ? isMonthlyRental
                ? `Move-in ${new Date(b.moveInDate || b.startDate).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}${b.leaseDuration ? ` · ${b.leaseDuration}` : ''}`
                : `${due.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })} – ${checkout.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`
              : due.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
            // Determine the correct navigation path for specialized helper types
            const SPECIALIZED_HELPER_TYPES = ['beauty', 'photography', 'barber', 'tattoo', 'chef'];
            const helperSubtype = b.helper?.type || '';
            const itemRoute = type === 'helper'
              ? SPECIALIZED_HELPER_TYPES.includes(helperSubtype)
                ? `/${helperSubtype}/${targetItem._id || b.itemId}`
                : helperSubtype === 'tutor'
                ? `/privatetutor/${targetItem._id || b.itemId}`
                : `/helper/${targetItem._id || b.itemId}`
              : `/${type}/${targetItem._id || b.itemId}`;

            return {
              id: b._id,
              title: targetItem.name || targetItem.title || 'Booking Request',
              image: targetItem.imageUrls?.[0] || targetItem.images?.[0] || targetItem.image || null,
              status: b.status || 'pending',
              startDate: b.startDate || b.date || b.createdAt,
              dateStr: dateLabel,
              timeStr: isStay ? '' : due.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              diffDays,
              isUpcoming: isStay ? dayKey(checkout) >= dayKey(now) : checkout >= new Date() || awaitingOutcome,
              awaitingOutcome,
              isStay,
              isMonthlyRental,
              endDate: b.endDate || b.startDate,
              moveInDate: b.moveInDate || b.startDate,
              leaseDuration: b.leaseDuration || '',
              numberOfGuests: b.numberOfGuests || null,
              numberOfRooms: b.numberOfRooms || null,
              stayNights: isStay && !isMonthlyRental ? Math.max(1, Math.ceil((checkout - due) / 86400000)) : null,
              urgency,
              isToday,
              isTomorrow,
              type,
              itemId: targetItem._id || b.itemId,
              itemRoute,
              emoji: type === 'listing' ? '🏡' : type === 'helper' ? '🧹' : type === 'event' ? '🎟️' : '🛠️',
              proName: type === 'listing' ? (targetItem.userRef?.username || targetItem.name || 'Host') : (targetItem.name || 'Professional'),
              proAvatar: b.performerImage || targetItem.performers?.find((performer) => performer.name === b.selectedPerformer)?.image || targetItem.userRef?.avatar || targetItem.imageUrls?.[0] || '',
              proWhatsapp: b.phone || targetItem.phone || targetItem.contact || '',
              proPhone: b.phone || targetItem.phone || targetItem.contact || '',
              address: b.address || targetItem.address || targetItem.location || 'Polokwane, Limpopo',
              price: b.totalPrice || b.totalAmount || b.price || targetItem.price || null,
              paymentMethod: b.paymentMethod || 'Arrange directly with provider',
              paymentStatus: b.paymentStatus || 'Not paid in LoopOut',
              paymentConfirmedBy: b.paymentConfirmedBy || 'Provider confirms receipt directly',
              paymentFailureReason: b.paymentFailureReason || '',
              cancellationReason: b.cancellationReason || '',
              dispute: b.dispute || { status: 'none' },
              refundPolicy: b.refundPolicy || 'No automatic refund. Contact the provider or LoopOut support if there is a dispute.',
              notes: b.notes || b.specialInstructions || b.message || '',
              selectedPerformer: b.selectedPerformer || null,
              performerImage: b.performerImage || targetItem.performers?.find((performer) => performer.name === b.selectedPerformer)?.image || null,
              helper: b.helper || null,
              raw: b
            };
          });

        setBookings(formatted);
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error(err);
          setError(err.message);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchBookings();
    return () => controller.abort();
  }, [currentUser]);

  const handleCloseWork = async (booking) => {
    if (!booking) return;
    try {
      setClosingId(booking.id);
      const res = await authenticatedFetch(`/api/bookings/update/${booking.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' })
      });
      if (res.ok) {
        setBookings((prev) =>
          prev.map((b) => (b.id === booking.id ? { ...b, status: 'completed' } : b))
        );
        if (selectedBooking?.id === booking.id) {
          setSelectedBooking((prev) => ({ ...prev, status: 'completed' }));
        }
        // Immediately pop up the Rating Modal for user feedback
        setRatingBooking(booking);
      }
    } catch (err) {
      console.error('Failed to close work:', err);
    } finally {
      setClosingId(null);
    }
  };

  const urgencyStyles = {
    today: { pill: 'bg-rose-500 text-white', bar: 'bg-rose-500', label: 'TODAY' },
    tomorrow: { pill: 'bg-amber-500 text-white', bar: 'bg-amber-500', label: 'TOMORROW' },
    soon: { pill: 'bg-blue-500 text-white', bar: 'bg-blue-500', label: 'SOON' },
    upcoming: { pill: 'bg-slate-700 text-white', bar: 'bg-slate-400', label: 'UPCOMING' }
  };

  const syncBookingRecord = (id, patch) => {
    const merge = (booking) => ({ ...booking, ...patch,
      ...(patch.startDate && patch.startDate !== booking.startDate && booking.isStay ? {
        dateStr: booking.isMonthlyRental
          ? `Move-in ${new Date(patch.startDate).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}${booking.leaseDuration ? ` · ${booking.leaseDuration}` : ''}`
          : `${new Date(patch.startDate).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })} – ${new Date(patch.endDate || booking.endDate).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      } : {}),
      raw: { ...booking.raw, ...patch },
    });
    setBookings((prev) => prev.map((b) => (b.id === id ? merge(b) : b)));
    setSelectedBooking((prev) => (prev?.id === id ? merge(prev) : prev));
  };

  const handleCancelBooking = async (booking) => {
    if (!booking || !cancelReason.trim()) {
      setActionFeedback({ type: 'error', text: 'Please enter a short reason before cancelling.' });
      return;
    }
    try {
      setActionBusy(true);
      setActionFeedback(null);
      const res = await authenticatedFetch(`/api/bookings/update/${booking.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled', cancellationReason: cancelReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not cancel this booking.');
      syncBookingRecord(booking.id, { status: 'cancelled', cancellationReason: cancelReason.trim() });
      setShowCancelForm(false);
      setCancelReason('');
      setActionFeedback({ type: 'success', text: 'Booking cancelled and provider notified.' });
    } catch (err) {
      setActionFeedback({ type: 'error', text: err.message || 'Cancellation failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenDispute = async (booking) => {
    if (!booking || !disputeReason.trim()) {
      setActionFeedback({ type: 'error', text: 'Describe the issue before submitting a dispute.' });
      return;
    }
    try {
      setActionBusy(true);
      setActionFeedback(null);
      const res = await authenticatedFetch(`/api/bookings/${booking.id}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: disputeReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not open dispute.');
      const nextDispute = data.booking?.dispute || { status: 'open', reason: disputeReason.trim() };
      syncBookingRecord(booking.id, { dispute: nextDispute });
      setShowDisputeForm(false);
      setDisputeReason('');
      setActionFeedback({ type: 'success', text: 'Dispute logged and LoopOut support notified.' });
    } catch (err) {
      setActionFeedback({ type: 'error', text: err.message || 'Dispute could not be submitted.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRecoverPayment = async (booking, action) => {
    if (!booking) return;
    try {
      setActionBusy(true);
      setActionFeedback(null);
      const res = await authenticatedFetch(`/api/bookings/${booking.id}/payment-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update payment method.');
      syncBookingRecord(booking.id, {
        paymentMethod: data.booking?.paymentMethod || booking.paymentMethod,
        paymentStatus: data.booking?.paymentStatus || booking.paymentStatus,
        paymentConfirmedBy: data.booking?.paymentConfirmedBy || booking.paymentConfirmedBy,
        paymentFailureReason: '',
      });
      setActionFeedback({
        type: 'success',
        text: action === 'switch_direct'
          ? 'Switched to direct provider payment. Confirm receipt details directly with your host.'
          : 'Ready to retry payment. Open the listing or contact support if the error repeats.',
      });
    } catch (err) {
      setActionFeedback({ type: 'error', text: err.message || 'Payment recovery update failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  const statusColors = {
    pending: 'text-amber-600 bg-amber-50 border-amber-200',
    confirmed: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    approved: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    assigned: 'text-blue-600 bg-blue-50 border-blue-200',
    enroute: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    ongoing: 'text-rose-600 bg-rose-50 border-rose-200',
    work_completed: 'text-purple-700 bg-purple-50 border-purple-200',
    completed: 'text-slate-600 bg-slate-50 border-slate-200',
    cancelled: 'text-rose-700 bg-rose-50 border-rose-200',
    declined: 'text-slate-600 bg-slate-100 border-slate-200'
  };

  // Filtered Bookings
  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const outcome = getBookingOutcomeSummary(b);
      if (filterOutcome === 'active' && (['cancelled', 'declined', 'completed'].includes(b.status) || !b.isUpcoming)) return false;
      if (filterOutcome === 'attention' && !outcome.hasPaymentFailure && !outcome.isDisputed && b.status !== 'work_completed' && !b.awaitingOutcome) return false;
      if (filterOutcome === 'closed' && !['cancelled', 'declined', 'completed'].includes(b.status) && b.isUpcoming) return false;
      if (filterType !== 'all' && b.type !== filterType) return false;
      if (filterUrgency === 'today' && !b.isToday) return false;
      if (filterUrgency === 'tomorrow' && !b.isTomorrow) return false;
      if (filterUrgency === 'soon' && (b.isToday || b.isTomorrow || b.diffDays > 3)) return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchTitle = b.title.toLowerCase().includes(query);
        const matchAddress = b.address.toLowerCase().includes(query);
        const matchPro = b.proName.toLowerCase().includes(query);
        if (!matchTitle && !matchAddress && !matchPro) return false;
      }

      return true;
    });
  }, [bookings, filterType, filterOutcome, filterUrgency, searchQuery]);

  const selectedOutcome = useMemo(
    () => (selectedBooking ? getBookingOutcomeSummary(selectedBooking) : null),
    [selectedBooking]
  );

  return (
    <div className="min-h-screen bg-white app-safe-content-bottom pb-36 md:pb-12">
      <Helmet>
        <title>Your Upcoming Bookings | loopOut</title>
        <meta name="description" content="View and manage all your upcoming stays, helpers and event bookings." />
      </Helmet>

      {/* Top sticky navigation bar */}
      <div className="app-safe-top sticky top-0 z-40 bg-white/95 backdrop-blur-xl border-b border-gray-100 py-4 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="p-2 rounded-full hover:bg-slate-100 transition-all text-slate-700 active:scale-95 cursor-pointer"
              aria-label="Go Back"
            >
              <ChevronLeftIcon className="w-5 h-5 stroke-[2.5]" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <CalendarDaysIcon className="w-5 h-5 text-rose-500" />
                <h1 className="text-lg sm:text-2xl font-black text-gray-900 tracking-tight">
                  Your Upcoming
                </h1>
                {bookings.length > 0 && (
                  <span className="text-xs font-black bg-rose-500 text-white px-2 py-0.5 rounded-full shadow-2xs">
                    {bookings.length}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-400 font-semibold mt-0.5 hidden sm:block">
                Manage your stays, helpers and event bookings
              </p>
            </div>
          </div>

          {/* Search Input in Top Bar */}
          <div className="relative flex-1 max-w-xs hidden md:block">
            <MagnifyingGlassIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bookings or address..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-full text-xs font-medium text-slate-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6">
        <label className="mb-4 block md:hidden">
          <span className="sr-only">Search bookings</span>
          <input type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search bookings or address" className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900" />
        </label>
        {/* Category & Urgency Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-gray-100">
          {/* Type Filters */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-1">
            {[
              { id: 'all', label: 'All ', emoji: '✨' },
              { id: 'listing', label: 'Stays ', emoji: '🏡' },
              { id: 'helper', label: 'Helpers', emoji: '🧹' },
              { id: 'service', label: 'Services', emoji: '🛠️' },
              { id: 'event', label: 'Events', emoji: '🎟️' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilterType(tab.id)}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-black transition-all cursor-pointer ${
                  filterType === tab.id
                    ? 'bg-slate-900 text-white shadow-md ring-2 ring-slate-900'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                <span>{tab.emoji}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Outcome Filters */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide py-1">
            {[
              { id: 'active', label: 'Active' },
              { id: 'attention', label: 'Needs Action' },
              { id: 'closed', label: 'History' },
              { id: 'all', label: 'All' }
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setFilterOutcome(o.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  filterOutcome === o.id
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          {/* Urgency Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            {[
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: '⚡ Today' },
              { id: 'tomorrow', label: '⏰ Tomorrow' },
              { id: 'soon', label: '🗓️ Next 3 Days' }
            ].map((u) => (
              <button
                key={u.id}
                onClick={() => setFilterUrgency(u.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                  filterUrgency === u.id
                    ? 'bg-rose-50 text-rose-600 border border-rose-200 shadow-2xs font-extrabold'
                    : 'bg-white text-gray-500 hover:bg-gray-50 border border-gray-100'
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Search input */}
        <div className="mt-4 md:hidden">
          <div className="relative w-full">
            <MagnifyingGlassIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bookings, address or provider..."
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-full text-xs font-medium text-slate-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Content Section */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 pt-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse flex flex-col">
                <div className="aspect-[4/3] bg-gray-200 rounded-2xl mb-2.5" />
                <div className="h-4 bg-gray-200 rounded w-3/4 mb-1.5" />
                <div className="h-3 bg-gray-200 rounded w-1/2 mb-1" />
                <div className="h-3 bg-gray-200 rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : !currentUser ? (
          <div className="text-center py-20">
            <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-4 text-2xl">
              🔒
            </div>
            <h3 className="text-lg font-black text-gray-900 mb-2">Sign in to view your upcoming bookings</h3>
            <p className="text-gray-500 text-sm max-w-sm mx-auto mb-6">
              Track your confirmed stays, scheduled helpers, and experience appointments in one place.
            </p>
            <button
              onClick={() => navigate('/sign-in')}
              className="px-6 py-3 bg-slate-950 hover:bg-black text-white font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg transition-all"
            >
              Sign In Now
            </button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-20 h-20 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl shadow-inner">
              📅
            </div>
            <h3 className="text-lg font-black text-gray-900 mb-1.5">No upcoming bookings found</h3>
            <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
              {searchQuery || filterType !== 'all' || filterUrgency !== 'all'
                ? 'Try adjusting your filters or search query to find your reservations.'
                : 'Discover stays, book trusted helpers, or find events to attend.'}
            </p>
            <button
              onClick={() => navigate('/')}
              className="px-6 py-3 bg-rose-500 hover:bg-rose-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg shadow-rose-200 transition-all cursor-pointer"
            >
              Explore Marketplace
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 pt-6">
            {filteredBookings.map((b, i) => {
              const u = urgencyStyles[b.urgency];
              const outcome = getBookingOutcomeSummary(b);

              return (
                <motion.div
                  key={b.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open booking details for ${b.title} (${outcome.stateLabel})`}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  whileHover={{ y: -4 }}
                  onClick={() => {
                    setSelectedBooking(b);
                    setShowCancelForm(false);
                    setShowDisputeForm(false);
                    setActionFeedback(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedBooking(b);
                      setShowCancelForm(false);
                      setShowDisputeForm(false);
                      setActionFeedback(null);
                    }
                  }}
                  className="cursor-pointer flex flex-col bg-transparent border-0 shadow-none rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 group"
                >
                  {/* Borderless Airbnb aspect-[4/3] image */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-gray-100 mb-2">
                    {b.image ? (
                      <img
                        src={b.image}
                        alt={b.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl bg-gradient-to-br from-slate-100 to-slate-200">
                        {b.emoji}
                      </div>
                    )}

                    {/* Urgency Pill */}
                    <div className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider shadow-md backdrop-blur-md ${u.pill}`}>
                      {b.awaitingOutcome ? 'Outcome needed' : b.isToday ? 'Today' : b.isTomorrow ? 'Tomorrow' : `${b.diffDays}d left`}
                    </div>

                    {/* Type Badge */}
                    <div className="absolute top-3 left-3 px-2.5 py-1 bg-black/60 backdrop-blur-md text-white rounded-lg text-[10px] font-bold flex items-center gap-1 shadow-md">
                      <span>{b.emoji}</span>
                      <span className="text-[9px] font-black uppercase tracking-wider capitalize">{b.type}</span>
                    </div>

                    {/* Urgency Accent Bottom Line */}
                    <div className={`absolute bottom-0 left-0 right-0 h-1 ${u.bar}`} />
                  </div>

                  {/* Clean Info Section */}
                  <div className="flex flex-col">
                    <p className="font-semibold text-gray-900 truncate text-[14px] leading-tight mb-0.5">
                      {b.title}
                    </p>

                    <p className="text-gray-500 text-[13px] truncate leading-tight">
                      {b.dateStr}{b.timeStr ? ` · ${b.timeStr}` : ''}
                    </p>

                    <p className="text-gray-400 text-[12px] truncate leading-tight mt-0.5">
                      {b.address?.split(',')[0] || b.proName}
                    </p>

                    <div className="flex items-center justify-between mt-2 pt-1 border-t border-gray-100/80">
                      <span className="font-semibold text-gray-900 text-[14px]">
                        {b.price ? (typeof b.price === 'number' ? `R${b.price.toLocaleString()}` : `R${b.price}`) : 'Confirmed'}
                      </span>
                      <span className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-md border ${outcome.badgeClass}`}>
                        {outcome.stateLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600 line-clamp-2">
                      {outcome.nextAction}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Booking Details Modal Popup */}
      <AnimatePresence>
        {selectedBooking && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedBooking(null)}
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-md"
            />

            {/* Modal Dialog */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl overflow-hidden z-10 border border-slate-100 max-h-[88vh] flex flex-col"
            >
              {/* Header Image Area */}
              <div className="relative h-44 w-full overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 flex-shrink-0">
                {selectedBooking.image ? (
                  <img
                    src={selectedBooking.image}
                    alt={selectedBooking.title}
                    className="w-full h-full object-cover opacity-85"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-6xl">
                    {selectedBooking.emoji}
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                {/* Top Controls */}
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
                  <div className="flex items-center gap-1.5">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md ${urgencyStyles[selectedBooking.urgency]?.pill || 'bg-rose-500 text-white'}`}>
                      {selectedBooking.awaitingOutcome ? 'Outcome needed' : selectedBooking.isToday ? '⚡ Due Today' : selectedBooking.isTomorrow ? '⏰ Due Tomorrow' : `🗓️ Due in ${selectedBooking.diffDays} days`}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/20 text-white text-[9px] font-black uppercase tracking-widest">
                      {selectedBooking.type}
                    </span>
                  </div>

                  <button
                    onClick={() => setSelectedBooking(null)}
                    className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-black/60 active:scale-95 transition-all cursor-pointer"
                  >
                    <XMarkIcon className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>

                {/* Title in Header */}
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <h3 className="font-black text-lg leading-tight line-clamp-1">{selectedBooking.title}</h3>
                  <p className="text-xs text-white/70 font-semibold flex items-center gap-1 mt-0.5">
                    <MapPinIcon className="w-3.5 h-3.5 text-rose-400" />
                    <span className="truncate">{selectedBooking.address}</span>
                  </p>
                </div>
              </div>

              {/* Scrollable Content Body */}
              <div className="p-6 overflow-y-auto space-y-4 flex-1 scrollbar-hide text-sm">
                {/* Schedule Card */}
                <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center text-lg">
                      <ClockIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">{selectedBooking.isMonthlyRental ? 'Rental move-in & lease' : selectedBooking.isStay ? 'Stay dates' : 'Scheduled Date &amp; Time'}</p>
                      <p className="font-bold text-gray-900 text-xs sm:text-sm">{selectedBooking.dateStr}</p>
                      {selectedBooking.timeStr && <p className="text-xs text-gray-500 font-semibold">{selectedBooking.timeStr}</p>}
                      {selectedBooking.isStay && !selectedBooking.isMonthlyRental && <p className="text-xs text-gray-500 font-semibold">{selectedBooking.stayNights} night{selectedBooking.stayNights === 1 ? '' : 's'} · {selectedBooking.numberOfRooms || 1} room{selectedBooking.numberOfRooms === 1 ? '' : 's'} · {selectedBooking.numberOfGuests || 1} guest{selectedBooking.numberOfGuests === 1 ? '' : 's'}</p>}
                      {selectedBooking.isMonthlyRental && <p className="text-xs text-gray-500 font-semibold">{selectedBooking.leaseDuration || 'Lease terms to be agreed with the host'}</p>}
                    </div>
                  </div>
                  <span className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${statusColors[selectedBooking.status] || 'bg-slate-100'}`}>
                    {selectedOutcome?.stateLabel || selectedBooking.status}
                  </span>
                </div>

                {!selectedBooking.isStay && <CustomerBookingTimeline key={`timeline-${selectedBooking.id}`} booking={selectedBooking.raw} onUpdated={(patch) => syncBookingRecord(selectedBooking.id, patch)} />}
                {selectedBooking.isStay && <StayBookingJourney key={`stay-${selectedBooking.id}`} booking={selectedBooking.raw} viewerRole="customer" onUpdated={(patch) => syncBookingRecord(selectedBooking.id, patch)} />}
                <ServiceBookingJourney
                  key={selectedBooking.id}
                  booking={selectedBooking.raw}
                  viewerRole="customer"
                  onCompletionConfirmed={() => setRatingBooking(selectedBooking)}
                  onUpdated={(patch) => {
                    const merge = (booking) => ({
                      ...booking,
                      ...(patch.status ? { status: patch.status } : {}),
                      ...(patch.startDate ? {
                        startDate: patch.startDate,
                        endDate: patch.endDate || booking.endDate,
                        dateStr: new Date(patch.startDate).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
                        timeStr: new Date(patch.startDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      } : {}),
                      raw: { ...booking.raw, ...patch },
                    });
                    setBookings((prev) => prev.map((booking) => booking.id === selectedBooking.id ? merge(booking) : booking));
                    setSelectedBooking((prev) => prev?.id === selectedBooking.id ? merge(prev) : prev);
                  }}
                />
                <BookingCheckIn
                  booking={selectedBooking.raw}
                  viewerRole="customer"
                  onUpdated={(patch) => {
                    setBookings((prev) => prev.map((booking) => booking.id === selectedBooking.id ? { ...booking, raw: { ...booking.raw, ...patch } } : booking));
                    setSelectedBooking((prev) => prev?.id === selectedBooking.id ? { ...prev, raw: { ...prev.raw, ...patch } } : prev);
                  }}
                />
                <BookingReminderSettings key={`reminders-${selectedBooking.id}`} booking={selectedBooking.raw} onUpdated={(patch) => syncBookingRecord(selectedBooking.id, patch)} />
                {['listing', 'event'].includes(selectedBooking.type) && selectedBooking.itemId && (
                  <SaveBookingProvider key={selectedBooking.itemId} itemId={selectedBooking.itemId} itemType={selectedBooking.type} label={selectedBooking.type === 'listing' ? 'stay' : 'event'} />
                )}

                {/* Provider Card */}
                <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <img
                      src={selectedBooking.proAvatar}
                      alt={selectedBooking.proName}
                      className="w-10 h-10 rounded-xl object-cover border border-slate-200"
                    />
                    <div>
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Service Host / Pro</p>
                      <p className="font-bold text-gray-900 text-xs sm:text-sm">{selectedBooking.proName}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedBooking.proWhatsapp && (
                      <a
                        href={`https://wa.me/${selectedBooking.proWhatsapp.replace(/\D/g, '')}?text=Hi%20${encodeURIComponent(selectedBooking.proName)},%20I'm%20inquiring%20about%20my%20booking%20for%20${encodeURIComponent(selectedBooking.title)}.`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2.5 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-all"
                        title="Chat on WhatsApp"
                      >
                        <ChatBubbleLeftRightIcon className="w-4 h-4" />
                      </a>
                    )}
                    {selectedBooking.proPhone && (
                      <a
                        href={`tel:${selectedBooking.proPhone}`}
                        className="p-2.5 bg-blue-50 text-blue-600 border border-blue-200 rounded-xl hover:bg-blue-100 transition-all"
                        title="Call Host"
                      >
                        <PhoneIcon className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>

                {(selectedBooking.type === 'helper' || selectedBooking.type === 'service') && (
                  <BookingLiveLocation
                    bookingId={selectedBooking.id}
                    booking={selectedBooking.raw}
                    status={selectedBooking.status}
                    viewerRole="customer"
                  />
                )}

                {/* Booking total */}
                {selectedBooking.price && (
                  <div className="p-4 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-100 rounded-2xl">
                    <div>
                      <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider">Booking total</p>
                      <p className="font-black text-emerald-900 text-base">
                        {typeof selectedBooking.price === 'number' ? `R${selectedBooking.price.toLocaleString()}` : `R${selectedBooking.price}`}
                      </p>
                    </div>
                  </div>
                )}

                {/* Clear Booking State & Next Action Guidance */}
                {selectedOutcome && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Booking outcome &amp; next step</span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${selectedOutcome.badgeClass}`}>
                        {selectedOutcome.stateLabel}
                      </span>
                    </div>
                    <p className="text-xs font-medium leading-relaxed text-slate-800">{selectedOutcome.nextAction}</p>
                    {actionFeedback && (
                      <p role="status" className={`rounded-xl px-3 py-2 text-xs font-bold ${actionFeedback.type === 'error' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {actionFeedback.text}
                      </p>
                    )}
                    {selectedOutcome.hasPaymentFailure && (
                      <div className="pt-2 space-y-2 border-t border-slate-200">
                        <p className="text-[11px] font-bold text-rose-700">Payment recovery options:</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleRecoverPayment(selectedBooking, 'switch_direct')}
                            className="min-h-[38px] rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-black disabled:opacity-50"
                          >
                            Pay provider directly
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleRecoverPayment(selectedBooking, 'retry_checkout')}
                            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                          >
                            Reset to retry checkout
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm dark:border-gray-800 dark:bg-gray-900">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-gray-400">Payment, cancellation &amp; support</p>
                  <dl className="mt-3 space-y-2 text-slate-700 dark:text-gray-200">
                    <div className="flex items-start justify-between gap-4"><dt className="text-slate-500 dark:text-gray-400">Payment method</dt><dd className="text-right font-bold">{selectedBooking.paymentMethod}</dd></div>
                    <div className="flex items-start justify-between gap-4"><dt className="text-slate-500 dark:text-gray-400">Payment status</dt><dd className="text-right font-bold">{selectedBooking.paymentStatus}</dd></div>
                    <div className="flex items-start justify-between gap-4"><dt className="text-slate-500 dark:text-gray-400">Confirmation</dt><dd className="text-right font-bold">{selectedBooking.paymentConfirmedBy}</dd></div>
                  </dl>
                  <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-600 dark:border-gray-800 dark:text-gray-300"><strong>Payment and cancellation:</strong> {selectedBooking.isMonthlyRental ? 'LoopOut does not collect rent. Withdraw an unaccepted inquiry here; after the host accepts, follow the lease and cancellation terms you agree directly with the host.' : selectedBooking.isStay ? 'LoopOut does not collect accommodation payments. Arrange payment directly with the host. You can withdraw an unaccepted request before check-in or cancel a confirmed stay up to 48 hours before check-in. Contact the host and LoopOut support after that.' : 'Withdraw an unaccepted request before it starts. Confirmed bookings can be cancelled up to 48 hours before the start. LoopOut does not automatically refund direct payments. Contact the provider or support if needed.'}</p>
                  {selectedOutcome?.cancelDisabledReason && (
                    <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">{selectedOutcome.cancelDisabledReason}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {selectedOutcome?.canCancel && !showCancelForm && (
                      <button
                        type="button"
                        onClick={() => { setShowCancelForm(true); setShowDisputeForm(false); }}
                        className="min-h-[38px] rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        {selectedBooking.status === 'pending' ? 'Withdraw request' : 'Cancel booking'}
                      </button>
                    )}
                    {selectedOutcome?.canDispute && !showDisputeForm && (
                      <button
                        type="button"
                        onClick={() => { setShowDisputeForm(true); setShowCancelForm(false); }}
                        className="min-h-[38px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                      >
                        Report payment / dispute issue
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { navigate(`${SUPPORT_ROUTES.contact}?bookingId=${selectedBooking.id}`); setSelectedBooking(null); }}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    >
                      Contact Support
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedBooking(null); navigate(SUPPORT_ROUTES.helpCenter); }}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Help Centre
                    </button>
                  </div>

                  {showCancelForm && (
                    <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                      <p className="text-xs text-slate-600 dark:text-slate-300">The provider will be notified. Arrange any direct-payment refund with the provider or LoopOut support.</p>
                      <label className="block text-xs font-bold text-rose-900">Choose a reason
                        <select value={['Plans changed', 'Need a different time', 'Booked by mistake'].includes(cancelReason) ? cancelReason : ''} onChange={(event) => setCancelReason(event.target.value)} className="mt-1 block w-full rounded-lg border border-rose-200 bg-white p-2 text-xs text-slate-900">
                          <option value="">Enter my own reason</option><option>Plans changed</option><option>Need a different time</option><option>Booked by mistake</option>
                        </select>
                      </label>
                      <label className="block text-xs font-bold text-rose-900">
                        Reason for cancellation
                        <textarea
                          rows={2}
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Let the provider know why you are cancelling..."
                          className="mt-1 w-full rounded-lg border border-rose-200 bg-white p-2 text-xs text-slate-900"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button type="button" disabled={actionBusy} onClick={() => handleCancelBooking(selectedBooking)} className="min-h-[38px] flex-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">Confirm cancel</button>
                        <button type="button" onClick={() => setShowCancelForm(false)} className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Back</button>
                      </div>
                    </div>
                  )}

                  {showDisputeForm && (
                    <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      <label className="block text-xs font-bold text-amber-950">
                        Describe the payment or booking dispute
                        <textarea
                          rows={2}
                          value={disputeReason}
                          onChange={(e) => setDisputeReason(e.target.value)}
                          placeholder="Describe the payment failure, missing refund, or service issue..."
                          className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2 text-xs text-slate-900"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button type="button" disabled={actionBusy} onClick={() => handleOpenDispute(selectedBooking)} className="min-h-[38px] flex-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50">Submit dispute</button>
                        <button type="button" onClick={() => setShowDisputeForm(false)} className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Back</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Work Completion Banner for Client Closure */}
                {selectedBooking.status === 'work_completed' && !selectedBooking.raw?.helper && !selectedBooking.raw?.service && (
                  <div className="p-4 bg-gradient-to-r from-purple-50 via-indigo-50 to-rose-50 border-2 border-purple-200 rounded-2xl space-y-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center text-sm shadow-md">
                        <SparklesIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-black text-purple-950 uppercase tracking-tight">Work Marked Complete by Pro</p>
                        <p className="text-[11px] text-purple-700 font-semibold">Please inspect the work, close the job to release payment, and leave a review.</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleCloseWork(selectedBooking)}
                      disabled={closingId === selectedBooking.id}
                      className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white text-xs font-black uppercase tracking-[0.2em] rounded-xl shadow-lg shadow-purple-200 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      {closingId === selectedBooking.id ? (
                        <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <SparklesIcon className="w-4 h-4" />
                          <span>Close Work &amp; Rate Provider</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {selectedBooking.isStay && !selectedBooking.isMonthlyRental && ['confirmed', 'approved'].includes(selectedBooking.status) && new Date(selectedBooking.endDate).getTime() <= Date.now() && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
                    <p className="text-xs font-bold text-emerald-900">Your checkout date has arrived. Confirm the stay is complete when you have checked out, then leave a review.</p>
                    <button type="button" onClick={() => handleCloseWork(selectedBooking)} disabled={closingId === selectedBooking.id} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-xs font-black text-white disabled:opacity-50">{closingId === selectedBooking.id ? 'Closing stay…' : 'Confirm stay complete'}</button>
                  </div>
                )}

                {/* If already completed, give quick access to rate */}
                {selectedBooking.status === 'completed' && (
                  <div className="space-y-2">
                    <div className="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-black text-amber-800 uppercase tracking-wider">Booking complete</p>
                        <p className="text-xs font-bold text-amber-900">Share an honest rating and review</p>
                      </div>
                      {!selectedBooking.raw?.isReviewed && <button
                        onClick={() => setRatingBooking(selectedBooking)}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <StarIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span>Rate Pro</span>
                      </button>}
                    </div>
                  </div>
                )}

                {/* Notes if present */}
                {selectedBooking.notes && (
                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1">Special Instructions</p>
                    <p className="text-xs text-gray-700 leading-relaxed font-medium">{selectedBooking.notes}</p>
                  </div>
                )}
              </div>

              {/* Modal Footer Actions */}
              <div className="p-4 border-t border-slate-100 bg-white flex items-center gap-2">
                {['completed', 'cancelled', 'declined'].includes(selectedBooking.status) && selectedBooking.itemRoute && (
                  <button type="button" onClick={() => { const route = selectedBooking.itemRoute; setSelectedBooking(null); navigate(route); }} className="min-h-11 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white">Book again</button>
                )}
                {selectedBooking.itemRoute && (
                  <button
                    onClick={() => navigate(selectedBooking.itemRoute)}
                    className="flex-1 py-3 bg-slate-900 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-2xl transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                  >
                    <span>View Details</span>
                    <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => setSelectedBooking(null)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider rounded-2xl transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Rating & Review Pop-up Modal */}
      <RatingModal
        isOpen={Boolean(ratingBooking)}
        onClose={() => setRatingBooking(null)}
        booking={ratingBooking}
        onReviewSubmitted={() => {
          // Refresh list or update status
          if (ratingBooking) {
            setBookings((prev) =>
              prev.map((b) => (b.id === ratingBooking.id ? { ...b, status: 'completed' } : b))
            );
          }
        }}
      />
    </div>
  );
}
