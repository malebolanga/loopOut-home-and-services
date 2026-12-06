import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  MapPin,
  Navigation,
  Power,
  Search,
  ShieldCheck,
  Truck,
  UserRoundPlus,
  Wrench,
} from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import ShuttleDestinationPicker from '../components/shuttle/ShuttleDestinationPicker';
import { reverseGeocodeArea } from '../utils/geocoding';
import TyreProviderRegistration from './TyreProviderRegistration';

const SERVICES = [
  ['tyre', 'Roadside tyre help'],
  ['cleaning', 'Home cleaning'],
  ['domestic', 'Domestic help'],
  ['handyman', 'Handyman'],
  ['moving', 'Moving help'],
  ['carwash', 'Car wash'],
  ['barber', 'Barber'],
  ['beauty', 'Beauty'],
  ['chef', 'Chef'],
  ['photography', 'Photography'],
  ['tutor', 'Tutor'],
  ['errand', 'Errands'],
  ['other', 'Other service'],
];

const CLOSED_STATUSES = new Set(['completed', 'cancelled', 'unmatched']);

const labelFor = (type) => SERVICES.find(([id]) => id === type)?.[1] || type;
const tyreIssueLabel = (issue) =>
  ({
    puncture: 'Puncture',
    'flat-tyre': 'Flat tyre',
    'stuck-wheel': 'Wheel is stuck',
    'spare-wheel': 'Need a spare wheel fitted',
    'multiple-tyres': 'More than one tyre',
    other: 'Other tyre problem',
  })[issue] || 'Tyre issue not specified';
const vehicleLabel = (vehicle) =>
  ({
    car: 'Car',
    bakkie: 'Bakkie / SUV',
    truck: 'Truck',
    motorcycle: 'Motorcycle',
    other: 'Other vehicle',
  })[vehicle] ||
  vehicle ||
  'Vehicle not specified';

const defaultDate = () => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const getPosition = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is unavailable on this device.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) =>
        reject(
          new Error(
            error.code === 1
              ? 'Allow location access to match you with nearby workers.'
              : 'Could not get your location. Check GPS and try again.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30_000 },
    );
  });

