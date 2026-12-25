// Date-only accommodation reservations use the property's local times.
// LoopOut's current accommodation market is South Africa.
export function getStaySchedule(startDate, endDate, listing) {
  const dateAt = (value, time, fallback) => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    if (listing?.pricePeriod === 'hour' || !date.toISOString().endsWith('T00:00:00.000Z')) return date;
    const localTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || '')) ? time : fallback;
    return new Date(`${date.toISOString().slice(0, 10)}T${localTime}:00+02:00`);
  };
  return {
    checkInAt: dateAt(startDate, listing?.checkInTime, '14:00'),
    checkOutAt: dateAt(endDate, listing?.checkOutTime, '11:00'),
  };
}

export function getStayGuideVisibility(booking, listing, isHost = false) {
  const schedule = booking.staySchedule?.checkInAt
    ? booking.staySchedule
    : getStaySchedule(booking.startDate, booking.endDate, listing);
  const availableAt = schedule.checkInAt ? new Date(new Date(schedule.checkInAt).getTime() - 48 * 60 * 60 * 1000) : null;
  const confirmed = ['confirmed', 'approved', 'completed'].includes(booking.status);
  return {
    stayGuideAvailableAt: confirmed ? availableAt : null,
    stayGuide: isHost || (confirmed && availableAt && availableAt <= new Date()) ? booking.stayGuide || null : null,
  };
}
