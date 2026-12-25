import { MAP_PROVIDERS } from './maps/mapProviders';
import MapLayerControls from './maps/MapLayerControls';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { geocodeAddress } from '../utils/geocoding';
import ImageWithFallback from './ImageWithFallback';
import {
  MapPin,
  X,
  Maximize2,
  Minimize2,
  Navigation,
  Star,
  Sparkles,
  ChevronRight,
  Map as MapIcon,
  Satellite,
  ChevronDown,
  ChevronUp,
  Locate,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

const geocodeCache = new Map();
const waitForGeocodeSlot = (signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve(false);
  const timer = window.setTimeout(() => resolve(true), 1100);
  signal.addEventListener('abort', () => {
    window.clearTimeout(timer);
    resolve(false);
  }, { once: true });
});

const defaultCenter = { lat: -23.9058, lng: 29.4505 };

const getFallbackImageType = (item, searchType) => {
  const itemType = String(item?.itemType || item?.type || '').toLowerCase();
  const category = String(searchType || '').toLowerCase();
  if (['helper', 'helpers', 'beauty', 'barber', 'domestic', 'chef', 'photography'].includes(itemType) || ['helper', 'helpers'].includes(category)) return 'helper';
  if (['service', 'services', 'carwash'].includes(itemType) || ['service', 'services'].includes(category)) return 'service';
  if (['event', 'events'].includes(itemType) || ['event', 'events'].includes(category)) return 'event';
  if (['apartment', 'rent', 'sale', 'office'].includes(itemType)) return itemType;
  return 'property';
};

