import express from 'express';
import { verifyToken } from '../utils/verifyUser.js';
import { requireOfferingType } from '../utils/requireOfferingType.js';
import { listFoodTableBookings, updateFoodTableBooking } from '../controllers/foodTableBooking.controller.js';
import { updateFoodOrderJourney } from '../controllers/foodOrderJourney.controller.js';
import { 
  getShops, 
  getMyShops,
  createShop, 
  addMealToShop, 
  getOrders, 
  createOrder, 
  updateOrderStatus, 
  createTableBooking,
  updateShop,
  updateMealInShop,
  deleteMealFromShop,
  rateShop,
  getCourierAvailability,
  setCourierAvailability,
  getAvailableCouriers,
  getCourierJobs,
  claimCourierJob,
  assignCourierToOrder,
  updateCourierDeliveryStatus,
  updateCourierLiveLocation,
  sendCourierMessage,
  updateCourierEta,
} from '../controllers/lunch.controller.js';

const router = express.Router();

router.get('/shops', getShops);
router.get('/my-shops', verifyToken, getMyShops);
router.post('/shops', verifyToken, requireOfferingType('food'), createShop);
// Existing shop management is authorized by the shop's stored ownerId inside
// the controller. The offering type is only required when creating a shop.
router.put('/shops/:id', verifyToken, updateShop);
router.post('/shops/:id/rate', verifyToken, rateShop);
router.post('/shops/:id/meals', verifyToken, addMealToShop);
router.put('/shops/:id/meals/:mealId', verifyToken, updateMealInShop);
router.delete('/shops/:id/meals/:mealId', verifyToken, deleteMealFromShop);

router.get('/orders', verifyToken, getOrders);
router.post('/orders', verifyToken, createOrder);
router.patch('/orders/:id/status', verifyToken, updateOrderStatus);
router.post('/orders/:id/journey', verifyToken, (req, res, next) => Promise.resolve(updateFoodOrderJourney(req, res)).catch(next));
router.post('/orders/:id/courier/claim', verifyToken, claimCourierJob);
router.post('/orders/:id/courier/assign', verifyToken, assignCourierToOrder);
router.patch('/orders/:id/courier/status', verifyToken, updateCourierDeliveryStatus);
router.post('/orders/:id/courier/message', verifyToken, sendCourierMessage);
router.put('/orders/:id/courier/eta', verifyToken, updateCourierEta);
router.put('/orders/:id/courier/live-location', verifyToken, updateCourierLiveLocation);

router.get('/courier/availability', verifyToken, getCourierAvailability);
router.put('/courier/availability', verifyToken, setCourierAvailability);
router.get('/couriers/available', verifyToken, getAvailableCouriers);
router.get('/courier/jobs', verifyToken, getCourierJobs);

router.post('/bookings', verifyToken, createTableBooking);
router.get('/table-bookings', verifyToken, (req, res, next) => Promise.resolve(listFoodTableBookings(req, res)).catch(next));
router.post('/table-bookings/:id/action', verifyToken, (req, res, next) => Promise.resolve(updateFoodTableBooking(req, res)).catch(next));

export default router;
