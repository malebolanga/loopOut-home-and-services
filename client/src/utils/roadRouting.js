const routeCache = new Map();
const MAX_CACHE_ENTRIES = 60;
const CACHE_TTL_MS = 45_000;

export const isValidRoutePoint = (point) => {
  if (!point || point.lat === null || point.lat === undefined || point.lat === '' || point.lng === null || point.lng === undefined || point.lng === '') {
    return false;
  }
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
};

export const haversineKm = (a, b) => {
  if (!isValidRoutePoint(a) || !isValidRoutePoint(b)) return null;
  const R = 6371;
  const dLat = ((Number(b.lat) - Number(a.lat)) * Math.PI) / 180;
  const dLng = ((Number(b.lng) - Number(a.lng)) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((Number(a.lat) * Math.PI) / 180) *
      Math.cos((Number(b.lat) * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

export const formatDurationMinutes = (minutes) => {
  const mins = Math.max(1, Math.round(Number(minutes) || 0));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
};

const buildFallbackRoute = (validPoints) => {
  let totalKm = 0;
  for (let i = 0; i < validPoints.length - 1; i += 1) {
    totalKm += haversineKm(validPoints[i], validPoints[i + 1]) || 0;
  }
  const avgSpeedKmH = totalKm > 50 ? 85 : 42;
  return {
    geometry: validPoints.map((p) => [Number(p.lat), Number(p.lng)]),
    distanceKm: Number(totalKm.toFixed(1)),
    durationMinutes: Math.max(1, Math.ceil((totalKm / avgSpeedKmH) * 60)),
    isEstimated: true,
  };
};

/**
 * Fetches a real driving polyline & ETA between 2+ waypoints via OSRM,
 * with short-lived in-memory caching and offline/fallback estimation.
 */
export const fetchRoadRoute = async (points = [], { signal } = {}) => {
  const validPoints = points.filter(isValidRoutePoint).map((p) => ({
    lat: Number(p.lat),
    lng: Number(p.lng),
  }));
  if (validPoints.length < 2) return null;

  const cacheKey = validPoints
    .map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`)
    .join(';');

  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() - cached.storedAt < CACHE_TTL_MS) {
    return cached.value;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return buildFallbackRoute(validPoints);
  }

  const coordPath = validPoints.map((p) => `${p.lng},${p.lat}`).join(';');
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordPath}?overview=full&geometries=geojson`,
      { signal }
    );
    if (!response.ok) throw new Error('OSRM route request failed');
    const data = await response.json();
    const route = data?.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) {
      throw new Error('OSRM geometry unavailable');
    }

    const result = {
      geometry: coords.map(([lng, lat]) => [lat, lng]),
      distanceKm: Number(((Number(route.distance) || 0) / 1000).toFixed(1)),
      durationMinutes: Math.max(1, Math.ceil((Number(route.duration) || 60) / 60)),
      isEstimated: false,
    };

    if (routeCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = routeCache.keys().next().value;
      if (oldestKey) routeCache.delete(oldestKey);
    }
    routeCache.set(cacheKey, { value: result, storedAt: Date.now() });
    return result;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return buildFallbackRoute(validPoints);
  }
};
