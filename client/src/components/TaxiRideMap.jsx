import { useEffect, useRef, useState } from 'react';
import { fetchRoadRoute, formatDurationMinutes, haversineKm, isValidRoutePoint } from '../utils/roadRouting';

export default function TaxiRideMap({ ride }) {
  const mapNode = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef([]);
  const [route, setRoute] = useState(null);
  const driver = isValidRoutePoint(ride?.driverLocation) ? ride.driverLocation : null;
  const pickup = isValidRoutePoint(ride?.pickup) ? ride.pickup : null;
  const destination = isValidRoutePoint(ride?.destination) ? ride.destination : null;
  const approaching = ['accepted', 'driver_arriving'].includes(ride?.status) && Boolean(driver && pickup);
  const routePoints = approaching ? [driver, pickup] : (driver && destination ? [driver, destination] : (pickup && destination ? [pickup, destination] : []));

  useEffect(() => {
    if (routePoints.length < 2) { setRoute(null); return undefined; }
    const controller = new AbortController();
    fetchRoadRoute(routePoints, { signal: controller.signal }).then(setRoute).catch((error) => {
      if (error?.name !== 'AbortError') setRoute(null);
    });
    return () => controller.abort();
  }, [ride?._id, ride?.status, driver?.lat, driver?.lng, pickup?.lat, pickup?.lng, destination?.lat, destination?.lng]);

  useEffect(() => {
    if (!mapNode.current || routePoints.length < 2) return undefined;
    let cancelled = false;
    import('leaflet').then(({ default: L }) => {
      if (cancelled || !mapNode.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(mapNode.current, { attributionControl: false }).setView([routePoints[0].lat, routePoints[0].lng], 13);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 19 }).addTo(mapRef.current);
      }
      layersRef.current.forEach((layer) => layer.remove());
      layersRef.current = [];
      const points = [pickup, destination, driver].filter(Boolean);
      points.forEach((point, index) => {
        const icon = L.divIcon({ className: '', html: `<span style="display:grid;place-items:center;width:30px;height:30px;border:3px solid white;border-radius:50%;background:${index === 2 ? '#2563eb' : index === 0 ? '#e11d48' : '#0f172a'};color:white;font-weight:900;font-size:12px;box-shadow:0 2px 8px #0005">${index === 2 ? 'D' : index === 0 ? 'P' : 'D'}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
        layersRef.current.push(L.marker([point.lat, point.lng], { icon }).addTo(mapRef.current));
      });
      if (route?.geometry?.length > 1) layersRef.current.push(L.polyline(route.geometry, { color: '#e11d48', weight: 5, opacity: 0.85 }).addTo(mapRef.current));
      const bounds = L.latLngBounds(points.map(({ lat, lng }) => [lat, lng]));
      if (route?.geometry?.length > 1) route.geometry.forEach((point) => bounds.extend(point));
      mapRef.current.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
      window.setTimeout(() => mapRef.current?.invalidateSize(), 100);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [ride?._id, ride?.status, route, driver?.lat, driver?.lng, pickup?.lat, pickup?.lng, destination?.lat, destination?.lng]);

  useEffect(() => () => { mapRef.current?.remove(); mapRef.current = null; }, []);

  if (!pickup || !destination) return null;
  const eta = approaching && driver && pickup ? route?.durationMinutes : (driver && destination ? route?.durationMinutes : null);
  const distance = approaching && driver && pickup ? haversineKm(driver, pickup) : null;
  return <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700" aria-label="Live taxi route map">
    <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 text-xs dark:bg-gray-900">
      <strong className="text-slate-800 dark:text-slate-100">{driver ? (approaching ? 'Driver approaching pickup' : 'Live trip location') : 'Pickup and destination'}</strong>
      {approaching && eta != null && <span className="font-bold text-blue-700 dark:text-blue-300">About {formatDurationMinutes(eta)}{route?.isEstimated ? ' · estimated' : ' · road ETA'}</span>}
      {approaching && distance != null && eta == null && <span className="text-slate-600 dark:text-slate-300">Driver is {distance.toFixed(1)} km away · GPS estimate</span>}
      {!driver && <span className="text-slate-500">Driver location appears after acceptance</span>}
    </div>
    <div ref={mapNode} className="h-64 w-full bg-slate-100 sm:h-72" />
    <div className="flex gap-4 bg-white px-3 py-2 text-[10px] font-semibold text-slate-600 dark:bg-gray-900 dark:text-slate-300"><span>🔴 Pickup</span><span>⚫ Destination</span>{driver && <span>🔵 Driver</span>}</div>
  </section>;
}
