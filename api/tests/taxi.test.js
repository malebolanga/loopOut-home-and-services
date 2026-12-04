import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../index.js';
import User from '../models/user.model.js';
import Shuttle from '../models/shuttle.model.js';
import TaxiDriverAvailability from '../models/TaxiDriverAvailability.js';
import PassengerTaxiRide from '../models/PassengerTaxiRide.js';
import Notification from '../models/notification.model.js';
import { connectTestDatabase, disconnectTestDatabase } from './testDatabase.js';

describe('Taxi Matching & Ride Lifecycle API', () => {
  let nearDriver;
  let farDriver;
  let passenger;
  let nearDriverToken;
  let farDriverToken;
  let passengerToken;
  let nearVehicle;
  let farVehicle;

  beforeAll(async () => {
    process.env.TAXI_BASE_FARE_RAND = '30';
    process.env.TAXI_PER_KM_RATE_RAND = '12';
    process.env.TAXI_DISPATCH_RADIUS_KM = '15';

    await connectTestDatabase();
    [nearDriver, farDriver, passenger] = await User.create([
      {
        username: 'near-taxi-driver',
        email: 'near-taxi@example.com',
        password: 'hash',
        isVerified: true,
        offeringType: 'shuttle',
        driverVerification: {
          status: 'verified',
          idDocumentUrl: 'https://example.com/id.jpg',
          facePhotoUrl: 'https://example.com/face.jpg',
          licenceDocumentUrl: 'https://example.com/lic.jpg',
        },
      },
      {
        username: 'far-taxi-driver',
        email: 'far-taxi@example.com',
        password: 'hash',
        isVerified: true,
        offeringType: 'shuttle',
        driverVerification: {
          status: 'verified',
          idDocumentUrl: 'https://example.com/id2.jpg',
          facePhotoUrl: 'https://example.com/face2.jpg',
          licenceDocumentUrl: 'https://example.com/lic2.jpg',
        },
      },
      {
        username: 'taxi-passenger',
        email: 'taxi-passenger@example.com',
        password: 'hash',
        isVerified: true,
        offeringType: 'viewer',
      },
    ]);

    nearDriverToken = jwt.sign({ id: nearDriver._id }, process.env.JWT_SECRET);
    farDriverToken = jwt.sign({ id: farDriver._id }, process.env.JWT_SECRET);
    passengerToken = jwt.sign({ id: passenger._id }, process.env.JWT_SECRET);

    [nearVehicle, farVehicle] = await Shuttle.create([
      {
        driverRef: nearDriver._id,
        driverName: 'Near Driver',
        carType: 'Toyota Corolla',
        plateNumber: 'TX11GP',
        carColor: 'Silver',
        totalSeats: 4,
        availableSeats: 4,
        serviceType: 'local',
        driverVerificationStatus: 'verified',
        originCity: 'Polokwane',
        destinationCity: 'Polokwane',
        departureDate: new Date(Date.now() + 86400000),
        departureTime: '08:00',
        pricePerSeat: 60,
        active: true,
        currentStatus: 'scheduled',
      },
      {
        driverRef: farDriver._id,
        driverName: 'Far Driver',
        carType: 'VW Polo',
        plateNumber: 'TX22GP',
        carColor: 'White',
        totalSeats: 4,
        availableSeats: 4,
        serviceType: 'local',
        driverVerificationStatus: 'verified',
        originCity: 'Pretoria',
        destinationCity: 'Pretoria',
        departureDate: new Date(Date.now() + 86400000),
        departureTime: '08:00',
        pricePerSeat: 60,
        active: true,
        currentStatus: 'scheduled',
      },
    ]);
  }, 20000);

  afterAll(async () => {
    await Promise.all([
      PassengerTaxiRide.deleteMany({ passengerRef: passenger?._id }),
      TaxiDriverAvailability.deleteMany({ driverRef: { $in: [nearDriver?._id, farDriver?._id].filter(Boolean) } }),
      Shuttle.deleteMany({ _id: { $in: [nearVehicle?._id, farVehicle?._id].filter(Boolean) } }),
      Notification.deleteMany({ userId: { $in: [nearDriver?._id, farDriver?._id, passenger?._id].filter(Boolean) } }),
      User.deleteMany({ _id: { $in: [nearDriver?._id, farDriver?._id, passenger?._id].filter(Boolean) } }),
    ]);
    await disconnectTestDatabase();
  });

  it('matches only nearby online verified taxi drivers and manages accept/confirm/cancel', async () => {
    // Near driver goes online in Polokwane (-23.9045, 29.4689)
    const onlineNear = await request(app)
      .put('/api/taxi/driver/availability')
      .set('Authorization', `Bearer ${nearDriverToken}`)
      .send({
        online: true,
        vehicleId: nearVehicle._id,
        coordinates: { lat: -23.9045, lng: 29.4689, accuracy: 15 },
      });
    expect(onlineNear.statusCode).toBe(200);
    expect(onlineNear.body.availability.online).toBe(true);

    // Far driver goes online in Pretoria (-25.7479, 28.2293) > 15km away
    const onlineFar = await request(app)
      .put('/api/taxi/driver/availability')
      .set('Authorization', `Bearer ${farDriverToken}`)
      .send({
        online: true,
        vehicleId: farVehicle._id,
        coordinates: { lat: -25.7479, lng: 28.2293, accuracy: 15 },
      });
    expect(onlineFar.statusCode).toBe(200);

    // Passenger estimates fare for Polokwane pickup -> nearby dropoff
    const estRes = await request(app)
      .post('/api/taxi/estimate')
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({
        pickup: { address: 'Mall of the North, Polokwane', lat: -23.8901, lng: 29.4841 },
        destination: { address: 'Polokwane CBD', lat: -23.9080, lng: 29.4550 },
      });
    expect(estRes.statusCode).toBe(200);
    expect(estRes.body.fareEstimate).toBeGreaterThanOrEqual(30);

    // Passenger creates ride request -> matches only near driver
    const reqRes = await request(app)
      .post('/api/taxi/request')
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({
        pickup: { address: 'Mall of the North, Polokwane', lat: -23.8901, lng: 29.4841 },
        destination: { address: 'Polokwane CBD', lat: -23.9080, lng: 29.4550 },
      });
    expect(reqRes.statusCode).toBe(201);
    expect(reqRes.body.matchedDrivers).toBe(1);
    const rideId = reqRes.body.ride._id;
    expect(reqRes.body.ride.offeredTo.map(String)).toEqual([String(nearDriver._id)]);

    // Near driver accepts at estimated fare
    const acceptRes = await request(app)
      .post(`/api/taxi/${rideId}/respond`)
      .set('Authorization', `Bearer ${nearDriverToken}`)
      .send({ action: 'accept', fareConfirmed: reqRes.body.ride.fareEstimate });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.body.ride.status).toBe('accepted');

    // Passenger confirms fare -> ready for pickup
    const confirmFareRes = await request(app)
      .post(`/api/taxi/${rideId}/confirm-fare`)
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({ approved: true });
    expect(confirmFareRes.statusCode).toBe(200);
    expect(confirmFareRes.body.ride.fareAcceptedByPassenger).toBe(true);

    // Passenger cancels before trip starts -> frees driver activeRideRef
    const cancelRes = await request(app)
      .post(`/api/taxi/${rideId}/cancel`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.body.ride.status).toBe('cancelled');

    const driverAvail = await TaxiDriverAvailability.findOne({ driverRef: nearDriver._id });
    expect(driverAvail.activeRideRef).toBeNull();
  });
});
