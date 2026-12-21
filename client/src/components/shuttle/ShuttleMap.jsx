import React, { useEffect, useRef, useState } from 'react';
import { 
  MapPin, 
  Navigation, 
  Bus, 
  Maximize2, 
  Minimize2, 
  Compass,
  Layers,
  Radio,
  Map as MapIcon,
  Satellite,
  RotateCcw,
  RefreshCw,
  Locate,
  ZoomIn,
  ZoomOut,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import axios from 'axios';
import { resolveApiUrl } from '../../utils/apiBaseUrl';
import { geocodeAddress } from '../../utils/geocoding';
import { fetchRoadRoute, formatDurationMinutes, isValidRoutePoint } from '../../utils/roadRouting';
import { subscribePublicSse } from '../../utils/sseClient';
import { getOrderedRouteCities, normalizeCityKey, normalizeRouteStopsList } from '../../utils/shuttleRouteUtils';

const SA_CENTER = { lat: -26.2041, lng: 28.0473 }; // Johannesburg / central transport hub

const MAP_PROVIDERS = {
  googleRoad: {
    id: 'googleRoad',
    name: 'Road Map',
    shortName: 'Road',
    description: 'Street navigation & roads',
    url: 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    maxZoom: 20,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  },
  googleSatellite: {
    id: 'googleSatellite',
    name: 'Satellite',
    shortName: 'Satellite',
    description: 'High-res satellite & terrain',
    url: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', // Google Hybrid: Satellite with road names & labels
    maxZoom: 20,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  },
  voyager: {
    id: 'voyager',
    name: 'Clean View',
    shortName: 'Clean',
    description: 'Clean cartographic map',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    maxZoom: 19,
    subdomains: ['a', 'b', 'c', 'd'],
  },
};

const isValidCoord = (lat, lng) => {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const numLat = Number(lat);
  const numLng = Number(lng);
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  );
};

// City-centre route-start estimates are display-only. They are never treated as live GPS.
const SA_ROUTE_ORIGINS = [
  { names: ['johannesburg', 'joburg', 'johnessburg', 'jhb'], lat: -26.2041, lng: 28.0473 },
  { names: ['soweto'], lat: -26.2678, lng: 27.8585 },
  { names: ['sandton'], lat: -26.1076, lng: 28.0567 },
  { names: ['midrand'], lat: -25.9992, lng: 28.1263 },
  { names: ['tembisa'], lat: -25.9964, lng: 28.2268 },
  { names: ['benoni'], lat: -26.1885, lng: 28.3208 },
  { names: ['kempton park'], lat: -26.101, lng: 28.2335 },
  { names: ['boksburg'], lat: -26.212, lng: 28.262 },
  { names: ['germiston'], lat: -26.2179, lng: 28.1674 },
  { names: ['pretoria', 'tshwane'], lat: -25.7479, lng: 28.2293 },
  { names: ['centurion'], lat: -25.8603, lng: 28.1894 },
  { names: ['polokwane', 'pietersburg'], lat: -23.9045, lng: 29.4689 },
  { names: ['mokopane', 'potgietersrus', 'muko pane', 'mukopane'], lat: -24.1944, lng: 29.0097 },
  { names: ['mookgophong', 'naboomspruit'], lat: -24.5194, lng: 28.7116 },
  { names: ['modimolle', 'nylstroom'], lat: -24.7006, lng: 28.4063 },
  { names: ['bela bela', 'bela-bela', 'warmbaths'], lat: -24.8833, lng: 28.2833 },
  { names: ['hammanskraal'], lat: -25.4, lng: 28.27 },
  { names: ['soshanguve'], lat: -25.5144, lng: 28.1003 },
  { names: ['tzaneen'], lat: -23.8332, lng: 30.1635 },
  { names: ['thohoyandou'], lat: -22.9456, lng: 30.485 },
  { names: ['musina'], lat: -22.3413, lng: 30.0418 },
  { names: ['louis trichardt', 'makhado'], lat: -23.0438, lng: 29.9032 },
  { names: ['lephalale', 'ellisras'], lat: -23.6665, lng: 27.7448 },
  { names: ['mbombela', 'nelspruit'], lat: -25.4753, lng: 30.9694 },
  { names: ['durban', 'ethekwini'], lat: -29.8587, lng: 31.0218 },
  { names: ['cape town'], lat: -33.9249, lng: 18.4241 },
  { names: ['gqeberha', 'port elizabeth'], lat: -33.9608, lng: 25.6022 },
  { names: ['bloemfontein'], lat: -29.0852, lng: 26.1596 },
  { names: ['kimberley'], lat: -28.7282, lng: 24.7499 },
  { names: ['rustenburg'], lat: -25.6676, lng: 27.2421 },
  { names: ['brits'], lat: -25.6347, lng: 27.7802 },
  { names: ['east london'], lat: -33.0153, lng: 27.9116 },
  { names: ['george'], lat: -33.963, lng: 22.461 },
  { names: ['pietermaritzburg'], lat: -29.6006, lng: 30.3794 },
  { names: ['witbank', 'emalahleni'], lat: -25.8713, lng: 29.2332 },
  { names: ['vereeniging'], lat: -26.6736, lng: 27.9261 },
];

const cityGeoCache = new Map();

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Compact labels keep a multi-stop route readable on both phone and desktop maps.
const abbreviateRouteCity = (city) => {
  const normalized = String(city || '').split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ');
  const knownCodes = {
    johannesburg: 'JHB',
    pretoria: 'PTA',
    polokwane: 'PLK',
    tembisa: 'TEM',
    'or tambo': 'ORT',
    'o r tambo': 'ORT',
    benoni: 'BEN',
    soweto: 'SOW',
    mokopane: 'MOK',
    'cape town': 'CPT',
    durban: 'DUR',
    bloemfontein: 'BFN',
    'port elizabeth': 'GQE',
    'east london': 'ELS',
    mbombela: 'MBM',
    nelspruit: 'MBM',
  };
  if (knownCodes[normalized]) return knownCodes[normalized];
  if (!normalized) return '???';
  return normalized.split(' ').map((part) => part.slice(0, 3).toUpperCase()).join('-');
};

