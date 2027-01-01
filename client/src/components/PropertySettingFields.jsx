import React, { useState } from 'react';
import { uploadFiles } from '../services/upload.service';

export const propertySettingLabels = {
  village: 'Village', rural: 'Rural area', farm: 'Farm', suburban: 'Suburban area', urban: 'Town or city',
};
export const ruralFeatureOptions = ['Cattle', 'Goats', 'Chickens', 'Sheep', 'Crop fields', 'Gardens', 'Village views', 'Farm activities', 'Nature trails', 'Wildlife viewing', 'Starry skies', 'Solar lighting', 'Natural daylight', 'Camping area', 'River or dam nearby', 'Mountain views', 'Outdoor seating', 'Campfire area', 'Hiking', 'Birdwatching', 'Fishing', 'Farm tours', 'Village walks', 'Stargazing'];
export const isRuralSetting = value => ['village', 'rural', 'farm'].includes(value);
export const ruralFeatureIcon = feature => ({ Cattle: '🐄', Goats: '🐐', Chickens: '🐔', Sheep: '🐑', Hiking: '🥾', 'Nature trails': '🌿', 'Wildlife viewing': '🦌', Birdwatching: '🦜', Fishing: '🎣', Stargazing: '🔭', 'Starry skies': '🌌', 'Solar lighting': '☀️', 'Natural daylight': '🌤️', 'Camping area': '⛺', 'Campfire area': '🔥', 'Farm tours': '🚜', 'Village walks': '🏘️', 'Mountain views': '⛰️' }[feature] || '🌱');

export default function PropertySettingFields({ setting = '', features = [], featureDetails = [], pricingBasis = 'per_room', pricePeriod, onChange, onUploadStateChange }) {
  const [uploadingFeature, setUploadingFeature] = useState('');
  const [uploadError, setUploadError] = useState('');
  const updateDetail = (feature, patch) => {
    const existing = featureDetails.find(item => item.feature === feature) || { feature, description: '', photos: [] };
    onChange({ ruralFeatureDetails: [...featureDetails.filter(item => item.feature !== feature), { ...existing, ...patch }] });
  };
  const addPhotos = async (feature, files) => {
    const photos = featureDetails.find(item => item.feature === feature)?.photos || [];
    const selected = Array.from(files || []);
    if (!selected.length) return;
    const imageExtensions = /\.(avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i;
    if (selected.length + photos.length > 12 || selected.some(file => (!file.type.startsWith('image/') && !imageExtensions.test(file.name)) || file.size > 12 * 1024 * 1024)) {
      setUploadError('Choose up to 12 image files, each under 12 MB. AVIF, HEIC, JPEG, PNG and WebP are supported.'); return;
    }
    setUploadError(''); setUploadingFeature(feature); onUploadStateChange?.(true);
    try {
      const urls = await uploadFiles(selected);
      updateDetail(feature, { photos: [...photos, ...urls] });
    } catch (error) { setUploadError(error.message || 'Photo upload failed. Please try again.'); }
    finally { setUploadingFeature(''); onUploadStateChange?.(false); }
  };
  return <div className="mt-5 space-y-3">
    <label className="block text-sm font-semibold text-slate-800 dark:text-white">Property setting
      <select disabled={!!uploadingFeature} value={setting} onChange={e => onChange({ propertySetting: e.target.value, ruralFeatures: isRuralSetting(e.target.value) ? features : [], ruralFeatureDetails: isRuralSetting(e.target.value) ? featureDetails : [], pricingBasis: isRuralSetting(e.target.value) ? pricingBasis : 'per_room' })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
        <option value="">Select a setting (optional)</option>
        {Object.entries(propertySettingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {isRuralSetting(setting) && <fieldset>
      <legend className="text-sm font-semibold text-slate-800 dark:text-white">Village and farm features</legend>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Welcome guests to your village or farm stay. Choose Per night to set your own nightly price. Select what guests can see and describe any access restrictions in your listing.</p>
      <div className="mt-2 flex flex-wrap gap-2">{ruralFeatureOptions.map(feature => <button key={feature} type="button" disabled={!!uploadingFeature} aria-pressed={features.includes(feature)} onClick={() => onChange({ ruralFeatures: features.includes(feature) ? features.filter(f => f !== feature) : [...features, feature], ruralFeatureDetails: features.includes(feature) ? featureDetails.filter(item => item.feature !== feature) : featureDetails })} className={`rounded-full border px-3 py-2 text-xs font-semibold ${features.includes(feature) ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{ruralFeatureIcon(feature)} {feature}</button>)}</div>
      {features.length > 0 && <div className="mt-4 space-y-3"><h3 className="text-sm font-semibold">Feature photos and details</h3><p className="text-xs text-slate-500 dark:text-slate-400">Add your own photos and describe each selected activity for guests.</p>
        {features.map(feature => {
          const detail = featureDetails.find(item => item.feature === feature) || {};
          const photos = detail.photos || [];
          return <div key={feature} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <h4 className="text-sm font-semibold">{ruralFeatureIcon(feature)} {feature}</h4>
            <textarea disabled={!!uploadingFeature} value={detail.description || ''} maxLength={500} onChange={e => updateDetail(feature, { description: e.target.value })} placeholder="What can guests enjoy? Include access details." className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm dark:border-slate-700 dark:bg-slate-900" rows={2} />
            <div className="flex flex-wrap gap-2">{photos.map((url, index) => <div key={`${url}-${index}`} className="relative"><img src={url} alt={`${feature} photo ${index + 1}`} className="h-20 w-24 rounded-lg object-cover" /><button type="button" disabled={!!uploadingFeature} aria-label={`Remove ${feature} photo ${index + 1}`} onClick={() => updateDetail(feature, { photos: photos.filter((_, i) => i !== index) })} className="absolute right-1 top-1 rounded-full bg-slate-900 px-2 text-white">×</button></div>)}</div>
            {photos.length < 12 && <label className="inline-block cursor-pointer rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold dark:bg-slate-800">{uploadingFeature === feature ? 'Uploading…' : `Add photos (${photos.length}/12)`}<input type="file" className="sr-only" accept="image/*,.heic,.heif,.avif" multiple disabled={!!uploadingFeature} onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; addPhotos(feature, files); }} /></label>}
          </div>;
        })}
      </div>}
      {uploadError && <p role="alert" className="text-sm text-red-600">{uploadError}</p>}
    </fieldset>}
    {isRuralSetting(setting) && pricePeriod === 'night' && <label className="block text-sm font-semibold text-slate-800 dark:text-white">Nightly pricing basis
      <select value={pricingBasis} onChange={e => onChange({ pricingBasis: e.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
        <option value="per_room">Per room or campsite, per night</option>
        <option value="per_person">Per person, per night</option>
      </select>
      <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">The booking shows the total before the guest sends the request.</span>
    </label>}
  </div>;
}
