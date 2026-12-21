import { fetchRoadRoute, isValidRoutePoint } from './roadRouting';

const localDateString = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const calculateShuttleArrival = async ({ departureDate, departureTime, originCoordinates, destinationCoordinates }) => {
  if (!departureDate || !/^\d{1,2}:\d{2}$/.test(String(departureTime || ''))
    || !isValidRoutePoint(originCoordinates) || !isValidRoutePoint(destinationCoordinates)) return '';

  const departure = new Date(`${departureDate}T${departureTime}:00`);
  if (!Number.isFinite(departure.getTime())) return '';
  const route = await fetchRoadRoute([originCoordinates, destinationCoordinates]);
  if (!route?.durationMinutes) return '';

  const arrival = new Date(departure.getTime() + route.durationMinutes * 60_000);
  return `${localDateString(arrival)}T${String(arrival.getHours()).padStart(2, '0')}:${String(arrival.getMinutes()).padStart(2, '0')}`;
};

export const formatShuttleArrival = (value) => {
  if (!value) return 'Arrival estimate unavailable';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(value))) {
    const [datePart, timePart] = String(value).split('T');
    const arrival = new Date(`${datePart}T${timePart}:00`);
    if (Number.isFinite(arrival.getTime())) {
      return arrival.toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
  }
  return String(value);
};
