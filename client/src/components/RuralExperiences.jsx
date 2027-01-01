import React, { useEffect, useState } from 'react';
import { ruralFeatureIcon } from './PropertySettingFields';
import { resolveApiUrl } from '../utils/apiBaseUrl';

export default function RuralExperiences({ features = [], details = [] }) {
  const [selectedFeature, setSelectedFeature] = useState(null);

  useEffect(() => {
    if (!selectedFeature) return undefined;
    const onKeyDown = event => {
      if (event.key === 'Escape') setSelectedFeature(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFeature]);

  if (!features.length) return null;
  const selectedDetail = selectedFeature
    ? details.find(item => item.feature === selectedFeature) || {}
    : null;
  const selectedPhotos = (selectedDetail?.photos || []).filter(Boolean);

  return <section className="mb-6" aria-label="Activities and outdoor features">
    <h3 className="text-xl font-semibold text-slate-950 dark:text-white">Activities & outdoor features</h3>
    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Explore what the host offers at this stay.</p>
    <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]" role="region" aria-label="Swipe through activities and outdoor features">
      {features.map(feature => {
        const detail = details.find(item => item.feature === feature) || {};
        const photos = (detail.photos || []).filter(Boolean);
        const cover = photos[0];
        return <button
          key={feature}
          type="button"
          onClick={() => setSelectedFeature(feature)}
          aria-label={`See more about ${feature}`}
          className="group w-[150px] shrink-0 snap-start overflow-hidden rounded-xl bg-slate-50 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:bg-slate-800"
        >
          {cover
            ? <img src={resolveApiUrl(cover)} alt={feature} loading="lazy" className="h-[72px] w-full object-cover transition duration-200 group-hover:scale-[1.03]" />
            : <div aria-hidden="true" className="flex h-[72px] items-center justify-center bg-emerald-100 text-3xl dark:bg-emerald-950">{ruralFeatureIcon(feature)}</div>}
          <span className="block p-2.5">
            <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{ruralFeatureIcon(feature)} {feature}</span>
          </span>
        </button>;
      })}
    </div>

    {selectedFeature && <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={event => { if (event.target === event.currentTarget) setSelectedFeature(null); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="rural-feature-dialog-title"
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
          <h4 id="rural-feature-dialog-title" className="pr-3 text-lg font-semibold text-slate-950 dark:text-white">{ruralFeatureIcon(selectedFeature)} {selectedFeature}</h4>
          <button type="button" onClick={() => setSelectedFeature(null)} aria-label="Close activity details" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-700 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">×</button>
        </div>
        <div className="p-4 sm:p-5">
          {selectedPhotos.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {selectedPhotos.map((photo, index) => <img
              key={`${photo}-${index}`}
              src={resolveApiUrl(photo)}
              alt={`${selectedFeature}, photo ${index + 1}`}
              loading="lazy"
              className="h-24 w-full rounded-lg object-cover sm:h-28"
            />)}
          </div>}
          {selectedDetail?.description
            ? <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{selectedDetail.description}</p>
            : selectedPhotos.length === 0 && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Ask the host for more details about this activity.</p>}
        </div>
      </section>
    </div>}
  </section>;
}
