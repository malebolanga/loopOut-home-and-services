import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import ImageWithFallback from '../components/ImageWithFallback';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import {
  CalendarIcon,
  MapPinIcon,
  GlobeAltIcon,
  UserGroupIcon,
  ChatBubbleLeftRightIcon,
  ShieldCheckIcon,
  EnvelopeIcon,
  PhoneIcon,
  CheckBadgeIcon,
  CheckIcon,
  BriefcaseIcon,
  HeartIcon,
  HandThumbUpIcon,
  HandThumbDownIcon,
  ChevronRightIcon,
  UserCircleIcon,
  FireIcon,
} from '@heroicons/react/24/outline';
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid';
import { FaWhatsapp } from 'react-icons/fa';

const OFFERING_LABELS = {
  property: 'Property host',
  services: 'Service provider',
  food: 'Food & kitchen',
  goods: 'Shop & goods',
  shuttle: 'Shuttle & moving',
  viewer: 'LoopOut member',
};

const PORTFOLIO_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'listing', label: 'Listings' },
  { id: 'service', label: 'Services' },
  { id: 'helper', label: 'Helpers' },
  { id: 'event', label: 'Events' },
  { id: 'sell', label: 'Goods' },
];

const getItemPath = (item) => {
  const itemId = item?._id || item?.listingId || item?.serviceId;
  if (!itemId) return '/';

  if (item.category === 'service') {
    if (item.type === 'carwash') return `/carwash/${itemId}`;
    if (item.type === 'storage') return `/storage/${itemId}`;
    return `/service/${itemId}`;
  }

  if (item.category === 'helper') {
    if (['beauty', 'photography', 'barber', 'tattoo', 'chef'].includes(item.type)) {
      return `/${item.type}/${itemId}`;
    }
    if (item.type === 'tutor') return `/privatetutor/${itemId}`;
    return `/helper/${itemId}`;
  }

  if (item.category === 'sell') return `/sell-item/${itemId}`;
  if (item.category === 'event') return `/event/${itemId}`;
  return `/listing/${itemId}`;
};

const formatItemPrice = (item) => {
  const rawPrice = item?.regularPrice ?? item?.price;
  if (rawPrice === 0 || rawPrice === '0') return 'Free';
  const numericPrice = Number(rawPrice);
  if (rawPrice !== null && rawPrice !== undefined && rawPrice !== '' && Number.isFinite(numericPrice) && numericPrice > 0) {
    return `R ${numericPrice.toLocaleString()}`;
  }
  if (typeof item?.price === 'string' && item.price.trim()) {
    return item.price.trim();
  }
  return 'Price on request';
};

const formatItemRating = (item) => {
  const numericRating = Number(item?.rating);
  if (Number.isFinite(numericRating) && numericRating > 0) {
    return numericRating.toFixed(1);
  }
  return null;
};

const formatWhatsAppHref = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('0')) {
    return `https://wa.me/27${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}`;
};

const getSafeExternalHref = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith('@') && !/\s/.test(trimmed) && trimmed.includes('.')) {
    return `https://${trimmed}`;
  }
  return null;
};

const getCategoryBadgeClass = (category, transparent = false) => {
  if (category === 'listing') return transparent ? 'bg-blue-600/85' : 'bg-blue-600';
  if (category === 'service') return transparent ? 'bg-emerald-600/85' : 'bg-emerald-600';
  if (category === 'helper') return transparent ? 'bg-rose-600/85' : 'bg-rose-600';
  if (category === 'sell') return transparent ? 'bg-amber-600/85' : 'bg-amber-600';
  return transparent ? 'bg-purple-600/85' : 'bg-purple-600';
};

const getCategoryLabel = (category) => {
  if (category === 'sell') return 'Goods';
  return category;
};

const UserProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentUser } = useSelector((state) => state.user);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'about' ? 'about' : 'overview');
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [messageBusy, setMessageBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [portfolioFilter, setPortfolioFilter] = useState('all');
  const [showFollowList, setShowFollowList] = useState(null);
  const [followListData, setFollowListData] = useState([]);
  const [followListLoading, setFollowListLoading] = useState(false);

  const requestedTab = searchParams.get('tab');

  useEffect(() => {
    setActiveTab(requestedTab === 'about' ? 'about' : 'overview');
    setPortfolioFilter('all');
    setShowFollowList(null);
    setActionError('');
    setCopiedLink(false);
  }, [id, requestedTab]);

  useEffect(() => {
    const fetchUserData = async () => {
      setLoading(true);
      try {
        const res = await authenticatedFetch(`/api/user/public/${id}`);
        const data = await res.json();

        if (!res.ok) throw new Error(data.message || 'Failed to fetch user');

        setUserData(data);
        setError(null);
      } catch (err) {
        console.error('Fetch error:', err);
        setError(err.message);
        setUserData(null);
      } finally {
        setLoading(false);
      }
    };

    if (id) fetchUserData();
  }, [id]);

  useEffect(() => {
    if (userData && currentUser?._id) {
      setIsFollowing(Boolean(userData.followers?.includes(currentUser._id)));
    } else {
      setIsFollowing(false);
    }
  }, [userData, currentUser?._id]);

  const handleFollow = async () => {
    if (!currentUser) {
      navigate('/sign-in');
      return;
    }
    if (followBusy) return;

    setFollowBusy(true);
    setActionError('');
    try {
      const endpoint = isFollowing ? `/api/user/unfollow/${id}` : `/api/user/follow/${id}`;
      const res = await authenticatedFetch(endpoint, {
        method: 'PUT',
      });
      const data = await res.json();
      if (res.ok) {
        setIsFollowing(!isFollowing);
        setUserData((prev) => {
          if (!prev) return prev;
          const nextCount = isFollowing
            ? Math.max(0, (prev.followersCount || 0) - 1)
            : (prev.followersCount || 0) + 1;
          return {
            ...prev,
            followersCount: nextCount,
            followers: isFollowing
              ? (prev.followers || []).filter((fid) => fid !== currentUser._id)
              : [...(prev.followers || []), currentUser._id],
          };
        });
      } else {
        setActionError(data.message || 'Failed to update follow status.');
      }
    } catch (err) {
      console.error('Follow error:', err);
      setActionError('Could not update follow status right now.');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleMessage = async () => {
    if (!currentUser) {
      navigate('/sign-in');
      return;
    }
    if (messageBusy) return;

    setMessageBusy(true);
    setActionError('');
    try {
      const res = await authenticatedFetch('/api/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiverId: id,
          content: `Hi ${userData?.username || 'there'}!`,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        navigate(`/messages/${data.conversationId || data._id}`);
      } else {
        setActionError(data.message || 'Failed to start conversation.');
      }
    } catch (err) {
      console.error('Message error:', err);
      setActionError('Could not start conversation right now.');
    } finally {
      setMessageBusy(false);
    }
  };

  const openFollowList = useCallback(async (type) => {
    setShowFollowList(type);
    setFollowListLoading(true);
    try {
      const res = await authenticatedFetch(`/api/user/${type}/${id}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setFollowListData(data);
      } else {
        setFollowListData([]);
      }
    } catch (err) {
      console.error(`Error fetching ${type}:`, err);
      setFollowListData([]);
    } finally {
      setFollowListLoading(false);
    }
  }, [id]);

  const handleCopyProfileLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch {
      setActionError('Could not copy profile link.');
    }
  };

  const isOwnProfile = currentUser?._id === id;
  const isPrivateProfile = userData?.profileVisibility === false && !isOwnProfile;
  const likeCount = Number(userData?.likeCount || 0);
  const dislikeCount = Number(userData?.dislikeCount || 0);
  const feedbackCount = likeCount + dislikeCount;
  const recommendationRate = feedbackCount > 0 ? Math.round((likeCount / feedbackCount) * 100) : null;
  const joinedDate = userData?.createdAt && !Number.isNaN(new Date(userData.createdAt).getTime())
    ? new Date(userData.createdAt).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' })
    : null;
  const isIdentityVerified = userData?.kycStatus === 'verified';
  const verificationLabel = isIdentityVerified
    ? 'Identity verified'
    : userData?.isVerified
      ? 'Email verified'
      : null;
  const offeringLabel = userData?.offeringType ? OFFERING_LABELS[userData.offeringType] : null;
  const connectionsVisible = userData?.connectionsVisible !== false;
  const whatsappHref = formatWhatsAppHref(userData?.phone);
  const hasDirectContact = Boolean(userData?.phone || userData?.email);

  const allPortfolioItems = useMemo(() => {
    if (!userData) return [];
    return [
      ...(userData.listings || []).map((item) => ({ ...item, category: 'listing' })),
      ...(userData.services || []).map((item) => ({ ...item, category: 'service' })),
      ...(userData.helpers || []).map((item) => ({ ...item, category: 'helper' })),
      ...(userData.events || []).map((item) => ({ ...item, category: 'event' })),
      ...(userData.sells || []).map((item) => ({ ...item, category: 'sell' })),
    ].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [userData]);

  const portfolioCount = allPortfolioItems.length;
  const recentItems = allPortfolioItems.slice(0, 4);
  const topCoverImages = useMemo(() => {
    if (userData?.coverPhoto) return [userData.coverPhoto];
    const seen = new Set();
    const collected = [];
    for (const item of allPortfolioItems) {
      const candidate = item?.imageUrls?.[0] || item?.images?.[0];
      if (candidate && !seen.has(candidate)) {
        seen.add(candidate);
        collected.push(candidate);
      }
      if (collected.length >= 3) break;
    }
    return collected;
  }, [userData?.coverPhoto, allPortfolioItems]);
  const filteredPortfolio = useMemo(
    () => allPortfolioItems.filter((item) => portfolioFilter === 'all' || item.category === portfolioFilter),
    [allPortfolioItems, portfolioFilter]
  );

  const statCards = useMemo(() => {
    const cards = [];
    if (connectionsVisible) {
      cards.push(
        {
          label: 'Followers',
          value: userData?.followersCount || 0,
          icon: <UserGroupIcon className="w-4 h-4" />,
          onClick: () => openFollowList('followers'),
        },
        {
          label: 'Following',
          value: userData?.followingCount || 0,
          icon: <UserGroupIcon className="w-4 h-4" />,
          onClick: () => openFollowList('following'),
        }
      );
    }
    cards.push(
      {
        label: 'Public listings',
        value: portfolioCount,
        icon: <BriefcaseIcon className="w-4 h-4" />,
        onClick: portfolioCount > 0 ? () => setActiveTab('portfolio') : undefined,
      },
      {
        label: 'Recommendations',
        value: feedbackCount > 0 ? likeCount : 'None yet',
        icon: <HeartIcon className="w-4 h-4" />,
        onClick: () => setActiveTab('appreciation'),
      }
    );
    return cards;
  }, [connectionsVisible, userData?.followersCount, userData?.followingCount, portfolioCount, feedbackCount, likeCount, openFollowList]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-rose-500"></div>
      </div>
    );
  }

  if (error || !userData) {
    const isNotFound = !error || /not found/i.test(error);
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 dark:bg-gray-950">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <UserCircleIcon className="mx-auto mb-4 h-12 w-12 text-slate-400" />
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
            {isNotFound ? 'Profile unavailable' : 'Could not load profile'}
          </h2>
          <p className="text-gray-600 dark:text-gray-300 text-sm mb-6">
            {isNotFound
              ? "This LoopOut profile doesn't exist or is no longer available."
              : error}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="rounded-full border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              Go back
            </button>
            <Link
              to="/"
              className="bg-gradient-to-br from-rose-500 to-pink-600 text-white px-6 py-2.5 rounded-full text-sm font-semibold hover:shadow-lg transition-shadow"
            >
              Go Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-gray-950 app-safe-content-bottom pb-36 md:pb-12">
      {/* Full-width top cover background using member cover photo, member's own listing images, or neutral gradient */}
      <div className="relative w-full h-36 sm:h-44 md:h-52 overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-rose-900">
        {topCoverImages.length === 1 ? (
          <img
            src={topCoverImages[0]}
            alt="Profile cover"
            className="w-full h-full object-cover"
          />
        ) : topCoverImages.length > 1 ? (
          <div className={`grid w-full h-full ${topCoverImages.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {topCoverImages.map((imgUrl, idx) => (
              <img
                key={idx}
                src={imgUrl}
                alt={`Listing cover ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            ))}
          </div>
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_25%,rgba(244,63,94,.35),transparent_32%),radial-gradient(circle_at_80%_20%,rgba(59,130,246,.3),transparent_28%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/25 to-black/15" />
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="absolute left-4 z-10 inline-flex items-center gap-1.5 bg-white/90 text-slate-900 backdrop-blur-sm px-3.5 py-2 rounded-full text-sm font-semibold shadow-sm hover:bg-white dark:bg-gray-900/90 dark:text-white dark:hover:bg-gray-900 transition-colors"
          style={{ top: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          <span>Back</span>
        </button>
      </div>

      {/* Main Content (100% width) */}
      <div className="w-full relative -mt-8">
        {/* Profile Header */}
        <div className="w-full bg-white dark:bg-gray-900 rounded-t-3xl px-4 sm:px-6 lg:px-10 py-6 md:py-8 border-t border-b border-slate-200 dark:border-gray-800 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center space-y-6 lg:space-y-0 lg:space-x-10">

            {/* Left: Avatar & Interaction */}
            <div className="flex flex-col items-center flex-shrink-0">
              <div className="relative mb-4 -mt-14 md:-mt-16">
                <div className="relative p-1.5 bg-white dark:bg-gray-900 rounded-3xl shadow-md">
                  <ImageWithFallback
                    src={userData.avatar}
                    alt={userData.username || 'Member avatar'}
                    type="avatar"
                    className="w-24 h-24 md:w-32 md:h-32 rounded-2xl ring-2 ring-gray-50 dark:ring-gray-800 bg-gray-50 dark:bg-gray-800"
                  />
                  {isIdentityVerified && (
                    <div
                      title="Identity verified"
                      className="absolute -bottom-2 -right-2 bg-blue-600 text-white p-2 rounded-xl shadow-lg border-4 border-white dark:border-gray-900"
                    >
                      <CheckBadgeIcon className="w-5 h-5 md:w-6 md:h-6" />
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex w-full space-x-3 mt-2">
                {!isOwnProfile ? (
                  <>
                    <button
                      type="button"
                      onClick={handleFollow}
                      disabled={followBusy}
                      className={`flex-1 px-8 py-3.5 rounded-2xl font-bold transition-all duration-300 active:scale-95 shadow-lg flex items-center justify-center gap-2 disabled:opacity-60 ${
                        isFollowing
                          ? 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-white hover:bg-gray-200 dark:hover:bg-gray-700'
                          : 'bg-gradient-to-br from-rose-500 to-pink-600 text-white hover:shadow-rose-200 hover:shadow-2xl'
                      }`}
                    >
                      {followBusy ? 'Updating...' : isFollowing ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      onClick={handleMessage}
                      disabled={messageBusy}
                      className="px-6 py-3.5 border-2 border-gray-100 dark:border-gray-800 rounded-2xl font-bold text-gray-700 dark:text-white hover:border-rose-500 hover:text-rose-600 transition-all duration-300 flex items-center gap-2 bg-gray-50 dark:bg-gray-800 hover:bg-white dark:hover:bg-gray-900 disabled:opacity-60"
                    >
                      <ChatBubbleLeftRightIcon className="w-5 h-5" />
                      {messageBusy ? 'Opening...' : 'Message'}
                    </button>
                  </>
                ) : (
                  <div className="flex w-full space-x-3">
                    <Link
                      to="/profile"
                      className="flex-1 px-4 py-3.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-white rounded-2xl font-bold hover:bg-gray-200 dark:hover:bg-gray-700 transition-all text-center flex items-center justify-center gap-2"
                    >
                      Edit Profile
                    </Link>
                    <Link
                      to="/pro"
                      className="flex-1 px-4 py-3.5 bg-gradient-to-r from-rose-500 to-orange-500 text-white rounded-2xl font-bold hover:shadow-xl transition-all text-center flex items-center justify-center gap-2 shadow-rose-500/30"
                    >
                      <FireIcon className="w-5 h-5" />
                      Pro Mode
                    </Link>
                  </div>
                )}
              </div>
              {actionError && (
                <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400 text-center">
                  {actionError}
                </p>
              )}
            </div>

            {/* Right: Info & Stats */}
            <div className="flex-1">
              <div className="flex flex-col md:flex-row md:items-start justify-between mb-8">
                <div>
                  <div className="flex flex-wrap items-center gap-3 mb-3">
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-black text-gray-900 dark:text-white tracking-tight">
                      {userData.username || 'LoopOut member'}
                    </h1>
                    {verificationLabel && (
                      <span
                        className={`text-[10px] md:text-xs font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg flex items-center border ${
                          isIdentityVerified
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700'
                        }`}
                      >
                        <ShieldCheckIcon className="w-3.5 h-3.5 mr-1.5" />
                        {verificationLabel}
                      </span>
                    )}
                    {offeringLabel && (
                      <span className="bg-rose-50 text-rose-700 border border-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900 text-[10px] md:text-xs font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg">
                        {offeringLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 md:gap-8 text-gray-600 dark:text-gray-200 font-medium">
                    <div className="flex items-center cursor-default">
                      <div className="w-10 h-10 bg-rose-50 dark:bg-rose-950/40 rounded-xl flex items-center justify-center mr-3">
                        <StarIconSolid className="w-5 h-5 text-amber-400" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-gray-900 dark:text-white font-bold leading-tight">
                          {recommendationRate === null ? 'No feedback yet' : `${recommendationRate}% recommend`}
                        </span>
                        <span className="text-[10px] opacity-60 uppercase">
                          {recommendationRate === null
                            ? 'Community feedback'
                            : `${feedbackCount} ${feedbackCount === 1 ? 'recommendation' : 'recommendations'}`}
                        </span>
                      </div>
                    </div>

                    {userData.location && (
                      <div className="flex items-center cursor-default">
                        <div className="w-10 h-10 bg-blue-50 dark:bg-blue-950/40 rounded-xl flex items-center justify-center mr-3">
                          <MapPinIcon className="w-5 h-5 text-blue-500" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-gray-900 dark:text-white font-bold leading-tight truncate max-w-[180px]">
                            {userData.location}
                          </span>
                          <span className="text-[10px] opacity-60 uppercase">Location</span>
                        </div>
                      </div>
                    )}

                    {joinedDate && (
                      <div className="flex items-center cursor-default">
                        <div className="w-10 h-10 bg-purple-50 dark:bg-purple-950/40 rounded-xl flex items-center justify-center mr-3">
                          <CalendarIcon className="w-5 h-5 text-purple-500" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-gray-900 dark:text-white font-bold leading-tight">
                            {joinedDate}
                          </span>
                          <span className="text-[10px] opacity-60 uppercase">Member since</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Share Strip */}
                <div className="flex items-center gap-2.5 mt-6 md:mt-0">
                  <button
                    type="button"
                    onClick={handleCopyProfileLink}
                    className="h-11 px-4 flex items-center justify-center gap-2 bg-gray-50 dark:bg-gray-800 hover:bg-white dark:hover:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl text-xs font-semibold text-gray-700 dark:text-gray-200 transition-all duration-200"
                    title="Copy profile link"
                  >
                    {copiedLink ? (
                      <>
                        <CheckIcon className="w-4 h-4 text-emerald-600" />
                        <span>Link copied</span>
                      </>
                    ) : (
                      <>
                        <GlobeAltIcon className="w-4 h-4 text-gray-500 dark:text-gray-300" />
                        <span>Share</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Bio & Optional Contact */}
              <div className={`grid grid-cols-1 gap-6 mb-8 ${hasDirectContact ? 'md:grid-cols-3' : ''}`}>
                <div className={hasDirectContact ? 'md:col-span-2' : ''}>
                  <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-gray-400 mb-2">About</h3>
                  <p className="text-gray-600 dark:text-gray-200 leading-relaxed font-medium">
                    {isPrivateProfile
                      ? 'This member keeps their profile details private.'
                      : userData.bio || 'This member has not added a bio yet.'}
                  </p>
                </div>

                {hasDirectContact && (
                  <div className="flex flex-col gap-3">
                    <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-gray-400 mb-1">Contact</h3>
                    {whatsappHref && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-100 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition-colors"
                      >
                        <div className="w-8 h-8 bg-white dark:bg-gray-900 rounded-xl flex items-center justify-center shadow-sm">
                          <FaWhatsapp className="text-emerald-500 text-lg" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-tighter">WhatsApp</span>
                          <span className="text-sm font-bold text-emerald-900 dark:text-emerald-200 truncate">{userData.phone}</span>
                        </div>
                      </a>
                    )}
                    {userData.phone && (
                      <a
                        href={`tel:${userData.phone}`}
                        className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 hover:bg-white dark:hover:bg-gray-900 transition-all"
                      >
                        <div className="w-8 h-8 bg-white dark:bg-gray-900 rounded-xl flex items-center justify-center shadow-sm">
                          <PhoneIcon className="w-4 h-4 text-gray-500" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-tighter">Call</span>
                          <span className="text-sm font-bold text-gray-800 dark:text-white truncate">{userData.phone}</span>
                        </div>
                      </a>
                    )}
                    {userData.email && (
                      <a
                        href={`mailto:${userData.email}`}
                        className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 hover:bg-white dark:hover:bg-gray-900 hover:border-rose-200 transition-all"
                      >
                        <div className="w-8 h-8 bg-white dark:bg-gray-900 rounded-xl flex items-center justify-center shadow-sm">
                          <EnvelopeIcon className="w-5 h-5 text-gray-400" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-tighter">Email</span>
                          <span className="text-sm font-bold text-gray-800 dark:text-white truncate">{userData.email}</span>
                        </div>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Real Activity Stats */}
              <div className={`grid gap-4 ${statCards.length <= 2 ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'}`}>
                {statCards.map((stat, idx) => (
                  <div
                    key={idx}
                    onClick={stat.onClick}
                    className={`relative bg-gray-50 dark:bg-gray-800 hover:bg-white dark:hover:bg-gray-900 p-4 rounded-2xl border border-gray-100 dark:border-gray-800 flex flex-col items-center justify-center transition-all duration-300 overflow-hidden ${
                      stat.onClick ? 'cursor-pointer hover:shadow-md' : 'cursor-default'
                    }`}
                  >
                    <div className="absolute -right-2 -bottom-2 opacity-[0.04] scale-[3]">
                      {stat.icon}
                    </div>
                    <div className="text-xl md:text-2xl font-black text-gray-900 dark:text-white mb-0.5 text-center">
                      {stat.value}
                    </div>
                    <div className="text-[9px] font-black uppercase tracking-[0.1em] text-gray-400 text-center">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="mt-10 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200 dark:border-gray-800 p-1 mb-8 overflow-hidden">
            <nav className="grid grid-cols-2 sm:grid-cols-4 gap-1">
              {[
                { id: 'overview', label: 'Overview', icon: GlobeAltIcon },
                { id: 'portfolio', label: `Listings (${portfolioCount})`, icon: BriefcaseIcon },
                { id: 'appreciation', label: 'Feedback', icon: HeartIcon },
                { id: 'about', label: 'About', icon: UserCircleIcon },
              ].map(({ id: tabId, label, icon: Icon }) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`py-3.5 px-4 font-bold text-sm tracking-tight transition-all duration-200 rounded-xl flex items-center justify-center gap-2 ${
                    activeTab === tabId
                      ? 'bg-rose-500 text-white shadow-md'
                      : 'bg-transparent text-gray-600 dark:text-gray-200 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-gray-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="pb-12">
            {activeTab === 'overview' && (
              <div className="space-y-12">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                  <div className="lg:col-span-2 space-y-6">
                    <div className="flex items-center justify-between">
                      <h2 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
                        <div className="w-2 h-8 bg-rose-500 rounded-full"></div>
                        Recent listings & services
                      </h2>
                      {portfolioCount > 4 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('portfolio')}
                          className="text-sm font-semibold text-rose-600 hover:text-rose-700"
                        >
                          View all ({portfolioCount})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      {recentItems.map((item) => {
                        const ratingText = formatItemRating(item);
                        return (
                          <div
                            key={`${item.category}-${item._id}`}
                            onClick={() => navigate(getItemPath(item))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                navigate(getItemPath(item));
                              }
                            }}
                            role="link"
                            tabIndex={0}
                            className="bg-white dark:bg-gray-900 rounded-3xl overflow-hidden border border-slate-200 dark:border-gray-800 hover:shadow-lg transition-all duration-300 cursor-pointer"
                          >
                            <div className="relative h-48 overflow-hidden">
                              <ImageWithFallback
                                src={item.imageUrls?.[0] || item.images?.[0]}
                                alt={item.name || item.title}
                                type={item.category === 'listing' ? 'property' : item.category}
                                className="w-full h-full"
                                imageClassName="transition-transform duration-700 hover:scale-105"
                              />
                              <div className="absolute top-3 left-3">
                                <span
                                  className={`px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest text-white shadow-md ${getCategoryBadgeClass(
                                    item.category
                                  )}`}
                                >
                                  {getCategoryLabel(item.category)}
                                </span>
                              </div>
                            </div>
                            <div className="p-5">
                              <h3 className="font-bold text-gray-900 dark:text-white mb-1 line-clamp-1">
                                {item.name || item.title || 'Untitled listing'}
                              </h3>
                              <p className="text-gray-500 dark:text-gray-400 text-xs mb-4 flex items-center gap-1 truncate">
                                <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{item.address || item.location || 'Location not specified'}</span>
                              </p>
                              <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-gray-800">
                                <span className="text-rose-600 dark:text-rose-400 font-extrabold text-sm">
                                  {formatItemPrice(item)}
                                </span>
                                {ratingText ? (
                                  <div className="flex items-center text-amber-500 text-xs font-bold">
                                    <StarIconSolid className="w-3.5 h-3.5 mr-1 text-amber-400" />
                                    {ratingText}
                                  </div>
                                ) : (
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-gray-800 dark:text-gray-300">
                                    No rating yet
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {recentItems.length === 0 && (
                        <div className="sm:col-span-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-gray-700 dark:bg-gray-800/60">
                          <BriefcaseIcon className="mx-auto mb-3 h-8 w-8 text-slate-400" />
                          <p className="font-semibold text-slate-700 dark:text-gray-200">No public listings or services yet</p>
                          <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
                            Published homes, services, helpers, events, or items for sale will appear here.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sidebar details in Overview */}
                  <div className="space-y-6">
                    <div className="rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-gray-800 dark:bg-gray-900 dark:text-white">
                      <h3 className="text-lg font-semibold mb-5 flex items-center gap-2">
                        <ShieldCheckIcon className="w-5 h-5 text-emerald-600" />
                        Profile details
                      </h3>
                      <div className="space-y-3">
                        <div className="flex justify-between items-center rounded-xl bg-slate-50 p-3 dark:bg-gray-800">
                          <span className="text-sm text-slate-600 dark:text-gray-300">Verification</span>
                          <span
                            className={`text-sm font-semibold ${
                              isIdentityVerified
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : verificationLabel
                                  ? 'text-slate-700 dark:text-gray-200'
                                  : 'text-slate-500 dark:text-gray-400'
                            }`}
                          >
                            {verificationLabel || 'Not verified'}
                          </span>
                        </div>
                        <div className="flex justify-between items-center rounded-xl bg-slate-50 p-3 dark:bg-gray-800">
                          <span className="text-sm text-slate-600 dark:text-gray-300">Member since</span>
                          <span className="text-sm font-semibold">{joinedDate || 'Not available'}</span>
                        </div>
                        <div className="flex justify-between items-center rounded-xl bg-slate-50 p-3 dark:bg-gray-800">
                          <span className="text-sm text-slate-600 dark:text-gray-300">Public items</span>
                          <span className="text-sm font-semibold">{portfolioCount}</span>
                        </div>
                        <div className="flex justify-between items-center rounded-xl bg-slate-50 p-3 dark:bg-gray-800">
                          <span className="text-sm text-slate-600 dark:text-gray-300">Recommendations</span>
                          <span className="text-sm font-semibold">
                            {recommendationRate !== null
                              ? `${recommendationRate}% (${feedbackCount})`
                              : 'No feedback yet'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'portfolio' && (
              <div className="space-y-8 animate-fadeIn">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4 border-b border-gray-100 dark:border-gray-800">
                  <h2 className="text-3xl font-black text-gray-900 dark:text-white tracking-tight">Public Listings</h2>
                  <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 no-scrollbar">
                    {PORTFOLIO_FILTERS.map((cat) => {
                      const count =
                        cat.id === 'all'
                          ? allPortfolioItems.length
                          : allPortfolioItems.filter((item) => item.category === cat.id).length;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setPortfolioFilter(cat.id)}
                          className={`px-4 py-2 rounded-2xl text-[11px] font-bold uppercase tracking-wider whitespace-nowrap transition-all ${
                            portfolioFilter === cat.id
                              ? 'bg-rose-500 text-white shadow-md'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700'
                          }`}
                        >
                          {cat.label} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
                  {filteredPortfolio.map((item) => {
                    const ratingText = formatItemRating(item);
                    return (
                      <div
                        key={`${item.category}-${item._id}`}
                        className="bg-white dark:bg-gray-900 rounded-3xl overflow-hidden border border-slate-200 dark:border-gray-800 hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col"
                        onClick={() => navigate(getItemPath(item))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(getItemPath(item));
                          }
                        }}
                        role="link"
                        tabIndex={0}
                      >
                        <div className="relative h-56 overflow-hidden">
                          <ImageWithFallback
                            src={item.imageUrls?.[0] || item.images?.[0]}
                            alt={item.name || item.title}
                            type={item.category === 'listing' ? 'property' : item.category}
                            className="w-full h-full"
                            imageClassName="transition-transform duration-700 hover:scale-105"
                          />
                          <div className="absolute top-3 left-3 flex gap-2">
                            <span
                              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-white shadow-lg backdrop-blur-md ${getCategoryBadgeClass(
                                item.category,
                                true
                              )}`}
                            >
                              {getCategoryLabel(item.category)}
                            </span>
                          </div>
                        </div>
                        <div className="p-5 flex-1 flex flex-col">
                          <div className="mb-4">
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <h3 className="font-extrabold text-gray-900 dark:text-white text-base leading-snug line-clamp-2">
                                {item.name || item.title || 'Untitled listing'}
                              </h3>
                              {ratingText ? (
                                <span className="inline-flex shrink-0 items-center text-xs font-bold text-amber-500">
                                  <StarIconSolid className="w-3.5 h-3.5 mr-0.5 text-amber-400" />
                                  {ratingText}
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-gray-800 dark:text-gray-300">
                                  New
                                </span>
                              )}
                            </div>
                            <p className="text-gray-500 dark:text-gray-400 text-xs font-medium flex items-center gap-1 truncate">
                              <MapPinIcon className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                              <span className="truncate">{item.address || item.location || 'Location not specified'}</span>
                            </p>
                          </div>

                          <div className="mt-auto pt-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between">
                            <div className="flex flex-col">
                              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Price</span>
                              <span className="text-lg font-black text-gray-900 dark:text-white">
                                {formatItemPrice(item)}
                              </span>
                            </div>
                            <div className="w-9 h-9 bg-gray-50 dark:bg-gray-800 rounded-xl flex items-center justify-center">
                              <ChevronRightIcon className="w-5 h-5 text-gray-400" />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {filteredPortfolio.length === 0 && (
                    <div className="col-span-full py-16 px-6 text-center bg-gray-50 dark:bg-gray-800/60 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-700">
                      <BriefcaseIcon className="w-12 h-12 text-gray-300 dark:text-gray-500 mx-auto mb-3" />
                      <p className="text-gray-700 dark:text-gray-200 font-bold text-lg">
                        {portfolioFilter === 'all'
                          ? 'No public listings yet'
                          : `No ${PORTFOLIO_FILTERS.find((f) => f.id === portfolioFilter)?.label.toLowerCase() || 'items'} published yet`}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                        {portfolioFilter === 'all'
                          ? 'This member has not published any public listings, services, helpers, events, or goods yet.'
                          : 'Try selecting All to view other categories from this member.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'appreciation' && (
              <div className="w-full space-y-10">
                <div className="text-center space-y-3">
                  <h2 className="text-3xl md:text-4xl font-black text-gray-900 dark:text-white tracking-tight">
                    Community feedback
                  </h2>
                  <p className="text-gray-500 dark:text-gray-300 max-w-lg mx-auto text-sm md:text-base font-medium">
                    Recommendations shared by LoopOut members. This reflects member votes only and is not a booking completion score.
                  </p>
                </div>

                {feedbackCount === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-gray-900">
                    <HandThumbUpIcon className="mx-auto mb-3 h-10 w-10 text-slate-400" />
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">No community feedback yet</h3>
                    <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">
                      When LoopOut members leave recommendations or feedback for {userData.username || 'this member'}, the summary will appear here.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="bg-white dark:bg-gray-900 p-10 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm flex flex-col items-center">
                        <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/40 rounded-2xl flex items-center justify-center mb-5">
                          <HandThumbUpIcon className="w-8 h-8 text-rose-500" />
                        </div>
                        <div className="text-5xl font-black text-gray-900 dark:text-white mb-2">{likeCount}</div>
                        <div className="text-xs font-black uppercase tracking-widest text-gray-400">Total Recommendations</div>
                      </div>
                      <div className="bg-white dark:bg-gray-900 p-10 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm flex flex-col items-center">
                        <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-2xl flex items-center justify-center mb-5">
                          <HandThumbDownIcon className="w-8 h-8 text-gray-400" />
                        </div>
                        <div className="text-5xl font-black text-gray-500 dark:text-gray-300 mb-2">{dislikeCount}</div>
                        <div className="text-xs font-black uppercase tracking-widest text-gray-400">Critical Feedback</div>
                      </div>
                    </div>

                    <div className="bg-gray-900 dark:bg-gray-800 rounded-3xl p-8 md:p-10 text-white relative overflow-hidden">
                      <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
                        <div className="space-y-2 text-center md:text-left">
                          <h3 className="text-2xl font-black tracking-tight">Recommendation rate</h3>
                          <p className="text-gray-300 text-sm font-medium">
                            Based on {feedbackCount} community {feedbackCount === 1 ? 'vote' : 'votes'} recorded above.
                          </p>
                        </div>
                        <div className="text-5xl md:text-6xl font-black text-rose-400">
                          {recommendationRate}%
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'about' && (
              <div className="w-full rounded-3xl border border-gray-200 bg-white p-6 sm:p-9 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex flex-col gap-5 border-b border-gray-200 pb-7 sm:flex-row sm:items-start sm:justify-between dark:border-gray-800">
                  <div>
                    <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">
                      About {userData.username}
                    </h2>
                    <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                      Member since{' '}
                      {userData.createdAt && !Number.isNaN(new Date(userData.createdAt).getTime())
                        ? new Date(userData.createdAt).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })
                        : 'LoopOut'}
                    </p>
                  </div>
                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => navigate('/profile')}
                      className="inline-flex shrink-0 items-center justify-center rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-800 transition hover:border-gray-700 dark:border-gray-700 dark:text-white dark:hover:border-gray-400"
                    >
                      Edit profile
                    </button>
                  )}
                </div>

                {isPrivateProfile ? (
                  <div className="mt-7 rounded-2xl bg-gray-50 p-5 text-sm leading-6 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    This member has chosen to keep their profile details private.
                  </div>
                ) : (
                  <>
                    <section className="border-b border-gray-200 py-7 dark:border-gray-800">
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">About me</h3>
                      <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-gray-700 dark:text-gray-300">
                        {userData.bio || 'This member hasn’t added a bio yet.'}
                      </p>
                    </section>

                    <section className="space-y-5 py-7">
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Account & details</h3>
                      {[
                        { label: 'Lives in', value: userData.location, icon: <MapPinIcon className="h-5 w-5" /> },
                        { label: 'Work', value: userData.occupation, icon: <BriefcaseIcon className="h-5 w-5" /> },
                        { label: 'Interests', value: userData.interests, icon: <HeartIcon className="h-5 w-5" /> },
                      ]
                        .filter((item) => item.value)
                        .map((item) => (
                          <div key={item.label} className="flex items-start gap-4 text-gray-700 dark:text-gray-300">
                            <span className="mt-0.5 text-gray-500 dark:text-gray-400">{item.icon}</span>
                            <div>
                              <p className="text-sm font-semibold text-gray-900 dark:text-white">{item.label}</p>
                              <p className="mt-0.5 text-sm">{item.value}</p>
                            </div>
                          </div>
                        ))}
                      <div className="flex items-start gap-4 text-gray-700 dark:text-gray-300">
                        <ShieldCheckIcon className="mt-0.5 h-5 w-5 text-gray-500 dark:text-gray-400" />
                        <div>
                          <p className="text-sm font-semibold text-gray-900 dark:text-white">
                            {verificationLabel || 'Not verified'}
                          </p>
                          <p className="mt-0.5 text-sm">
                            {isIdentityVerified
                              ? 'Identity documents for this account have been verified by LoopOut.'
                              : verificationLabel
                                ? 'This account has a verified email address. Identity documents have not been verified.'
                                : 'No email or identity verification is recorded for this account yet.'}
                          </p>
                        </div>
                      </div>
                    </section>

                    {(userData.website || userData.socialMedia) && (
                      <section className="border-t border-gray-200 pt-6 dark:border-gray-800">
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Links</h3>
                        <div className="mt-4 flex flex-wrap gap-3">
                          {[
                            { label: 'Website', value: userData.website },
                            { label: 'Social profile', value: userData.socialMedia },
                          ]
                            .filter((item) => item.value)
                            .map(({ label, value }) => {
                              const safeHref = getSafeExternalHref(value);
                              if (!safeHref) {
                                return (
                                  <span
                                    key={label}
                                    className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-700 dark:text-gray-200"
                                  >
                                    {label}: {value}
                                  </span>
                                );
                              }
                              return (
                                <a
                                  key={label}
                                  href={safeHref}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-800 hover:border-gray-700 dark:border-gray-700 dark:text-white dark:hover:border-gray-400"
                                >
                                  {label}
                                </a>
                              );
                            })}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Follow List Modal */}
      {showFollowList && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-gray-100 dark:border-gray-800">
            <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-gray-50 dark:bg-gray-800/50">
              <h3 className="text-xl font-black text-gray-900 dark:text-white capitalize tracking-tight">
                {showFollowList}
              </h3>
              <button
                type="button"
                onClick={() => setShowFollowList(null)}
                aria-label="Close modal"
                className="p-2 hover:bg-white dark:hover:bg-gray-900 rounded-full transition-colors bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 shadow-sm"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-4 space-y-2 custom-scrollbar">
              {followListLoading ? (
                <div className="py-12 flex justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-rose-500"></div>
                </div>
              ) : followListData.length > 0 ? (
                followListData.map((user) => (
                  <Link
                    key={user._id}
                    to={`/user/${user._id}`}
                    onClick={() => setShowFollowList(null)}
                    className="flex items-center gap-4 p-3.5 hover:bg-rose-50 dark:hover:bg-gray-800 rounded-2xl transition-all border border-transparent hover:border-rose-100 dark:hover:border-gray-700"
                  >
                    <ImageWithFallback
                      src={user.avatar}
                      alt={user.username || 'Member'}
                      type="avatar"
                      className="w-12 h-12 rounded-2xl shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-gray-900 dark:text-white truncate">{user.username}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1 font-medium">
                        {user.bio || 'LoopOut Member'}
                      </p>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-gray-300 shrink-0" />
                  </Link>
                ))
              ) : (
                <div className="py-12 text-center">
                  <UserGroupIcon className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-500 dark:text-gray-400 font-bold">No users found</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserProfile;
