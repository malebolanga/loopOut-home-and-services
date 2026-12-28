// Keep legacy listing defaults aligned with the booking form.
export function getPropertyRatePeriod(listing) {
  if (['hour', 'day', 'night', 'month'].includes(listing?.pricePeriod)) return listing.pricePeriod;
  if (['office', 'hourly_room', 'room_hourly'].includes(listing?.type)) return 'hour';
  if (listing?.type === 'over') return 'night';
  if (['house', 'apartment'].includes(listing?.kind)) return 'day';
  if (['rent', 'apartment'].includes(listing?.type)) return 'month';
  return 'day';
}
