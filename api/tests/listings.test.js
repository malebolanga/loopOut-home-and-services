import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../index.js';
import User from '../models/user.model.js';
import Listing from '../models/listing.model.js';
import { connectTestDatabase, disconnectTestDatabase } from './testDatabase.js';

describe('Listings API', () => {
  let hostUser;
  let unverifiedHost;
  let viewerUser;
  let hostToken;
  let unverifiedHostToken;
  let viewerToken;
  const createdIds = [];

  const validListingPayload = () => ({
    name: 'Polokwane Garden Suite',
    description: 'Quiet private suite with Wi-Fi and secure parking near town.',
    near: 'Polokwane CBD',
    address: '12 Biccard Street, Polokwane, Limpopo',
    contact: 27821234567,
    host: 'Polokwane Host',
    kind: 'Guesthouse',
    cancel: 'Flexible - Free cancellation 48 hours before check-in',
    regularPrice: 650,
    pricePeriod: 'night',
    discountPrice: 550,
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
    type: 'rent',
    offer: false,
    imageUrls: ['https://example.com/polokwane-suite.jpg'],
    latitude: -23.9045,
    longitude: 29.4689,
  });

  beforeAll(async () => {
    await connectTestDatabase();
    hostUser = await User.create({
      username: 'property-host-test',
      email: 'property-host-test@example.com',
      password: 'hashed-test-password',
      isVerified: true,
      offeringType: 'property',
      avatar: 'https://example.com/host-profile.jpg',
      idDocumentUrl: 'https://example.com/host-id.pdf',
      liveSelfieUrl: 'https://example.com/host-selfie.jpg',
      kycStatus: 'verified',
    });
    unverifiedHost = await User.create({
      username: 'unverified-property-host-test',
      email: 'unverified-property-host-test@example.com',
      password: 'hashed-test-password',
      isVerified: true,
      offeringType: 'property',
    });
    viewerUser = await User.create({
      username: 'property-viewer-test',
      email: 'property-viewer-test@example.com',
      password: 'hashed-test-password',
      isVerified: true,
      offeringType: 'viewer',
    });
    hostToken = jwt.sign({ id: hostUser._id }, process.env.JWT_SECRET);
    unverifiedHostToken = jwt.sign({ id: unverifiedHost._id }, process.env.JWT_SECRET);
    viewerToken = jwt.sign({ id: viewerUser._id }, process.env.JWT_SECRET);
  }, 20000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdIds.length) await Listing.deleteMany({ _id: { $in: createdIds } });
      await User.deleteMany({ _id: { $in: [hostUser?._id, unverifiedHost?._id, viewerUser?._id].filter(Boolean) } });
    }
    await disconnectTestDatabase();
  });

  it('should get listings with default parameters', async () => {
    const res = await request(app).get('/api/listing/get');

    expect(res.statusCode).toEqual(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('should filter listings by search term', async () => {
    const res = await request(app).get('/api/listing/get?searchTerm=test');

    expect(res.statusCode).toEqual(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('requires authentication and property offeringType to create a listing', async () => {
    const unauth = await request(app).post('/api/listing/create').send(validListingPayload());
    expect(unauth.statusCode).toBe(401);

    const forbidden = await request(app)
      .post('/api/listing/create')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send(validListingPayload());
    expect(forbidden.statusCode).toBe(403);
  });

  it('requires reviewed host identity before publishing a property', async () => {
    const response = await request(app)
      .post('/api/listing/create')
      .set('Authorization', `Bearer ${unverifiedHostToken}`)
      .send(validListingPayload());

    expect(response.statusCode).toBe(403);
    expect(response.body.requiresVerification).toBe(true);
    expect(response.body.message).toMatch(/administrator identity approval/i);
  });

  it('rejects suspicious upfront-payment listing text', async () => {
    const flagged = await request(app)
      .post('/api/listing/create')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        ...validListingPayload(),
        description: 'Send deposit before viewing to secure the room.',
      });
    expect(flagged.statusCode).toBe(400);
    expect(flagged.body.message).toMatch(/Security Flag/i);
  });

  it('creates a listing owned by the authenticated host and exposes it via GET', async () => {
    const spoofedId = new mongoose.Types.ObjectId().toString();
    const created = await request(app)
      .post('/api/listing/create')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ ...validListingPayload(), userRef: spoofedId });

    expect(created.statusCode).toBe(201);
    expect(created.body.name).toBe('Polokwane Garden Suite');
    expect(String(created.body.userRef)).toBe(String(hostUser._id));
    createdIds.push(created.body._id);

    const fetched = await request(app).get(`/api/listing/get/${created.body._id}`);
    expect(fetched.statusCode).toBe(200);
    expect(fetched.body._id).toBe(created.body._id);
  });

  it('hides legacy property listings whose host identity is not approved', async () => {
    const unverifiedListing = await Listing.create({ ...validListingPayload(), userRef: unverifiedHost._id, listingType: 'property' });
    createdIds.push(unverifiedListing._id);

    const fetched = await request(app).get(`/api/listing/get/${unverifiedListing._id}`);
    expect(fetched.statusCode).toBe(404);

    const browse = await request(app).get('/api/listing/get');
    expect(browse.statusCode).toBe(200);
    expect(browse.body.some((item) => String(item._id) === String(unverifiedListing._id))).toBe(false);
  });
});
