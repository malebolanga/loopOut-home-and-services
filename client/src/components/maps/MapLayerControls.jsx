import { Map as MapIcon, Satellite } from 'lucide-react';

export default function MapLayerControls({ mapStyle, onChange, children }) {
  return <div aria-label="Map display controls" className="absolute bottom-3 left-3 z-[1000] flex flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white/95 shadow-xl backdrop-blur-md dark:border-gray-700/90 dark:bg-gray-900/95">
    {[['googleRoad', 'Road map', MapIcon], ['googleSatellite', 'Satellite map', Satellite]].map(([id, label, Icon], index) => <button
      key={id} type="button" aria-label={label} aria-pressed={mapStyle === id} title={label} onClick={() => onChange(id)}
      className={`flex h-10 w-10 items-center justify-center transition-all ${index ? 'border-t border-gray-100 dark:border-gray-800' : ''} ${mapStyle === id ? 'bg-teal-600 text-white' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
      <Icon className="h-4 w-4" />
    </button>)}
    {children}
  </div>;
}
