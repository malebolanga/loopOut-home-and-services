import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getBookingOutcomeSummary, SUPPORT_ROUTES } from '../src/utils/bookingOutcome.js';
import {
  deriveRoutePricePerSeat,
  getFirstPricedStop,
  getOrderedRouteCities,
  getSelectableDestinationStops,
} from '../src/utils/shuttleRouteUtils.js';
import PickupRequestSheet from '../src/components/shuttle/PickupRequestSheet.jsx';
import DriverAddRouteModal from '../src/components/shuttle/DriverAddRouteModal.jsx';

if (!globalThis.localStorage) {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
}

test('getBookingOutcomeSummary provides clear states, 48h cancellation, failure recovery, and dispute support routes', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  const futurePending = getBookingOutcomeSummary({
    status: 'pending',
    startDate: '2026-12-09T10:00:00Z',
  }, now);
  assert.equal(futurePending.stateLabel, 'Awaiting provider confirmation');
  assert.equal(futurePending.canCancel, true);
  assert.equal(futurePending.supportRoute, SUPPORT_ROUTES.contact);
  assert.equal(futurePending.helpRoute, SUPPORT_ROUTES.helpCenter);

  const soonConfirmed = getBookingOutcomeSummary({
    status: 'confirmed',
    startDate: '2026-12-05T10:00:00Z',
  }, now);
  assert.equal(soonConfirmed.stateLabel, 'Confirmed');
  assert.equal(soonConfirmed.canCancel, false);
  assert.match(soonConfirmed.cancelDisabledReason, /48 hours/i);

  const failedPayment = getBookingOutcomeSummary({
    status: 'pending',
    startDate: '2026-12-09T10:00:00Z',
    paymentStatus: 'Payment failed — action needed',
    paymentFailureReason: 'Card check declined.',
  }, now);
  assert.equal(failedPayment.hasPaymentFailure, true);
  assert.equal(failedPayment.stateLabel, 'Payment failed — action needed');
  assert.equal(failedPayment.nextAction, 'Card check declined.');

  const disputed = getBookingOutcomeSummary({
    status: 'confirmed',
    startDate: '2026-12-09T10:00:00Z',
    dispute: { status: 'open', reason: 'Key missing' },
  }, now);
  assert.equal(disputed.isDisputed, true);
  assert.equal(disputed.stateLabel, 'Dispute open');
  assert.equal(disputed.canDispute, false);
});

test('shuttleRouteUtils derives destination fare and returns all 4 selectable pitstops', () => {
  const shuttle = {
    originCity: 'Polokwane',
    destinationCity: 'Johannesburg',
    pricePerSeat: 650,
    routeStops: [
      { city: 'Pretoria', pricePerSeat: 150 },
      { city: 'Tembisa', pricePerSeat: 250 },
      { city: 'Midrand', pricePerSeat: 350 },
      { city: 'Johannesburg', pricePerSeat: 650 },
    ],
  };

  const options = getSelectableDestinationStops(shuttle);
  assert.equal(options.length, 4);
  assert.equal(options[0].city, 'Pretoria');
  assert.equal(options[0].pricePerSeat, 150);
  assert.equal(options[3].city, 'Johannesburg');
  assert.equal(options[3].pricePerSeat, 650);

  const first = getFirstPricedStop(shuttle);
  assert.equal(first.city, 'Pretoria');
  assert.equal(first.pricePerSeat, 150);

  assert.equal(deriveRoutePricePerSeat(shuttle.routeStops, 'Johannesburg'), 650);
  assert.deepEqual(getOrderedRouteCities(shuttle), [
    'Polokwane',
    'Pretoria',
    'Tembisa',
    'Midrand',
    'Johannesburg',
  ]);
});

test('PickupRequestSheet renders all 4 pitstops and updates pricing options clearly', () => {
  const shuttle = {
    _id: 'shuttle-1',
    carType: 'Toyota Quantum',
    plateNumber: 'ABC123L',
    originCity: 'Polokwane',
    destinationCity: 'Johannesburg',
    pricePerSeat: 650,
    availableSeats: 6,
    totalSeats: 14,
    routeStops: [
      { city: 'Pretoria', pricePerSeat: 150 },
      { city: 'Tembisa', pricePerSeat: 250 },
      { city: 'Midrand', pricePerSeat: 350 },
      { city: 'Johannesburg', pricePerSeat: 650 },
    ],
  };
  const html = renderToStaticMarkup(
    <PickupRequestSheet
      isOpen
      shuttle={shuttle}
      currentUser={{ name: 'Passenger', phone: '0821112222' }}
    />
  );
  assert.match(html, /4 stops on route/);
  assert.match(html, /Pretoria/);
  assert.match(html, /R150/);
  assert.match(html, /Tembisa/);
  assert.match(html, /R250/);
  assert.match(html, /Midrand/);
  assert.match(html, /R350/);
  assert.match(html, /Johannesburg/);
  assert.match(html, /R650/);
});

test('DriverAddRouteModal renders pitstop 1-4 inputs without a second standalone seat price box', () => {
  const html = renderToStaticMarkup(
    <DriverAddRouteModal
      shuttle={{
        _id: 'shuttle-2',
        carType: 'Avanza',
        carColor: 'White',
        plateNumber: 'XYZ789GP',
        totalSeats: 7,
        serviceType: 'interprovincial',
        departureProvince: 'Limpopo',
        destinationProvince: 'Gauteng',
        pricePerSeat: 300,
      }}
    />
  );
  assert.match(html, /Pitstops &amp; fares on the way/);
  assert.match(html, /Stop 1/);
  assert.match(html, /Stop 4/);
  assert.doesNotMatch(html, /Price per Seat \(ZAR\)/);
});
