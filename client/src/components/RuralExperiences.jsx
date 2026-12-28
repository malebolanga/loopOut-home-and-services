import React from 'react';
import { ruralFeatureIcon } from './PropertySettingFields';
import { resolveApiUrl } from '../utils/apiBaseUrl';

export default function RuralExperiences({ features = [], details = [] }) {
  if (!features.length) return null;
  return <section className="mb-6" aria-label="Activities and outdoor features">
    <h3 className="text-xl font-semibold text-slate-950 dark:text-white">Activities & outdoor features</h3>
    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Explore what the host offers at this stay.</p>
    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {features.map(feature => {
        const detail = details.find(item => item.feature === feature) || {};
        const photos = (detail.photos || []).filter(Boolean);
        return <article key={feature} className="overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-800">
          {photos.length ? <>
            <a href={resolveApiUrl(photos[0])} target="_blank" rel="noopener noreferrer" aria-label={`View ${feature} photo`}>
              <img src={resolveApiUrl(photos[0])} alt={feature} loading="lazy" className="h-44 w-full object-cover" />
            </a>
            {photos.length > 1 && <div className="flex gap-1 px-3 pt-2">{photos.slice(1).map((photo, i) => <a key={`${photo}-${i}`} href={resolveApiUrl(photo)} target="_blank" rel="noopener noreferrer" aria-label={`View ${feature} photo ${i + 2}`}><img src={resolveApiUrl(photo)} alt={`${feature} view ${i + 2}`} loading="lazy" className="h-12 w-16 rounded-lg object-cover" /></a>)}</div>}
          </> : <div aria-hidden="true" className="flex h-28 items-center justify-center bg-emerald-100 text-4xl dark:bg-emerald-950">{ruralFeatureIcon(feature)}</div>}
          <div className="p-4"><h4 className="font-semibold text-slate-900 dark:text-white">{ruralFeatureIcon(feature)} {feature}</h4>{detail.description && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{detail.description}</p>}</div>
        </article>;
      })}
    </div>
  </section>;
}
