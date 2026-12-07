import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bath,
  BedDouble,
  Calendar,
  Clock,
  Home,
  MapPin,
  Music,
  Wrench,
  X,
} from 'lucide-react';
import ImageWithFallback from '../components/ImageWithFallback';

const formatDate = (dateString) => {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const ExpandableText = ({ text, maxLength = 95 }) => {
  const [expanded, setExpanded] = useState(false);

  if (!text) return null;

  if (text.length <= maxLength) {
    return (
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        {text}
      </p>
    );
  }

  return (
    <div className="mt-1">
      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        {expanded ? text : `${text.substring(0, maxLength).trimEnd()}…`}
      </p>
      <button
        type="button"
        className="mt-0.5 text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
        onClick={() => setExpanded((prev) => !prev)}
      >
        {expanded ? 'Show less' : 'Read more'}
      </button>
    </div>
  );
};

const CARD_THEMES = {
  event: {
    badge: 'bg-purple-50 text-purple-700 ring-purple-200/70 dark:bg-purple-950/50 dark:text-purple-300 dark:ring-purple-800/60',
    iconBg: 'bg-purple-600 text-white',
    price: 'text-purple-700 dark:text-purple-300',
    Icon: Music,
    label: 'Event',
    fallbackType: 'event',
  },
  service: {
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60',
    iconBg: 'bg-emerald-600 text-white',
    price: 'text-emerald-700 dark:text-emerald-300',
    Icon: Wrench,
    label: 'Service',
    fallbackType: 'service',
  },
  stay: {
    badge: 'bg-rose-50 text-rose-700 ring-rose-200/70 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800/60',
    iconBg: 'bg-rose-600 text-white',
    price: 'text-rose-700 dark:text-rose-300',
    Icon: Home,
    label: 'Stay',
    fallbackType: 'property',
  },
};

const TripSmallCard = ({
  variant,
  title,
  image,
  priceText,
  subtitle,
  metaItems = [],
  description,
  to,
}) => {
  const theme = CARD_THEMES[variant] || CARD_THEMES.stay;
  const BadgeIcon = theme.Icon;

  return (
    <article className="group flex items-stretch gap-3 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700">
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-gray-800 sm:h-28 sm:w-28">
        {image ? (
          <ImageWithFallback
            src={image}
            alt={title || theme.label}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            type={theme.fallbackType}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400 dark:text-gray-500">
            <BadgeIcon className="h-7 w-7" />
          </div>
        )}
        <span
          className={`absolute left-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg shadow-sm ${theme.iconBg}`}
          aria-hidden="true"
        >
          <BadgeIcon className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ${theme.badge}`}
            >
              {subtitle || theme.label}
            </span>
            {priceText && (
              <span className={`shrink-0 text-xs font-black ${theme.price}`}>
                {priceText}
              </span>
            )}
          </div>

          <h5 className="mt-1.5 line-clamp-1 text-sm font-bold text-slate-900 dark:text-white">
            {title}
          </h5>

          {metaItems.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {metaItems.map((meta, idx) => (
                <span key={idx} className="inline-flex items-center gap-1">
                  {meta.icon}
                  <span>{meta.label}</span>
                </span>
              ))}
            </div>
          )}

          <ExpandableText text={description} />
        </div>

        {to && (
          <div className="mt-2 flex justify-end">
            <Link
              to={to}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <span>View details</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </article>
  );
};

const TripDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [daysUntilTrip, setDaysUntilTrip] = useState(null);
  const [showReminder, setShowReminder] = useState(false);
  const [show24hReminder, setShow24hReminder] = useState(false);

  useEffect(() => {
    const fetchTrip = async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/trips/${id}`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Failed to fetch trip');
        }

        setTrip(data);
      } catch (err) {
        console.error('Error fetching trip:', err);
        setError(err.message || 'Failed to load trip details');
      } finally {
        setLoading(false);
      }
    };

    fetchTrip();
  }, [id]);

  useEffect(() => {
    if (!trip) return undefined;

    const calculateTimeUntilTrip = () => {
      const now = new Date();
      const startDate = new Date(trip.startDate);
      const timeDiff = startDate.getTime() - now.getTime();

      const daysDiff = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
      setDaysUntilTrip(daysDiff);

      const hoursDiff = Math.ceil(timeDiff / (1000 * 60 * 60));
      if (hoursDiff <= 6 && hoursDiff > 0) {
        setShowReminder(true);
      }
      if (hoursDiff <= 24 && hoursDiff > 6) {
        setShow24hReminder(true);
      }
    };

    calculateTimeUntilTrip();
    const interval = setInterval(calculateTimeUntilTrip, 60000);
    return () => clearInterval(interval);
  }, [trip]);

  useEffect(() => {
    if (!showReminder && !show24hReminder) return undefined;

    const timer = setTimeout(() => {
      setShowReminder(false);
      setShow24hReminder(false);
    }, 10000);

    return () => clearTimeout(timer);
  }, [showReminder, show24hReminder]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-gray-950">
        <div className="text-center">
          <div className="mx-auto h-11 w-11 animate-spin rounded-full border-2 border-slate-200 border-t-rose-600 dark:border-gray-700 dark:border-t-rose-500" />
          <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-300">
            Loading your trip details…
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-gray-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-xl font-bold text-rose-600">Error loading trip</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{error}</p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
          >
            Return home
          </Link>
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-gray-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Trip not found</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            The trip you&apos;re looking for doesn&apos;t exist or has been deleted.
          </p>
          <Link
            to="/plan-trip"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
          >
            Plan a new trip
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="app-safe-top min-h-screen bg-slate-50 px-4 py-6 pb-12 dark:bg-gray-950 sm:px-6">
      {showReminder && (
        <div className="fixed right-4 top-4 z-50 max-w-sm rounded-2xl border border-rose-200 bg-white p-4 shadow-lg dark:border-rose-900 dark:bg-gray-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">Departure soon</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Your trip to {trip.destination} starts in less than 6 hours. Time to get ready!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReminder(false)}
              aria-label="Dismiss reminder"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-gray-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {show24hReminder && (
        <div className="fixed right-4 top-4 z-50 max-w-sm rounded-2xl border border-blue-200 bg-white p-4 shadow-lg dark:border-blue-900 dark:bg-gray-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-blue-700 dark:text-blue-300">Trip starts tomorrow</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Your trip to {trip.destination} starts within 24 hours. Don&apos;t forget to pack!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShow24hReminder(false)}
              aria-label="Dismiss reminder"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-gray-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(window.history.state?.idx > 0 ? -1 : '/trips')}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          {daysUntilTrip !== null && daysUntilTrip > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm">
              <Clock className="h-3.5 w-3.5" />
              Starts in {daysUntilTrip} {daysUntilTrip === 1 ? 'day' : 'days'}
            </span>
          )}
        </div>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-6">
          <h1 className="text-2xl font-black tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            {trip.name}
          </h1>

          <div className="mt-3 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-gray-800 dark:text-gray-200">
              <MapPin className="h-3.5 w-3.5 text-rose-600" />
              {trip.destination}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-gray-800 dark:text-gray-200">
              <Calendar className="h-3.5 w-3.5 text-rose-600" />
              {formatDate(trip.startDate)} – {formatDate(trip.endDate)}
            </span>
          </div>

          {trip.description && (
            <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 dark:border-gray-800 dark:bg-gray-800/50">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Trip notes
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {trip.description}
              </p>
            </div>
          )}
        </section>

        <section className="space-y-6">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">Trip itinerary</h2>

          {(trip.stops || []).map((stop, index) => {
            const events = stop.events || [];
            const helpers = stop.helpers || [];
            const listings = stop.listings || [];
            const totalItems = events.length + helpers.length + listings.length;

            return (
              <div
                key={stop._id || index}
                className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-gray-800">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-black text-white dark:bg-white dark:text-slate-900">
                      {index + 1}
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {stop.location}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(stop.date)}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-gray-800 dark:text-slate-300">
                    {totalItems} {totalItems === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {events.length > 0 && (
                  <div className="mb-5 last:mb-0">
                    <div className="mb-2.5 flex items-center gap-2">
                      <Music className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Events ({events.length})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {events.map((event) => (
                        <TripSmallCard
                          key={event._id}
                          variant="event"
                          title={event.name}
                          image={event.imageUrls?.[0]}
                          subtitle={event.type || 'Event'}
                          priceText={formatDate(event.date)}
                          description={event.description}
                          to={event._id ? `/event/${event._id}` : undefined}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {helpers.length > 0 && (
                  <div className="mb-5 last:mb-0">
                    <div className="mb-2.5 flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Services ({helpers.length})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {helpers.map((helper) => (
                        <TripSmallCard
                          key={helper._id}
                          variant="service"
                          title={helper.name}
                          image={helper.imageUrls?.[0]}
                          subtitle={helper.type || 'Service'}
                          priceText={
                            helper.regularPrice != null ? `R${helper.regularPrice}` : undefined
                          }
                          description={helper.description}
                          to={helper._id ? `/helper/${helper._id}` : undefined}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {listings.length > 0 && (
                  <div className="mb-5 last:mb-0">
                    <div className="mb-2.5 flex items-center gap-2">
                      <Home className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Accommodations ({listings.length})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {listings.map((listing) => (
                        <TripSmallCard
                          key={listing._id}
                          variant="stay"
                          title={listing.name}
                          image={listing.imageUrls?.[0]}
                          subtitle="Stay"
                          priceText={
                            listing.regularPrice != null
                              ? `R${listing.regularPrice}/night`
                              : undefined
                          }
                          metaItems={[
                            ...(listing.bedrooms != null
                              ? [
                                  {
                                    icon: <BedDouble className="h-3.5 w-3.5" />,
                                    label: `${listing.bedrooms} ${listing.bedrooms === 1 ? 'bed' : 'beds'}`,
                                  },
                                ]
                              : []),
                            ...(listing.bathrooms != null
                              ? [
                                  {
                                    icon: <Bath className="h-3.5 w-3.5" />,
                                    label: `${listing.bathrooms} ${listing.bathrooms === 1 ? 'bath' : 'baths'}`,
                                  },
                                ]
                              : []),
                          ]}
                          description={listing.description}
                          to={listing._id ? `/listing/${listing._id}` : undefined}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {totalItems === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center dark:border-gray-700 dark:bg-gray-800/40">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      No activities planned for this stop yet.
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <div className="pt-2 text-center">
          <Link
            to="/plan-trip"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700"
          >
            Plan another trip
          </Link>
        </div>
      </div>
    </div>
  );
};

export default TripDetails;
