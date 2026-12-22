import express from 'express';
import {
  createShuttle,
  addRouteToShuttle,
  activateSavedShuttleRoute,
  getShuttles,
  getShuttleById,
  updateShuttleLocation,
  updateShuttle,
  deleteShuttle,
  getMyDriverShuttles,
  getDriverOnlineStatus,
  setDriverOnlineStatus,
  sendShuttleDepartureReminder,
} from '../controllers/shuttle.controller.js';
import { verifyToken } from '../utils/verifyUser.js';
import { subscribePublicShuttleStream } from '../utils/shuttleRealtime.js';
import {
  getNearbyMovingVehicles,
  createMovingVehicle,
  closeMovingVehicle,
  repostMovingVehicle,
  createMovingRequest,
  getMyMovingRequests,
  updateMovingRequest,
  markMovingArrived,
  updateMovingVehicleLiveLocation,
  getMovingRequestLiveLocation,
  updateMovingRequestLivePickup,
  updateMovingVehicleLocation,
  getMyMovingVehicles,
  getPendingMovingVehicleReviews,
  reviewMovingVehicle,
  reportMovingIssue,
  rateMovingService,
  getPendingMovingIssues,
  resolveMovingIssue,
} from '../controllers/moving.controller.js';
import { requireLoopOutAdmin } from '../utils/requireLoopOutAdmin.js';

const router = express.Router();

// Public routes
router.get('/stream', subscribePublicShuttleStream);
router.get('/get', getShuttles);
router.get('/get/:id', getShuttleById);
router.get('/moving/nearby', getNearbyMovingVehicles);
router.get('/moving/admin/pending', verifyToken, requireLoopOutAdmin, getPendingMovingVehicleReviews);
router.post('/moving/admin/:vehicleId/review', verifyToken, requireLoopOutAdmin, reviewMovingVehicle);
router.get('/moving/admin/issues', verifyToken, requireLoopOutAdmin, getPendingMovingIssues);
router.patch('/moving/admin/issues/:id', verifyToken, requireLoopOutAdmin, resolveMovingIssue);

// Driver / Protected routes
router.post('/create', verifyToken, createShuttle);
router.post('/add-route/:id', verifyToken, addRouteToShuttle);
router.post('/activate-route/:id', verifyToken, activateSavedShuttleRoute);
router.get('/my-shuttles', verifyToken, getMyDriverShuttles);
router.get('/driver-status', verifyToken, getDriverOnlineStatus);
router.put('/driver-status', verifyToken, setDriverOnlineStatus);
router.put('/update-location/:id', verifyToken, updateShuttleLocation);
router.post('/:id/departure-reminder', verifyToken, sendShuttleDepartureReminder);
router.put('/update/:id', verifyToken, updateShuttle);
router.delete('/delete/:id', verifyToken, deleteShuttle);
router.post('/moving/vehicles', verifyToken, createMovingVehicle);
router.post('/moving/vehicles/:id/close', verifyToken, closeMovingVehicle);
router.post('/moving/vehicles/:id/repost', verifyToken, repostMovingVehicle);
router.put('/moving/vehicles/:id/location', verifyToken, updateMovingVehicleLocation);
router.put('/moving/vehicles/:id/live-location', verifyToken, updateMovingVehicleLiveLocation);
router.get('/moving/vehicles/mine', verifyToken, getMyMovingVehicles);
router.post('/moving/requests', verifyToken, createMovingRequest);
router.get('/moving/requests/mine', verifyToken, getMyMovingRequests);
router.get('/moving/requests/:id/live-location', verifyToken, getMovingRequestLiveLocation);
router.put('/moving/requests/:id/live-pickup', verifyToken, updateMovingRequestLivePickup);
router.put('/moving/requests/:id/arrive', verifyToken, markMovingArrived);
router.patch('/moving/requests/:id', verifyToken, updateMovingRequest);
router.post('/moving/requests/:id/issues', verifyToken, reportMovingIssue);
router.post('/moving/requests/:id/rating', verifyToken, rateMovingService);

export default router;
