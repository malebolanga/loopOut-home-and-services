import express from 'express';
import { verifyToken } from '../utils/verifyUser.js';
import { requireOfferingType } from '../utils/requireOfferingType.js';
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
router.post('/orders/:id/courier/claim', verifyToken, claimCourierJob);
router.post('/orders/:id/courier/assign', verifyToken, assignCourierToOrder);
router.patch('/orders/:id/courier/status', verifyToken, updateCourierDeliveryStatus);
router.put('/orders/:id/courier/live-location', verifyToken, updateCourierLiveLocation);

router.get('/courier/availability', verifyToken, getCourierAvailability);
router.put('/courier/availability', verifyToken, setCourierAvailability);
router.get('/couriers/available', verifyToken, getAvailableCouriers);
router.get('/courier/jobs', verifyToken, getCourierJobs);

router.post('/bookings', verifyToken, createTableBooking);

export default router;
