import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, Check, MapPin, ShieldCheck, Wrench, X } from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { updateUserSuccess } from '../redux/user/userSlice';
import { reverseGeocodeArea } from '../utils/geocoding';

const VEHICLES = [
  ['car', 'Car'], ['bakkie', 'Bakkie / SUV'], ['truck', 'Truck'], ['motorcycle', 'Motorcycle'], ['other', 'Other'],
];
const ISSUES = [
  ['puncture', 'Puncture repair'], ['flat-tyre', 'Flat tyre'], ['stuck-wheel', 'Stuck wheel'],
  ['spare-wheel', 'Fit a spare'], ['multiple-tyres', 'Multiple tyres'], ['other', 'Other tyre help'],
];

const emptyProfile = (name = '') => ({ businessName: name, description: '', serviceArea: '', vehicleTypes: [], issueTypes: [] });

export default function TyreProviderRegistration({ embedded = false, onClose, onSaved }) {
  const { currentUser } = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [kycStatus, setKycStatus] = useState(currentUser?.kycStatus || 'unverified');
  const [kycReviewNote, setKycReviewNote] = useState('');
  const [verificationStatusLoaded, setVerificationStatusLoaded] = useState(false);
  const [form, setForm] = useState(() => emptyProfile(currentUser?.username || ''));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [hasProfile, setHasProfile] = useState(false);

  useEffect(() => {
    if (!embedded) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [embedded]);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    Promise.all([
      authenticatedFetch('/api/verification/status').then((response) => response.json().catch(() => ({})).then((data) => ({ response, data }))),
      authenticatedFetch('/api/work-now/tyre-profile').then((response) => response.json().catch(() => ({})).then((data) => ({ response, data }))),
    ])
      .then(([verificationResult, profileResult]) => {
        if (!active) return;
        if (!verificationResult.response.ok) throw new Error(verificationResult.data.message || 'Could not check your identity review status.');
        if (profileResult.response.status === 404) {
          throw new Error('Tyre-assistance registration is not live on the connected backend server yet. Deploy the updated API server and try again.');
        }
        if (!profileResult.response.ok) throw new Error(profileResult.data.message || 'Could not load your tyre-assistance profile.');
        const status = verificationResult.data.kycStatus || 'unverified';
        setKycStatus(status);
        setKycReviewNote(verificationResult.data.kycReviewNote || '');
        setVerificationStatusLoaded(true);
        if (currentUser.kycStatus !== status) dispatch(updateUserSuccess({ ...currentUser, kycStatus: status, kycReviewNote: verificationResult.data.kycReviewNote || '' }));
        const { profile } = profileResult.data;
        if (profile) {
          setForm({
            businessName: profile.businessName || currentUser.username || '',
            description: profile.description || '',
            serviceArea: profile.serviceArea || '',
            vehicleTypes: profile.vehicleTypes || [],
            issueTypes: profile.issueTypes || [],
          });
          setHasProfile(true);
        }
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser?._id, currentUser?.id]);

  const toggleSelection = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: current[field].includes(value) ? current[field].filter((item) => item !== value) : [...current[field], value],
    }));
  };

  const useGpsForServiceArea = async () => {
    setLocationBusy(true);
    setError('');
    try {
      if (!navigator.geolocation) throw new Error('GPS is not available on this device. Enter your service area manually.');
      const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
        resolve,
        (geoError) => reject(new Error(geoError.code === 1 ? 'Allow location access to fill your service area, or enter it manually.' : 'Could not get your GPS location. Check location settings and try again.')),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
      ));
      const area = await reverseGeocodeArea(position.coords.latitude, position.coords.longitude);
      if (!area) throw new Error('Could not identify the nearby area. Please enter your service area manually.');
      setForm((current) => ({ ...current, serviceArea: area }));
    } catch (locationError) {
      setError(locationError.message || 'Could not use your GPS location.');
    } finally {
      setLocationBusy(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setSuccess('');
    try {
      const response = await authenticatedFetch('/api/work-now/tyre-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) {
        throw new Error('Tyre-assistance registration is not live on the connected backend server yet. Deploy the updated API server and try again.');
      }
      if (response.status === 403) {
        const statusResponse = await authenticatedFetch('/api/verification/status');
        const statusData = await statusResponse.json().catch(() => ({}));
        if (statusResponse.ok) {
          setKycStatus(statusData.kycStatus || 'unverified');
          setKycReviewNote(statusData.kycReviewNote || '');
          setVerificationStatusLoaded(true);
          dispatch(updateUserSuccess({ ...currentUser, kycStatus: statusData.kycStatus || 'unverified', kycReviewNote: statusData.kycReviewNote || '' }));
        }
        throw new Error(data.message || 'Identity verification is still awaiting review. Refresh this page after an administrator approves it.');
      }
      if (!response.ok) throw new Error(data.message || 'Could not save the tyre-assistance profile.');
      setHasProfile(true);
      setSuccess('Profile saved. Go to Work Now and switch on availability when you are ready for requests.');
      onSaved?.(data.profile);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };

  if (!currentUser) return <main className="mx-auto max-w-xl px-5 py-20 text-center"><h1 className="text-2xl font-black">Register as a tyre professional</h1><p className="mt-2 text-sm text-slate-500">Sign in to create your provider profile.</p><button type="button" onClick={() => navigate('/sign-in')} className="mt-5 rounded-xl bg-rose-600 px-5 py-3 font-bold text-white">Sign in</button></main>;

  const PageShell = embedded ? 'div' : 'main';
  return (
    <PageShell
      role={embedded ? 'dialog' : undefined}
      aria-modal={embedded ? 'true' : undefined}
      aria-label={embedded ? 'Tyre provider profile' : undefined}
      onClick={embedded ? (event) => { if (event.target === event.currentTarget) onClose?.(); } : undefined}
      className={embedded ? 'fixed inset-0 z-[200] flex h-[100dvh] items-stretch justify-center overflow-hidden bg-slate-950/65 p-0 dark:bg-black/75 sm:items-center sm:overflow-y-auto sm:p-5 scrollbar-hide' : 'min-h-screen bg-slate-50 px-4 py-6 pb-10 dark:bg-gray-950 sm:px-6 sm:py-8'}
    >
      <div onClick={embedded ? (event) => event.stopPropagation() : undefined} className={`mx-auto w-full max-w-2xl space-y-6 ${embedded ? 'flex h-[100dvh] min-h-0 flex-col overflow-hidden rounded-none bg-slate-50 px-4 pt-[max(1rem,env(safe-area-inset-top))] shadow-2xl dark:bg-gray-950 sm:my-auto sm:h-[94dvh] sm:max-h-[94dvh] sm:rounded-3xl sm:p-6' : ''}`}>
        <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 pb-4 dark:border-gray-800">
          {embedded ? <button type="button" onClick={onClose} aria-label="Close tyre profile" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><X className="h-5 w-5" /></button> : <Link to="/work-now" aria-label="Back to Work Now" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><ArrowLeft className="h-5 w-5" /></Link>}
          <h1 className="min-w-0 flex-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Mobile tyre assistance</h1>
        </header>

        <div className={embedded ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] scrollbar-hide' : undefined}>
        {!verificationStatusLoaded && !loading ? (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/30"><h2 className="font-bold text-rose-900 dark:text-rose-200">Could not check verification status</h2><p role="alert" className="mt-1 text-sm text-rose-800 dark:text-rose-300">{error || 'Refresh the page to check your account review again.'}</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-lg bg-rose-700 px-4 py-2 text-sm font-bold text-white">Refresh status</button></section>
        ) : kycStatus === 'pending' ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" /><div><h2 className="font-bold text-amber-900 dark:text-amber-200">Identity review in progress</h2><p className="mt-1 text-sm text-amber-800 dark:text-amber-300">Your documents were submitted. A LoopOut administrator must approve them before the tyre provider form can be saved. You do not need to submit them again.</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-lg border border-amber-700 px-4 py-2 text-sm font-bold text-amber-900 dark:border-amber-300 dark:text-amber-200">Check review status again</button></div></div></section>
        ) : kycStatus === 'rejected' ? (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/30"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-300" /><div><h2 className="font-bold text-rose-900 dark:text-rose-200">Identity changes requested</h2><p className="mt-1 text-sm text-rose-800 dark:text-rose-300">{kycReviewNote || 'Please update your identity submission so LoopOut can review it again.'}</p><Link to="/verification" state={{ returnTo: '/tyre-assist/register' }} className="mt-3 inline-flex rounded-lg bg-rose-700 px-4 py-2 text-sm font-bold text-white">Update identity documents</Link></div></div></section>
        ) : kycStatus !== 'verified' ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" /><div><h2 className="font-bold text-amber-900 dark:text-amber-200">Identity verification required</h2><p className="mt-1 text-sm text-amber-800 dark:text-amber-300">LoopOut verifies tyre professionals before they can receive roadside requests.</p><Link to="/verification" state={{ returnTo: '/tyre-assist/register' }} className="mt-3 inline-flex rounded-lg bg-amber-800 px-4 py-2 text-sm font-bold text-white dark:bg-amber-200 dark:text-amber-950">Verify your identity</Link></div></div></section>
        ) : loading ? <p className="rounded-2xl bg-white p-5 text-sm text-slate-500 dark:bg-gray-900">Loading your provider profile…</p> : (
          <form onSubmit={saveProfile} className="space-y-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-7">
            <div className="flex items-center gap-3"><div className="rounded-xl bg-rose-50 p-3 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"><Wrench className="h-5 w-5" /></div><div><h2 className="font-black text-slate-900 dark:text-white">{hasProfile ? 'Update your provider profile' : 'Create your provider profile'}</h2><p className="text-xs text-slate-500">Customers see this information when a request is assigned.</p></div></div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Professional or business name<input required minLength={2} maxLength={100} value={form.businessName} onChange={(event) => setForm({ ...form, businessName: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="Your name or business name" /></label>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Areas you serve<input required minLength={2} maxLength={180} value={form.serviceArea} onChange={(event) => setForm({ ...form, serviceArea: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="Suburbs, towns, or service region" /></label>
            <div className="-mt-3 space-y-1.5"><button type="button" onClick={useGpsForServiceArea} disabled={locationBusy || loading || saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-800"><MapPin className="h-4 w-4 text-rose-600" />{locationBusy ? 'Finding your area…' : 'Use my current GPS location'}</button><p className="text-[11px] text-slate-500">GPS fills the area name only. Your live coordinates are shared for dispatch only while you are online.</p></div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Short service description<textarea required minLength={12} maxLength={800} rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="Describe your roadside tyre repair experience and services." /></label>
            <fieldset><legend className="text-sm font-semibold text-slate-700 dark:text-slate-200">Vehicles you can help</legend><div className="mt-2 flex flex-wrap gap-2">{VEHICLES.map(([value, label]) => { const selected = form.vehicleTypes.includes(value); return <button type="button" key={value} aria-pressed={selected} onClick={() => toggleSelection('vehicleTypes', value)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold ${selected ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200'}`}>{selected && <Check className="h-3.5 w-3.5" />}{label}</button>; })}</div></fieldset>
            <fieldset><legend className="text-sm font-semibold text-slate-700 dark:text-slate-200">Tyre issues you handle</legend><div className="mt-2 flex flex-wrap gap-2">{ISSUES.map(([value, label]) => { const selected = form.issueTypes.includes(value); return <button type="button" key={value} aria-pressed={selected} onClick={() => toggleSelection('issueTypes', value)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold ${selected ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200'}`}>{selected && <Check className="h-3.5 w-3.5" />}{label}</button>; })}</div></fieldset>
            <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-gray-800 dark:text-gray-300"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Your identity must be verified before saving. Your live location is shared with LoopOut only while you are online; a rider’s exact pickup pin is shown after they approve your quote.</p>
            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
            {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">{success}</p>}
            <div className={`flex flex-wrap gap-3 ${embedded ? 'sticky bottom-0 -mx-5 -mb-5 mt-2 border-t border-slate-200 bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur dark:border-gray-700 dark:bg-gray-900/95' : ''}`}><button type="submit" disabled={saving || loading} className="min-h-11 flex-1 rounded-xl bg-rose-600 px-5 py-3 text-sm font-black text-white disabled:opacity-50">{saving ? 'Saving…' : hasProfile ? 'Save profile changes' : 'Register as a tyre professional'}</button>{hasProfile && <Link to="/work-now" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 dark:border-gray-700 dark:text-gray-200">Go to Work Now</Link>}</div>
          </form>
        )}
        </div>
      </div>
    </PageShell>
  );
}
