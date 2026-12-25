import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  CpuChipIcon,
  BanknotesIcon,
  ArrowTrendingUpIcon,
  ShieldCheckIcon,
  CalendarIcon,
  Squares2X2Icon,
  TicketIcon,
  CheckBadgeIcon,
  UserIcon,
  ClockIcon,
  MapPinIcon,
  BellIcon,
  CheckIcon,
  XMarkIcon,
  CurrencyDollarIcon,
  SignalIcon,
  HomeIcon,
  WrenchScrewdriverIcon
} from '@heroicons/react/24/outline';
import { FaRobot, FaWhatsapp } from 'react-icons/fa';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import FooterDock from '../components/FooterDock';
import BrandLogo from '../components/BrandLogo';
import { isDirectPayAccommodation } from '../utils/listingDisplay';

const ProfileAvatar = ({ src, name, className = 'h-12 w-12' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initials = String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase() || 'L';

  if (!src || failed) {
    return <div role="img" aria-label={`${name || 'LoopOut user'} profile image`} className={`${className} flex shrink-0 items-center justify-center rounded-full border border-rose-100 bg-rose-50 text-sm font-semibold text-rose-700`}>{initials}</div>;
  }

  return <img src={src} alt={`${name || 'LoopOut user'} profile`} onError={() => setFailed(true)} className={`${className} shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover`} />;
};

// Sub-components moved to top level for stability
const BookingProtocolCard = ({ booking, idx, handleUpdateStatusGlobal }) => {
  const navigate = useNavigate();
  const [updating, setUpdating] = useState(false);
  const [actionError, setActionError] = useState('');
  const bookingDate = booking.startDate || booking.date || booking.createdAt;
  
  const handleStatusUpdate = async (newStatus) => {
    try {
      setUpdating(true);
      setActionError('');
      const res = await fetch(`/api/bookings/update/${booking._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        await handleUpdateStatusGlobal();
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.message || data.error || 'Could not update this booking. Please try again.');
      }
    } catch (error) {
      console.error('Status update failed:', error);
      setActionError('Could not update this booking. Check your connection and try again.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.1 }}
      className="group relative overflow-hidden rounded-3xl bg-white border border-slate-200 shadow-sm transition hover:shadow-md"
    >
      <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center gap-6">
        {/* Profile Signal */}
        <div className="lg:w-1/4">
           <div className="flex items-center gap-6">
              <div className="relative flex-shrink-0">
              <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 p-1">
                    <ProfileAvatar src={booking.user?.avatar || booking.user?.picture} name={booking.user?.username} className="h-full w-full" />
                 </div>
                 <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-emerald-500 rounded-full border-2 border-white flex items-center justify-center">
                    <CheckBadgeIcon className="w-3.5 h-3.5 text-white" />
                 </div>
              </div>
              <div className="min-w-0">
                 <p className="text-xs font-medium text-slate-500 mb-1">Guest</p>
                 <h4 className="text-base font-semibold text-slate-900 leading-tight truncate">{booking.user?.username || 'LoopOut guest'}</h4>
              </div>
           </div>
        </div>

        {/* Operational Context */}
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-2xl">
           <div>
               <p className="text-xs font-medium text-slate-500 mb-1">Booking</p>
               <h5 className="text-sm font-semibold text-slate-900 truncate">{booking.listing?.name || booking.helper?.name || booking.service?.name || booking.event?.name || 'Service booking'}</h5>
               <p className="text-xs text-slate-500 mt-1">{booking.type || (booking.helper ? 'Helper' : booking.listing ? 'Stay' : booking.service ? 'Service' : 'Booking')}</p>
               {booking.selectedPerformer && (
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      const id = booking.listing?._id || booking.helper?._id || booking.service?._id;
                      const type = booking.listing ? 'listing' : (booking.helper ? 'helper' : 'service');
                      navigate(`/${type}/${id}`);
                    }}
                    className="mt-3 pt-3 border-t border-slate-200"
                  >
                     <p className="text-xs font-medium text-slate-500 mb-1">Requested provider</p>
                     <div className="flex items-center gap-3">
                        {booking.performerImage && (
                           <img src={booking.performerImage} alt={booking.selectedPerformer} className="w-8 h-8 rounded-full object-cover border border-white/10" />
                        )}
                        <div className="min-w-0">
                           <p className="text-xs font-semibold text-slate-800">{booking.selectedPerformer}</p>
                           {booking.performerExperience && (
                              <p className="text-xs text-slate-500 mt-0.5">{booking.performerExperience} experience</p>
                           )}
                        </div>
                     </div>
                  </div>
               )}
            </div>
           <div>
              <p className="text-xs font-medium text-slate-500 mb-1">{booking.startDate || booking.date ? 'Booking date' : 'Request received'}</p>
              <div className="flex items-center gap-2">
                 <ClockIcon className="w-4 h-4 text-slate-400" />
                 <span className="text-sm font-semibold text-slate-800">{new Date(bookingDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">{new Date(bookingDate).toLocaleDateString()}</p>
           </div>
           <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Booking total</p>
              <div className="text-lg font-semibold text-slate-900">R{(Number(booking.totalAmount) || Number(booking.totalPrice) || 0).toLocaleString()}</div>
           </div>
        </div>

        {/* Action Protocol */}
        <div className="lg:w-1/4 flex flex-col gap-2">
           {booking.status === 'pending' ? (
              <div className="grid grid-cols-2 gap-3">
                 <button disabled={updating} onClick={() => handleStatusUpdate('confirmed')} className="py-3 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition">{updating ? 'Saving…' : 'Accept'}</button>
                 <button disabled={updating} onClick={() => handleStatusUpdate('declined')} className="py-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-sm font-semibold rounded-xl transition">Decline</button>
              </div>
           ) : booking.status === 'confirmed' || booking.status === 'approved' ? (
              <button onClick={() => navigate(isDirectPayAccommodation(booking.listing) ? `/calendar?bookingId=${booking._id}` : '/upcoming-bookings')} className="w-full py-3 bg-slate-900 hover:bg-slate-700 text-white text-sm font-semibold rounded-xl transition">View booking</button>
           ) : (
              <div className="w-full py-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                 <span className="text-sm font-semibold text-slate-700">{booking.status.replaceAll('_', ' ')}</span>
              </div>
           )}
        </div>
        {actionError && <p role="alert" className="lg:w-full -mt-3 text-sm text-rose-600">{actionError}</p>}
      </div>
    </motion.div>
  );
};

const NeuralAnalytics = ({ bookings }) => {
  const completedValue = bookings.filter(b => b.status === 'completed').reduce((sum, b) => sum + (Number(b.totalAmount) || Number(b.totalPrice) || 0), 0);
  const pendingCount = bookings.filter(b => b.status === 'pending').length;
  const confirmedCount = bookings.filter(b => ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(b.status)).length;
  
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
       <div className="bg-white border border-slate-200 p-7 sm:p-9 rounded-3xl shadow-sm">
          <h4 className="text-sm font-semibold text-slate-500 mb-3">Completed booking value</h4>
          <div className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900">R{completedValue.toLocaleString()}</div>
          <p className="mt-3 text-sm text-slate-500">Based on bookings marked complete. Payments are arranged directly with each provider.</p>
       </div>

       <div className="grid grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm">
             <p className="text-sm font-medium text-slate-500 mb-4">Requests to review</p>
             <h5 className="text-3xl font-semibold text-slate-900">{pendingCount}</h5>
             <p className="text-sm text-slate-500 mt-2">Waiting for your response</p>
          </div>
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm">
             <p className="text-sm font-medium text-slate-500 mb-4">Confirmed bookings</p>
             <h5 className="text-3xl font-semibold text-slate-900">{confirmedCount}</h5>
             <p className="text-sm text-slate-500 mt-2">Accepted and in progress</p>
          </div>
       </div>
    </div>
  )
};

const TacticalCalendar = ({ bookings }) => {
  const [value, onChange] = useState(new Date());
  const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const selectedBookings = bookings.filter((booking) => {
    const date = booking.startDate || booking.date || booking.createdAt;
    return date && dayKey(new Date(date)) === dayKey(value);
  });
  
  const tileClassName = ({ date, view }) => {
    if (view === 'month') {
      const dateStr = dayKey(date);
      const hasBooking = bookings.some((booking) => {
        const bookingDate = booking.startDate || booking.date || booking.createdAt;
        return bookingDate && dayKey(new Date(bookingDate)) === dateStr;
      });
      if (hasBooking) return 'bg-rose-100 rounded-full text-rose-700 font-semibold';
    }
    return '';
  };

  return (
    <div className="bg-white border border-slate-200 p-5 sm:p-8 rounded-3xl shadow-sm relative overflow-hidden">
        <style>{`
          .react-calendar {
            background: transparent !important;
            border: none !important;
            font-family: inherit !important;
            width: 100% !important;
          }
          .react-calendar__navigation button {
            color: #0f172a !important;
            font-weight: 600 !important;
            text-transform: uppercase !important;
            font-size: 14px !important;
          }
          .react-calendar__month-view__weekdays__weekday {
            color: #64748b !important;
            font-size: 10px !important;
            font-weight: 900 !important;
            text-transform: uppercase !important;
          }
          .react-calendar__tile {
            color: #334155 !important;
            padding: 1.5em 0.5em !important;
            font-weight: 700 !important;
          }
          .react-calendar__tile:enabled:hover, .react-calendar__tile:enabled:focus {
            background-color: #f1f5f9 !important;
            border-radius: 1rem !important;
          }
          .react-calendar__tile--now {
            background: #f1f5f9 !important;
            border-radius: 1rem !important;
          }
          .react-calendar__tile--active {
            background: #e11d48 !important;
            border-radius: 1rem !important;
            color: white !important;
          }
        `}</style>
        <h3 className="text-2xl font-semibold tracking-tight mb-8 text-slate-900">Booking calendar</h3>
        <Calendar 
          onChange={onChange} 
          value={value} 
          tileClassName={tileClassName}
          className="mx-auto"
        />
        <div className="mt-12 w-full grid grid-cols-1 gap-4">
           <p className="text-sm font-semibold text-slate-800 mb-4">Selected date</p>
           <div className="p-5 border border-slate-200 rounded-2xl bg-slate-50">
              {selectedBookings.length ? (
                <ul className="space-y-3 text-left">
                  {selectedBookings.map((booking) => <li key={booking._id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium text-slate-800">{booking.listing?.name || booking.helper?.name || booking.service?.name || booking.event?.name || 'Booking'}</span><span className="capitalize text-slate-500">{booking.status.replaceAll('_', ' ')}</span></li>)}
                </ul>
              ) : <p className="text-sm font-medium text-slate-500">No bookings on this date.</p>}
           </div>
        </div>
    </div>
  );
};

const LoaderIcon = () => (
  <motion.div
    animate={{ rotate: 360 }}
    transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
    className="w-12 h-12 border-4 border-rose-500/20 border-t-rose-500 rounded-full"
  />
);

// Removed local FooterDock definition

export default function HostDashboard() {
  const { currentUser } = useSelector((state) => state.user);
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('operations');
  const [filter, setFilter] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchHostData = async () => {
    if (!currentUser?._id) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`/api/bookings/host/${currentUser._id}`);
      if (res.ok) {
        const data = await res.json();
        setBookings(data);
        setLoadError('');
      } else {
        setLoadError('We could not load your bookings. Please refresh to try again.');
      }
    } catch (error) {
      console.error('Error fetching host data:', error);
      setLoadError('We could not load your bookings. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch (error) {
      console.error('Error fetching notifications:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const res = await fetch('/api/notifications/read', { method: 'POST', credentials: 'include' });
      if (res.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        setUnreadCount(0);
      }
    } catch (error) {
      console.error('Error marking as read:', error);
    }
  };

  useEffect(() => {
    fetchHostData();
    fetchNotifications();
    const interval = setInterval(() => {
      fetchNotifications();
      fetchHostData();
    }, 60000); 
    return () => clearInterval(interval);
  }, [currentUser?._id]);

  const completedValue = bookings.filter(b => b.status === 'completed').reduce((sum, b) => sum + (Number(b.totalAmount) || Number(b.totalPrice) || 0), 0);
  const totalHelperBookings = bookings.filter(b => b.helper).length;

  const stats = [
    { label: 'Requests to review', value: bookings.filter(b => b.status === 'pending').length, sub: 'Awaiting your response', icon: TicketIcon, color: 'text-rose-500' },
    { label: 'Confirmed bookings', value: bookings.filter(b => ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(b.status)).length, sub: 'Accepted and in progress', icon: CalendarIcon, color: 'text-blue-600' },
    { label: 'Completed booking total', value: `R${completedValue.toLocaleString()}`, sub: 'Payments arranged directly', icon: BanknotesIcon, color: 'text-emerald-600', route: '/host-earnings' },
    { label: 'Helper bookings', value: totalHelperBookings, sub: 'Across your services', icon: ShieldCheckIcon, color: 'text-amber-600' },
  ];

  const [showSettings, setShowSettings] = useState(false);
  const [protocolState, setProtocolState] = useState({
     audio: true,
     thermal: false,
     frequency: 85
  });

  return (
    <div className="min-h-screen bg-[#f7f7f7] text-slate-900 selection:bg-rose-100 overflow-x-hidden relative">
      <AnimatePresence>
        {showSettings && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-6"
          >
            <div className="absolute inset-0 bg-black/80 backdrop-blur-3xl" onClick={() => setShowSettings(false)} />
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="relative w-full max-w-xl bg-white/5 border border-white/10 rounded-[3.5rem] p-12 overflow-hidden shadow-2xl"
            >
               <div className="absolute top-0 right-0 w-64 h-64 bg-rose-500/10 blur-[100px] pointer-events-none" />
               <div className="relative z-10 space-y-12">
                  <div className="flex items-center justify-between">
                     <div className="space-y-1">
                        <h2 className="text-3xl font-black italic tracking-tighter uppercase">Protocol <span className="text-rose-500">Settings</span></h2>
                        <p className="text-[10px] font-bold text-white/20 tracking-[0.4em] uppercase">Operational Adjustments</p>
                     </div>
                     <button onClick={() => setShowSettings(false)} className="p-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all">
                        <XMarkIcon className="w-5 h-5 text-white/40" />
                     </button>
                  </div>

                  <div className="space-y-8">
                     <div className="flex items-center justify-between p-6 bg-white/2 rounded-[2rem] border border-white/5">
                        <div className="flex items-center gap-4">
                           <div className="p-3 bg-rose-500/10 rounded-xl">
                              <SignalIcon className="w-6 h-6 text-rose-500" />
                           </div>
                           <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Neural Audio Signals</p>
                              <p className="text-[9px] font-bold text-white/20 uppercase tracking-widest">Acoustic Status Feedback</p>
                           </div>
                        </div>
                        <button 
                           onClick={() => setProtocolState(p => ({...p, audio: !p.audio}))}
                           className={`w-14 h-8 rounded-full p-1 transition-all ${protocolState.audio ? 'bg-rose-500' : 'bg-white/10'}`}
                        >
                           <div className={`w-6 h-6 bg-white dark:bg-gray-900 rounded-full transition-transform ${protocolState.audio ? 'translate-x-6' : 'translate-x-0'}`} />
                        </button>
                     </div>

                     <div className="flex items-center justify-between p-6 bg-white/2 rounded-[2rem] border border-white/5">
                        <div className="flex items-center gap-4">
                           <div className="p-3 bg-blue-500/10 rounded-xl">
                              <Squares2X2Icon className="w-6 h-6 text-blue-500" />
                           </div>
                           <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Thermal Atmospheric Depth</p>
                              <p className="text-[9px] font-bold text-white/20 uppercase tracking-widest">Dynamically Animated Brushes</p>
                           </div>
                        </div>
                        <button 
                           onClick={() => setProtocolState(p => ({...p, thermal: !p.thermal}))}
                           className={`w-14 h-8 rounded-full p-1 transition-all ${protocolState.thermal ? 'bg-blue-500' : 'bg-white/10'}`}
                        >
                           <div className={`w-6 h-6 bg-white dark:bg-gray-900 rounded-full transition-transform ${protocolState.thermal ? 'translate-x-6' : 'translate-x-0'}`} />
                        </button>
                     </div>

                     <div className="p-6 bg-white/2 rounded-[2rem] border border-white/5 space-y-6">
                        <div className="flex items-center justify-between">
                           <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Signal Frequency Level</p>
                              <p className="text-[9px] font-bold text-white/20 uppercase tracking-widest">Core Neural Response Sensitivity</p>
                           </div>
                           <span className="text-xl font-black italic text-rose-500">{protocolState.frequency}%</span>
                        </div>
                        <input 
                           type="range" min="0" max="100" 
                           value={protocolState.frequency}
                           onChange={(e) => setProtocolState(p => ({...p, frequency: e.target.value}))}
                           className="w-full accent-rose-500 bg-white/10 h-1.5 rounded-full appearance-none cursor-pointer" 
                        />
                     </div>
                  </div>

                  <button 
                     onClick={() => setShowSettings(false)}
                     className="w-full py-6 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[2rem] text-[10px] font-black uppercase tracking-[0.4em] text-white/40 hover:text-white transition-all active:scale-95"
                  >
                     Commit Parameters
                  </button>
               </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {protocolState.thermal && (
          <>
            <motion.div 
               animate={{ x: [0, 50, 0], y: [0, 30, 0] }}
               transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
               className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-rose-500/10 rounded-full blur-[120px]" 
            />
            <motion.div 
               animate={{ x: [0, -40, 0], y: [0, -60, 0] }}
               transition={{ duration: 25, repeat: Infinity, ease: "linear" }}
               className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] bg-blue-500/10 rounded-full blur-[100px]" 
            />
          </>
        )}
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-[0.03]" />
        <div className="absolute inset-0 opacity-[0.1]" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.05) 1px, transparent 0)', backgroundSize: '40px 40px' }} />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 pt-5 sm:px-6 sm:pt-8 app-safe-content-bottom pb-36 md:pb-24">
        <header className="app-safe-top sticky top-0 z-[100] -mx-4 px-4 py-4 sm:-mx-6 sm:px-6 bg-[#f7f7f7]/95 backdrop-blur border-b border-slate-200 mb-8 flex items-center justify-between">
          <div className="flex items-center gap-4">
             <BrandLogo showText={true} textColor="text-slate-900" className="h-10 w-auto" />
             <div className="hidden sm:block">
                <h1 className="text-sm font-semibold text-slate-900">Host dashboard</h1>
                <p className="text-xs text-slate-500">Bookings and hosting activity</p>
             </div>
          </div>
          
          <div className="flex items-center gap-3 bg-white hover:bg-slate-50 border border-slate-200 px-3 py-2 rounded-2xl transition">
                <div className="text-right hidden sm:block">
                   <p className="text-sm font-semibold text-slate-800">{currentUser?.username}</p>
                   <p className="text-xs text-slate-500">Host account</p>
                </div>
                <div className="relative">
                   <ProfileAvatar src={currentUser?.avatar || currentUser?.picture} name={currentUser?.username} className="h-9 w-9" />
                </div>
             </div>
        </header>

        <section className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-rose-600">LoopOut hosting</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Welcome back{currentUser?.username ? `, ${currentUser.username}` : ''}</h2>
            <p className="mt-2 text-sm text-slate-500">Review guest requests and keep your hosting details up to date.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(currentUser?._id ? `/${currentUser._id}/listings` : '/sign-in')} className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Your listings</button>
            <button type="button" onClick={() => navigate(currentUser?._id ? `/${currentUser._id}/create-listing` : '/sign-in')} className="rounded-full bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-600">Create a listing</button>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          {stats.map((stat, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              onClick={() => stat.route && navigate(stat.route)}
              className={`group relative min-h-32 rounded-3xl bg-white border border-slate-200 shadow-sm ${stat.route ? 'cursor-pointer hover:shadow-md' : ''}`}
            >
              <div className="relative h-full p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                   <p className="text-sm font-medium text-slate-500">{stat.label}</p>
                   <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <div>
                   <h3 className="text-2xl font-semibold tracking-tight text-slate-900">{stat.value}</h3>
                   <span className="text-xs text-slate-500">{stat.sub}</span>
                </div>
              </div>
            </motion.div>
          ))}
        </section>

        <div className="flex items-center gap-2 mb-8 overflow-x-auto scrollbar-hide pb-2">
          {[
            { id: 'operations', label: 'Bookings', icon: Squares2X2Icon },
            { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
            { id: 'analytics', label: 'Overview', icon: ArrowTrendingUpIcon },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 rounded-full text-sm font-semibold transition whitespace-nowrap border ${activeTab === tab.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
            >
              <tab.icon className="w-5 h-5" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-h-[400px]">
          <AnimatePresence mode="wait">
             {activeTab === 'operations' && (
               <motion.div
                 key="ops"
                 initial={{ opacity: 0, x: -20 }}
                 animate={{ opacity: 1, x: 0 }}
                 exit={{ opacity: 0, x: 20 }}
                 className="space-y-8"
               >
                  <div className="flex flex-wrap items-center justify-between gap-6">
                     <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Bookings</h2>
                     <div className="flex max-w-full overflow-x-auto bg-white p-1 rounded-full border border-slate-200">
                        {['all', 'pending', 'confirmed', 'completed'].map(f => (
                          <button 
                            key={f}
                            onClick={() => setFilter(f)}
                            className={`px-3 py-2 rounded-full text-xs font-semibold capitalize transition whitespace-nowrap ${filter === f ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                          >
                            {f}
                          </button>
                        ))}
                     </div>
                  </div>

                  {loadError && !loading && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{loadError}</div>}
                  <div className="grid grid-cols-1 gap-4">
                     {loading ? (
                       <div className="h-56 flex flex-col items-center justify-center gap-4 border border-slate-200 rounded-3xl bg-white">
                          <LoaderIcon />
                          <span className="text-sm font-medium text-slate-500">Loading your bookings…</span>
                       </div>
                     ) : bookings.filter(b => filter === 'all' || (filter === 'confirmed' ? ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(b.status) : filter === 'completed' ? ['completed', 'work_completed'].includes(b.status) : b.status === filter)).length === 0 ? (
                       <div className="h-56 flex flex-col items-center justify-center gap-4 border border-dashed border-slate-300 rounded-3xl bg-white">
                          <div className="p-4 bg-slate-50 rounded-full border border-slate-200">
                             <TicketIcon className="w-8 h-8 text-slate-400" />
                          </div>
                          <div className="text-center">
                             <p className="text-base font-semibold text-slate-800">No {filter === 'all' ? '' : filter} bookings yet</p>
                             <p className="text-sm text-slate-500 mt-1">New requests will appear here.</p>
                          </div>
                       </div>
                     ) : (
                       bookings.filter(b => filter === 'all' || (filter === 'confirmed' ? ['confirmed', 'approved', 'assigned', 'enroute', 'ongoing'].includes(b.status) : filter === 'completed' ? ['completed', 'work_completed'].includes(b.status) : b.status === filter)).map((booking, idx) => (
                         <BookingProtocolCard key={booking._id} booking={booking} idx={idx} handleUpdateStatusGlobal={fetchHostData} />
                       ))
                     )}
                  </div>
               </motion.div>
             )}

             {activeTab === 'calendar' && (
               <motion.div
                 key="cal"
                 initial={{ opacity: 0, x: -20 }}
                 animate={{ opacity: 1, x: 0 }}
                 exit={{ opacity: 0, x: 20 }}
               >
                 <TacticalCalendar bookings={bookings} />
               </motion.div>
             )}

             {activeTab === 'analytics' && (
               <motion.div
                 key="ana"
                 initial={{ opacity: 0, x: -20 }}
                 animate={{ opacity: 1, x: 0 }}
                 exit={{ opacity: 0, x: 20 }}
               >
                 <NeuralAnalytics bookings={bookings} />
               </motion.div>
             )}
             
             {(activeTab === 'trust' || activeTab === 'wallet') && (
                <motion.div
                  key="locked"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.05 }}
                  className="h-64 flex flex-col items-center justify-center border border-white/5 rounded-[3.5rem] bg-white/2"
                >
                   <ShieldCheckIcon className="w-12 h-12 text-white/10 mb-4" />
                   <p className="text-sm font-bold text-white/20 italic">Protocol sequence initiated. Financial grid access encrypted.</p>
                </motion.div>
             )}
          </AnimatePresence>
        </div>
      </div>

      <FooterDock unreadCount={unreadCount} mode="host" />
    </div>
  );
}
