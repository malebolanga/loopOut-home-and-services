import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Clock3, MapPin, Navigation, Phone, Radio, ShieldCheck, Truck } from 'lucide-react';
import { fetchRoadRoute, formatDurationMinutes, haversineKm, isValidRoutePoint } from '../../utils/roadRouting';
import { geocodeAddress } from '../../utils/geocoding';
import CourierDeliveryDetails from './CourierDeliveryDetails';

const ARRIVAL_RADIUS_KM = 0.15;

const COURIER_STAGE_LABELS = {
  unassigned: 'Awaiting courier',
  assigned: 'Courier assigned',
  picked_up: 'Picked up',
  en_route: 'On the way',
  arrived: 'Arrived',
  delivered: 'Delivered',
};

/**
 * Computes separated delivery lifecycle states ("scheduled", "available", "live GPS")
 * and enforces strict pre-assignment hiding of route line, ETA, arrival alert, and driver contact.
 */
export const getDeliveryTrackingState = (order) => {
  if (!order || order.fulfilment !== 'delivery') {
    return {
      isDelivery: false,
      isScheduled: false,
      isAvailableForCourier: false,
      isAssigned: false,
      liveGpsActive: false,
      assignmentStatus: 'unassigned',
    };
  }

  const assignmentStatus = order.courier?.assignmentStatus || 'unassigned';
  const isAssigned = Boolean(
    order.isAssigned === true
    || (order.courier?.courierId && assignmentStatus !== 'unassigned')
  );
  const scheduledTs = order.scheduledFor ? new Date(order.scheduledFor).getTime() : 0;
  const isScheduled = Boolean(
    order.isScheduled === true
    || (scheduledTs > Date.now() && !['Completed', 'Cancelled'].includes(order.status))
  );
  const isAvailableForCourier = Boolean(
    !isAssigned
    && ['Preparing', 'Ready for Collection'].includes(order.status)
    && !['Completed', 'Cancelled'].includes(order.status)
  );
  const liveUpdatedAt = order.courier?.liveLocation?.updatedAt
    ? new Date(order.courier.liveLocation.updatedAt).getTime()
    : 0;
  const liveGpsActive = Boolean(
    isAssigned
    && ['assigned', 'picked_up', 'en_route', 'arrived'].includes(assignmentStatus)
    && isValidRoutePoint(order.courier?.liveLocation)
    && order.courier?.liveLocation?.isLive === true
    && (order.liveGpsActive === true || (liveUpdatedAt > 0 && Date.now() - liveUpdatedAt <= 5 * 60 * 1000))
  );

  return {
    isDelivery: true,
    isScheduled,
    isAvailableForCourier,
    isAssigned,
    liveGpsActive,
    assignmentStatus,
  };
};

