/**
 * Shared helpers for normalizing shuttle pitstops, deduplicating route cities,
 * and resolving driver-defined per-pitstop seat fares across map, cards, forms, and requests.
 */

export const emptyRouteStops = () => Array.from({ length: 4 }, () => ({ city: '', pricePerSeat: '' }));

export const toPositiveFare = (value) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
};

export const normalizeCityKey = (value) => String(value || '').split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Normalizes a shuttle's pitstops from either `{ city, pricePerSeat }` objects or legacy strings.
 */
export const normalizeRouteStopsList = (routeStops) =>
  (Array.isArray(routeStops) ? routeStops : [])
    .map((stop) => {
      if (typeof stop === 'string') {
        const city = stop.trim();
        return city ? { city, pricePerSeat: null } : null;
      }
      const city = String(stop?.city || '').trim();
      if (!city) return null;
      return { city, pricePerSeat: toPositiveFare(stop?.pricePerSeat) };
    })
    .filter(Boolean);

/**
 * Pads normalized pitstops into a 4-slot array for driver create/edit/add-route forms.
 */
export const buildEditableRouteStops = (routeStops) => {
  const normalized = normalizeRouteStopsList(routeStops);
  return Array.from({ length: 4 }, (_, index) => ({
    city: normalized[index]?.city || '',
    pricePerSeat: normalized[index]?.pricePerSeat ? String(normalized[index].pricePerSeat) : '',
  }));
};

/**
 * Derives the shuttle's canonical destination pricePerSeat from pitstops (or optional direct fallback).
 */
export const deriveRoutePricePerSeat = (routeStops, destinationCity = '', fallbackPrice = '') => {
  const pricedStops = normalizeRouteStopsList(routeStops).filter((stop) => stop.pricePerSeat !== null);
  const destKey = normalizeCityKey(destinationCity);
  const matchingDestStop = destKey
    ? pricedStops.find((stop) => normalizeCityKey(stop.city) === destKey)
    : null;
  if (matchingDestStop) return matchingDestStop.pricePerSeat;
  if (pricedStops.length > 0) return pricedStops[pricedStops.length - 1].pricePerSeat;
  return toPositiveFare(fallbackPrice);
};

/**
 * Returns every ordered pitstop (Stop 1..4 first, plus destination if missing).
 * A stop without a saved fare remains visible but is explicitly not bookable.
 */
export const getSelectableDestinationStops = (shuttle = {}) => {
  const stops = normalizeRouteStopsList(shuttle.routeStops);
  const fallbackFare = toPositiveFare(shuttle.pricePerSeat);
  const rawOptions = stops.map((stop, index) => ({
    ...stop,
    pricePerSeat: stop.pricePerSeat ?? fallbackFare,
    stopNumber: index + 1,
    isFinalDestination: normalizeCityKey(stop.city) === normalizeCityKey(shuttle.destinationCity),
  }));

  const destCity = String(shuttle.destinationCity || '').trim();
  const destKey = normalizeCityKey(destCity);
  if (destCity && !rawOptions.some((stop) => normalizeCityKey(stop.city) === destKey)) {
    const lastStopFare = rawOptions.length > 0 ? rawOptions[rawOptions.length - 1].pricePerSeat : null;
    rawOptions.push({
      city: destCity,
      pricePerSeat: fallbackFare ?? lastStopFare,
      stopNumber: rawOptions.length + 1,
      isFinalDestination: true,
    });
  }

  const seen = new Set();
  return rawOptions
    .filter((stop) => {
      const key = normalizeCityKey(stop.city);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((stop) => ({ ...stop, isBookable: toPositiveFare(stop.pricePerSeat) !== null }));
};

/**
 * Returns the first priced pitstop (used for selected-car preview pricing before stop selection).
 */
export const getFirstPricedStop = (shuttle = {}) => {
  const options = getSelectableDestinationStops(shuttle);
  return options.find((stop) => stop.isBookable) || null;
};

/**
 * Returns adjacent-deduplicated ordered city names from origin -> pitstops -> destination.
 */
export const getOrderedRouteCities = (shuttle = {}) => {
  const raw = [
    String(shuttle.originCity || '').trim(),
    ...normalizeRouteStopsList(shuttle.routeStops).map((stop) => stop.city),
    String(shuttle.destinationCity || '').trim(),
  ].filter(Boolean);

  return raw.filter((city, index) => index === 0 || normalizeCityKey(city) !== normalizeCityKey(raw[index - 1]));
};
