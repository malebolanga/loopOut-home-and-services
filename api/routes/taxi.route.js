import express from 'express';
import {
  cancelPassengerTaxiRide,
  confirmPassengerTaxiFare,
  createTaxiRideShareLink,
  createPassengerTaxiRide,
  confirmTaxiPayment,
  estimatePassengerTaxiFare,
  getTaxiDispatchMetrics,
  getTaxiRideShare,
  getTaxiDriverVehicles,
  listPassengerTaxiRides,
  respondToPassengerTaxiRide,
  rateTaxiRide,
  updatePassengerTaxiRideStatus,
  updateTaxiDriverAvailability,
  updateTaxiDriverLocation,
} from '../controllers/taxi.controller.js';
import { verifyToken } from '../utils/verifyUser.js';
import { requireLoopOutAdmin } from '../utils/requireLoopOutAdmin.js';

const router = express.Router();

router.get('/share/:shareToken', getTaxiRideShare);
router.use(verifyToken);
router.post('/:rideId/share', createTaxiRideShareLink);
router.get('/admin/metrics', requireLoopOutAdmin, getTaxiDispatchMetrics);
router.get('/driver/vehicles', getTaxiDriverVehicles);
router.put('/driver/availability', updateTaxiDriverAvailability);
router.put('/driver/location', updateTaxiDriverLocation);
router.post('/estimate', estimatePassengerTaxiFare);
router.post('/request', createPassengerTaxiRide);
router.get('/mine', listPassengerTaxiRides);
router.post('/:rideId/respond', respondToPassengerTaxiRide);
router.post('/:rideId/confirm-fare', confirmPassengerTaxiFare);
router.patch('/:rideId/status', updatePassengerTaxiRideStatus);
router.post('/:rideId/cancel', cancelPassengerTaxiRide);
router.post('/:rideId/payment-confirmation', confirmTaxiPayment);
router.post('/:rideId/rating', rateTaxiRide);

export default router;