const matchKnownSaCity = (cityName) => {
  const normalized = ` ${String(cityName || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  if (!normalized.trim()) return null;
  const match = SA_ROUTE_ORIGINS.find((entry) => entry.names.some((name) => normalized.includes(` ${name} `)));
  return match ? { lat: match.lat, lng: match.lng } : null;
};

const resolveCityCoordinates = async (cityName, signal) => {
  const known = matchKnownSaCity(cityName);
  if (known) return known;
  const key = normalizeCityKey(cityName);
  if (!key) return null;
  if (cityGeoCache.has(key)) return cityGeoCache.get(key);
  const geocoded = await geocodeAddress(`${cityName}, South Africa`, signal);
  const result = geocoded && isValidCoord(geocoded.lat, geocoded.lng)
    ? { lat: Number(geocoded.lat), lng: Number(geocoded.lng) }
    : null;
  if (result) cityGeoCache.set(key, result);
  return result;
};

const isFreshLiveLocation = (coords) => {
  const updatedAt = coords?.updatedAt ? new Date(coords.updatedAt).getTime() : 0;
  const ageMs = Date.now() - updatedAt;
  return coords?.isLive === true && Number.isFinite(updatedAt) && updatedAt > 0 && ageMs >= 0 && ageMs <= 60_000;
};

const getShuttleMapCoordinates = (shuttle) => {
  const coords = shuttle?.currentCoordinates;
  if (isValidCoord(coords?.lat, coords?.lng)) {
    return {
      lat: Number(coords.lat),
      lng: Number(coords.lng),
      source: isFreshLiveLocation(coords) ? 'live' : 'saved',
    };
  }

  const originPin = shuttle?.originCoordinates;
  if (isValidCoord(originPin?.lat, originPin?.lng)) {
    return { lat: Number(originPin.lat), lng: Number(originPin.lng), source: 'route-origin' };
  }

  const origin = ` ${(shuttle?.originCity || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const city = SA_ROUTE_ORIGINS.find((entry) => entry.names.some((name) => origin.includes(` ${name} `)));
  return city ? { lat: city.lat, lng: city.lng, source: 'route-origin' } : null;
};

// Haversine geodesic distance in kilometres
const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const ShuttleMap = ({ 
  shuttles = [], 
  matchedShuttleIds = [],
  selectedShuttle, 
  onSelectShuttle, 
  onRequestPickup,
  onLiveRefresh,
  onRouteMetrics,
  userLocation,
  movingTracking = null,
  onUserLocationChange,
  onProximityAlert,
  controlsVisible = true,
  heightClass = 'h-[75vh] sm:h-[82vh] lg:h-[86vh]' 
}) => {
  const mapContainerRef = useRef(null);
  const leafletMapRef = useRef(null);
  const activeTileLayerRef = useRef(null);
  const userGprsMarkerRef = useRef(null);
  const markersRef = useRef([]);

  // 2km Proximity & live motion tracking refs
  const proximityCircleRef = useRef(null);
  const routeLineRef = useRef(null);
  const routeLabelRef = useRef(null);
  const shuttleRouteLineRef = useRef(null);
  const shuttleDestMarkerRef = useRef(null);
  const shuttlePitstopMarkersRef = useRef([]);
  const pickupRoadLineRef = useRef(null);
  const movingRouteRef = useRef(null);
  const movingPickupMarkerRef = useRef(null);
  const shuttleTrailsRef = useRef({});
  const trailLayersRef = useRef({});
  const trailOutlineLayersRef = useRef({});
  const markerPositionsRef = useRef({});
  const markerAnimationFramesRef = useRef({});

  // Stable callback refs — updated every render but never in dep arrays.
  // This prevents infinite loops caused by callback identity changes.
  const onSelectShuttleRef = useRef(onSelectShuttle);
  useEffect(() => { onSelectShuttleRef.current = onSelectShuttle; });

  const onProximityAlertRef = useRef(onProximityAlert);
  useEffect(() => { onProximityAlertRef.current = onProximityAlert; });

  const onRouteMetricsRef = useRef(onRouteMetrics);
  useEffect(() => { onRouteMetricsRef.current = onRouteMetrics; });

  // Track which shuttle already fired a proximity alert (reset when it leaves 2km range)
  const proximityAlertSentRef = useRef(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapZoom, setMapZoom] = useState(7);
  const mapZoomRef = useRef(7);
  const lastAutoFitVehicleKeyRef = useRef('');
  const [utilityControlsExpanded, setUtilityControlsExpanded] = useState(true);
  const [proximityChipVisible, setProximityChipVisible] = useState(true);
  const [mapStyle, setMapStyle] = useState('googleRoad');
  const [isLiveRadarMode, setIsLiveRadarMode] = useState(false);
  const [isLiveSyncing, setIsLiveSyncing] = useState(false);
  const [gprsStatus, setGprsStatus] = useState(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [liveActiveCount, setLiveActiveCount] = useState(0);
  const [selectedRoadEta, setSelectedRoadEta] = useState(null);

  // Initialize Leaflet map with Google Streets
  useEffect(() => {
    let mounted = true;

    const initMap = async () => {
      if (!mounted || !mapContainerRef.current || leafletMapRef.current) return;

      const L = window.L || (await import('leaflet')).default;
      if (!L) return;

      const initialCoords = getShuttleMapCoordinates(selectedShuttle);
      const initialLat = initialCoords?.lat ?? SA_CENTER.lat;
      const initialLng = initialCoords?.lng ?? SA_CENTER.lng;

      try {
        const map = L.map(mapContainerRef.current, {
          zoomControl: false,
          minZoom: 2,
          attributionControl: false,
          scrollWheelZoom: true,
        }).setView([initialLat, initialLng], 7);

        // Default: Google Streets Tile Layer
        const provider = MAP_PROVIDERS.googleRoad;
        const tileLayer = L.tileLayer(provider.url, {
          maxZoom: provider.maxZoom,
          subdomains: provider.subdomains,
        }).addTo(map);

        activeTileLayerRef.current = tileLayer;
        leafletMapRef.current = map;
        map.on('zoomend', () => {
          mapZoomRef.current = map.getZoom();
          setMapZoom(map.getZoom());
        });

        // Clicking empty map space deselects current vehicle (returns to overview nicely)
        map.on('click', () => {
          if (onSelectShuttleRef.current) {
            onSelectShuttleRef.current(null);
          }
        });

        if (mounted) {
          setMapReady(true);
          setTimeout(() => {
            if (leafletMapRef.current) {
              leafletMapRef.current.invalidateSize();
            }
          }, 150);
          setTimeout(() => {
            if (leafletMapRef.current) {
              leafletMapRef.current.invalidateSize();
            }
          }, 500);
        }

        const handleResize = () => {
          if (leafletMapRef.current) {
            leafletMapRef.current.invalidateSize();
          }
        };
        window.addEventListener('resize', handleResize);
      } catch (err) {
        console.error('Shuttle map init error:', err);
      }
    };

    initMap();

    return () => {
      mounted = false;
      window.removeEventListener('resize', () => {});
      Object.values(markerAnimationFramesRef.current).forEach((frame) => window.cancelAnimationFrame(frame));
      markerAnimationFramesRef.current = {};
      if (leafletMapRef.current) {
        try {
          leafletMapRef.current.remove();
        } catch {
          // Ignore already-unmounted map cleanup errors
        }
        leafletMapRef.current = null;
      }
    };
  }, []);

  // ── Real-time Server-Sent Events (SSE) subscription for live shuttle movements ──
  useEffect(() => {
    if (!onLiveRefresh) return undefined;

    let refreshTimeout = null;
    let cancelled = false;

    const refreshFromApi = async () => {
      if (cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try {
        const res = await axios.get(resolveApiUrl('/api/shuttles/get?limit=50'));
        if (!cancelled && res.data?.shuttles) {
          const liveCount = res.data.shuttles.filter((s) => isFreshLiveLocation(s.currentCoordinates)).length;
          setLiveActiveCount(liveCount);
          onLiveRefresh(res.data.shuttles);
        }
      } catch {
        // Silent fail — SSE reconnects automatically
      }
    };

    const scheduleRefresh = () => {
      if (refreshTimeout) window.clearTimeout(refreshTimeout);
      refreshTimeout = window.setTimeout(refreshFromApi, 150);
    };

    const unsubscribe = subscribePublicSse('/api/shuttles/stream', {
      'shuttle:location': scheduleRefresh,
      'shuttle:updated': scheduleRefresh,
      'shuttle:created': scheduleRefresh,
      'shuttle:deleted': scheduleRefresh,
    }, {
      fallbackPoll: refreshFromApi,
      fallbackIntervalMs: 25000,
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refreshFromApi();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      if (refreshTimeout) window.clearTimeout(refreshTimeout);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribe();
    };
  }, [onLiveRefresh, isLiveRadarMode]);

  // Switch map between Road Map, Satellite, and Clean View
  const switchMapStyle = (styleId) => {
    if (!leafletMapRef.current) return;
    const L = window.L || window.leaflet;
    if (!L) return;

    const provider = MAP_PROVIDERS[styleId] || MAP_PROVIDERS.googleRoad;
    if (activeTileLayerRef.current) {
      leafletMapRef.current.removeLayer(activeTileLayerRef.current);
    }

    const newLayer = L.tileLayer(provider.url, {
      maxZoom: provider.maxZoom,
      subdomains: provider.subdomains,
    }).addTo(leafletMapRef.current);

    activeTileLayerRef.current = newLayer;
    setMapStyle(styleId);

    setGprsStatus(`Switched to ${provider.name}`);
    setTimeout(() => setGprsStatus(null), 2500);
  };

  // Toggle Live Radar tracking mode
  const handleToggleLiveRadar = () => {
    const nextMode = !isLiveRadarMode;
    setIsLiveRadarMode(nextMode);

    if (nextMode) {
      setGprsStatus('📡 Checking for vehicles currently sharing GPS');
      handleManualLiveSync();

      // Pan/fit to live moving vehicles if any
      if (leafletMapRef.current && shuttles.length > 0) {
        const liveShuttles = shuttles.filter((s) => s.currentCoordinates?.isLive);
        const liveBounds = liveShuttles
          .map((s) => {
            const coords = getShuttleMapCoordinates(s);
            return coords ? [coords.lat, coords.lng] : null;
          })
          .filter(Boolean)
          .filter(([lat, lng]) => isValidCoord(lat, lng));

        if (liveBounds.length > 0) {
          leafletMapRef.current.fitBounds(liveBounds, { padding: [70, 70], maxZoom: 14, duration: 1 });
        }
      }
    } else {
      setGprsStatus('Standard map view restored');
    }
    setTimeout(() => setGprsStatus(null), 3000);
  };

  // Manual trigger to sync live positions immediately
  const handleManualLiveSync = async () => {
    if (isLiveSyncing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGprsStatus('No internet connection; live positions cannot refresh');
      setTimeout(() => setGprsStatus(null), 3000);
      return;
    }
    setIsLiveSyncing(true);
    try {
      const res = await axios.get(resolveApiUrl('/api/shuttles/get?limit=50'));
      if (res.data?.shuttles && onLiveRefresh) {
        const liveCount = res.data.shuttles.filter(
          (s) => s.currentCoordinates?.isLive
        ).length;
        setLiveActiveCount(liveCount);
        onLiveRefresh(res.data.shuttles);
        setGprsStatus(`✓ Updated (${res.data.shuttles.length} shuttles, ${liveCount} live)`);
      }
    } catch (e) {
      setGprsStatus('Sync failed — check network');
    } finally {
      setTimeout(() => setIsLiveSyncing(false), 600);
      setTimeout(() => setGprsStatus(null), 3000);
    }
  };

  // Sync shuttle markers whenever shuttles or selectedShuttle changes
  useEffect(() => {
    if (!leafletMapRef.current || !mapReady) return;

    const L = window.L || window.leaflet;
    if (!L) return;

    // Clear existing markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = [];
    const matchedBounds = [];
    // Keep the chosen vehicle as the only map marker while its detail card is open.
    // Closing or cancelling clears selectedShuttle and restores the full map.
    const visibleShuttles = selectedShuttle
      ? shuttles.filter((shuttle) => String(shuttle._id) === String(selectedShuttle._id))
      : shuttles;

    // Group vehicles that would overlap at the current zoom, not just vehicles
    // whose coordinates happen to be identical.
    const markerGroups = [];
    visibleShuttles.forEach((s) => {
      const c = getShuttleMapCoordinates(s);
      if (!c) return;
      const point = leafletMapRef.current.project([c.lat, c.lng], mapZoomRef.current);
      let group = markerGroups.find((candidate) => Math.hypot(candidate.center.x - point.x, candidate.center.y - point.y) < 64);
      if (!group) {
        group = { items: [], center: { x: point.x, y: point.y } };
        markerGroups.push(group);
      }
      group.items.push(s);
      group.center.x = group.items.reduce((sum, item) => {
        const itemCoords = getShuttleMapCoordinates(item);
        return sum + leafletMapRef.current.project([itemCoords.lat, itemCoords.lng], mapZoomRef.current).x;
      }, 0) / group.items.length;
      group.center.y = group.items.reduce((sum, item) => {
        const itemCoords = getShuttleMapCoordinates(item);
        return sum + leafletMapRef.current.project([itemCoords.lat, itemCoords.lng], mapZoomRef.current).y;
      }, 0) / group.items.length;
    });

    visibleShuttles.forEach((shuttle) => {
      const coords = getShuttleMapCoordinates(shuttle);
      if (!coords) return;

      const cluster = markerGroups.find((group) => group.items.some((item) => String(item._id) === String(shuttle._id)))?.items || [shuttle];
      const clusterSize = cluster.length;
      const clusterIndex = cluster.findIndex((item) => String(item._id) === String(shuttle._id));
      const isTrackedMovingVehicle = shuttle.vehicleCategory === 'moving' && String(movingTracking?.request?.vehicleRef?._id || movingTracking?.request?.vehicleRef || '') === String(shuttle._id);

      // Calculate spread position if multiple cars share the location so none are blocked
      let markerLat = coords.lat;
      let markerLng = coords.lng;

      if (clusterSize > 1 && !isTrackedMovingVehicle) {
        // Spread overlapping vehicle pins into a compact ring.
        const angle = (clusterIndex / clusterSize) * 2 * Math.PI - Math.PI / 2;
        const minMarkerGapPx = 128;
        const radiusPx = Math.max(64, minMarkerGapPx / (2 * Math.sin(Math.PI / clusterSize)));
        const projected = leafletMapRef.current.project([coords.lat, coords.lng], mapZoomRef.current);
        projected.x += Math.cos(angle) * radiusPx;
        projected.y += Math.sin(angle) * radiusPx;
        const spreadCoords = leafletMapRef.current.unproject(projected, mapZoomRef.current);
        markerLat = spreadCoords.lat;
        markerLng = spreadCoords.lng;
      }

      const isSelected = selectedShuttle && String(selectedShuttle._id) === String(shuttle._id);
      const isSpottedMatch = Array.isArray(matchedShuttleIds) && matchedShuttleIds.includes(String(shuttle._id));
      const isEnRoute = shuttle.currentStatus === 'en_route';
      const isBoarding = shuttle.currentStatus === 'boarding';
      const isLiveGprs = coords.source === 'live' && (shuttle.vehicleCategory !== 'moving' || isTrackedMovingVehicle);
      const previousGpsPosition = markerPositionsRef.current[String(shuttle._id)];
      const isMovingLiveGprs = isEnRoute && isLiveGprs && previousGpsPosition
        && calculateDistanceKm(previousGpsPosition.lat, previousGpsPosition.lng, coords.lat, coords.lng) >= 0.02;
      const isRouteOriginPin = coords.source === 'route-origin';
      const isSavedPin = coords.source === 'saved';
      const isMovingVehicle = shuttle.vehicleCategory === 'moving';
      const isFullyBooked = !isMovingVehicle && Number(shuttle.availableSeats) <= 0;
      const isMovingBooked = isMovingVehicle && shuttle.bookingStatus === 'booked';
      const isTripInProgress = !isMovingVehicle && ['en_route', 'arrived'].includes(shuttle.currentStatus);
      const isBookedMarker = isFullyBooked || isMovingBooked;
      const isUnavailable = isBookedMarker || isTripInProgress;
      const movingDescription = `${shuttle.vehicleDescription || ''} ${shuttle.carType || ''}`.toLowerCase();
      const movingVehicleSize = shuttle.vehicleType === 'mini_truck' || shuttle.vehicleType === 'minivan' || /mini|small|bakkie|pickup/.test(movingDescription)
        ? 'mini'
        : shuttle.vehicleType === 'large_truck' || /big|large|heavy/.test(movingDescription) ? 'large' : 'standard';
      const markerEmoji = isMovingVehicle
        ? (movingVehicleSize === 'mini' ? '🛻' : movingVehicleSize === 'large' ? '🚛' : '🚚')
        : Number(shuttle.totalSeats || 0) < 7 ? '🚕' : '🚐';
      const markerDescription = isMovingVehicle
        ? (movingVehicleSize === 'mini' ? 'Mini truck' : movingVehicleSize === 'large' ? 'Large truck' : 'Truck')
        : Number(shuttle.totalSeats || 0) < 7 ? 'Yellow taxi' : 'Combi taxi';
      const showMarkerDetails = isSelected || mapZoom >= 10 || isUnavailable;
      const movingArea = String(shuttle.currentCoordinates?.address || '').replace(/,\s*/g, ' ').replace(/\s+/g, ' ').trim();
      const pickup = isTrackedMovingVehicle ? movingTracking?.pickupCoordinates : null;
      const distanceToPickupKm = isTrackedMovingVehicle && coords.source === 'live' && isValidCoord(pickup?.lat, pickup?.lng)
        ? calculateDistanceKm(coords.lat, coords.lng, Number(pickup.lat), Number(pickup.lng))
        : null;
      const departureDay = isMovingVehicle ? 'Moving help' : shuttle.departureDate
        ? new Date(shuttle.departureDate).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })
        : 'Date to be confirmed';
      const departureClock = isMovingVehicle ? distanceToPickupKm !== null ? `${distanceToPickupKm.toFixed(1)} km to pickup` : `${shuttle.distanceKm} km away` : shuttle.departureTime && !/when full/i.test(shuttle.departureTime)
        ? shuttle.departureTime
        : 'Time to be confirmed';
      const routeCities = getOrderedRouteCities(shuttle);
      const routeLabel = isMovingVehicle
        ? isTrackedMovingVehicle && coords.source === 'live' ? 'Driver approaching pickup' : movingArea || 'GPS street area unavailable'
        : routeCities.map(abbreviateRouteCity).map(escapeHtml).join(' → ');

      // Draw the persisted breadcrumb trail so riders can see where a live shuttle has passed.
      if (isMovingLiveGprs) {
        const shuttleKey = String(shuttle._id);
        const storedTrail = Array.isArray(shuttle.locationTrail)
          ? shuttle.locationTrail
            .filter((point) => isValidCoord(point?.lat, point?.lng))
            .map((point) => [Number(point.lat), Number(point.lng)])
          : [];
        const previousTrail = shuttleTrailsRef.current[shuttleKey] || [];
        const trail = storedTrail.length >= previousTrail.length ? storedTrail : [...previousTrail];
        const lastPoint = trail[trail.length - 1];
        if (!lastPoint || calculateDistanceKm(lastPoint[0], lastPoint[1], coords.lat, coords.lng) >= 0.02) {
          trail.push([coords.lat, coords.lng]);
        }
        if (trail.length > 600) trail.splice(0, trail.length - 600);
        shuttleTrailsRef.current[shuttleKey] = trail;

        if (trail.length > 1) {
          const outline = trailOutlineLayersRef.current[shuttleKey];
          if (outline) {
            outline.setLatLngs(trail);
          } else {
            trailOutlineLayersRef.current[shuttleKey] = L.polyline(trail, {
              color: '#ffffff',
              weight: 10,
              opacity: 0.9,
              lineCap: 'round',
              lineJoin: 'round',
              interactive: false,
            }).addTo(leafletMapRef.current);
          }

          const poly = trailLayersRef.current[shuttleKey];
          if (poly) {
            poly.setLatLngs(trail);
          } else {
            const routeTrail = L.polyline(trail, {
              color: '#2563eb',
              weight: 6,
              opacity: 0.9,
              lineCap: 'round',
              lineJoin: 'round',
              interactive: true,
            }).addTo(leafletMapRef.current);
            routeTrail.bindTooltip('Route travelled so far', { sticky: true, direction: 'top', opacity: 0.95 });
            trailLayersRef.current[shuttleKey] = routeTrail;
          }
        }
      }

      // Custom HTML Marker Icon: only matched search results are spotted in yellow;
      // all other vehicles keep their normal status styling.
      const customIcon = L.divIcon({
        className: 'custom-shuttle-marker',
        html: isSpottedMatch ? `
          <div class="relative flex flex-col items-center cursor-pointer transition-all duration-300 ${
            isSelected ? 'scale-110 z-[1000]' : 'hover:scale-105 z-[100]'
          }">
            <!-- Spotted with yellow badge on top -->
            <div class="mb-1 rounded-full bg-yellow-400 border border-yellow-500 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-black shadow-lg flex items-center gap-1.5 whitespace-nowrap ${isMovingLiveGprs ? 'animate-bounce' : ''}">
              <span class="w-1.5 h-1.5 rounded-full bg-black ${isMovingLiveGprs ? 'animate-ping' : ''} inline-block"></span>
              <span>Spotted with yellow</span>
            </div>

            ${showMarkerDetails ? `
              <div class="mb-1 max-w-[260px] rounded-2xl border border-yellow-500 bg-gray-950/95 px-2.5 py-1 text-center text-[9px] font-black leading-tight text-yellow-300 shadow-md whitespace-normal">
                <span>${routeLabel}</span>
              </div>
            ` : ''}

            <!-- Price & seats badge in yellow -->
            ${showMarkerDetails ? `<div class="px-2.5 py-1 rounded-full text-xs font-black shadow-lg flex items-center gap-1.5 whitespace-nowrap border bg-yellow-400 text-black border-yellow-500 ring-2 ring-yellow-300/80">
              <span class="w-2 h-2 rounded-full bg-black"></span>
              ${isMovingVehicle
                ? isMovingBooked ? '<span>Booked</span>' : `<span>R${shuttle.hourlyRate || 250}/hr</span><span class="text-[10px] font-bold opacity-80">${movingVehicleSize === 'mini' ? 'MINI' : movingVehicleSize === 'large' ? 'LARGE' : 'TRUCK'}</span>`
                : isTripInProgress
                  ? '<span>Trip en route</span>'
                : isFullyBooked
                  ? '<span>Full</span>'
                : `<span>${shuttle.availableSeats || 4} seats open</span>`}
            </div>` : ''}

            <!-- Vehicle Pin Pointer (spotted yellow) -->
            <div class="shuttle-vehicle-pin ${isMovingLiveGprs ? 'shuttle-vehicle-moving' : ''} relative w-12 h-12 -mt-1 rounded-full bg-yellow-400 shadow-xl border-2 border-yellow-500 ring-4 ring-yellow-300/80 flex items-center justify-center text-black">
              <div class="absolute -inset-2 rounded-full bg-yellow-400/40 ${isMovingLiveGprs ? 'animate-ping' : ''} pointer-events-none"></div>
              <span role="img" aria-label="${markerDescription}" class="relative z-[1] text-[32px] leading-none drop-shadow-sm">${markerEmoji}</span>
            </div>
            
            <div class="w-2 h-2 rounded-full bg-black/60 mt-0.5"></div>
          </div>
        ` : `
          <div class="relative flex flex-col items-center cursor-pointer transition-all duration-300 ${
            isSelected ? 'scale-110 z-[1000]' : 'hover:scale-105 z-[100]'
          }">
            ${showMarkerDetails ? `
              <div class="mb-1 max-w-[250px] rounded-2xl border border-amber-400/80 bg-gray-900/95 px-2.5 py-1 text-center text-[9px] font-black leading-tight text-amber-300 shadow-md whitespace-normal">
                <span>${routeLabel}</span>
              </div>
            ` : ''}

            <!-- Live GPS Satellite badge (only when driver GPRS beacon is ON) -->
            ${isMovingLiveGprs ? `
              <div class="absolute -top-3.5 right-0 z-10 bg-blue-600 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full shadow-md flex items-center gap-1 whitespace-nowrap border border-blue-300 ${isMovingLiveGprs ? 'animate-pulse' : ''}">
                <span class="w-1.5 h-1.5 rounded-full bg-white ${isMovingLiveGprs ? 'animate-ping' : ''} inline-block"></span>
                <span>LIVE GPS</span>
              </div>
            ` : ''}
            ${showMarkerDetails && isRouteOriginPin ? `
              <div class="absolute -top-3.5 right-0 z-10 bg-white text-gray-700 text-[8px] font-black px-1.5 py-0.5 rounded-full shadow-md whitespace-nowrap border border-gray-300">SCHEDULED DEPARTURE</div>
            ` : ''}
            ${showMarkerDetails && isSavedPin ? `
              <div class="absolute -top-3.5 right-0 z-10 bg-slate-700 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full shadow-md whitespace-nowrap border border-slate-500">${shuttle.vehicleCategory === 'moving' ? shuttle.currentCoordinates?.locationSource === 'address' ? 'ADDRESS PIN · NOT LIVE' : 'SAVED GPS · NOT LIVE' : 'SAVED PIN · NOT LIVE'}</div>
            ` : ''}

            ${showMarkerDetails ? `
              <div class="mb-1 rounded-md bg-white/95 px-1.5 py-0.5 text-[9px] font-bold leading-tight text-gray-900 shadow-md border border-gray-200 whitespace-nowrap">
                <span>📅 ${departureDay}</span><span class="ml-1 text-teal-700">${departureClock}</span>
              </div>
            ` : ''}

            <!-- Price and Space Badge -->
            ${showMarkerDetails ? `<div class="px-2.5 py-1 rounded-full text-xs font-black shadow-lg flex items-center gap-1.5 whitespace-nowrap border ${
              isBookedMarker
                ? 'bg-red-600 text-white border-gray-400 ring-2 ring-gray-300'
                : isTripInProgress
                ? 'bg-blue-700 text-white border-blue-400'
                : isSelected
                ? 'bg-amber-400 text-gray-900 border-amber-500 ring-2 ring-amber-300'
                : isEnRoute
                ? 'bg-emerald-600 text-white border-emerald-400'
                : 'bg-teal-700 text-white border-teal-500'
            }">
              <span class="w-2 h-2 rounded-full ${isUnavailable ? 'bg-white' : isMovingLiveGprs ? 'bg-white animate-ping' : 'bg-amber-300'}"></span>
              ${isMovingVehicle
                ? isMovingBooked ? '<span>Booked</span>' : `<span>R${shuttle.hourlyRate}/hr</span><span class="text-[10px] opacity-90 font-normal">${movingVehicleSize === 'mini' ? 'MINI TRUCK' : movingVehicleSize === 'large' ? 'LARGE TRUCK' : 'TRUCK'}</span>`
                : isTripInProgress
                  ? '<span>Trip in progress · finish pending</span>'
                : isFullyBooked
                  ? '<span>Fully booked</span>'
                : `<span>${shuttle.availableSeats} seats open</span>`}
            </div>` : ''}

            <!-- Vehicle Pin Pointer -->
            <div class="shuttle-vehicle-pin ${isMovingLiveGprs ? 'shuttle-vehicle-moving' : ''} relative w-11 h-11 -mt-1 rounded-full ${isBookedMarker ? 'bg-red-600' : isTripInProgress ? 'bg-blue-700' : 'bg-white dark:bg-gray-900'} shadow-md border-2 ${
              isBookedMarker ? 'border-gray-500 ring-2 ring-gray-300' : isTripInProgress ? 'border-blue-400' : isSelected ? 'border-amber-500' : isLiveGprs ? 'border-blue-500' : 'border-teal-600'
            } flex items-center justify-center ${isUnavailable ? 'text-white' : 'text-teal-700 dark:text-teal-300'}">
              ${isMovingLiveGprs ? `<div class="absolute -inset-2 rounded-full ${isBookedMarker ? 'bg-red-500/30' : isTripInProgress ? 'bg-blue-500/30' : 'bg-blue-500/20'} animate-ping pointer-events-none"></div>` : ''}
              <span role="img" aria-label="${markerDescription}" class="relative z-[1] text-[30px] leading-none drop-shadow-sm">${markerEmoji}</span>
            </div>
            
            <div class="w-1.5 h-1.5 rounded-full bg-black/40 mt-0.5"></div>
          </div>
        `,
        iconSize: isSpottedMatch ? [270, 114] : [270, 106],
        iconAnchor: isSpottedMatch ? [135, 112] : [135, 104],
      });

      const shuttleKey = String(shuttle._id);
      const targetPosition = { lat: markerLat, lng: markerLng };
      const previousPosition = markerPositionsRef.current[shuttleKey];
      const previousFrame = markerAnimationFramesRef.current[shuttleKey];
      if (previousFrame) {
        window.cancelAnimationFrame(previousFrame);
        delete markerAnimationFramesRef.current[shuttleKey];
      }
      const animateLiveMove = isMovingLiveGprs && previousPosition
        && calculateDistanceKm(previousPosition.lat, previousPosition.lng, targetPosition.lat, targetPosition.lng) >= 0.02;
      const marker = L.marker(
        animateLiveMove ? [previousPosition.lat, previousPosition.lng] : [markerLat, markerLng],
        { icon: customIcon }
      );

      // Selected or spotted marker pops on top
      marker.setZIndexOffset(isSelected ? 2000 : isSpottedMatch ? 1200 + clusterIndex : 100 + clusterIndex);

      marker.on('click', () => {
        if (selectedShuttle && String(selectedShuttle._id) === String(shuttle._id) && clusterSize > 1) {
          const nextIndex = (clusterIndex + 1) % clusterSize;
          const nextShuttle = cluster[nextIndex];
          if (onSelectShuttleRef.current) onSelectShuttleRef.current(nextShuttle);
        } else {
          if (onSelectShuttleRef.current) onSelectShuttleRef.current(shuttle);
        }
      });

      marker.addTo(leafletMapRef.current);
      markersRef.current.push(marker);
      if (animateLiveMove) {
        const startPosition = { ...previousPosition };
        const startedAt = performance.now();
        const durationMs = 1800;
        const animateMarker = (now) => {
          const progress = Math.min(1, (now - startedAt) / durationMs);
          const eased = 1 - ((1 - progress) ** 3);
          const lat = startPosition.lat + ((targetPosition.lat - startPosition.lat) * eased);
          const lng = startPosition.lng + ((targetPosition.lng - startPosition.lng) * eased);
          marker.setLatLng([lat, lng]);
          markerPositionsRef.current[shuttleKey] = { lat, lng };
          if (progress < 1) {
            markerAnimationFramesRef.current[shuttleKey] = window.requestAnimationFrame(animateMarker);
          } else {
            markerPositionsRef.current[shuttleKey] = targetPosition;
            delete markerAnimationFramesRef.current[shuttleKey];
          }
        };
        markerAnimationFramesRef.current[shuttleKey] = window.requestAnimationFrame(animateMarker);
      } else {
        markerPositionsRef.current[shuttleKey] = targetPosition;
      }
      bounds.push([coords.lat, coords.lng]);
      if (isSpottedMatch) {
        matchedBounds.push([coords.lat, coords.lng]);
      }
    });

    // ── 2km Proximity Trip Alert & Route Visuals ──────────────────────────────
    if (leafletMapRef.current && userLocation && isValidCoord(userLocation.lat, userLocation.lng)) {
      const uLat = Number(userLocation.lat);
      const uLng = Number(userLocation.lng);

      if (proximityCircleRef.current) {
        proximityCircleRef.current.remove();
        proximityCircleRef.current = null;
      }
      if (routeLineRef.current) {
        routeLineRef.current.remove();
        routeLineRef.current = null;
      }
      if (routeLabelRef.current) {
        routeLabelRef.current.remove();
        routeLabelRef.current = null;
      }

      // Check distance for selected shuttle, or any shuttle within 2km
      const targetShuttle = selectedShuttle || shuttles.find((s) => {
        const c = s.currentCoordinates;
        if (!c || !isValidCoord(c.lat, c.lng)) return false;
        const d = calculateDistanceKm(Number(c.lat), Number(c.lng), uLat, uLng);
        return d !== null && d <= 2.0;
      });

      if (targetShuttle?.currentCoordinates) {
        const sLat = Number(targetShuttle.currentCoordinates.lat);
        const sLng = Number(targetShuttle.currentCoordinates.lng);

        if (isValidCoord(sLat, sLng)) {
          const distKm = calculateDistanceKm(sLat, sLng, uLat, uLng);

          if (distKm !== null && distKm <= 2.0) {
            // Draw 2km Proximity Circle around user pickup point
            const circle = L.circle([uLat, uLng], {
              radius: 2000,
              color: '#0d9488',
              fillColor: '#14b8a6',
              fillOpacity: 0.08,
              weight: 2,
              dashArray: '6, 8',
            }).addTo(leafletMapRef.current);
            proximityCircleRef.current = circle;

            // Draw dashed connecting route line between vehicle and user
            const line = L.polyline([[sLat, sLng], [uLat, uLng]], {
              color: '#0f766e',
              weight: 3.5,
              opacity: 0.85,
              dashArray: '8, 8',
            }).addTo(leafletMapRef.current);
            routeLineRef.current = line;

            // Floating midpoint distance badge
            const midLat = (sLat + uLat) / 2;
            const midLng = (sLng + uLng) / 2;
            const midIcon = L.divIcon({
              className: 'proximity-midpoint-badge',
              html: proximityChipVisible ? `
                <div class="px-2.5 py-1 rounded-full bg-amber-400 text-gray-950 font-black text-[10px] shadow-xl border border-amber-500 whitespace-nowrap flex items-center gap-1 cursor-pointer" title="Click to close this distance chip">
                  <span>🚨</span>
                  <span>${distKm.toFixed(1)} km away (${Math.round(distKm * 1000)} m)</span>
                  <span aria-hidden="true" class="ml-1 rounded-full bg-black/10 px-1.5 py-0.5">×</span>
                </div>
              ` : '',
              iconAnchor: [55, 14],
            });
            if (proximityChipVisible) {
              const label = L.marker([midLat, midLng], { icon: midIcon, zIndexOffset: 3000 }).addTo(leafletMapRef.current);
              label.on('click', () => setProximityChipVisible(false));
              routeLabelRef.current = label;
            }

            // Trigger Trip Alert callback to parent
            const alertKey = String(targetShuttle._id);
            if (proximityAlertSentRef.current !== alertKey) {
              proximityAlertSentRef.current = alertKey;
              setProximityChipVisible(true);
              if (onProximityAlertRef.current) {
                onProximityAlertRef.current({
                  shuttle: targetShuttle,
                  distanceKm: distKm,
                  userLocation,
                });
              }
            }
          }
        }
      }
    }

    // Fit only when the set of visible or matched vehicles changes. Polling and manual
    // zoom changes must not keep snapping the map back to a close view.
    const targetBounds = matchedBounds.length > 0 ? matchedBounds : bounds;
    const matchedKey = Array.isArray(matchedShuttleIds) ? [...matchedShuttleIds].sort().join('|') : '';
    const vehicleKey = `${visibleShuttles.map((shuttle) => String(shuttle._id)).sort().join('|')}::${matchedKey}`;
    const shouldAutoFit = targetBounds.length > 0 && vehicleKey !== lastAutoFitVehicleKeyRef.current;
    if (shouldAutoFit) {
      lastAutoFitVehicleKeyRef.current = vehicleKey;
    }
    if (shouldAutoFit && targetBounds.length > 1 && !selectedShuttle && !isLiveRadarMode) {
      try {
        leafletMapRef.current.fitBounds(targetBounds, { padding: [50, 50], maxZoom: 9 });
      } catch {
        // Ignore fitBounds failure when container size is zero
      }
    } else if (shouldAutoFit && targetBounds.length === 1 && !selectedShuttle && !isLiveRadarMode) {
      leafletMapRef.current.flyTo(targetBounds[0], 9, { duration: 0.8 });
    }
  }, [shuttles, matchedShuttleIds, selectedShuttle, userLocation, mapReady, isLiveRadarMode, proximityChipVisible, mapZoom]);

  // Draw a road route to the accepted customer's pickup and a distinct pickup
  // marker. The live vehicle marker itself is refreshed by the parent page.
  useEffect(() => {
    const map = leafletMapRef.current;
    const L = window.L || window.leaflet;
    const requestId = movingTracking?.request?._id;
    const truck = movingTracking?.liveCoordinates;
    const pickup = movingTracking?.pickupCoordinates;
    const clearLayers = () => {
      movingRouteRef.current?.remove();
      movingPickupMarkerRef.current?.remove();
      movingRouteRef.current = null;
      movingPickupMarkerRef.current = null;
    };
    if (!map || !L || !mapReady || !requestId || !isValidCoord(pickup?.lat, pickup?.lng)) {
      clearLayers();
      return undefined;
    }
    clearLayers();
    const pickupIcon = L.divIcon({
      className: 'moving-pickup-marker',
      html: '<div style="background:#0f766e;color:white;border:2px solid white;border-radius:9999px;padding:5px 8px;font-weight:800;white-space:nowrap;box-shadow:0 3px 12px #0006">🏠 PICKUP</div>',
      iconSize: [84, 34],
      iconAnchor: [42, 17],
    });
    movingPickupMarkerRef.current = L.marker([Number(pickup.lat), Number(pickup.lng)], { icon: pickupIcon, zIndexOffset: 2600 }).addTo(map);
    if (!isValidCoord(truck?.lat, truck?.lng)) {
      map.flyTo([Number(pickup.lat), Number(pickup.lng)], Math.max(map.getZoom(), 13), { duration: 0.8 });
      return clearLayers;
    }

    const start = [Number(truck.lat), Number(truck.lng)];
    const end = [Number(pickup.lat), Number(pickup.lng)];
    let cancelled = false;
    const drawFallback = () => {
      if (cancelled || !map || !movingTracking?.request?._id) return;
      movingRouteRef.current = L.polyline([start, end], { color: '#111827', weight: 5, opacity: 0.9 }).addTo(map);
    };
    const controller = new AbortController();
    fetch(`https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Route unavailable')))
      .then((data) => {
        if (cancelled || controller.signal.aborted) return;
        const route = data?.routes?.[0]?.geometry?.coordinates;
        const points = Array.isArray(route) ? route.map(([lng, lat]) => [lat, lng]) : [];
        movingRouteRef.current = points.length > 1
          ? L.polyline(points, { color: '#111827', weight: 5, opacity: 0.9 }).addTo(map)
          : L.polyline([start, end], { color: '#111827', weight: 5, opacity: 0.9 }).addTo(map);
        map.fitBounds([start, end], { padding: [70, 70], maxZoom: 14, duration: 0.8 });
      })
      .catch((error) => {
        if (!cancelled && error.name !== 'AbortError') drawFallback();
      });
    return () => { cancelled = true; controller.abort(); clearLayers(); };
  }, [mapReady, movingTracking?.request?._id, movingTracking?.liveCoordinates?.lat, movingTracking?.liveCoordinates?.lng, movingTracking?.pickupCoordinates?.lat, movingTracking?.pickupCoordinates?.lng]);

  // Draw real OSRM road-route polylines & compute road ETAs for selected shuttle:
  // 1) Shuttle GPS / Origin -> Destination corridor polyline
  // 2) Shuttle GPS / Origin -> User Pickup road polyline & ETA
  useEffect(() => {
    const map = leafletMapRef.current;
    const L = window.L || window.leaflet;

    const clearShuttleRouteLayers = () => {
      shuttleRouteLineRef.current?.remove();
      shuttleRouteLineRef.current = null;
      shuttleDestMarkerRef.current?.remove();
      shuttleDestMarkerRef.current = null;
      shuttlePitstopMarkersRef.current.forEach((m) => m.remove());
      shuttlePitstopMarkersRef.current = [];
      pickupRoadLineRef.current?.remove();
      pickupRoadLineRef.current = null;
    };

    if (!map || !L || !mapReady || !selectedShuttle || selectedShuttle.vehicleCategory === 'moving') {
      clearShuttleRouteLayers();
      setSelectedRoadEta(null);
      if (onRouteMetricsRef.current) onRouteMetricsRef.current(null);
      return undefined;
    }

    const driverPoint = getShuttleMapCoordinates(selectedShuttle);
    const destPin = selectedShuttle.destinationCoordinates;
    let destPoint = isValidRoutePoint(destPin)
      ? { lat: Number(destPin.lat), lng: Number(destPin.lng) }
      : null;
    if (!destPoint && selectedShuttle.destinationCity) {
      destPoint = matchKnownSaCity(selectedShuttle.destinationCity);
    }

    const pickupPoint = userLocation && isValidRoutePoint(userLocation)
      ? { lat: Number(userLocation.lat), lng: Number(userLocation.lng) }
      : null;

    if (!driverPoint && !destPoint) {
      clearShuttleRouteLayers();
      setSelectedRoadEta(null);
      if (onRouteMetricsRef.current) onRouteMetricsRef.current(null);
      return undefined;
    }

    clearShuttleRouteLayers();
    let cancelled = false;
    const controller = new AbortController();

    const rawStops = normalizeRouteStopsList(selectedShuttle.routeStops);
    const destKey = normalizeCityKey(selectedShuttle.destinationCity);
    const intermediateStops = rawStops
      .map((stop, idx) => ({ ...stop, stopNumber: idx + 1 }))
      .filter((stop) => !destKey || normalizeCityKey(stop.city) !== destKey);

    const loadRoutes = async () => {
      const resolvedStops = await Promise.all(
        intermediateStops.map(async (stop) => {
          const point = await resolveCityCoordinates(stop.city, controller.signal);
          return point ? { ...stop, ...point } : null;
        })
      );
      if (cancelled || !leafletMapRef.current) return;

      if (!destPoint && selectedShuttle.destinationCity) {
        destPoint = await resolveCityCoordinates(selectedShuttle.destinationCity, controller.signal);
        if (cancelled || !leafletMapRef.current) return;
      }

      const validStops = resolvedStops.filter(Boolean);

      validStops.forEach((stop) => {
        const stopIcon = L.divIcon({
          className: 'shuttle-pitstop-marker',
          html: `<div style="background:#facc15;color:#111827;border:2px solid #a16207;border-radius:9999px;padding:3px 8px;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.35)">📍 ${stop.stopNumber} · ${escapeHtml(abbreviateRouteCity(stop.city))}</div>`,
          iconSize: [92, 26],
          iconAnchor: [46, 13],
        });
        const stopMarker = L.marker([stop.lat, stop.lng], { icon: stopIcon, zIndexOffset: 1550 }).addTo(leafletMapRef.current);
        shuttlePitstopMarkersRef.current.push(stopMarker);
      });

      if (destPoint) {
        const matchingDestStopIndex = rawStops.findIndex((s) => destKey && normalizeCityKey(s.city) === destKey);
        const destPrefix = matchingDestStopIndex >= 0 ? `🏁 Stop ${matchingDestStopIndex + 1} · Final` : '🏁 Final';
        const destIcon = L.divIcon({
          className: 'shuttle-destination-marker',
          html: `<div style="background:#0f172a;color:#facc15;border:2px solid #facc15;border-radius:9999px;padding:4px 9px;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.35)">${destPrefix} · ${escapeHtml(abbreviateRouteCity(selectedShuttle.destinationCity || 'Destination'))}</div>`,
          iconSize: [118, 28],
          iconAnchor: [59, 14],
        });
        shuttleDestMarkerRef.current = L.marker([destPoint.lat, destPoint.lng], { icon: destIcon, zIndexOffset: 1600 }).addTo(leafletMapRef.current);
      }

      const metrics = {
        shuttleId: String(selectedShuttle._id),
        routeDistanceKm: null,
        routeMinutes: null,
        routeEstimated: false,
        pickupDistanceKm: null,
        pickupMinutes: null,
        pickupEstimated: false,
      };

      const tasks = [];
      const corridorPoints = [driverPoint, ...validStops, destPoint].filter(Boolean);

      if (corridorPoints.length >= 2) {
        tasks.push(
          fetchRoadRoute(corridorPoints, { signal: controller.signal }).then((route) => {
            if (cancelled || !route || !leafletMapRef.current) return;
            shuttleRouteLineRef.current = L.polyline(route.geometry, {
              color: '#0f766e',
              weight: 5,
              opacity: 0.85,
            }).addTo(leafletMapRef.current);
            metrics.routeDistanceKm = route.distanceKm;
            metrics.routeMinutes = route.durationMinutes;
            metrics.routeEstimated = route.isEstimated;
          }).catch(() => {})
        );
      }

      if (driverPoint && pickupPoint) {
        tasks.push(
          fetchRoadRoute([driverPoint, pickupPoint], { signal: controller.signal }).then((pickupRoute) => {
            if (cancelled || !pickupRoute || !leafletMapRef.current) return;
            pickupRoadLineRef.current = L.polyline(pickupRoute.geometry, {
              color: '#f59e0b',
              weight: 4,
              opacity: 0.9,
              dashArray: '8, 8',
            }).addTo(leafletMapRef.current);
            metrics.pickupDistanceKm = pickupRoute.distanceKm;
            metrics.pickupMinutes = pickupRoute.durationMinutes;
            metrics.pickupEstimated = pickupRoute.isEstimated;
          }).catch(() => {})
        );
      }

      await Promise.all(tasks);
      if (cancelled) return;
      setSelectedRoadEta(metrics);
      if (onRouteMetricsRef.current) onRouteMetricsRef.current(metrics);

      const routePoints = [driverPoint, pickupPoint, ...validStops, destPoint].filter(Boolean).map((p) => [p.lat, p.lng]);
      if (routePoints.length > 1 && leafletMapRef.current) {
        try {
          leafletMapRef.current.fitBounds(routePoints, { padding: [70, 90], maxZoom: 12, duration: 0.9 });
        } catch {
          // Ignore fitBounds failure when container size is zero
        }
      }
    };

    loadRoutes();

    return () => {
      cancelled = true;
      controller.abort();
      clearShuttleRouteLayers();
    };
  }, [
    mapReady,
    selectedShuttle?._id,
    selectedShuttle?.currentCoordinates?.lat,
    selectedShuttle?.currentCoordinates?.lng,
    selectedShuttle?.destinationCoordinates?.lat,
    selectedShuttle?.destinationCoordinates?.lng,
    selectedShuttle?.destinationCity,
    selectedShuttle?.routeStops,
    userLocation?.lat,
    userLocation?.lng,
  ]);

  // Fly to selected shuttle (only when no multi-point destination bounds handle it)
  useEffect(() => {
    if (!leafletMapRef.current || !selectedShuttle) return;
    if (selectedShuttle.destinationCoordinates?.lat || selectedShuttle.destinationCity) return;
    const coords = getShuttleMapCoordinates(selectedShuttle);
    if (coords) {
      leafletMapRef.current.flyTo([coords.lat, coords.lng], 13, { duration: 1.2 });
    }
  }, [selectedShuttle]);

  // Handle GPS Locate Me
  const handleLocateMe = () => {
    if (!navigator.geolocation || !leafletMapRef.current) {
      setGprsStatus('Geolocation not supported by device.');
      return;
    }

    setLocatingUser(true);
    setGprsStatus('Acquiring phone GPS position...');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setLocatingUser(false);

        if (!isValidCoord(latitude, longitude)) {
          setGprsStatus('Invalid GPS coordinates received.');
          return;
        }

        const L = window.L || (await import('leaflet')).default;
        if (!L || !leafletMapRef.current) return;

        // Remove previous GPRS marker if any
        if (userGprsMarkerRef.current) {
          userGprsMarkerRef.current.remove();
        }

        const gprsIcon = L.divIcon({
          className: 'custom-gprs-marker',
          html: `
            <div class="relative flex items-center justify-center">
              <div class="absolute w-10 h-10 rounded-full bg-blue-500/30 animate-ping"></div>
              <div class="w-6 h-6 rounded-full bg-blue-600 border-2 border-white shadow-xl flex items-center justify-center text-white text-xs font-bold">
                <div class="w-2 h-2 rounded-full bg-white"></div>
              </div>
            </div>
          `,
          iconSize: [40, 40],
          iconAnchor: [20, 20],
        });

        const marker = L.marker([latitude, longitude], { icon: gprsIcon });
        marker.addTo(leafletMapRef.current);
        userGprsMarkerRef.current = marker;

        leafletMapRef.current.flyTo([latitude, longitude], 14, { duration: 1.5 });
        if (onUserLocationChange) {
          onUserLocationChange({ lat: latitude, lng: longitude, accuracy });
        }
        setGprsStatus(`📍 Location Locked (~${Math.round(accuracy || 10)}m accuracy)`);
        setTimeout(() => setGprsStatus(null), 4000);
      },
      (err) => {
        console.warn('Geolocation failed:', err.message);
        setLocatingUser(false);
        setGprsStatus('Could not read phone GPS. Check permissions.');
        setTimeout(() => setGprsStatus(null), 4000);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // ── "Return Map" (Recenter / Overview of all shuttles) ──────────────────────
  const handleResetView = () => {
    if (!leafletMapRef.current) return;

    // Deselect currently selected shuttle so the full card closes and view returns nicely
    if (onSelectShuttleRef.current) {
      onSelectShuttleRef.current(null);
    }

    const bounds = [];
    const matchedBounds = [];
    shuttles.forEach((s) => {
      const coords = getShuttleMapCoordinates(s);
      if (coords) bounds.push([coords.lat, coords.lng]);
    });

    if (userLocation && isValidCoord(userLocation.lat, userLocation.lng)) {
      bounds.push([Number(userLocation.lat), Number(userLocation.lng)]);
    }

    if (bounds.length > 1) {
      try {
      leafletMapRef.current.fitBounds(bounds, { padding: [60, 60], maxZoom: 9, duration: 1.2 });
      } catch (e) {
        leafletMapRef.current.flyTo([SA_CENTER.lat, SA_CENTER.lng], 7, { duration: 1.2 });
      }
    } else if (bounds.length === 1) {
      leafletMapRef.current.flyTo(bounds[0], 7, { duration: 1.2 });
    } else {
      leafletMapRef.current.flyTo([SA_CENTER.lat, SA_CENTER.lng], 6, { duration: 1.2 });
    }

    setGprsStatus('✓ Map returned to full overview');
    setTimeout(() => setGprsStatus(null), 3000);

    setTimeout(() => {
      if (leafletMapRef.current) {
        leafletMapRef.current.invalidateSize();
      }
    }, 250);
  };

  // Zoom controls
  const handleZoomIn = () => {
    if (leafletMapRef.current) {
      leafletMapRef.current.zoomIn();
    }
  };

  const handleZoomOut = () => {
    if (leafletMapRef.current && leafletMapRef.current.getZoom() > 2) {
      leafletMapRef.current.zoomOut();
    }
  };

  // Toggle fullscreen
  const handleToggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
    setTimeout(() => {
      if (leafletMapRef.current) {
        leafletMapRef.current.invalidateSize();
      }
    }, 250);
  };

  return (
    <div
      className={`relative w-full overflow-hidden border-b border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-800 transition-all duration-300 ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen' : `${heightClass} rounded-none border-x-0 border-t-0 shadow-md`
      }`}
    >
      {/* Hide native Leaflet controls to keep the UI clean and modern */}
      <style>{`
        .leaflet-div-icon.custom-shuttle-marker {
          background: transparent !important;
          border: 0 !important;
        }

        .shuttle-vehicle-pin.shuttle-vehicle-moving {
          animation: shuttle-vehicle-bob 900ms ease-in-out infinite;
        }

        @keyframes shuttle-vehicle-bob {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }

        @media (prefers-reduced-motion: reduce) {
          .shuttle-vehicle-pin.shuttle-vehicle-moving { animation: none; }
        }

        .leaflet-control-zoom,
        .leaflet-control-zoom-in,
        .leaflet-control-zoom-out,
        .leaflet-bar {
          display: none !important;
        }
      `}</style>

      {/* ── Bottom-Left: Compact vertical map layer controls ── */}
      {controlsVisible && <div aria-label="Map display controls" className="absolute bottom-3 left-3 z-[1000] flex flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white/95 shadow-xl backdrop-blur-md dark:border-gray-700/90 dark:bg-gray-900/95">
        <button
          type="button"
          onClick={() => {
            switchMapStyle('googleRoad');
            setIsLiveRadarMode(false);
          }}
          aria-label="Road map"
          className={`flex h-10 w-10 items-center justify-center transition-all ${
            mapStyle === 'googleRoad' && !isLiveRadarMode
              ? 'bg-teal-600 text-white'
              : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
          title="Road Map: Street navigation and road network"
        >
          <MapIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            switchMapStyle('googleSatellite');
            setIsLiveRadarMode(false);
          }}
          aria-label="Satellite map"
          className={`flex h-10 w-10 items-center justify-center border-t border-gray-100 transition-all dark:border-gray-800 ${
            mapStyle === 'googleSatellite' && !isLiveRadarMode
              ? 'bg-teal-600 text-white'
              : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
          title="Satellite: Aerial photography with roads and terrain"
        >
          <Satellite className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleToggleLiveRadar}
          aria-label="Vehicles sharing GPS"
          className={`flex h-10 w-10 items-center justify-center border-t border-gray-100 transition-all dark:border-gray-800 ${
            isLiveRadarMode
              ? 'bg-emerald-600 text-white'
              : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
          title="Show only vehicles currently sharing GPS"
        >
          <Radio className="h-4 w-4" />
        </button>
      </div>}

      {/* ── Top-Right: Floating Utility Controls ── */}
      {controlsVisible && <div className="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2">
        <button
          type="button"
          aria-expanded={utilityControlsExpanded}
          aria-label={utilityControlsExpanded ? 'Minimize map controls' : 'Expand map controls'}
          onClick={() => setUtilityControlsExpanded((expanded) => !expanded)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200/90 bg-white/95 text-gray-700 shadow-lg backdrop-blur-md transition hover:bg-white dark:border-gray-700/90 dark:bg-gray-900/95 dark:text-gray-200 dark:hover:bg-gray-800"
          title={utilityControlsExpanded ? 'Minimize map controls' : 'Expand map controls'}
        >
          {utilityControlsExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {/* Collapsible GPS, refresh, zoom and fullscreen controls */}
        {utilityControlsExpanded && <div className="flex flex-col rounded-2xl bg-white/95 dark:bg-gray-900/95 backdrop-blur-md shadow-xl border border-gray-200/90 dark:border-gray-700/90 overflow-hidden divide-y divide-gray-100 dark:divide-gray-800">
          {/* GPS Locate Me */}
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locatingUser}
            className="p-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 active:scale-95 transition"
            title="My GPS Location"
          >
            <Locate className={`w-4 h-4 ${locatingUser ? 'animate-spin text-blue-600' : 'text-gray-700 dark:text-gray-200'}`} />
          </button>

          {/* Live Sync / Refresh */}
          <button
            type="button"
            onClick={handleManualLiveSync}
            disabled={isLiveSyncing}
            className="p-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 active:scale-95 transition"
            title="Refresh vehicle positions"
          >
            <RefreshCw className={`w-4 h-4 ${isLiveSyncing ? 'animate-spin text-emerald-600' : 'text-gray-700 dark:text-gray-200'}`} />
          </button>

          {/* Zoom In */}
          <button
            type="button"
            onClick={handleZoomIn}
            className="p-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 active:scale-95 transition"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {/* Zoom Out */}
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={mapZoom <= 2}
            className="p-2.5 text-gray-700 transition hover:bg-gray-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="p-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 active:scale-95 transition"
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>}
      </div>}

      {controlsVisible && <button
        type="button"
        onClick={handleResetView}
        aria-label="Return map to full overview of all shuttles"
        className="absolute bottom-3 right-3 z-[1000] inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-gray-800 shadow-lg ring-1 ring-black/5 backdrop-blur transition hover:bg-white hover:shadow-xl active:scale-95 dark:bg-gray-900/95 dark:text-gray-100 dark:ring-white/10 dark:hover:bg-gray-800"
        title="Return map to full overview of all shuttles"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
      </button>}

      {movingTracking?.request && (
        <div className="absolute top-3 left-1/2 z-[1000] w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-full border border-blue-200 bg-white/95 px-3 py-2 text-xs font-bold text-blue-900 shadow-lg backdrop-blur dark:border-blue-900 dark:bg-gray-950/95 dark:text-blue-200">
          <span className={`mr-2 inline-block h-2 w-2 rounded-full ${movingTracking.liveCoordinates ? 'animate-pulse bg-blue-600' : 'bg-amber-500'}`} />
          {movingTracking.liveCoordinates ? `Driver live ±${Number(movingTracking.liveCoordinates.accuracy || 0).toFixed(0)} m · heading to pickup` : 'Driver accepted · waiting for live GPS'}
        </div>
      )}

      {selectedRoadEta && (selectedRoadEta.pickupMinutes || selectedRoadEta.routeMinutes) && !movingTracking?.request && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-[1000] flex w-[calc(100%-6.5rem)] max-w-2xl -translate-x-1/2 flex-col items-center gap-1.5">
          {selectedRoadEta && (selectedRoadEta.pickupMinutes || selectedRoadEta.routeMinutes) && (
            <div className="w-max max-w-full rounded-full border border-teal-200 bg-white/95 px-3.5 py-1.5 text-[11px] font-bold text-slate-900 shadow-lg backdrop-blur dark:border-teal-800 dark:bg-gray-950/95 dark:text-white flex items-center gap-2">
              <Navigation className="h-3.5 w-3.5 text-teal-600 shrink-0" />
              <span className="truncate">
                {selectedRoadEta.pickupMinutes
                  ? `Pickup ETA ${selectedRoadEta.pickupEstimated ? '~' : ''}${formatDurationMinutes(selectedRoadEta.pickupMinutes)} (${selectedRoadEta.pickupDistanceKm} km)`
                  : null}
                {selectedRoadEta.pickupMinutes && selectedRoadEta.routeMinutes ? ' · ' : ''}
                {selectedRoadEta.routeMinutes
                  ? `Trip ${selectedRoadEta.routeDistanceKm} km (${selectedRoadEta.routeEstimated ? '~' : ''}${formatDurationMinutes(selectedRoadEta.routeMinutes)})`
                  : null}
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Status Toast (Floating at Top-Center) ── */}
      {gprsStatus && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[1000] pointer-events-none transition-all duration-300">
          <div className="px-4 py-1.5 rounded-full bg-gray-950/90 text-white text-xs font-bold shadow-2xl border border-gray-700 flex items-center gap-2 backdrop-blur-md">
            <span>{gprsStatus}</span>
          </div>
        </div>
      )}

      {/* ── Live Map Active Pill (when Live Map mode is ON) ── */}
      {isLiveRadarMode && (
        <div className="absolute bottom-4 left-3 z-[1000] pointer-events-auto">
          <div className="px-3.5 py-1.5 rounded-full bg-emerald-950/90 border border-emerald-500/80 text-emerald-300 text-xs font-bold shadow-xl backdrop-blur-md flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>{liveActiveCount > 0 ? `📡 Live GPS • ${liveActiveCount} driver${liveActiveCount === 1 ? '' : 's'} sharing` : '📡 Live mode · waiting for driver GPS'}</span>
          </div>
        </div>
      )}

      {/* Map Leaflet Container */}
      <div ref={mapContainerRef} className="w-full h-full z-0" />
    </div>
  );
};

export default ShuttleMap;