export default function DeliveryRouteTracker({ order, compact = false }) {
  const {
    isDelivery,
    isScheduled,
    isAvailableForCourier,
    isAssigned,
    liveGpsActive,
    assignmentStatus,
  } = getDeliveryTrackingState(order);

  const [resolvedDestCoords, setResolvedDestCoords] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const mapContainerRef = useRef(null);
  const leafletMapRef = useRef(null);
  const layersRef = useRef([]);

  const liveCourierPoint = useMemo(() => {
    if (!isAssigned || !isValidRoutePoint(order?.courier?.liveLocation)) return null;
    return {
      lat: Number(order.courier.liveLocation.lat),
      lng: Number(order.courier.liveLocation.lng),
    };
  }, [isAssigned, order?.courier?.liveLocation]);

  const directDeliveryPoint = useMemo(() => {
    if (!isAssigned) return null;
    if (isValidRoutePoint(order?.deliveryCoordinates)) {
      return {
        lat: Number(order.deliveryCoordinates.lat),
        lng: Number(order.deliveryCoordinates.lng),
      };
    }
    return null;
  }, [isAssigned, order?.deliveryCoordinates]);

  const destinationPoint = directDeliveryPoint || resolvedDestCoords;

  // Resolve drop-off coordinates from delivery address ONLY after courier assignment
  useEffect(() => {
    if (!isDelivery || !isAssigned || directDeliveryPoint || !order?.deliveryAddress) {
      setResolvedDestCoords(null);
      return undefined;
    }
    const controller = new AbortController();
    geocodeAddress(order.deliveryAddress, controller.signal)
      .then((coords) => {
        if (isValidRoutePoint(coords)) setResolvedDestCoords(coords);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isDelivery, isAssigned, directDeliveryPoint, order?.deliveryAddress]);

  // Fetch OSRM driving route & ETA ONLY after assignment AND when both courier live GPS + drop-off exist
  useEffect(() => {
    if (!isAssigned || !liveCourierPoint || !destinationPoint) {
      setRouteInfo(null);
      setRouteLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setRouteLoading(true);
    fetchRoadRoute([liveCourierPoint, destinationPoint], { signal: controller.signal })
      .then((route) => {
        setRouteInfo(route);
        setRouteLoading(false);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setRouteLoading(false);
      });
    return () => controller.abort();
  }, [isAssigned, liveCourierPoint, destinationPoint]);

  const distanceToDropoffKm = useMemo(() => {
    if (!isAssigned || !liveCourierPoint || !destinationPoint) return null;
    return haversineKm(liveCourierPoint, destinationPoint);
  }, [isAssigned, liveCourierPoint, destinationPoint]);

  const hasArrived = Boolean(
    isAssigned && (
      assignmentStatus === 'arrived'
      || (distanceToDropoffKm !== null && distanceToDropoffKm <= ARRIVAL_RADIUS_KM)
    )
  );

  // Render Leaflet map with route polyline ONLY after assignment when live courier GPS exists
  useEffect(() => {
    if (!isAssigned || !liveCourierPoint || !mapContainerRef.current) {
      if (leafletMapRef.current) {
        try { leafletMapRef.current.remove(); } catch { /* ignore unmount cleanup */ }
        leafletMapRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    import('leaflet').then(({ default: L }) => {
      if (cancelled || !mapContainerRef.current) return;
      let map = leafletMapRef.current;
      if (!map) {
        map = L.map(mapContainerRef.current, {
          zoomControl: true,
          attributionControl: false,
        }).setView([liveCourierPoint.lat, liveCourierPoint.lng], 14);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
          maxZoom: 19,
        }).addTo(map);
        leafletMapRef.current = map;
      }

      layersRef.current.forEach((layer) => {
        try { map.removeLayer(layer); } catch { /* ignore layer cleanup */ }
      });
      layersRef.current = [];

      const courierIcon = L.divIcon({
        className: 'food-courier-pin',
        html: '<div style="width:28px;height:28px;border-radius:9999px;background:#0f172a;color:#fbbf24;display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.35);">🛵</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const courierMarker = L.marker([liveCourierPoint.lat, liveCourierPoint.lng], { icon: courierIcon })
        .bindPopup(`${order?.courier?.name || 'Courier'} (${liveGpsActive ? 'Live GPS' : 'Last GPS'})`)
        .addTo(map);
      layersRef.current.push(courierMarker);

      const boundsPoints = [[liveCourierPoint.lat, liveCourierPoint.lng]];

      if (destinationPoint) {
        const destIcon = L.divIcon({
          className: 'food-dest-pin',
          html: '<div style="width:26px;height:26px;border-radius:9999px;background:#059669;color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:13px;border:2px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.3);">📍</div>',
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        const destMarker = L.marker([destinationPoint.lat, destinationPoint.lng], { icon: destIcon })
          .bindPopup(order?.deliveryAddress || 'Delivery address')
          .addTo(map);
        layersRef.current.push(destMarker);
        boundsPoints.push([destinationPoint.lat, destinationPoint.lng]);
      }

      if (routeInfo?.geometry?.length >= 2) {
        const polyline = L.polyline(routeInfo.geometry, {
          color: '#f59e0b',
          weight: 5,
          opacity: 0.9,
          dashArray: routeInfo.isEstimated ? '6, 8' : undefined,
        }).addTo(map);
        layersRef.current.push(polyline);
        map.fitBounds(polyline.getBounds(), { padding: [26, 26], maxZoom: 16 });
      } else if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [26, 26], maxZoom: 15 });
      } else {
        map.setView([liveCourierPoint.lat, liveCourierPoint.lng], 15);
      }

      window.setTimeout(() => {
        if (leafletMapRef.current) leafletMapRef.current.invalidateSize();
      }, 150);
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isAssigned, liveCourierPoint, destinationPoint, routeInfo, liveGpsActive, order?.courier?.name, order?.deliveryAddress]);

  useEffect(() => () => {
    if (leafletMapRef.current) {
      try { leafletMapRef.current.remove(); } catch { /* ignore unmount cleanup */ }
      leafletMapRef.current = null;
    }
  }, []);

  if (!isDelivery) return null;

  const scheduleLabel = isScheduled && order?.scheduledFor
    ? `Scheduled · ${new Date(order.scheduledFor).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
    : null;

  return (
    <div className="space-y-3 rounded-2xl border border-gray-200 bg-gray-50/90 p-3.5 dark:border-gray-800 dark:bg-gray-900/70">
      {/* Separate state indicators: Scheduled, Available, Assigned, Live GPS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-gray-900 dark:text-white">
          <Truck className="h-4 w-4 text-amber-500" />
          Delivery Status
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {scheduleLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-800 dark:bg-purple-950/60 dark:text-purple-200">
              <Clock3 className="h-3 w-3" /> {scheduleLabel}
            </span>
          )}
          {isAvailableForCourier && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
              Available for courier
            </span>
          )}
          {isAssigned && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              liveGpsActive
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                : 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
            }`}>
              <Radio className={`h-3 w-3 ${liveGpsActive ? 'animate-pulse text-emerald-600' : 'text-gray-400'}`} />
              {liveGpsActive ? 'Live GPS' : 'GPS off'}
            </span>
          )}
        </div>
      </div>

      {isAssigned && !compact && <CourierDeliveryDetails key={order.id || order._id} order={order} />}
      {/* BEFORE ASSIGNMENT: Never expose route line, ETA, arrival alert, or driver contact */}
      {!isAssigned ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-3.5 py-3 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-950/60 dark:text-gray-300">
          <p className="font-bold text-gray-800 dark:text-gray-100">
            {isScheduled
              ? 'Scheduled delivery — preparing before courier dispatch'
              : isAvailableForCourier
                ? 'Available for courier pickup — awaiting real driver assignment'
                : 'Preparing in kitchen — not dispatched to a courier yet'}
          </p>
          <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
            Route line, ETA, arrival alert, and driver contact will appear automatically only after a driver is assigned.
          </p>
        </div>
      ) : assignmentStatus === 'delivered' ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">Delivery marked complete.</p>
      ) : (
        <>
          {/* Arrival Alert (only after assignment when courier is nearby or arrived) */}
          {hasArrived && order?.status !== 'Completed' && (
            <div role="status" className="flex items-center gap-2.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-white shadow-sm">
              <BellRing className="h-4 w-4 shrink-0 animate-bounce" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold">Your courier has arrived</p>
                <p className="text-[11px] text-emerald-100">
                  {order.courier?.name || 'Driver'} is at your delivery point. Meet them to collect your order.
                </p>
              </div>
            </div>
          )}

          {/* Assigned Courier Contact Card (only after assignment) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-white p-3 ring-1 ring-gray-200 dark:bg-gray-950/70 dark:ring-gray-800">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-gray-900 dark:text-white">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {order.courier?.name || 'Assigned Courier'}
                </span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  {COURIER_STAGE_LABELS[assignmentStatus] || assignmentStatus}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                {[order.courier?.vehicleType, order.courier?.plateNumber].filter(Boolean).join(' · ') || 'Assigned delivery driver'}
              </p>
            </div>
            {order.courier?.phone && (
              <a
                href={`tel:${order.courier.phone}`}
                onClick={(event) => event.stopPropagation()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Phone className="h-3.5 w-3.5" /> Call driver
              </a>
            )}
          </div>

          {/* Real Road ETA Banner (only when assigned + courier GPS is available) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-gray-200 dark:bg-gray-950/70 dark:ring-gray-800">
            <span className="inline-flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
              <Navigation className="h-3.5 w-3.5 text-amber-500" />
              {!liveCourierPoint
                ? 'Waiting for courier to start active-job GPS'
                : routeLoading
                  ? 'Calculating road route & ETA…'
                  : routeInfo
                    ? `ETA: ${routeInfo.isEstimated ? '~' : ''}${formatDurationMinutes(routeInfo.durationMinutes)} (${routeInfo.distanceKm} km${routeInfo.isEstimated ? ' est.' : ''})`
                    : 'Live courier GPS connected'}
            </span>
            {order?.deliveryAddress && (
              <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400">
                <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
                <span className="truncate">{order.deliveryAddress}</span>
              </span>
            )}
          </div>

          {/* Route Line Map (rendered ONLY after assignment + when courier live GPS exists) */}
          {liveCourierPoint && !compact && (
            <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
              <div ref={mapContainerRef} className="h-44 w-full bg-gray-100 dark:bg-gray-800" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