const isValidCoord = (lat, lng) => {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  const numLat = typeof lat === 'number' ? lat : parseFloat(lat);
  const numLng = typeof lng === 'number' ? lng : parseFloat(lng);
  return (
    typeof numLat === 'number' &&
    typeof numLng === 'number' &&
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    !isNaN(numLat) &&
    !isNaN(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  );
};

const MapView = ({ 
  items = [], 
  searchType = 'all', 
  location = 'South Africa',
  center,
  shuttleStyle = false,
  markerKind = 'property',
  onItemClick 
}) => {
  const [selectedItem, setSelectedItem] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mapStyle, setMapStyle] = useState('googleRoad');
  const [utilityExpanded, setUtilityExpanded] = useState(true);
  const [geocodedCoordinates, setGeocodedCoordinates] = useState({});
  const mapContainerRef = useRef(null);
  const leafletMapRef = useRef(null);
  const activeTileLayerRef = useRef(null);
  const mapStyleRef = useRef('googleRoad');
  const selectedItemRef = useRef(null);
  const mappedItemsRef = useRef(items);
  const hasFittedResultPinsRef = useRef(false);
  // Keep references to marker layers for easy cleanup on data update
  const markersRef = useRef([]);

  const toggleFullscreen = () => setIsFullscreen(!isFullscreen);
  const candidateImages = Array.isArray(selectedItem?.imageUrls)
    ? selectedItem.imageUrls
    : Array.isArray(selectedItem?.images) ? selectedItem.images : [];
  const fallbackImageType = getFallbackImageType(selectedItem, searchType);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const locateMissingResults = async () => {
      for (const item of items) {
        if (!active || controller.signal.aborted) return;
        const rawLat = item.latitude ?? item.lat ?? item.locationCoords?.lat ?? item.coords?.lat;
        const rawLng = item.longitude ?? item.lng ?? item.locationCoords?.lng ?? item.coords?.lng;
        if (isValidCoord(rawLat, rawLng)) continue;
        const addressParts = [item.address, item.near, item.location]
          .map((part) => typeof part === 'string' ? part.trim() : '')
          .filter(Boolean)
          .filter((part, index, parts) => parts.indexOf(part) === index);
        if (!addressParts.length) continue;
        const address = addressParts.join(', ');
        const key = `${address.toLowerCase()}|${String(location || '').toLowerCase()}`;
        if (geocodeCache.has(key)) {
          const cached = geocodeCache.get(key);
          if (cached && active) setGeocodedCoordinates((current) => ({ ...current, [String(item._id || item.id || key)]: cached }));
          continue;
        }
        if (!(await waitForGeocodeSlot(controller.signal))) return;
        // Try the saved street address first, then add area context if the
        // geocoder needs it. Long combined strings can be rejected or matched
        // to the wrong place, especially for South African street addresses.
        const addressQueries = [
          addressParts[0],
          addressParts.slice(0, 2).join(', '),
          addressParts.join(', '),
        ].filter((query, index, queries) => query && queries.indexOf(query) === index);
        let point = null;
        for (const query of addressQueries) {
          point = await geocodeAddress([query, location].filter(Boolean).join(', '), controller.signal);
          if (point || controller.signal.aborted) break;
        }
        const validPoint = point && isValidCoord(point.lat, point.lng) ? { lat: Number(point.lat), lng: Number(point.lng) } : null;
        // Cache successful lookups only. Temporary network failures must be retryable.
        if (validPoint) geocodeCache.set(key, validPoint);
        if (validPoint && active) setGeocodedCoordinates((current) => ({ ...current, [String(item._id || item.id || key)]: validPoint }));
      }
    };
    locateMissingResults();
    return () => {
      active = false;
      controller.abort();
    };
  }, [items, location]);

  const mappedItems = useMemo(() => items.map((item) => {
    const point = geocodedCoordinates[String(item._id || item.id || '')];
    return point && !isValidCoord(item.latitude ?? item.lat, item.longitude ?? item.lng)
      ? { ...item, latitude: point.lat, longitude: point.lng, _geocodedLocation: true }
      : item;
  }), [geocodedCoordinates, items]);

  // Leaflet can finish loading after geocoding has completed. Keep its initial
  // marker load pointed at the newest coordinates so an address pin isn't lost
  // during that race.
  mappedItemsRef.current = mappedItems;

  useEffect(() => {
    selectedItemRef.current = selectedItem;
  }, [selectedItem]);

  const handleLocateMe = () => {
    if (navigator.geolocation && leafletMapRef.current) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          if (isValidCoord(latitude, longitude)) {
            try {
              leafletMapRef.current.flyTo([latitude, longitude], 14, { duration: 1.5 });
            } catch (err) {
              console.warn('flyTo failed in locateMe:', err);
            }
          }
        },
        (err) => console.warn('Geolocation error:', err),
        { timeout: 10000 }
      );
    }
  };

  useEffect(() => {
    // Track mounted state to prevent async callbacks after unmount
    let mounted = true;
    let mapResizeObserver = null;

    function initMap() {
      if (!mounted || !mapContainerRef.current || leafletMapRef.current) return;

      const L = window.L;
      if (!L) return;

      const startCenter = (center && isValidCoord(center.lat, center.lng))
        ? [Number(center.lat), Number(center.lng)]
        : [defaultCenter.lat, defaultCenter.lng];
      
      let map;
      try {
        map = L.map(mapContainerRef.current, {
          zoomControl: false,
          attributionControl: false,
          scrollWheelZoom: true,
        }).setView(startCenter, 13);
      } catch (err) {
        console.warn('Leaflet map initialization fallback to defaultCenter:', err);
        try {
          map = L.map(mapContainerRef.current, {
            zoomControl: false,
            attributionControl: false,
            scrollWheelZoom: true,
          }).setView([defaultCenter.lat, defaultCenter.lng], 13);
        } catch (e) {
          console.error('Leaflet map initialization failed entirely:', e);
          return;
        }
      }

      const provider = MAP_PROVIDERS[mapStyleRef.current];
      activeTileLayerRef.current = L.tileLayer(provider.url, {
        maxZoom: provider.maxZoom,
        subdomains: provider.subdomains,
        attribution: '&copy; Google',
      }).addTo(map);

      // Helper to create custom price icons
      const createPriceIcon = (item, isSelected) => {
        if (shuttleStyle) return L.divIcon({
          className: 'listing-location-marker',
          html: '<div style="width:42px;height:42px;border-radius:50%;background:#0d9488;border:3px solid white;box-shadow:0 3px 10px #0005;display:grid;place-items:center"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (markerKind === 'photography' ? '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>' : markerKind === 'beauty' ? '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"/>' : markerKind === 'barber' ? '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.2 8.2 12.8 12.8M14 10l7-7M8.2 15.8 12 12"/>' : markerKind === 'chef' ? '<path d="M6 14a5 5 0 1 1 2-9 5 5 0 0 1 8 0 5 5 0 1 1 2 9v7H6zM6 17h12"/>' : '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>') + '</svg></div>',
          iconSize: [42, 42], iconAnchor: [21, 21],
        });
        const price = Number(item.regularPrice ?? item.price);
        const priceLabel = Number.isFinite(price) ? price.toLocaleString() : 'On request';
        
        return L.divIcon({
          className: 'custom-price-marker',
          html: `
            <div class="relative flex items-center justify-center transition-all duration-300 ${isSelected ? 'scale-110 z-[1000]' : 'z-[100]'}">
                <div class="relative px-3 py-1.5 ${isSelected ? 'bg-rose-800 text-white' : 'bg-rose-600 text-white'} rounded-full shadow-md hover:shadow-lg hover:scale-105 transition-all flex items-center justify-center whitespace-nowrap font-bold text-[13px] border border-white/90">
                 ${priceLabel === 'On request' ? priceLabel : `R${priceLabel}`}
                 <span class="absolute left-1/2 top-full -translate-x-1/2 border-x-[6px] border-t-[7px] border-x-transparent ${isSelected ? 'border-t-rose-800' : 'border-t-rose-600'}"></span>
              </div>
            </div>
          `,
          iconSize: [60, 30],
          iconAnchor: [30, 15]
        });
      };

      // Function to add markers for a given item list
      const addMarkers = (data) => {
        if (!leafletMapRef.current || !Array.isArray(data)) return;
        // Clean up existing markers
        markersRef.current.forEach(m => {
          try { map.removeLayer(m); } catch (_) {
            // Ignore markers already removed by Leaflet.
          }
        });
        markersRef.current = [];
        const resultPoints = [];

        data.forEach(item => {
          if (!item) return;
          const rawLat = item.latitude ?? item.lat ?? item.locationCoords?.lat ?? item.coords?.lat;
          const rawLng = item.longitude ?? item.lng ?? item.locationCoords?.lng ?? item.coords?.lng;
          
          if (!isValidCoord(rawLat, rawLng)) return;
          
          const lat = Number(rawLat);
          const lng = Number(rawLng);
          resultPoints.push([lat, lng]);

          try {
            const marker = L.marker([lat, lng], { 
              icon: createPriceIcon(item, String(selectedItemRef.current?._id || selectedItemRef.current?.id || '') === String(item._id || item.id || ''))
            })
            .addTo(map)
            .on('click', () => {
              if (shuttleStyle) return;
              setSelectedItem({ ...item, latitude: lat, longitude: lng });
            });

            markersRef.current.push(marker);
          } catch (err) {
            console.warn('Skipping invalid marker creation:', err);
          }
        });

        if (!hasFittedResultPinsRef.current && resultPoints.length > 0) {
          hasFittedResultPinsRef.current = true;
          if (resultPoints.length === 1) map.setView(resultPoints[0], 14, { animate: false });
          else map.fitBounds(resultPoints, { padding: [48, 48], maxZoom: 14, animate: false });
        }
      };

      leafletMapRef.current = map;

      // Initial marker load (the ref must be set first or addMarkers will skip).
      addMarkers(mappedItemsRef.current);

      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        mapResizeObserver = new ResizeObserver(() => {
          const container = mapContainerRef.current;
          if (container?.clientWidth && container?.clientHeight) map.invalidateSize({ pan: false });
        });
        mapResizeObserver.observe(mapContainerRef.current);
      }
      window.setTimeout(() => {
        if (mounted && leafletMapRef.current === map) map.invalidateSize({ pan: false });
      }, 150);

      // Expose a method to refresh markers when items change
      leafletMapRef.current.refreshMarkers = addMarkers;
    }

    // Load Leaflet from CDN dynamically if not already loaded
    if (!window.L) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);

      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.onload = () => initMap();
      document.body.appendChild(script);
    } else {
      initMap();
    }

    return () => {
      mounted = false;
      mapResizeObserver?.disconnect();
      if (leafletMapRef.current) {
        const map = leafletMapRef.current;
        // Null out the ref FIRST so any concurrent callbacks bail early
        leafletMapRef.current = null;
        activeTileLayerRef.current = null;
        try {
          // Directly cancel the pending ScrollWheelZoom setTimeout.
          if (map.scrollWheelZoom && map.scrollWheelZoom._timer != null) {
            clearTimeout(map.scrollWheelZoom._timer);
            map.scrollWheelZoom._timer = null;
          }
          if (map.scrollWheelZoom) {
            map.scrollWheelZoom._performZoom = () => {};
          }
        } catch (_) { /* ignore */ }
        try {
          map.remove();
        } catch (_) { /* ignore */ }
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center]);

  // Whenever the items prop changes, refresh markers on the existing map
  useEffect(() => {
    if (leafletMapRef.current && typeof leafletMapRef.current.refreshMarkers === 'function') {
      leafletMapRef.current.refreshMarkers(mappedItems);
    }
  }, [mappedItems, selectedItem]);

  useEffect(() => {
    if (leafletMapRef.current && center && isValidCoord(center.lat, center.lng)) {
      const lat = Number(center.lat);
      const lng = Number(center.lng);
      try {
        leafletMapRef.current.invalidateSize();
        const size = leafletMapRef.current.getSize();
        
        if (size && size.x > 0 && size.y > 0) {
           leafletMapRef.current.flyTo([lat, lng], 13, { duration: 1.5 });
        } else {
           leafletMapRef.current.setView([lat, lng], 13, { animate: false });
        }
      } catch (e) {
        console.warn("Leaflet map center update recovered:", e);
        try {
          leafletMapRef.current.setView([lat, lng], 13, { animate: false });
        } catch (_) {
          // A map may be disposed while a location update is in flight.
        }
      }
    }
  }, [center]);

  const switchMapStyle = (styleId) => {
    mapStyleRef.current = styleId;
    setMapStyle(styleId);
    const map = leafletMapRef.current;
    const provider = MAP_PROVIDERS[styleId] || MAP_PROVIDERS.googleRoad;
    if (!map || !window.L) return;
    activeTileLayerRef.current?.remove();
    activeTileLayerRef.current = window.L.tileLayer(provider.url, {
      maxZoom: provider.maxZoom,
      subdomains: provider.subdomains,
      attribution: '&copy; Google',
    }).addTo(map);
  };

  return (
    <div className={`relative w-full h-full overflow-hidden p-0 m-0 ${isFullscreen ? 'fixed inset-0 z-[200] bg-black h-[100dvh]' : ''}`}>
      <style>{`
        .custom-price-marker { background: transparent; border: none; }
        .leaflet-container { background: #f8f9fa; cursor: grab; }
        .leaflet-container:active { cursor: grabbing; }
      `}</style>

      {/* HUD: Search Summary Overlay */}
      {!shuttleStyle && <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[500] pointer-events-none">
         <div className="bg-white/95 backdrop-blur-md px-4 py-2 rounded-full shadow-md border border-gray-200 flex items-center gap-2 transition-all dark:bg-gray-900/95 dark:border-gray-700">
            <span className="text-xs font-bold text-gray-900">
              {items.length} {items.length === 1 ? 'place' : 'places'} found
            </span>
         </div>
      </div>}

      {/* Professional Leaflet Map Container */}
      <div ref={mapContainerRef} className="w-full h-full" />
      
      {/* Results Carousel Overlay for Mobile/HUD */}
      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className="absolute bottom-6 left-4 right-4 md:left-8 md:right-auto md:w-80 z-[600]"
          >
             <div 
               onClick={() => onItemClick(selectedItem)}
               className="relative flex cursor-pointer flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-3 shadow-xl transition-all hover:shadow-2xl group sm:p-4"
             >
                <button 
                  onClick={(e) => { e.stopPropagation(); setSelectedItem(null); }}
                  className="absolute top-2 right-2 w-7 h-7 bg-white/80 backdrop-blur-md rounded-full flex items-center justify-center text-gray-700 hover:bg-white shadow-sm z-10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="relative h-36 w-full overflow-hidden rounded-xl sm:aspect-[4/3] sm:h-auto">
                   <ImageWithFallback src={candidateImages[0] || selectedItem.image} imageUrls={candidateImages} type={fallbackImageType} alt={selectedItem.name || selectedItem.title || 'Listing'} className="h-full w-full" imageClassName="group-hover:scale-105 transition-transform duration-500" />
                </div>
                <div>
                   <div className="flex items-center justify-between mb-1">
                     <h4 className="min-w-0 flex-1 line-clamp-2 break-words pr-2 font-bold leading-5 text-gray-900">{selectedItem.name || selectedItem.title}</h4>
                     {Number(selectedItem.rating) > 0 ? (
                       <div className="flex shrink-0 items-center gap-1">
                         <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                         <span className="text-sm font-medium">{Number(selectedItem.rating).toFixed(1)}</span>
                       </div>
                     ) : <span className="shrink-0 text-xs font-medium text-gray-500">New</span>}
                   </div>
                   <p className="mb-1 line-clamp-2 break-words text-sm leading-5 text-gray-500">{selectedItem.address || selectedItem.location}</p>
                   <div className="text-sm font-semibold text-gray-900 mt-1">
                      R{(selectedItem.regularPrice || selectedItem.price || 0).toLocaleString()} 
                      <span className="font-normal text-gray-500"> total</span>
                   </div>
                </div>
             </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating HUD Controls */}
      {!shuttleStyle && <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white/95 shadow-xl backdrop-blur-md z-[500] dark:border-gray-700/90 dark:bg-gray-900/95">
         <button type="button" aria-label={isFullscreen ? 'Exit full screen map' : 'View full screen map'} onClick={toggleFullscreen} className="flex h-10 w-10 items-center justify-center text-gray-700 hover:bg-gray-100 hover:text-gray-900 active:scale-95 transition-all dark:text-gray-200 dark:hover:bg-gray-800">
           {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
         </button>
         <button type="button" aria-label="Center map on my location" title="My GPS location" onClick={handleLocateMe} className="flex h-10 w-10 items-center justify-center border-t border-gray-100 text-gray-700 hover:bg-gray-100 hover:text-gray-900 active:scale-95 transition-all dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800">
           <Navigation className="w-5 h-5" />
         </button>
      </div>}
      {shuttleStyle && <div className="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2">
        <button type="button" aria-label={utilityExpanded ? 'Minimize map controls' : 'Expand map controls'} aria-expanded={utilityExpanded} onClick={() => setUtilityExpanded(v => !v)} className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200/90 bg-white/95 text-gray-700 shadow-lg backdrop-blur-md dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">{utilityExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
        {utilityExpanded && <div className="flex flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white/95 text-gray-700 shadow-xl backdrop-blur-md divide-y divide-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:divide-gray-800">
          {[
            ['My GPS location', Locate, handleLocateMe],
            ['Zoom in', ZoomIn, () => leafletMapRef.current?.zoomIn()],
            ['Zoom out', ZoomOut, () => leafletMapRef.current?.zoomOut()],
            [isFullscreen ? 'Exit fullscreen' : 'Expand fullscreen', isFullscreen ? Minimize2 : Maximize2, toggleFullscreen],
          ].map(([label, Icon, action]) => <button key={label} type="button" title={label} aria-label={label} onClick={action} className="p-2.5 transition hover:bg-gray-100 dark:hover:bg-gray-800"><Icon className="h-4 w-4" /></button>)}
        </div>}
      </div>}

      <MapLayerControls mapStyle={mapStyle} onChange={switchMapStyle} />
    </div>
  );
};

export default MapView;
