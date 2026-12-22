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
  Wrench,
} from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import ShuttleDestinationPicker from '../components/shuttle/ShuttleDestinationPicker';
import RoadsideRequestProgress from '../components/RoadsideRequestProgress';
import { reverseGeocodeArea } from '../utils/geocoding';
import TyreProviderRegistration from './TyreProviderRegistration';
import MechanicProviderRegistration from './MechanicProviderRegistration';

const SERVICES = [
  ['tyre', 'Roadside tyre help'],
  ['mechanic', 'Car mechanic'],
];

const CLOSED_STATUSES = new Set(['completed', 'cancelled', 'unmatched']);
const tyreEmojis = { puncture: '🕳️', 'flat-tyre': '🛞', 'stuck-wheel': '🔩', 'spare-wheel': '🛞', 'multiple-tyres': '🚙', other: '❓' };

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
const mechanicIssueLabel = (issue) =>
  ({ 'engine-no-start': 'Engine will not start', gearbox: 'Gearbox or gears not working', battery: 'Battery or jump-start', overheating: 'Engine overheating', brakes: 'Brake problem', clutch: 'Clutch problem', electrical: 'Electrical fault', 'engine-repair': 'Engine repair', other: 'Other car problem' })[issue] || 'Car problem not specified';
const issueLabelFor = (job) => job.serviceType === 'tyre' ? tyreIssueLabel(job.issueType) : mechanicIssueLabel(job.issueType);
const vehicleService = (type) => ['tyre', 'mechanic'].includes(type);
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
const readinessLabel = (status) => ({ available: 'Available', 'not-available': 'Not available', 'not-sure': 'Not sure', 'not-applicable': 'Not applicable' })[status] || 'Not specified';
const tyreSafetyCopy = (issue) => {
  if (issue === 'stuck-wheel') return 'Park on level ground and use the handbrake. Do not get under the car or use a jack beside moving traffic.';
  if (issue === 'spare-wheel') return 'Keep the spare wheel and locking wheel nut key accessible if you have them. Wait well away from moving traffic.';
  return 'Switch on hazard lights and move to a safe, level spot if possible. Do not drive on a flat tyre; wait away from moving traffic.';
};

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
const requesterProgressLabel = (job) => {
  if (job.status === 'searching') return 'Finding nearby help';
  if (job.status === 'accepted' && job.quoteStatus === 'pending') return 'Quote received · waiting for your approval';
  if (job.status === 'accepted' && job.quoteStatus === 'approved') return 'Quote approved · provider may travel';
  if (job.status === 'accepted') return 'Provider found · preparing quote';
  if (job.status === 'enroute') return 'Provider on the way';
  if (job.status === 'ongoing') return 'Help in progress';
  if (job.status === 'work_completed') return 'Provider marked the job complete';
  if (job.status === 'unmatched') return 'No provider available';
  if (job.status === 'cancelled') return 'Cancelled';
  if (job.status === 'completed') return 'Completed';
  return String(job.status || 'Request update').replaceAll('_', ' ');
};
const requesterNextAction = (job) => {
  if (job.status === 'searching' && !(job.offeredTo || []).length) return `No professionals were online in the first ${job.radiusKm || 15} km when you sent this. Your request is saved; widen the search or check again later.`;
  if (job.status === 'searching') return `Request sent to ${job.offeredTo?.length || 'nearby'} professional${job.offeredTo?.length === 1 ? '' : 's'} within ${job.radiusKm || 15} km. Replies refresh automatically. If nobody accepts, widen the search from here.`;
  if (job.status === 'accepted' && job.quoteStatus === 'pending') return 'A professional sent a quote. Review the price below and approve it before they travel.';
  if (job.status === 'accepted' && job.quoteStatus === 'approved') return 'You approved the quote. The professional may travel now; agree payment directly with them.';
  if (job.status === 'accepted') return 'A professional accepted your request. Wait here for their quote; they cannot travel before you approve it.';
  if (job.status === 'enroute') return 'The professional is on the way. Keep your phone available for updates.';
  if (job.status === 'ongoing') return 'Help is in progress. Contact the professional if anything changes.';
  if (job.status === 'work_completed') return 'The professional marked the job complete. Check the work and confirm with them.';
  if (job.status === 'unmatched') return `No one accepted within ${job.radiusKm || 15} km yet. Widen the search to contact new professionals, or check again later.`;
  if (job.status === 'cancelled') return 'This request was cancelled.';
  if (job.status === 'completed') return 'This request is complete.';
  return 'Check the request status below for the latest update.';
};

