import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, Check, MapPin, ShieldCheck, Wrench, X } from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { updateUserSuccess } from '../redux/user/userSlice';
import { reverseGeocodeArea } from '../utils/geocoding';

const VEHICLES = [['car', 'Car'], ['bakkie', 'Bakkie / SUV'], ['truck', 'Truck'], ['motorcycle', 'Motorcycle'], ['other', 'Other vehicle']];
const REPAIRS = [['engine-no-start', 'Engine will not start'], ['gearbox', 'Gearbox or gears not working'], ['battery', 'Battery or jump-start'], ['overheating', 'Engine overheating'], ['brakes', 'Brake problem'], ['clutch', 'Clutch problem'], ['electrical', 'Electrical fault'], ['engine-repair', 'Engine repair'], ['other', 'Other car problem']];

export default function MechanicProviderRegistration({ embedded = false, onClose, onSaved }) {
  const { currentUser } = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [status, setStatus] = useState(currentUser?.kycStatus || 'unverified');
  const [form, setForm] = useState({ businessName: currentUser?.username || '', description: '', serviceArea: '', vehicleTypes: [], issueTypes: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [hasProfile, setHasProfile] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!embedded) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [embedded]);

  useEffect(() => {
    if (!currentUser) { setLoading(false); return undefined; }
    let active = true;
    Promise.all([
      authenticatedFetch('/api/verification/status').then((response) => response.json().then((data) => ({ response, data }))),
      authenticatedFetch('/api/work-now/mechanic-profile').then((response) => response.json().then((data) => ({ response, data }))),
    ]).then(([verification, profileResult]) => {
      if (!active) return;
      if (!verification.response.ok) throw new Error(verification.data.message || 'Could not check identity verification.');
      if (!profileResult.response.ok) throw new Error(profileResult.data.message || 'Could not load your mechanic profile.');
      const kycStatus = verification.data.kycStatus || 'unverified';
      setStatus(kycStatus);
      if (currentUser.kycStatus !== kycStatus) dispatch(updateUserSuccess({ ...currentUser, kycStatus, kycReviewNote: verification.data.kycReviewNote || '' }));
      const profile = profileResult.data.profile;
      if (profile) {
        setForm({ businessName: profile.businessName || '', description: profile.description || '', serviceArea: profile.serviceArea || '', vehicleTypes: profile.vehicleTypes || [], issueTypes: profile.issueTypes || [] });
        setHasProfile(true);
      }
    }).catch((err) => { if (active) setError(err.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser?._id, currentUser?.id]);

  const toggle = (field, value) => setForm((current) => ({ ...current, [field]: current[field].includes(value) ? current[field].filter((item) => item !== value) : [...current[field], value] }));
  const useGps = async () => {
    setLocationBusy(true); setError('');
    try {
      if (!navigator.geolocation) throw new Error('GPS is unavailable. Enter your service area manually.');
      const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Could not get your GPS location. Check location settings and try again.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }));
      const area = await reverseGeocodeArea(position.coords.latitude, position.coords.longitude);
      if (!area) throw new Error('Could not identify your area. Enter it manually.');
      setForm((current) => ({ ...current, serviceArea: area }));
    } catch (err) { setError(err.message); } finally { setLocationBusy(false); }
  };
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('');
    try {
      const response = await authenticatedFetch('/api/work-now/mechanic-profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not save your mechanic profile.');
      setHasProfile(true); setSuccess('Mechanic profile saved. Go online when you are ready for nearby requests.'); onSaved?.(data.profile);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  if (!currentUser) return <main className="mx-auto max-w-xl px-5 py-20 text-center"><h1 className="text-2xl font-black">Register as a car mechanic</h1><p className="mt-2 text-sm text-slate-500">Sign in to create your provider profile.</p><button onClick={() => navigate('/sign-in')} className="mt-5 rounded-xl bg-rose-600 px-5 py-3 font-bold text-white">Sign in</button></main>;

  return <div role={embedded ? 'dialog' : undefined} aria-modal={embedded ? 'true' : undefined} aria-label={embedded ? 'Car mechanic profile' : undefined} onClick={embedded ? (event) => { if (event.target === event.currentTarget) onClose?.(); } : undefined} className={embedded ? 'fixed inset-0 z-[200] flex h-[100dvh] items-stretch justify-center overflow-hidden bg-slate-950/65 p-0 dark:bg-black/75 sm:items-center sm:overflow-y-auto sm:p-5 scrollbar-hide' : 'min-h-screen bg-slate-50 px-4 py-6 dark:bg-gray-950'}>
    <div onClick={embedded ? (event) => event.stopPropagation() : undefined} className={`mx-auto w-full max-w-2xl ${embedded ? 'flex h-[100dvh] min-h-0 flex-col overflow-hidden rounded-none bg-slate-50 px-4 pt-[max(1rem,env(safe-area-inset-top))] shadow-2xl dark:bg-gray-950 sm:my-auto sm:h-[94dvh] sm:max-h-[94dvh] sm:rounded-3xl sm:p-6' : ''}`}>
      <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 pb-4 dark:border-gray-800">{embedded ? <button type="button" onClick={onClose} aria-label="Close mechanic profile" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border bg-white dark:border-gray-700 dark:bg-gray-900"><X className="h-5 w-5" /></button> : <Link to="/work-now" aria-label="Back to Work Now" className="inline-flex h-10 w-10 items-center justify-center rounded-full border bg-white dark:border-gray-700 dark:bg-gray-900"><ArrowLeft className="h-5 w-5" /></Link>}<h1 className="min-w-0 flex-1 text-2xl font-bold text-slate-950 dark:text-white">Car mechanic</h1></header>
      <div className={embedded ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] scrollbar-hide' : undefined}>
      {loading ? <p className="mt-5 rounded-2xl bg-white p-5 text-sm text-slate-500 dark:bg-gray-900">Loading your profile…</p> : status !== 'verified' ? <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30"><div className="flex gap-3"><ShieldCheck className="h-5 w-5 shrink-0 text-amber-700"/><div><h2 className="font-bold text-amber-900 dark:text-amber-200">Identity verification required</h2><p className="mt-1 text-sm text-amber-800 dark:text-amber-300">LoopOut verifies mechanics before they receive roadside requests.</p><Link to="/verification" state={{ returnTo: '/mechanic-assist/register' }} className="mt-3 inline-flex rounded-lg bg-amber-800 px-4 py-2 text-sm font-bold text-white">Verify your identity</Link></div></div></section> : <form onSubmit={save} className="mt-5 space-y-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-800 sm:p-7">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-rose-50 p-3 text-rose-600"><Wrench className="h-5 w-5"/></div><div><h2 className="font-black text-slate-900 dark:text-white">{hasProfile ? 'Update your mechanic profile' : 'Create your mechanic profile'}</h2><p className="text-xs text-slate-500">You must approve a request quote before travelling.</p></div></div>
        <label className="block text-sm font-semibold">Professional or business name<input required minLength={2} maxLength={100} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"/></label>
        <label className="block text-sm font-semibold">Areas you serve<input required minLength={2} maxLength={180} value={form.serviceArea} onChange={(e) => setForm({ ...form, serviceArea: e.target.value })} placeholder="Suburbs, towns, or service region" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"/></label>
        <div><button type="button" onClick={useGps} disabled={locationBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold dark:border-gray-700"><MapPin className="h-4 w-4 text-rose-600"/>{locationBusy ? 'Finding your area…' : 'Use my current GPS location'}</button></div>
        <label className="block text-sm font-semibold">Short service description<textarea required minLength={12} maxLength={800} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe your car repair experience." className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-gray-700 dark:bg-gray-950"/></label>
        {[['vehicleTypes', 'Vehicles you can help', VEHICLES], ['issueTypes', 'Repairs you handle', REPAIRS]].map(([field, title, choices]) => <fieldset key={field}><legend className="text-sm font-semibold">{title}</legend><div className="mt-2 flex flex-wrap gap-2">{choices.map(([value, label]) => { const selected = form[field].includes(value); return <button type="button" key={value} aria-pressed={selected} onClick={() => toggle(field, value)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold ${selected ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200'}`}>{selected && <Check className="h-3.5 w-3.5"/>}{label}</button>; })}</div></fieldset>)}
        <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-gray-800 dark:text-gray-300"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600"/>Riders approve your quote before your exact pickup pin is shared and before you travel.</p>
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
        <div className={`flex ${embedded ? 'sticky bottom-0 -mx-5 -mb-5 mt-2 border-t border-slate-200 bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur dark:border-gray-700 dark:bg-gray-900/95' : ''}`}><button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-rose-600 px-5 py-3 text-sm font-black text-white disabled:opacity-50">{busy ? 'Saving…' : hasProfile ? 'Save profile changes' : 'Register as a car mechanic'}</button></div>
      </form>}
      </div>
    </div>
  </div>;
}
