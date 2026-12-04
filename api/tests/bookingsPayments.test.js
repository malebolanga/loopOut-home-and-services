import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../index.js';
import User from '../models/user.model.js';
import Listing from '../models/listing.model.js';
import Booking from '../models/Booking.js';
import PaymentIntent from '../models/paymentIntent.model.js';
import Escrow from '../models/escrow.model.js';
import Shuttle from '../models/shuttle.model.js';
import ShuttleBooking from '../models/shuttleBooking.model.js';
import Notification from '../models/notification.model.js';
import { generatePayfastSignature } from '../utils/payfast.js';
import { connectTestDatabase, disconnectTestDatabase } from './testDatabase.js';

describe('Bookings, Cancellation, PayFast Callbacks, and Dispute Recovery API', () => {
  let host;
  let guest;
  let driver;
  let hostToken;
  let guestToken;
  let listing;
  let shuttle;

  beforeAll(async () => {
    process.env.PAYFAST_MERCHANT_ID = '10000100';
    process.env.PAYFAST_MERCHANT_KEY = '46f0cd694581a';
    process.env.PAYFAST_PASSPHRASE = 'test-payfast-passphrase';
    process.env.APP_URL = 'http://localhost:5173';
    process.env.BACKEND_URL = 'http://localhost:3000';

    await connectTestDatabase();
    [host, guest, driver] = await User.create([
      { username: 'booking-host', email: 'booking-host@example.com', password: 'hash', isVerified: true, offeringType: 'property' },
      { username: 'booking-guest', email: 'booking-guest@example.com', password: 'hash', isVerified: true, offeringType: 'viewer' },
      { username: 'shuttle-cb-driver', email: 'shuttle-cb-driver@example.com', password: 'hash', isVerified: true, offeringType: 'shuttle' },
    ]);
    hostToken = jwt.sign({ id: host._id }, process.env.JWT_SECRET);
    guestToken = jwt.sign({ id: guest._id }, process.env.JWT_SECRET);

    listing = await Listing.create({
      userRef: host._id,
      name: 'Pretoria Sunny Room',
      description: 'Comfortable room in Hatfield',
      near: 'Hatfield',
      address: '10 Burnett St, Pretoria',
      contact: 27821112222,
      host: 'Booking Host',
      kind: 'Single Room',
      cancel: 'Flexible - 48h notice',
      regularPrice: 500,
      pricePeriod: 'night',
      discountPrice: 500,
      bathrooms: 1,
      bedrooms: 1,
      furnished: true,
      wifi: true,
      parking: true,
      pool: false,
      kitchen: true,
      stove: true,
      tv: true,
      storage: false,
      security: true,
      hot: true,
      pets: false,
      prepaid: false,
      fridge: true,
      share: false,
      breakfast: false,
      party: false,
      type: 'over',
      offer: false,
      imageUrls: ['https://example.com/room.jpg'],
    });

    shuttle = await Shuttle.create({
      driverRef: driver._id,
      driverName: 'Shuttle Callback Driver',
      plateNumber: 'CB01GP',
      carType: 'Quantum',
      carColor: 'White',
      totalSeats: 10,
      availableSeats: 8,
      originCity: 'Polokwane',
      destinationCity: 'Johannesburg',
      routeStops: [
        { city: 'Pretoria', pricePerSeat: 180 },
        { city: 'Johannesburg', pricePerSeat: 300 },
      ],
      departureDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      departureTime: '08:00',
      pricePerSeat: 300,
      active: true,
      currentStatus: 'scheduled',
    });
  }, 20000);

  afterAll(async () => {
    await Promise.all([
      Escrow.deleteMany({ clientId: guest?._id }),
      PaymentIntent.deleteMany({ purchaserId: guest?._id }),
      Booking.deleteMany({ user: guest?._id }),
      ShuttleBooking.deleteMany({ passengerRef: guest?._id }),
      Shuttle.deleteMany({ _id: shuttle?._id }),
      Listing.deleteMany({ _id: listing?._id }),
      Notification.deleteMany({ userId: { $in: [host?._id, guest?._id, driver?._id].filter(Boolean) } }),
      User.deleteMany({ _id: { $in: [host?._id, guest?._id, driver?._id].filter(Boolean) } }),
    ]);
    await disconnectTestDatabase();
  });

  it('creates a booking and enforces 48-hour cancellation rules', async () => {
    const startSoon = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const endSoon = new Date(startSoon.getTime() + 24 * 60 * 60 * 1000);

    const soonRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({
        listingId: listing._id,
        startDate: startSoon.toISOString(),
        endDate: endSoon.toISOString(),
        numberOfGuests: 1,
        phone: '0820001111',
      });
    expect(soonRes.statusCode).toBe(201);
    const soonBookingId = soonRes.body.booking._id;

    // Cannot cancel inside 48 hours as guest
    const blockedCancel = await request(app)
      .post(`/api/bookings/update/${soonBookingId}`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ status: 'cancelled', cancellationReason: 'Plans changed' });
    expect(blockedCancel.statusCode).toBe(409);

    // Booking > 48 hours ahead can be cancelled with a reason
    const startLater = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const endLater = new Date(startLater.getTime() + 24 * 60 * 60 * 1000);
    const laterRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({
        listingId: listing._id,
        startDate: startLater.toISOString(),
        endDate: endLater.toISOString(),
        numberOfGuests: 1,
        phone: '0820001111',
      });
    expect(laterRes.statusCode).toBe(201);

    const missingReason = await request(app)
      .post(`/api/bookings/update/${laterRes.body.booking._id}`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ status: 'cancelled', cancellationReason: '' });
    expect(missingReason.statusCode).toBe(400);

    const cancelled = await request(app)
      .post(`/api/bookings/update/${laterRes.body.booking._id}`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ status: 'cancelled', cancellationReason: 'Flight rescheduled' });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(cancelled.body.cancellationReason).toBe('Flight rescheduled');
  });

  it('handles PayFast COMPLETE, FAILED ITN callbacks, payment recovery, and disputes', async () => {
    const startAt = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 24 * 60 * 60 * 1000);

    const bookingRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({
        listingId: listing._id,
        startDate: startAt.toISOString(),
        endDate: endAt.toISOString(),
        numberOfGuests: 1,
        phone: '0820001111',
      });
    expect(bookingRes.statusCode).toBe(201);
    const bookingId = bookingRes.body.booking._id;

    // 1. Initialize escrow checkout -> creates pending PaymentIntent
    const escrowInit = await request(app)
      .post('/api/payment/escrow')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ serviceId: listing._id, name: 'Booking Guest', email: 'booking-guest@example.com' });
    expect(escrowInit.statusCode).toBe(200);
    const mPaymentId = escrowInit.body.payfast.fields.m_payment_id;

    // 2. Reject invalid ITN signature
    const badItn = await request(app)
      .post('/api/payment/itn')
      .send({ merchant_id: '10000100', m_payment_id: mPaymentId, payment_status: 'COMPLETE', amount_gross: '500.00', signature: 'invalid' });
    expect(badItn.statusCode).toBe(400);

    // 3. Simulate FAILED ITN callback -> sets booking paymentFailureReason & recovery guidance
    const failedFields = {
      merchant_id: '10000100',
      m_payment_id: mPaymentId,
      payment_status: 'FAILED',
      amount_gross: '500.00',
      pf_payment_id: 'pf-fail-001',
    };
    const failedSig = generatePayfastSignature(failedFields);
    const failedItn = await request(app)
      .post('/api/payment/itn')
      .send({ ...failedFields, signature: failedSig });
    expect(failedItn.statusCode).toBe(200);

    const afterFail = await Booking.findById(bookingId);
    expect(afterFail.paymentFailureReason).toMatch(/Online payment failed/i);
    expect(afterFail.paymentStatus).toMatch(/Payment failed/i);

    // 4. Recover payment via retry_checkout then process signed COMPLETE ITN -> escrow held + booking confirmed
    const recoverRes = await request(app)
      .post(`/api/bookings/${bookingId}/payment-recovery`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ action: 'retry_checkout' });
    expect(recoverRes.statusCode).toBe(200);
    expect(recoverRes.body.booking.paymentFailureReason).toBe('');

    const completeFields = {
      merchant_id: '10000100',
      m_payment_id: mPaymentId,
      payment_status: 'COMPLETE',
      amount_gross: '500.00',
      pf_payment_id: 'pf-complete-001',
    };
    const completeSig = generatePayfastSignature(completeFields);
    const completeItn = await request(app)
      .post('/api/payment/itn')
      .send({ ...completeFields, signature: completeSig });
    expect(completeItn.statusCode).toBe(200);

    const confirmed = await Booking.findById(bookingId);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.paymentStatus).toBe('Paid into LoopOut Escrow');

    const heldEscrow = await Escrow.findOne({ bookingId });
    expect(heldEscrow).toBeTruthy();
    expect(heldEscrow.status).toBe('held');

    // 5. Open a dispute -> moves Escrow to disputed and sets booking.dispute.status = 'open'
    const disputeRes = await request(app)
      .post(`/api/bookings/${bookingId}/dispute`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ reason: 'Check-in keys were not provided on arrival.' });
    expect(disputeRes.statusCode).toBe(200);
    expect(disputeRes.body.booking.dispute.status).toBe('open');
    expect(disputeRes.body.supportRoute).toBe('/contact');

    const disputedEscrow = await Escrow.findById(heldEscrow._id);
    expect(disputedEscrow.status).toBe('disputed');

    // 6. Shuttle FAILED + COMPLETE ITN callback handling
    const shuttleBooking = await ShuttleBooking.create({
      shuttleRef: shuttle._id,
      driverRef: driver._id,
      passengerRef: guest._id,
      passengerName: 'Shuttle Guest',
      passengerPhone: '0820001111',
      seatsBooked: 1,
      seatPrice: 180,
      seatCharge: 180,
      destinationStop: 'Pretoria',
      totalPrice: 180,
      status: 'approved',
      ticketCode: 'LOOP-TEST01',
    });

    const shuttleFail = {
      merchant_id: '10000100',
      m_payment_id: `shuttle-${shuttleBooking._id}`,
      payment_status: 'CANCELLED',
      amount_gross: '180.00',
      pf_payment_id: 'pf-shuttle-cancel',
    };
    const shuttleFailRes = await request(app)
      .post('/api/payment/itn')
      .send({ ...shuttleFail, signature: generatePayfastSignature(shuttleFail) });
    expect(shuttleFailRes.statusCode).toBe(200);

    const failedShuttleBooking = await ShuttleBooking.findById(shuttleBooking._id);
    expect(failedShuttleBooking.paymentStatus).toBe('cancelled');
    expect(failedShuttleBooking.paymentFailureReason).toMatch(/cancelled/i);
    expect(failedShuttleBooking.status).toBe('approved');

    const shuttleOk = {
      merchant_id: '10000100',
      m_payment_id: `shuttle-${shuttleBooking._id}`,
      payment_status: 'COMPLETE',
      amount_gross: '180.00',
      pf_payment_id: 'pf-shuttle-ok',
    };
    const shuttleOkRes = await request(app)
      .post('/api/payment/itn')
      .send({ ...shuttleOk, signature: generatePayfastSignature(shuttleOk) });
    expect(shuttleOkRes.statusCode).toBe(200);

    const paidShuttleBooking = await ShuttleBooking.findById(shuttleBooking._id);
    expect(paidShuttleBooking.status).toBe('paid');
    expect(paidShuttleBooking.paymentStatus).toBe('paid');
  });
});
