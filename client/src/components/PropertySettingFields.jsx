import React from 'react';

export const propertySettingLabels = {
  village: 'Village', rural: 'Rural area', farm: 'Farm', suburban: 'Suburban area', urban: 'Town or city',
};
export const ruralFeatureOptions = ['Cattle', 'Goats', 'Chickens', 'Sheep', 'Crop fields', 'Gardens', 'Village views', 'Farm activities', 'Nature trails', 'Wildlife viewing', 'Starry skies', 'Solar lighting', 'Natural daylight', 'Camping area', 'River or dam nearby', 'Mountain views', 'Outdoor seating', 'Campfire area'];
export const isRuralSetting = value => ['village', 'rural', 'farm'].includes(value);

export default function PropertySettingFields({ setting = '', features = [], pricingBasis = 'per_room', pricePeriod, onChange }) {
  return <div className="mt-5 space-y-3">
    <label className="block text-sm font-semibold text-slate-800 dark:text-white">Property setting
      <select value={setting} onChange={e => onChange({ propertySetting: e.target.value, ruralFeatures: isRuralSetting(e.target.value) ? features : [], pricingBasis: isRuralSetting(e.target.value) ? pricingBasis : 'per_room' })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
        <option value="">Select a setting (optional)</option>
        {Object.entries(propertySettingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {isRuralSetting(setting) && <fieldset>
      <legend className="text-sm font-semibold text-slate-800 dark:text-white">Village and farm features</legend>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Welcome guests to your village or farm stay. Choose Per night to set your own nightly price. Select what guests can see and describe any access restrictions in your listing.</p>
      <div className="mt-2 flex flex-wrap gap-2">{ruralFeatureOptions.map(feature => <button key={feature} type="button" aria-pressed={features.includes(feature)} onClick={() => onChange({ ruralFeatures: features.includes(feature) ? features.filter(f => f !== feature) : [...features, feature] })} className={`rounded-full border px-3 py-2 text-xs font-semibold ${features.includes(feature) ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{feature}</button>)}</div>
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