const resolveActiveTab = (viewParam) => {
  if (viewParam === 'requested') return 'requested';
  if (viewParam === 'requests') return 'requests';
  if (viewParam === 'completed') return 'completed';
  return 'request';
};

export function RiderTyreQuote({ job, busy, onRespond }) {
  const status = job.quoteStatus || 'not_submitted';
  const serviceLabel = job.serviceType === 'mechanic' ? 'mechanic' : 'tyre professional';
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
      <h4 className="text-xs font-black text-slate-900 dark:text-white">Provider quotation</h4>
      {status === 'not_submitted' && (
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Waiting for the provider to send a price. The {serviceLabel} cannot travel until you approve it.
        </p>
      )}
      {status === 'pending' && (
        <>
          <p className="mt-2 text-lg font-black text-slate-900 dark:text-white">
            {formatQuoteAmount(job.quoteAmount)}
          </p>
          {job.quoteNote ? (
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{job.quoteNote}</p>
          ) : (
            <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">No price breakdown was provided. Ask the provider to clarify before approving.</p>
          )}
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Review what the price covers. The provider will not travel until you approve.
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
              {job.quoteNote ? 'Decline quote' : 'Request a breakdown'}
            </button>
          </div>
        </>
      )}
      {status === 'approved' && (
        <>
          <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
            Approved · {formatQuoteAmount(job.quoteAmount)}
          </p>
          {job.quoteNote ? (
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{job.quoteNote}</p>
          ) : (
            <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">Ask the provider to clarify the price breakdown before work starts.</p>
          )}
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            The provider may now travel to you. Confirm the agreed work and payment directly with them.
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
  const serviceLabel = job.serviceType === 'mechanic' ? 'mechanic' : 'tyre professional';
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
        {job.quoteNote ? (
          <p className="mt-1 whitespace-pre-wrap text-xs text-amber-800 dark:text-amber-200">{job.quoteNote}</p>
        ) : (
          <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">The provider did not add a breakdown. Ask what is included before approving.</p>
        )}
        <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
        Wait for the rider to approve your quote. Do not travel to the pickup yet.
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
        Total call-out and {serviceLabel === 'mechanic' ? 'repair' : 'tyre work'} (R)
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
        What does this price include? Add call-out, labour, parts, or anything not included.
        <textarea
          required
          minLength={8}
          maxLength={500}
          rows={2}
          value={note}
          onChange={(event) => onChange('note', event.target.value)}
          placeholder="For example: R200 call-out + R250 labour; parts not included"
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
  const [mechanicProfile, setMechanicProfile] = useState(null);
  const [vehicleProfilesLoaded, setVehicleProfilesLoaded] = useState(false);
  const [tyreProfileUnsupported, setTyreProfileUnsupported] = useState(false);
  const [showTyreProfileForm, setShowTyreProfileForm] = useState(false);
  const [showMechanicProfileForm, setShowMechanicProfileForm] = useState(false);
  const [quoteDrafts, setQuoteDrafts] = useState({});
  const [form, setForm] = useState({
    serviceType: ['tyre', 'mechanic'].includes(serviceParam) ? serviceParam : 'tyre',
    description: '',
    address: '',
    scheduledFor: defaultDate(),
    budget: '',
    vehicleType: 'car',
    issueType: serviceParam === 'mechanic' ? 'engine-no-start' : 'puncture',
    spareWheelStatus: 'not-sure',
    wheelLockKeyStatus: 'not-sure',
  });
  const [pickupCoords, setPickupCoords] = useState(null);
  const [requestStep, setRequestStep] = useState(1);
  const [locationBusy, setLocationBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isTyreSelected = form.serviceType === 'tyre';
  const goBack = () => navigate(window.history.state?.idx > 0 ? -1 : '/');

  useEffect(() => {
    if (['tyre', 'mechanic'].includes(serviceParam)) {
      setForm((current) => (current.serviceType === serviceParam ? current : { ...current, serviceType: serviceParam }));
    }
  }, [serviceParam]);

  const setActiveTab = useCallback(
    (tab, { keepMessages = false } = {}) => {
      const next = new URLSearchParams(searchParams);
      if (tab === 'request') {
        next.delete('view');
        setRequestStep(1);
      }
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
      let profileChecksSucceeded = true;
      if (!tyreProfileUnsupported) {
        try {
          const tyreProfileData = await api('/api/work-now/tyre-profile');
          setTyreProfile(tyreProfileData.profile || null);
        } catch (profileErr) {
          if (profileErr?.status === 404 || /404|not found/i.test(String(profileErr?.message || ''))) {
            setTyreProfileUnsupported(true);
          } else {
            profileChecksSucceeded = false;
          }
          setTyreProfile(null);
        }
      }
      try {
        const mechanicProfileData = await api('/api/work-now/mechanic-profile');
        setMechanicProfile(mechanicProfileData.profile || null);
      } catch {
        setMechanicProfile(null);
        profileChecksSucceeded = false;
      }
      setVehicleProfilesLoaded(profileChecksSucceeded);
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
        (job) => vehicleService(job.serviceType) && job.acceptedBy && job.quoteStatus === 'pending',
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
    if (!pickupCoords) {
      setError('Set the map pin to your exact location before sending the request. You can use GPS or move the pin on the map.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const coords = { latitude: pickupCoords.lat, longitude: pickupCoords.lng };
      const scheduledFor = vehicleService(form.serviceType)
        ? new Date(Date.now() + 5 * 60_000)
        : new Date(form.scheduledFor);
      const data = await api('/api/work-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          ...coords,
          scheduledFor: scheduledFor.toISOString(),
          budget: vehicleService(form.serviceType) ? 0 : Number(form.budget) || 0,
          spareWheelStatus: form.serviceType === 'tyre' && form.vehicleType !== 'motorcycle' ? form.spareWheelStatus : 'not-applicable',
          wheelLockKeyStatus: form.serviceType === 'tyre' && form.vehicleType !== 'motorcycle' ? form.wheelLockKeyStatus : 'not-applicable',
          radiusKm: 15,
        }),
      });
      setNotice(
        vehicleService(form.serviceType)
          ? Number(data.matchedWorkers) > 0
            ? `Your ${issueLabelFor(form).toLowerCase()} request was sent to ${data.matchedWorkers} nearby verified ${form.serviceType === 'mechanic' ? 'mechanic' : 'tyre professional'}${data.matchedWorkers === 1 ? '' : 's'}. Review and approve a quote here before anyone travels.`
            : `We saved your ${issueLabelFor(form).toLowerCase()} request, but no approved ${form.serviceType === 'mechanic' ? 'mechanics' : 'tyre professionals'} were online within 15 km. Open My requests to widen the search or check again later.`
          : Number(data.matchedWorkers) > 0
            ? `Your request was sent to ${data.matchedWorkers} nearby ${data.matchedWorkers === 1 ? 'worker' : 'workers'}. The first worker to accept gets the job.`
            : 'No nearby workers were online in the first 15 km. Your request is saved in My requests, where you can widen the search or check again later.',
      );
      setForm((current) => ({
        ...current,
        description: '',
        address: '',
        budget: '',
        scheduledFor: defaultDate(),
        spareWheelStatus: 'not-sure',
        wheelLockKeyStatus: 'not-sure',
      }));
      setPickupCoords(null);
      setRequestStep(1);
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

  const followUp = async (job) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api(`/api/work-now/${job._id}/follow-up`, { method: 'POST' });
      setNotice(data.message || 'Your follow-up was sent. New replies will appear here.');
      if (Number(data.matchedWorkers) > 0) setActiveTab('requested', { keepMessages: true });
      await refresh();
    } catch (err) {
      setError(err.message || 'Could not send a follow-up. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  };

  const nextFollowUpRadius = (job) => {
    const currentRadius = Number(job.radiusKm) || 15;
    return currentRadius < 50 ? Math.min(50, Math.max(currentRadius + 10, currentRadius * 2)) : 50;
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
    { id: 'request', label: 'Get help', count: 0, highlight: false },
    {
      id: 'requested',
      label: 'My requests',
      count: activeMyJobs.length,
      highlight: pendingQuoteJobs.length > 0,
    },
    {
      id: 'requests',
      label: 'Provide help',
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
              {activeTab === 'request' && isTyreSelected && <span aria-hidden="true" className="mr-2">🛞</span>}
              {activeTab === 'request' ? (isTyreSelected ? 'Roadside tyre help' : 'Car mechanic') : 'Work Now'}
            </h1>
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
                ? `A ${pendingQuoteJobs[0].serviceType === 'mechanic' ? 'mechanic' : 'tyre professional'} sent a quotation (${formatQuoteAmount(pendingQuoteJobs[0].quoteAmount)}) waiting for your approval.`
                : `You have ${pendingQuoteJobs.length} provider quotations waiting for your approval.`}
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
            <nav aria-label="Roadside request progress" className="grid grid-cols-3 gap-2">
              {[
                { label: 'Describe the problem', emoji: '🛞', complete: requestStep > 1, active: requestStep === 1 },
                { label: 'Pin the vehicle', emoji: '📍', complete: false, active: requestStep === 2 },
                { label: 'Review quote after sending', emoji: '🧾', complete: false, active: false },
              ].map((step, index) => (
                <div key={step.label} aria-current={step.active ? 'step' : undefined} className={`rounded-xl border px-2.5 py-2 ${step.active ? 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30' : step.complete ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-slate-200 bg-slate-50 dark:border-gray-700 dark:bg-gray-800'}`}>
                  <span className={`text-[9px] font-black ${step.complete ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>{isTyreSelected && <span aria-hidden="true" className="mr-1 text-base">{step.emoji}</span>}{step.complete ? '✓' : `0${index + 1}`}</span>
                  <p className="mt-0.5 text-[10px] font-semibold leading-tight text-slate-800 dark:text-slate-100 sm:text-[11px]">{step.label}</p>
                </div>
              ))}
            </nav>

            {requestStep === 1 && <>
            <fieldset>
              <legend className="text-xs font-bold text-slate-600 dark:text-slate-300">1. What do you need?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {SERVICES.map(([id, label]) => {
                  const selected = form.serviceType === id;
                  const ServiceIcon = id === 'tyre' ? Truck : Wrench;
                  return <button key={id} type="button" aria-pressed={selected} onClick={() => {
                    setPickupCoords(null);
                    setForm((current) => ({ ...current, serviceType: id, issueType: id === 'mechanic' ? 'engine-no-start' : 'puncture' }));
                    const next = new URLSearchParams(searchParams);
                    next.set('service', id);
                    next.delete('view');
                    setSearchParams(next, { replace: true });
                  }} className={`flex min-h-[72px] items-center gap-3 rounded-2xl border p-3 text-left transition ${selected ? 'border-rose-500 bg-rose-50 ring-2 ring-rose-100 dark:border-rose-500 dark:bg-rose-950/30 dark:ring-rose-900/40' : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-950 dark:hover:bg-gray-900'}`}>
                    <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${selected ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300'}`}>{id === 'tyre' ? <span className="text-2xl">🛞</span> : <ServiceIcon className="h-5 w-5" />}</span>
                    <span><span className="block text-sm font-black text-slate-900 dark:text-white">{label}</span><span className="mt-0.5 block text-[11px] text-slate-500">{id === 'tyre' ? 'Punctures, flat tyres, stuck wheels' : 'Starting, battery, engine or gearbox'}</span></span>
                  </button>;
                })}
              </div>
            </fieldset>

            {vehicleService(form.serviceType) && (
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
                <fieldset className="sm:col-span-2">
                  <legend className="text-xs font-bold text-slate-600 dark:text-slate-300">Choose the closest problem</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(isTyreSelected
                      ? [['puncture', 'Puncture'], ['flat-tyre', 'Flat tyre'], ['stuck-wheel', 'Wheel is stuck'], ['spare-wheel', 'Fit a spare wheel'], ['multiple-tyres', 'More than one tyre'], ['other', 'Other tyre problem']]
                      : [['engine-no-start', 'Engine will not start'], ['gearbox', 'Gearbox or gears'], ['battery', 'Battery or jump-start'], ['overheating', 'Engine overheating'], ['brakes', 'Brake problem'], ['clutch', 'Clutch problem'], ['electrical', 'Electrical fault'], ['engine-repair', 'Engine repair'], ['other', 'Other car problem']]
                    ).map(([value, label]) => {
                      const selected = form.issueType === value;
                      return <button key={value} type="button" aria-pressed={selected} onClick={() => setForm((current) => ({ ...current, issueType: value }))} className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${selected ? 'border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/30 dark:text-rose-200' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900'}`}>{isTyreSelected && <span aria-hidden="true" className="mr-1.5 text-base">{tyreEmojis[value]}</span>}{label}</button>;
                    })}
                  </div>
                </fieldset>
              </div>
            )}

            {isTyreSelected && form.vehicleType !== 'motorcycle' && (
              <fieldset className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-gray-700 dark:bg-gray-800/50">
                <legend className="px-1 text-xs font-black text-slate-800 dark:text-white">Help the tyre professional arrive prepared</legend>
                <p className="mb-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">These details help them decide what tools or parts to bring and prepare a clearer quote.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Spare wheel
                    <select value={form.spareWheelStatus} onChange={(event) => setForm((current) => ({ ...current, spareWheelStatus: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950">
                      <option value="available">Yes, I have one</option><option value="not-available">No</option><option value="not-sure">I’m not sure</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Locking wheel nut key
                    <select value={form.wheelLockKeyStatus} onChange={(event) => setForm((current) => ({ ...current, wheelLockKeyStatus: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950">
                      <option value="available">Yes, I have one</option><option value="not-available">No</option><option value="not-sure">I’m not sure</option>
                    </select>
                  </label>
                </div>
              </fieldset>
            )}

            {isTyreSelected && (
              <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/70 dark:bg-amber-950/30">
                <p className="text-xs font-black text-amber-950 dark:text-amber-100"><span aria-hidden="true">⚠️ </span>Stay safe while you wait</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200">{tyreSafetyCopy(form.issueType)} If you are in immediate danger, contact local emergency services; LoopOut does not dispatch emergency responders.</p>
              </aside>
            )}

            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              {form.issueType === 'other' ? 'Describe the problem' : 'More details (optional)'}
              <textarea
                required={form.issueType === 'other'}
                maxLength={1200}
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={form.issueType === 'other' ? 'Briefly explain what has happened.' : 'Add anything else that may help the provider.'}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                if (form.issueType === 'other' && !form.description.trim()) {
                  setError('Please describe the problem so the right professional can respond.');
                  return;
                }
                setError('');
                setRequestStep(2);
              }}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-3 text-sm font-black text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              Continue to location
            </button>
            </>}

            {requestStep === 2 && <>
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

            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">2. Where is your vehicle?</p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Use GPS or set the pin on the map. If GPS is unavailable, enter an address and place the pin manually.</p>
            </div>

            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              {vehicleService(form.serviceType) ? 'Where is the vehicle?' : 'Service address'}
              <input
                required
                maxLength={500}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder={vehicleService(form.serviceType) ? 'Road, landmark, suburb and city' : 'Street, suburb and city'}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"
              />
            </label>

            <section
              aria-label={vehicleService(form.serviceType) ? 'Vehicle assistance pickup map' : 'Service location map'}
              className="space-y-2"
            >
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {pickupCoords
                  ? 'Location pin set. Check the map and address below; move the pin or edit the address if it is not right.'
                  : vehicleService(form.serviceType)
                    ? 'Set your exact vehicle location on the map. You can search, tap, or drag the pin.'
                    : 'Pin the service location so nearby workers are matched to the same place as your address.'}
              </p>
              <ShuttleDestinationPicker
                value={pickupCoords}
                onChange={setPickupCoords}
                inline
                destinationName={form.address || (vehicleService(form.serviceType) ? 'your vehicle' : 'the service location')}
                pinLabel={vehicleService(form.serviceType) ? 'Vehicle location pin' : 'Service location pin'}
                dialogTitle={vehicleService(form.serviceType) ? 'Pin your vehicle location' : 'Pin the service location'}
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
                useLocationLabel={vehicleService(form.serviceType) ? 'Use vehicle location' : 'Use service location'}
              />
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-gray-700 dark:bg-gray-800">
                <p className="text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Location to send</p>
                <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">{form.address.trim() || 'No address entered'}</p>
                {pickupCoords && <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Map pin: {pickupCoords.lat.toFixed(5)}, {pickupCoords.lng.toFixed(5)}</p>}
                {!pickupCoords && <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-300">No map pin selected yet. Set one on the map before sending.</p>}
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">The address and map pin are both sent. Make sure they point to the same place; move the pin or edit the address to correct them.</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {vehicleService(form.serviceType)
                    ? 'Nearby approved professionals are matched to your request. Only the professional who accepts can see your exact pin after you approve their quote.'
                    : 'Nearby workers are matched to your request. The worker who accepts can see your exact service location.'}
                </p>
              </div>
            </section>

            {vehicleService(form.serviceType) ? (
              <p className="flex items-start gap-2 text-[11px] text-slate-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Only identity-verified {isTyreSelected ? 'tyre professionals' : 'car mechanics'} receive this request. Approve their quotation in the Requested tab before they travel.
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

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">After you send the request, track replies in <strong>Your requests</strong>. For roadside help, the professional must send a quote and you must approve it before they travel.</p>
            <button
              disabled={busy}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {vehicleService(form.serviceType) ? <Truck className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              {busy ? 'Finding nearby help…' : isTyreSelected ? 'Request tyre help now' : form.serviceType === 'mechanic' ? 'Request a car mechanic' : 'Find nearby workers'}
            </button>
            <button type="button" onClick={() => { setError(''); setRequestStep(1); }} className="min-h-[44px] w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:text-slate-200 dark:hover:bg-gray-800">Back to problem details</button>
            </>}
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
                      {requesterProgressLabel(job)}
                    </span>
                  </div>
                  {!CLOSED_STATUSES.has(job.status) && (
                    <Link to={`/contact?bookingId=${job._id}`} className="inline-flex min-h-11 items-center text-xs font-bold text-blue-700 dark:text-blue-300">Get request help</Link>
                  )}
                  {vehicleService(job.serviceType) && (
                    <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                      {vehicleLabel(job.vehicleType)} · {issueLabelFor(job)}
                    </p>
                  )}
                  {job.serviceType === 'tyre' && job.vehicleType !== 'motorcycle' && (
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Spare wheel: {readinessLabel(job.spareWheelStatus)} · Locking wheel nut key: {readinessLabel(job.wheelLockKeyStatus)}</p>
                  )}
                  {job.description && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{job.description}</p>}
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{job.address}</p>
                  <p role="status" className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-[11px] leading-relaxed text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">{requesterNextAction(job)}</p>
                  {vehicleService(job.serviceType) && <RoadsideRequestProgress job={job} role="customer" api={api} onUpdated={refresh} />}
                  {job.status === 'searching' && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Still waiting? You can ask more nearby professionals. Your request details and map pin stay the same.</p>}
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock3 className="h-3.5 w-3.5" />
                    {vehicleService(job.serviceType)
                      ? `Requested ${new Date(job.createdAt || job.scheduledFor).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                      : `Scheduled ${new Date(job.scheduledFor).toLocaleString()}`}
                  </p>
                  {job.acceptedBy && (
                    <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Accepted by{' '}
                      {job.acceptedBy.tyreProviderName || job.acceptedBy.mechanicProviderName || job.acceptedBy.username || 'a local worker'}
                      {job.acceptedBy.phone ? ` · ${job.acceptedBy.phone}` : ''}
                    </p>
                  )}
                  {vehicleService(job.serviceType) && job.acceptedBy && (
                    <RiderTyreQuote
                      job={job}
                      busy={busy}
                      onRespond={(action) => respondToQuote(job._id, action)}
                    />
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {vehicleService(job.serviceType) && job.acceptedBy && mapsDirectionsUrl(job) && (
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
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => followUp(job)}
                          className="min-h-[44px] rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {busy ? 'Sending…' : job.radiusKm >= 50 ? 'Check for new nearby professionals' : `Search wider · ${nextFollowUpRadius(job)} km`}
                        </button>
                        {!vehicleService(job.serviceType) && <button
                          type="button"
                          disabled={busy}
                          onClick={() => cancel(job._id)}
                          className="min-h-[44px] rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300"
                        >
                          Cancel request
                        </button>}
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'requests' && (
          <div className="space-y-4">
            <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
              <div>
                <h2 className="font-black text-slate-900 dark:text-white">Provide help</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">Create a separate profile for each service you provide. Approved profiles can receive nearby requests when you are online.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => setShowTyreProfileForm(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-100 dark:hover:bg-gray-800">
                  <Truck className="h-4 w-4 text-rose-600" />{tyreProfile ? 'Edit tyre profile' : 'Set up tyre profile'}
                </button>
                <button type="button" onClick={() => setShowMechanicProfileForm(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-100 dark:hover:bg-gray-800">
                  <Wrench className="h-4 w-4 text-rose-600" />{mechanicProfile ? 'Edit mechanic profile' : 'Set up mechanic profile'}
                </button>
              </div>
              {vehicleProfilesLoaded && (tyreProfile || mechanicProfile || availability.online) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-gray-800">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{availability.online ? 'You are online' : 'You are offline'}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-300">{availability.online ? `Receiving requests for ${availability.serviceTypes.map(labelFor).join(', ') || 'approved profiles'}.` : 'Go online to receive requests for your approved profiles.'}</p>
                  </div>
                  <button type="button" onClick={toggleOnline} disabled={busy} aria-pressed={availability.online} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black text-white disabled:opacity-60 ${availability.online ? 'bg-slate-800 hover:bg-slate-900' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
                    <Power className="h-4 w-4" />{busy ? 'Updating…' : availability.online ? 'Go offline' : 'Go online'}
                  </button>
                </div>
              )}
              {!vehicleProfilesLoaded && <p className="text-xs text-slate-500">Checking your provider profiles…</p>}
            </section>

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
                      : 'Set up and approve a provider profile, then go online here to receive nearby requests.'}
                  </p>
                </div>
              </div>
              {(availability.serviceTypes.includes('tyre') || availability.serviceTypes.includes('mechanic')) && currentUser?.kycStatus !== 'verified' && (
                <Link
                  to="/verification"
                  className="text-xs font-bold text-amber-700 underline dark:text-amber-300"
                >
                  Verify identity for roadside vehicle jobs
                </Link>
              )}
            </section>

            <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-6">
              <h2 className="font-black text-slate-900 dark:text-white">Incoming service requests</h2>
              {!workerJobs.length && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {availability.online
                    ? 'You are online and ready. New matching requests will appear here.'
                    : 'Set up an approved provider profile and go online to receive nearby service requests.'}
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
                    {vehicleService(job.serviceType) && (
                      <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                        {vehicleLabel(job.vehicleType)} · {issueLabelFor(job)}
                      </p>
                    )}
                    {job.serviceType === 'tyre' && job.vehicleType !== 'motorcycle' && (
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Spare wheel: {readinessLabel(job.spareWheelStatus)} · Locking wheel nut key: {readinessLabel(job.wheelLockKeyStatus)}</p>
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
                        Accept request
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
                      {!CLOSED_STATUSES.has(job.status) && (
                        <Link to={`/contact?bookingId=${job._id}`} className="inline-flex min-h-11 items-center text-xs font-bold text-blue-700 dark:text-blue-300">Get request help</Link>
                      )}
                      {vehicleService(job.serviceType) && (
                        <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                          {vehicleLabel(job.vehicleType)} · {issueLabelFor(job)}
                        </p>
                      )}
                      {job.serviceType === 'tyre' && job.vehicleType !== 'motorcycle' && (
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Spare wheel: {readinessLabel(job.spareWheelStatus)} · Locking wheel nut key: {readinessLabel(job.wheelLockKeyStatus)}</p>
                      )}
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {job.address} · {job.description}
                      </p>
                      {vehicleService(job.serviceType) && <RoadsideRequestProgress job={job} role="provider" api={api} onUpdated={refresh} />}
                      {vehicleService(job.serviceType) && (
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
                        {vehicleService(job.serviceType) && mapsDirectionsUrl(job) && (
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
                          (!vehicleService(job.serviceType) || job.quoteStatus === 'approved') && (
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
                        {vehicleService(job.serviceType) &&
                          job.status === 'accepted' &&
                          job.quoteStatus !== 'approved' && (
                            <p className="w-full text-xs font-semibold text-amber-700 dark:text-amber-300">
                              Wait for the rider to approve the quote before travelling.
                            </p>
                          )}
                        {(vehicleService(job.serviceType)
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
                          ? ` · ${job.acceptedBy.tyreProviderName || job.acceptedBy.mechanicProviderName || job.acceptedBy.username || 'Worker'}`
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
                        {requesterProgressLabel(job)}
                      </span>
                    </div>
                  </div>
                  {vehicleService(job.serviceType) && (
                    <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                      {vehicleLabel(job.vehicleType)} · {issueLabelFor(job)}
                      {job.quoteAmount ? ` · ${formatQuoteAmount(job.quoteAmount)}` : ''}
                    </p>
                  )}
                  {job.serviceType === 'tyre' && job.vehicleType !== 'motorcycle' && (
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Spare wheel: {readinessLabel(job.spareWheelStatus)} · Locking wheel nut key: {readinessLabel(job.wheelLockKeyStatus)}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {job.address} · {job.description}
                  </p>
                  {vehicleService(job.serviceType) && job._viewerRole === 'customer' && <RoadsideRequestProgress job={job} role="customer" api={api} onUpdated={refresh} />}
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock3 className="h-3.5 w-3.5" />
                    {new Date(job.updatedAt || job.completedAt || job.scheduledFor).toLocaleString()}
                  </p>
                  {job.status === 'unmatched' && job._viewerRole === 'customer' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => followUp(job)}
                      className="mt-3 min-h-[44px] rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {busy ? 'Searching…' : job.radiusKm >= 50 ? 'Check for new nearby professionals' : `Try a wider search · ${nextFollowUpRadius(job)} km`}
                    </button>
                  )}
                  {job._viewerRole === 'customer' && job.status === 'unmatched' && vehicleService(job.serviceType) && (
                    <button
                      type="button"
                      onClick={() => {
                        setForm((current) => ({
                          ...current,
                          serviceType: job.serviceType,
                          vehicleType: job.vehicleType || 'car',
                          issueType: job.issueType || (job.serviceType === 'mechanic' ? 'engine-no-start' : 'puncture'),
                          spareWheelStatus: job.spareWheelStatus || 'not-sure',
                          wheelLockKeyStatus: job.wheelLockKeyStatus || 'not-sure',
                          description: job.description || '',
                          address: job.address || '',
                        }));
                        const latitude = Number(job.latitude);
                        const longitude = Number(job.longitude);
                        setPickupCoords(Number.isFinite(latitude) && Number.isFinite(longitude) ? { lat: latitude, lng: longitude } : null);
                        const next = new URLSearchParams(searchParams);
                        next.set('service', job.serviceType);
                        next.delete('view');
                        setSearchParams(next);
                      }}
                      className="mt-3 min-h-10 rounded-lg border border-rose-200 px-3 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/30"
                    >
                      Try again with these details
                    </button>
                  )}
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
              setNotice('Tyre profile saved. You can now go online to receive tyre requests.');
              setShowTyreProfileForm(false);
              refresh();
            }}
          />
        )}
        {showMechanicProfileForm && (
          <MechanicProviderRegistration
            embedded
            onClose={() => setShowMechanicProfileForm(false)}
            onSaved={() => {
              setNotice('Mechanic profile saved. You can now go online to receive car repair requests.');
              setShowMechanicProfileForm(false);
              refresh();
            }}
          />
        )}
      </div>
    </main>
  );
}