const api = async (path, options) => {
  const response = await authenticatedFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status}).`);
    err.status = response.status;
    throw err;
  }
  return data;
};

const mapsDirectionsUrl = (job) => {
  const latitude = Number(job?.latitude);
  const longitude = Number(job?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
};

const formatQuoteAmount = (amount) => `R${Number(amount || 0).toFixed(2)}`;

const resolveActiveTab = (viewParam) => {
  if (viewParam === 'requested') return 'requested';
  if (viewParam === 'requests') return 'requests';
  if (viewParam === 'completed') return 'completed';
  return 'request';
};

export function RiderTyreQuote({ job, busy, onRespond }) {
  const status = job.quoteStatus || 'not_submitted';
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
      <h4 className="text-xs font-black text-slate-900 dark:text-white">Provider quotation</h4>
      {status === 'not_submitted' && (
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Waiting for the provider to send a price. They cannot travel until you approve it.
        </p>
      )}
      {status === 'pending' && (
        <>
          <p className="mt-2 text-lg font-black text-slate-900 dark:text-white">
            {formatQuoteAmount(job.quoteAmount)}
          </p>
          {job.quoteNote && (
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
              {job.quoteNote}
            </p>
          )}
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Review the call-out and work price. The provider will not travel until you approve.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onRespond('approve')}
              className="min-h-[44px] flex-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              Approve quote
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRespond('decline')}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              Decline quote
            </button>
          </div>
        </>
      )}
      {status === 'approved' && (
        <>
          <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
            Approved · {formatQuoteAmount(job.quoteAmount)}
          </p>
          {job.quoteNote && (
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
              {job.quoteNote}
            </p>
          )}
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            The provider may now travel to you. Payment is arranged directly with them.
          </p>
        </>
      )}
      {status === 'rejected' && (
        <>
          <p className="mt-1 text-sm font-bold text-amber-700 dark:text-amber-300">
            Quote declined · {formatQuoteAmount(job.quoteAmount)}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            The provider may send a revised quote. They cannot travel until you approve one.
          </p>
        </>
      )}
    </div>
  );
}

function ProviderTyreQuote({ job, amount, note, busy, onChange, onSubmit }) {
  const status = job.quoteStatus || 'not_submitted';
  if (status === 'approved') {
    return (
      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
        <p className="text-sm font-black text-emerald-800 dark:text-emerald-200">
          Quote approved · {formatQuoteAmount(job.quoteAmount)}
        </p>
        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
          You may now travel to the pickup.
        </p>
        {job.quoteNote && (
          <p className="mt-1 whitespace-pre-wrap text-xs text-emerald-700 dark:text-emerald-300">
            {job.quoteNote}
          </p>
        )}
      </div>
    );
  }
  if (status === 'pending') {
    return (
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
        <p className="text-sm font-black text-amber-800 dark:text-amber-200">
          Quote sent · {formatQuoteAmount(job.quoteAmount)}
        </p>
        {job.quoteNote && (
          <p className="mt-1 whitespace-pre-wrap text-xs text-amber-800 dark:text-amber-200">
            {job.quoteNote}
          </p>
        )}
        <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
          Wait for rider approval. Do not travel to the pickup yet.
        </p>
      </div>
    );
  }
  return (
    <form
      onSubmit={onSubmit}
      className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-gray-700 dark:bg-gray-800/60"
    >
      <h4 className="text-xs font-black text-slate-900 dark:text-white">
        {status === 'rejected' ? 'Revise your quotation' : 'Send your quotation'}
      </h4>
      {status === 'rejected' && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          The rider declined the last quote. Send a revised price before travelling.
        </p>
      )}
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
        Total call-out and tyre work (R)
        <input
          required
          type="number"
          min="1"
          max="1000000"
          step="0.01"
          value={amount}
          onChange={(event) => onChange('amount', event.target.value)}
          placeholder="e.g. 450"
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-900"
        />
      </label>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
        What does this include? (optional)
        <textarea
          maxLength={500}
          rows={2}
          value={note}
          onChange={(event) => onChange('note', event.target.value)}
          placeholder="Call-out, repair, or parts included"
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-900"
        />
      </label>
      <p className="text-[11px] text-slate-500">
        The rider must approve this price before the app lets you mark yourself on the way.
      </p>
      <button
        type="submit"
        disabled={busy}
        className="min-h-[44px] rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
      >
        {busy ? 'Sending…' : 'Send quote to rider'}
      </button>
    </form>
  );
}

export default function WorkNow() {
  const { currentUser } = useSelector((state) => state.user);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const serviceParam = searchParams.get('service');
  const activeTab = resolveActiveTab(searchParams.get('view'));

  const [availability, setAvailability] = useState({ online: false, serviceTypes: [] });
  const [jobs, setJobs] = useState([]);
  const [tyreProfile, setTyreProfile] = useState(null);
  const [tyreProfileUnsupported, setTyreProfileUnsupported] = useState(false);
  const [showTyreProfileForm, setShowTyreProfileForm] = useState(false);
  const [quoteDrafts, setQuoteDrafts] = useState({});
  const [form, setForm] = useState({
    serviceType: serviceParam === 'tyre' ? 'tyre' : 'cleaning',
    description: '',
    address: '',
    scheduledFor: defaultDate(),
    budget: '',
    vehicleType: 'car',
    issueType: 'puncture',
  });
  const [pickupCoords, setPickupCoords] = useState(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isTyreSelected = form.serviceType === 'tyre';
  const goBack = () => navigate(window.history.state?.idx > 0 ? -1 : '/');

  useEffect(() => {
    if (serviceParam === 'tyre') {
      setForm((current) => (current.serviceType === 'tyre' ? current : { ...current, serviceType: 'tyre' }));
    }
  }, [serviceParam]);

  const setActiveTab = useCallback(
    (tab, { keepMessages = false } = {}) => {
      const next = new URLSearchParams(searchParams);
      if (tab === 'request') next.delete('view');
      else next.set('view', tab);
      if (!keepMessages) {
        setError('');
        setNotice('');
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const refresh = useCallback(async () => {
    if (!currentUser) return;
    try {
      const [availabilityData, jobsData] = await Promise.all([
        api('/api/work-now/availability'),
        api('/api/work-now'),
      ]);
      setAvailability(availabilityData.availability || { online: false, serviceTypes: [] });
      setJobs(jobsData.jobs || []);
      if (!tyreProfileUnsupported) {
        try {
          const tyreProfileData = await api('/api/work-now/tyre-profile');
          setTyreProfile(tyreProfileData.profile || null);
        } catch (profileErr) {
          if (profileErr?.status === 404 || /404|not found/i.test(String(profileErr?.message || ''))) {
            setTyreProfileUnsupported(true);
          }
          setTyreProfile(null);
        }
      }
    } catch (err) {
      setError(err.message);
    }
  }, [currentUser, tyreProfileUnsupported]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!availability.online) return undefined;
    const heartbeat = window.setInterval(async () => {
      try {
        const coords = await getPosition();
        await api('/api/work-now/availability', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ online: true, ...coords }),
        });
      } catch {
        /* A failed GPS refresh will naturally make the worker unavailable. */
      }
    }, 2 * 60 * 1000);
    return () => window.clearInterval(heartbeat);
  }, [availability.online]);

  const currentUserId = String(currentUser?._id || '');

  const myJobs = useMemo(
    () => jobs.filter((job) => String(job.customer?._id || job.customer) === currentUserId),
    [jobs, currentUserId],
  );
  const activeMyJobs = useMemo(
    () => myJobs.filter((job) => !CLOSED_STATUSES.has(job.status)),
    [myJobs],
  );
  const pendingQuoteJobs = useMemo(
    () =>
      activeMyJobs.filter(
        (job) => job.serviceType === 'tyre' && job.acceptedBy && job.quoteStatus === 'pending',
      ),
    [activeMyJobs],
  );

  const workerJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          job.status === 'searching' &&
          !(job.declinedBy || []).some((person) => String(person?._id || person) === currentUserId) &&
          (job.offeredTo || []).some((person) => String(person?._id || person) === currentUserId),
      ),
    [jobs, currentUserId],
  );
  const assignedJobs = useMemo(
    () => jobs.filter((job) => String(job.acceptedBy?._id || job.acceptedBy || '') === currentUserId),
    [jobs, currentUserId],
  );
  const activeAssignedJobs = useMemo(
    () => assignedJobs.filter((job) => !CLOSED_STATUSES.has(job.status)),
    [assignedJobs],
  );
  const completedJobs = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const job of jobs) {
      if (!CLOSED_STATUSES.has(job.status) || seen.has(job._id)) continue;
      const isCustomer = String(job.customer?._id || job.customer) === currentUserId;
      const isWorker = String(job.acceptedBy?._id || job.acceptedBy || '') === currentUserId;
      if (isCustomer || isWorker) {
        seen.add(job._id);
        list.push({ ...job, _viewerRole: isWorker ? 'provider' : 'customer' });
      }
    }
    return list;
  }, [jobs, currentUserId]);

  const toggleOnline = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const coords = availability.online ? {} : await getPosition();
      const data = await api('/api/work-now/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: !availability.online, ...coords }),
      });
      setAvailability(data.availability);
      setNotice(
        data.availability.online
          ? 'You are online. Nearby service requests can reach you.'
          : 'You are offline. Location sharing has stopped.',
      );
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const useCurrentLocation = async () => {
    setLocationBusy(true);
    setError('');
    try {
      const coordinates = await getPosition();
      const coords = { lat: coordinates.latitude, lng: coordinates.longitude };
      setPickupCoords(coords);
      const resolvedAddress = await reverseGeocodeArea(coords.lat, coords.lng);
      if (resolvedAddress) setForm((current) => ({ ...current, address: resolvedAddress }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLocationBusy(false);
    }
  };

  const submitRequest = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const coords = pickupCoords
        ? { latitude: pickupCoords.lat, longitude: pickupCoords.lng }
        : await getPosition();
      const scheduledFor = isTyreSelected
        ? new Date(Date.now() + 5 * 60_000)
        : new Date(form.scheduledFor);
      const data = await api('/api/work-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          ...coords,
          scheduledFor: scheduledFor.toISOString(),
          budget: isTyreSelected ? 0 : Number(form.budget) || 0,
          radiusKm: 15,
        }),
      });
      setNotice(
        isTyreSelected
          ? `Your ${tyreIssueLabel(form.issueType).toLowerCase()} request was sent to ${data.matchedWorkers} nearby verified tyre ${data.matchedWorkers === 1 ? 'professional' : 'professionals'}. You will approve their quotation here before they travel.`
          : `Your request was sent to ${data.matchedWorkers} nearby ${data.matchedWorkers === 1 ? 'worker' : 'workers'}. The first worker to accept gets the job.`,
      );
      setForm((current) => ({
        ...current,
        description: '',
        address: '',
        budget: '',
        scheduledFor: defaultDate(),
      }));
      setPickupCoords(null);
      await refresh();
      setActiveTab('requested', { keepMessages: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const respond = async (jobId, action) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/work-now/${jobId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (jobId, status) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/work-now/${jobId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitQuote = async (jobId, event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const quote = quoteDrafts[jobId] || {};
    try {
      await api(`/api/work-now/${jobId}/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: quote.amount, note: quote.note }),
      });
      setQuoteDrafts((current) => {
        const next = { ...current };
        delete next[jobId];
        return next;
      });
      setNotice('Quote sent. The rider must approve it before you travel.');
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const respondToQuote = async (jobId, action) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/api/work-now/${jobId}/quote-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      setNotice(
        action === 'approve'
          ? 'Quote approved. The provider can now travel to you.'
          : 'Quote declined. The provider may send a revised quotation.',
      );
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (jobId) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/work-now/${jobId}/cancel`, { method: 'POST' });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20 text-center">
        <h1 className="text-2xl font-black">Work Now</h1>
        <p className="mt-2 text-sm text-slate-500">
          Sign in to request or accept nearby service and tyre jobs.
        </p>
        <button
          onClick={() => navigate('/sign-in')}
          className="mt-5 min-h-[44px] rounded-xl bg-rose-600 px-5 py-3 font-bold text-white"
        >
          Sign in
        </button>
      </main>
    );
  }

  const providerBadgeCount = workerJobs.length + activeAssignedJobs.length;
  const tabs = [
    { id: 'request', label: 'Request', count: 0, highlight: false },
    {
      id: 'requested',
      label: 'Requested',
      count: activeMyJobs.length,
      highlight: pendingQuoteJobs.length > 0,
    },
    {
      id: 'requests',
      label: 'Service requests',
      count: providerBadgeCount,
      highlight: workerJobs.length > 0,
    },
    {
      id: 'completed',
      label: 'Completed jobs',
      count: completedJobs.length,
      highlight: false,
    },
  ];

  return (
    <main className="app-safe-top min-h-screen bg-slate-50 px-4 py-4 pb-10 dark:bg-gray-950 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="static space-y-3 border-b border-slate-200 pb-3.5 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goBack}
              aria-label="Go back"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
              {isTyreSelected && activeTab === 'request' ? 'Roadside tyre help' : 'Work Now'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleOnline}
              disabled={busy}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black text-white disabled:opacity-60 ${
                availability.online ? 'bg-slate-800 hover:bg-slate-900' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Power className="h-4 w-4" />
              {busy ? 'Updating…' : availability.online ? 'Go offline' : 'Go online'}
            </button>
            <button
              type="button"
              onClick={() => setShowTyreProfileForm(true)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
            >
              <UserRoundPlus className="h-4 w-4" />
              {tyreProfile ? 'Tyre profile' : 'Tyre register'}
            </button>
          </div>
        </div>

        <nav aria-label="Work Now sections" className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={selected ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition sm:text-sm ${
                  selected
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-black ${
                      selected
                        ? 'bg-white/20 text-white'
                        : tab.highlight
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-gray-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {pendingQuoteJobs.length > 0 && activeTab !== 'requested' && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <p className="font-semibold">
              {pendingQuoteJobs.length === 1
                ? `A tyre professional sent a quotation (${formatQuoteAmount(pendingQuoteJobs[0].quoteAmount)}) waiting for your approval.`
                : `You have ${pendingQuoteJobs.length} tyre quotations waiting for your approval.`}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('requested')}
              className="min-h-[44px] rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-700"
            >
              Review &amp; approve quote
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {notice}
          </div>
        )}

        {activeTab === 'request' && (
          <form
            onSubmit={submitRequest}
            className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6"
          >
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                {isTyreSelected ? 'Request tyre assistance' : 'Request a service'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {isTyreSelected
                  ? 'Sent to online, identity-verified tyre professionals within 15 km. They send a quote for your approval before travelling.'
                  : 'Sent to matching online workers within 15 km. The first worker to accept gets the job.'}
              </p>
            </div>

            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              Service needed
              <select
                value={form.serviceType}
                onChange={(e) => {
                  setPickupCoords(null);
                  setForm({ ...form, serviceType: e.target.value });
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
              >
                {SERVICES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            {isTyreSelected && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Vehicle type
                  <select
                    value={form.vehicleType}
                    onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
                  >
                    <option value="car">Car</option>
                    <option value="bakkie">Bakkie / SUV</option>
                    <option value="truck">Truck</option>
                    <option value="motorcycle">Motorcycle</option>
                    <option value="other">Other vehicle</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  What happened?
                  <select
                    value={form.issueType}
                    onChange={(e) => setForm({ ...form, issueType: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
                  >
                    <option value="puncture">Puncture</option>
                    <option value="flat-tyre">Flat tyre</option>
                    <option value="stuck-wheel">Wheel is stuck</option>
                    <option value="spare-wheel">Need a spare wheel fitted</option>
                    <option value="multiple-tyres">More than one tyre</option>
                    <option value="other">Other tyre problem</option>
                  </select>
                </label>
              </div>
            )}

            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              Describe the job
              <textarea
                required
                maxLength={1200}
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="What needs to be done? Include useful details."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
              />
            </label>

            <button
              type="button"
              onClick={useCurrentLocation}
              disabled={locationBusy || busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <MapPin className="h-4 w-4 text-rose-500" />
              {locationBusy
                ? 'Finding your location…'
                : pickupCoords
                  ? 'Update map pin from GPS'
                  : 'Use my current GPS location'}
            </button>

            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              {isTyreSelected ? 'Where is the vehicle?' : 'Service address'}
              <input
                required
                maxLength={500}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder={isTyreSelected ? 'Road, landmark, suburb and city' : 'Street, suburb and city'}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
              />
            </label>

            <section
              aria-label={isTyreSelected ? 'Tyre assistance pickup map' : 'Service location map'}
              className="space-y-2"
            >
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {pickupCoords
                  ? `Map pin set. The exact location is shared only after ${isTyreSelected ? 'you approve the quotation' : 'a worker accepts'}.`
                  : isTyreSelected
                    ? 'Set your exact vehicle location on the map. You can search, tap, or drag the pin.'
                    : 'Pin the service location so nearby workers are matched to the same place as your address.'}
              </p>
              <ShuttleDestinationPicker
                value={pickupCoords}
                onChange={setPickupCoords}
                destinationName={form.address || (isTyreSelected ? 'your vehicle' : 'the service location')}
                pinLabel={isTyreSelected ? 'Vehicle location pin' : 'Service location pin'}
                dialogTitle={isTyreSelected ? 'Pin your vehicle location' : 'Pin the service location'}
                searchPlaceholder="Search a nearby road, suburb or landmark"
                pinInstructions={
                  isTyreSelected
                    ? 'Search for the area, then tap or drag the pin to your vehicle.'
                    : 'Search for the area, then tap or drag the pin to the service address.'
                }
                mapInstruction={
                  isTyreSelected
                    ? 'Tap the map or drag the pin to where your vehicle is stopped.'
                    : 'Tap the map or drag the pin to the service address.'
                }
                useLocationLabel={isTyreSelected ? 'Use vehicle location' : 'Use service location'}
              />
            </section>

            {isTyreSelected ? (
              <p className="flex items-start gap-2 text-[11px] text-slate-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Only LoopOut identity-verified tyre professionals receive this request. Approve their quotation in the Requested tab before they travel.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  When do you need help?
                  <input
                    required
                    type="datetime-local"
                    min={defaultDate()}
                    value={form.scheduledFor}
                    onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Budget (optional)
                  <span className="mt-1.5 flex rounded-xl border border-slate-200 dark:border-gray-700">
                    <span className="px-3 py-3 text-sm text-slate-400">R</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.budget}
                      onChange={(e) => setForm({ ...form, budget: e.target.value })}
                      placeholder="Amount"
                      className="min-w-0 flex-1 rounded-r-xl bg-white px-2 py-3 text-sm dark:bg-gray-950"
                    />
                  </span>
                </label>
              </div>
            )}

            <button
              disabled={busy}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {isTyreSelected ? <Truck className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              {busy ? 'Finding nearby help…' : isTyreSelected ? 'Request tyre help now' : 'Find nearby workers'}
            </button>
          </form>
        )}

        {activeTab === 'requested' && (
          <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-black text-slate-900 dark:text-white">Your requested services</h2>
              <button
                type="button"
                onClick={() => setActiveTab('request')}
                className="text-xs font-bold text-rose-600 hover:underline dark:text-rose-400"
              >
                + New request
              </button>
            </div>
            {!activeMyJobs.length && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active requests you send — and provider quotations to approve — will appear here.
              </p>
            )}
            <div className="space-y-3">
              {activeMyJobs.map((job) => (
                <article
                  key={job._id}
                  className="rounded-2xl border border-slate-200 p-4 dark:border-gray-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      {labelFor(job.serviceType)}
                    </h3>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold capitalize text-slate-700 dark:bg-gray-800 dark:text-gray-200">
                      {job.status}
                    </span>
                  </div>
                  {job.serviceType === 'tyre' && (
                    <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                      {vehicleLabel(job.vehicleType)} · {tyreIssueLabel(job.issueType)}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{job.description}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{job.address}</p>
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock3 className="h-3.5 w-3.5" />
                    {new Date(job.scheduledFor).toLocaleString()}
                  </p>
                  {job.acceptedBy && (
                    <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Accepted by{' '}
                      {job.acceptedBy.tyreProviderName || job.acceptedBy.username || 'a local worker'}
                      {job.acceptedBy.phone ? ` · ${job.acceptedBy.phone}` : ''}
                    </p>
                  )}
                  {job.serviceType === 'tyre' && job.acceptedBy && (
                    <RiderTyreQuote
                      job={job}
                      busy={busy}
                      onRespond={(action) => respondToQuote(job._id, action)}
                    />
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {job.serviceType === 'tyre' && job.acceptedBy && mapsDirectionsUrl(job) && (
                      <a
                        href={mapsDirectionsUrl(job)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                      >
                        Open location map <Navigation className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {job.status === 'searching' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => cancel(job._id)}
                        className="min-h-[44px] rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                      >
                        Cancel request
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'requests' && (
          <div className="space-y-4">
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3.5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800">
              <div className="flex items-center gap-3">
                <div
                  className={`rounded-xl p-2.5 ${
                    availability.online
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300'
                  }`}
                >
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-900 dark:text-white">
                    {availability.online ? 'Online for nearby jobs' : 'You are offline'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {availability.online
                      ? availability.serviceTypes.map(labelFor).join(', ') || 'Ready for matching requests'
                      : 'Tap Go online in the header to receive new nearby requests.'}
                  </p>
                </div>
              </div>
              {availability.serviceTypes.includes('tyre') && currentUser?.kycStatus !== 'verified' && (
                <Link
                  to="/verification"
                  className="text-xs font-bold text-amber-700 underline dark:text-amber-300"
                >
                  Verify identity for tyre jobs
                </Link>
              )}
            </section>

            <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
              <h2 className="font-black text-slate-900 dark:text-white">Incoming service requests</h2>
              {!workerJobs.length && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {availability.online
                    ? 'You are online and ready. New matching requests will appear here.'
                    : 'Go online to receive nearby service requests.'}
                </p>
              )}
              <div className="space-y-3">
                {workerJobs.map((job) => (
                  <article
                    key={job._id}
                    className="rounded-2xl border border-slate-200 p-4 dark:border-gray-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black">{labelFor(job.serviceType)}</span>
                      <span className="text-xs text-slate-500">
                        {new Date(job.scheduledFor).toLocaleString()}
                      </span>
                    </div>
                    {job.serviceType === 'tyre' && (
                      <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                        {vehicleLabel(job.vehicleType)} · {tyreIssueLabel(job.issueType)}
                      </p>
                    )}
                    <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{job.description}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {job.address}
                      {job.budget ? ` · Budget R${job.budget}` : ''}
                      {Number.isFinite(Number(job.approximateDistanceKm))
                        ? ` · about ${job.approximateDistanceKm} km away`
                        : ''}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => respond(job._id, 'accept')}
                        className="min-h-[44px] flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Accept job
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => respond(job._id, 'decline')}
                        className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-300"
                      >
                        Decline
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {activeAssignedJobs.length > 0 && (
              <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
                <h2 className="font-black text-slate-900 dark:text-white">Active jobs</h2>
                {activeAssignedJobs.map((job) => {
                  const quoteDraft = quoteDrafts[job._id] || {
                    amount: job.quoteAmount != null ? String(job.quoteAmount) : '',
                    note: job.quoteNote || '',
                  };
                  return (
                    <article
                      key={job._id}
                      className="rounded-2xl border border-slate-200 p-4 dark:border-gray-700"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-black">
                          {labelFor(job.serviceType)} · {job.customer?.username || 'Customer'}
                        </p>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold capitalize text-slate-600 dark:bg-gray-800 dark:text-gray-200">
                          {job.status}
                        </span>
                      </div>
                      {job.serviceType === 'tyre' && (
                        <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                          {vehicleLabel(job.vehicleType)} · {tyreIssueLabel(job.issueType)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {job.address} · {job.description}
                      </p>
                      {job.serviceType === 'tyre' && (
                        <ProviderTyreQuote
                          job={job}
                          amount={quoteDraft.amount}
                          note={quoteDraft.note}
                          busy={busy}
                          onChange={(field, value) =>
                            setQuoteDrafts((current) => ({
                              ...current,
                              [job._id]: { ...quoteDraft, [field]: value },
                            }))
                          }
                          onSubmit={(event) => submitQuote(job._id, event)}
                        />
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {job.serviceType === 'tyre' && mapsDirectionsUrl(job) && (
                          <a
                            href={mapsDirectionsUrl(job)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 dark:border-gray-700 dark:text-gray-200"
                          >
                            <MapPin className="mr-1 h-3.5 w-3.5" />
                            Open pickup map
                          </a>
                        )}
                        {job.status === 'accepted' &&
                          (job.serviceType !== 'tyre' || job.quoteStatus === 'approved') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => updateStatus(job._id, 'enroute')}
                              className="inline-flex min-h-[44px] items-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white"
                            >
                              <Navigation className="mr-1 h-3.5 w-3.5" />
                              On my way
                            </button>
                          )}
                        {job.serviceType === 'tyre' &&
                          job.status === 'accepted' &&
                          job.quoteStatus !== 'approved' && (
                            <p className="w-full text-xs font-semibold text-amber-700 dark:text-amber-300">
                              Wait for the rider to approve the quote before travelling.
                            </p>
                          )}
                        {(job.serviceType === 'tyre'
                          ? job.status === 'enroute'
                          : ['accepted', 'enroute'].includes(job.status)) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateStatus(job._id, 'ongoing')}
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-white"
                          >
                            <Wrench className="mr-1 h-3.5 w-3.5" />
                            Start job
                          </button>
                        )}
                        {job.status === 'ongoing' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateStatus(job._id, 'completed')}
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Complete job
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </div>
        )}

        {activeTab === 'completed' && (
          <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
            <h2 className="font-black text-slate-900 dark:text-white">Completed &amp; closed jobs</h2>
            {!completedJobs.length && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completed and closed jobs will appear here.
              </p>
            )}
            <div className="space-y-3">
              {completedJobs.map((job) => (
                <article
                  key={job._id}
                  className="rounded-2xl border border-slate-200 p-4 dark:border-gray-700"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      {labelFor(job.serviceType)}
                      {job._viewerRole === 'provider'
                        ? ` · ${job.customer?.username || 'Customer'}`
                        : job.acceptedBy
                          ? ` · ${job.acceptedBy.tyreProviderName || job.acceptedBy.username || 'Worker'}`
                          : ''}
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-gray-800 dark:text-gray-300">
                        {job._viewerRole === 'provider' ? 'Provider' : 'Requested'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                          job.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>
                  </div>
                  {job.serviceType === 'tyre' && (
                    <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                      {vehicleLabel(job.vehicleType)} · {tyreIssueLabel(job.issueType)}
                      {job.quoteAmount ? ` · ${formatQuoteAmount(job.quoteAmount)}` : ''}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {job.address} · {job.description}
                  </p>
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock3 className="h-3.5 w-3.5" />
                    {new Date(job.updatedAt || job.completedAt || job.scheduledFor).toLocaleString()}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {showTyreProfileForm && (
          <TyreProviderRegistration
            embedded
            onClose={() => setShowTyreProfileForm(false)}
            onSaved={() => {
              refresh();
            }}
          />
        )}
      </div>
    </main>
  );
}
