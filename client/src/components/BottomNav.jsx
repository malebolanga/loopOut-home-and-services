import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { 
  HomeIcon, 
  HeartIcon, 
  PlusCircleIcon,
  MapIcon,
  ClipboardDocumentCheckIcon,
  UserIcon,
  Cog6ToothIcon,
  ArrowRightOnRectangleIcon,
  InboxIcon,
  ChevronRightIcon,
  QueueListIcon,
  CalendarIcon
} from '@heroicons/react/24/outline';
import { 
  HomeIcon as HomeIconSolid, 
  HeartIcon as HeartIconSolid, 
  UserIcon as UserIconSolid,
  InboxIcon as InboxIconSolid,
  CheckBadgeIcon
} from '@heroicons/react/24/solid';
import {
  signOutUserStart,
  signOutUserSuccess,
  signOutUserFailure,
} from "../redux/user/userSlice";
import { clearPersistedSessionToken, authenticatedFetch } from '../utils/authenticatedFetch';
import { Sparkles } from 'lucide-react';
import { BrandIcon } from './BrandLogo';
import { canCreateListings, getCreationRoute } from '../utils/offeringPermissions';

const BottomNav = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.user);
  const { hideBottomNav } = useSelector((state) => state.frontend || {});
  const isLoopOutAdmin = ['malebolanga3@gmail.com', 'admin@loopout.co.za'].includes(
    String(currentUser?.email || '').trim().toLowerCase()
  );
  
  const [showProfileDropup, setShowProfileDropup] = useState(false);
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [isFooterVisible, setIsFooterVisible] = useState(false);
  const [isNavVisible, setIsNavVisible] = useState(true);
  const navRef = useRef(null);
  const lastDirectionChangeYRef = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY || 0;
      if (currentY < 24) {
        setIsNavVisible(true);
        lastDirectionChangeYRef.current = currentY;
      } else if (Math.abs(currentY - lastDirectionChangeYRef.current) >= 12) {
        const scrollingUp = currentY < lastDirectionChangeYRef.current;
        setIsNavVisible(scrollingUp);
        if (!scrollingUp) setShowProfileDropup(false);
        lastDirectionChangeYRef.current = currentY;
      }
    };
    const handlePointerDown = (event) => {
      // A tap brings the navigation back until scrolling resumes.
      if (!navRef.current?.contains(event.target)) setIsNavVisible(true);
    };

    lastDirectionChangeYRef.current = window.scrollY || 0;
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [location.pathname]);

  useEffect(() => {
    if (hideBottomNav) {
      setShowProfileDropup(false);
    }
  }, [hideBottomNav]);

  useEffect(() => {
    if (hideBottomNav) {
      setIsFooterVisible(false);
      return undefined;
    }

    const footer = document.querySelector('[data-app-mobile-footer]');
    if (!footer || typeof IntersectionObserver === 'undefined') {
      setIsFooterVisible(false);
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      setIsFooterVisible(Boolean(entry?.isIntersecting));
    }, { threshold: 0.01 });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [location.pathname, hideBottomNav]);
  
  const hiddenBottomNavRoutes = [
    '/sign-in',
    '/sign-up',
    '/forgot-password',
    '/wishlist',
    '/dashboard',
    '/calendar',
    '/planner',
    '/settings',
    '/listings',
    '/create-listing',
    '/host-dashboard', 
    '/pro', 
    '/host-earnings', 
    '/host-tools', 
    '/for-business', 
    '/become', 
    '/login-required',
    '/lunch',
    '/food',
    '/notifications',
    '/my-orders',
    '/food-orders',
    '/my-loopout',
    '/admin/verification'
  ];
  const hiddenBottomNavPrefixes = [
    '/admin',
    '/food',
    '/lunch',
    '/listings/',
    '/messages/',
    '/user/', 
    '/user-profile/', 
    '/listing/', 
    '/rent/', 
    '/helper/', 
    '/service/', 
    '/event/', 
    '/carwash/',
    '/photography/',
    '/beauty/',
    '/barber/',
    '/tattoo/',
    '/chef/',
    '/privatetutor/',
    '/sneaker/',
    '/washingmat/',
    '/animals/',
    '/sell-item/'
  ];
  
  const isBottomNavHidden = 
    hiddenBottomNavRoutes.includes(location.pathname) || 
    hiddenBottomNavPrefixes.some(prefix => location.pathname.startsWith(prefix)) ||
    // User-specific workspace routes: /:userId/create-listing and /:userId/listings.
    /^\/[^/]+\/(?:create-listing|listings)(?:\/|$)/.test(location.pathname);

  useEffect(() => {
    if (!currentUser?._id) {
      setUnreadInboxCount(0);
      return;
    }

    let isMounted = true;
    let failCount = 0;
    let timeoutId = null;
    let lastFetchAt = 0;

    const fetchUnreadCount = async () => {
      lastFetchAt = Date.now();
      try {
        const res = await authenticatedFetch('/api/messages/unread-count');
        if (!isMounted) return;
        if (res.ok) {
          failCount = 0;
          const data = await res.json();
          if (isMounted) {
            setUnreadInboxCount(typeof data?.unreadCount === 'number' ? data.unreadCount : 0);
          }
        } else if (res.status >= 500) {
          // Endpoint not yet live on deployed server — back off silently
          failCount = Math.min(failCount + 1, 10); // cap at 10 (~85 min interval)
        }
        // 4xx errors (auth issues etc.) — don't increment failCount, just skip
      } catch (_err) {
        // Network error – silently ignore
      }
    };

    const scheduleNext = () => {
      clearTimeout(timeoutId);
      // Base 15 s, doubles each failure: 15s → 30s → 60s → 120s → … → max 5 min
      const delay = Math.min(15000 * Math.pow(2, failCount), 5 * 60 * 1000);
      timeoutId = setTimeout(async () => {
        if (!isMounted) return;
        await fetchUnreadCount();
        if (isMounted) scheduleNext();
      }, delay);
    };

    // Initial fetch, then start the scheduled loop
    fetchUnreadCount().then(() => { if (isMounted) scheduleNext(); });

    // On window focus: only re-fetch if it has been >15 s since the last fetch
    // AND only if we're not already in a heavy back-off state (failCount < 5)
    const handleFocus = () => {
      if (!isMounted) return;
      const sinceLast = Date.now() - lastFetchAt;
      if (sinceLast >= 15000 && failCount < 5) {
        clearTimeout(timeoutId);
        fetchUnreadCount().then(() => { if (isMounted) scheduleNext(); });
      }
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [currentUser?._id]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setShowProfileDropup(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSignOut = async () => {
    try {
      dispatch(signOutUserStart());
      fetch('/api/auth/signout', { credentials: 'include' }).catch(() => {});
      clearPersistedSessionToken();
      dispatch(signOutUserSuccess());
      navigate('/sign-in');
      setShowProfileDropup(false);
    } catch (error) {
      clearPersistedSessionToken();
      dispatch(signOutUserSuccess());
      navigate('/sign-in');
    }
  };

  if (isBottomNavHidden) return null;

  const isProvider = currentUser && canCreateListings(currentUser) && currentUser.offeringType !== 'viewer';
  const hostingMenuPath = isProvider ? '/hosting-menu' : '/become';
  const hostingMenuLabel = isProvider ? 'Hosting menu' : 'Become a host or provider';
  const hostingMenuDescription = isProvider ? 'Manage your hosting account and listings' : 'Choose property, services, food, or goods';

  const navItems = [
    { id: 'home', label: 'Home', icon: HomeIcon, activeIcon: HomeIconSolid, route: '/' },
    ...(currentUser ? [{ id: 'wishlist', label: 'Saved', icon: HeartIcon, activeIcon: HeartIconSolid, route: '/wishlist' }] : []),
    ...(isProvider
      ? [{ id: 'create', label: 'Create', icon: PlusCircleIcon, activeIcon: PlusCircleIcon, route: getCreationRoute(currentUser) }]
      : [{ id: 'become', label: 'Become', icon: Sparkles, activeIcon: Sparkles, route: '/become' }]),
    ...(currentUser ? [{
      id: 'inbox',
      label: 'Inbox',
      icon: InboxIcon,
      activeIcon: InboxIconSolid,
      route: '/messages',
      badge: unreadInboxCount
    }] : []),
    { id: 'profile', label: 'Profile', icon: UserIcon, activeIcon: UserIconSolid, route: '/profile', isProfile: true }
  ];

  return (
    <motion.div
      ref={navRef}
      initial={false}
      animate={{
        y: hideBottomNav || isFooterVisible || !isNavVisible ? 120 : 0,
        opacity: hideBottomNav || isFooterVisible || !isNavVisible ? 0 : 1,
      }}
      transition={{
        duration: 0.85,
        ease: [0.22, 1, 0.36, 1]
      }}
      className={`app-safe-bottom bg-white dark:bg-gray-950 fixed bottom-0 left-0 right-0 z-[100] border-t border-slate-200/70 dark:border-white/10 ${
        hideBottomNav || isFooterVisible || !isNavVisible ? 'pointer-events-none' : ''
      }`}
    >
      {/* Profile Dropup Menu */}
      <AnimatePresence>
        {showProfileDropup && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowProfileDropup(false)}
              className="fixed inset-0 z-[100] bg-slate-950/40 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              transition={{ type: 'spring', damping: 28, stiffness: 350 }}
              className="absolute bottom-full left-0 right-0 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-2xl rounded-t-[2.2rem] rounded-b-none shadow-[0_-20px_45px_rgba(0,0,0,0.15)] border-t border-slate-200/80 dark:border-gray-800 p-5 z-[101] max-h-[82vh] overflow-y-auto scrollbar-hide"
            >
            {currentUser ? (
              <div className="flex flex-col gap-3">
                {/* User Header */}
                <div 
                  className="p-4 bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 rounded-[1.8rem] flex items-center cursor-pointer shadow-lg active:scale-[0.98] transition-all"
                  onClick={() => {
                    navigate('/profile');
                    setShowProfileDropup(false);
                  }}
                >
                  <div className="relative flex-shrink-0">
                    <img 
                      src={currentUser.avatar} 
                      className="w-11 h-11 rounded-full object-cover border-2 border-[#FF5A5F] p-0.5"
                      alt="Profile"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";
                      }}
                    />
                    <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full" />
                  </div>
                  <div className="flex-1 min-w-0 ml-3">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-black text-white truncate">{currentUser.username}</p>
                      <CheckBadgeIcon className="w-4 h-4 text-blue-500 flex-shrink-0" />
                    </div>
                    <span className="text-[8px] text-[#FF5A5F] font-bold uppercase tracking-[0.2em]">ELITE USER</span>
                  </div>
                  <ChevronRightIcon className="w-4 h-4 text-gray-500" />
                </div>

                {/* Grid of master commands (compact version) */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Bookings', route: '/dashboard', icon: <CalendarIcon className="w-5 h-5" />, color: 'bg-emerald-500' },
                    { label: 'Calendar', route: '/calendar', icon: <CalendarIcon className="w-5 h-5" />, color: 'bg-gradient-to-tr from-purple-600 to-violet-500' },
                    { label: 'Listings', route: `/${currentUser._id}/listings`, icon: <QueueListIcon className="w-5 h-5" />, color: 'bg-blue-500' },
                    { label: 'Activity', route: '/my-loopout', icon: <CalendarIcon className="w-5 h-5" />, color: 'bg-gradient-to-tr from-rose-500 to-purple-500' },
                    { label: 'Settings', route: '/settings', icon: <Cog6ToothIcon className="w-5 h-5" />, color: 'bg-gray-600' },
                    ...(isLoopOutAdmin ? [{ label: 'Admin Review', route: '/admin/verification', icon: <ClipboardDocumentCheckIcon className="w-5 h-5" />, color: 'bg-gradient-to-tr from-rose-600 to-red-500' }] : [])
                  ].map((cmd) => (
                    <button
                      key={cmd.label}
                      onClick={() => {
                        navigate(cmd.route);
                        setShowProfileDropup(false);
                      }}
                      className="flex flex-col items-center justify-center gap-1 p-2 bg-gray-50 dark:bg-gray-800/60 active:scale-95 rounded-2xl border border-slate-100 dark:border-gray-800 transition-all min-h-[68px]"
                    >
                      <div className={`p-1.5 ${cmd.color} text-white rounded-lg shadow-sm`}>
                        {cmd.icon}
                      </div>
                      <span className="text-[8px] font-black text-gray-800 dark:text-gray-300 uppercase tracking-widest text-center leading-none">
                        {cmd.label}
                      </span>
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    navigate(hostingMenuPath);
                    setShowProfileDropup(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-rose-100 bg-rose-50/80 p-3 text-left transition active:scale-[0.98] dark:border-rose-900/40 dark:bg-rose-950/20"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-sm">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-black text-slate-900 dark:text-white">{hostingMenuLabel}</span>
                    <span className="mt-0.5 block text-[10px] text-slate-600 dark:text-gray-400">{hostingMenuDescription}</span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 text-rose-500" />
                </button>

                {/* Sign Out Button */}
                <div className="border-t border-slate-100 dark:border-gray-800 pt-3 mt-1">
                  <button
                    onClick={handleSignOut}
                    className="flex items-center justify-center gap-2 w-full py-3 text-xs font-black uppercase text-slate-600 dark:text-gray-400 active:scale-95 bg-slate-50 dark:bg-gray-800/60 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-600 rounded-2xl border border-slate-100 dark:border-gray-800 transition-all tracking-[0.2em]"
                  >
                    <ArrowRightOnRectangleIcon className="w-4 h-4" />
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-2 space-y-3">
                <p className="text-center font-black text-sm text-slate-800 dark:text-gray-200 uppercase tracking-wider mb-2">Welcome to loopOut</p>
                <button
                  onClick={() => {
                    navigate('/sign-in');
                    setShowProfileDropup(false);
                  }}
                  className="w-full py-3.5 bg-slate-950 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-md active:scale-95 transition-all"
                >
                  Sign In
                </button>
                <button
                  onClick={() => {
                    navigate('/sign-up');
                    setShowProfileDropup(false);
                  }}
                  className="w-full py-3.5 border-2 border-slate-200 dark:border-gray-700 text-slate-900 dark:text-white rounded-2xl font-black uppercase tracking-widest text-xs active:scale-95 transition-all"
                >
                  Create Account
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>

      {/* App-like Bottom Navigation Bar */}
      <div className="glass-bottom-nav px-2 pt-1 pb-1 flex items-center justify-between gap-1">
        {navItems.map((item) => {
          const isProfileRoute = item.isProfile && location.pathname.startsWith('/profile');
          const isActive = item.isProfile
            ? showProfileDropup || isProfileRoute
            : location.pathname === item.route || (item.route !== '/' && location.pathname.startsWith(`${item.route}/`));
          const Icon = isActive ? item.activeIcon : item.icon;
          
          const handleClick = () => {
            if (item.isProfile) {
              setShowProfileDropup(!showProfileDropup);
            } else if (item.id === 'home') {
              setShowProfileDropup(false);
              window.location.assign('/');
            } else {
              setShowProfileDropup(false);
              navigate(item.route);
            }
          };

          return (
            <motion.button
              key={item.id}
              whileTap={{ scale: 0.8 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
              onClick={handleClick}
              aria-label={item.label || item.id}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-0 touch-target transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${isActive ? 'bg-rose-50/90 dark:bg-rose-500/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}
            >
              <div className={`relative flex ${item.id === 'create' ? 'h-8 w-8' : 'h-7 w-7'} items-center justify-center rounded-full transition-all duration-200`}>
                {item.isProfile && currentUser ? (
                  <img
                    src={currentUser.avatar}
                    alt="profile"
                    className={`h-6 w-6 rounded-full object-cover border-2 ${isActive ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600'} shadow-sm`}
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";
                    }}
                  />
                ) : item.id === 'create' ? (
                  <>
                    <BrandIcon className="h-8 w-8" showHandle={false} showPin={false} showPlus />
                  </>
                ) : (
                  <Icon className={`h-5 w-5 stroke-[1.8] ${item.id === 'create' ? 'text-white' : isActive ? 'text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-400'}`} />
                )}
                {Boolean(item.badge && item.badge > 0) && (
                  <span className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-white bg-rose-600 px-1 text-[9px] font-black text-white shadow-sm dark:border-gray-950">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className={`max-w-full truncate text-[9px] font-medium leading-none tracking-normal ${isActive ? 'text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-400'}`}>
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
};

export default BottomNav;
