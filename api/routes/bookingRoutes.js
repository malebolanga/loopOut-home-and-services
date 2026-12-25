import express from 'express';
import { calculateBookingDetails, createBooking, getBookedDates, getHostBookings, getUserBookings, updateBookingStatus, openBookingDispute, recoverBookingPayment, getHelperBookingSummary, getServiceBookingSummary, getListingBookingSummary, getEventBookingSummary, getBookingById, getProviderLocation, updateProviderLocation, stopProviderLocation, requestBookingCheckIn, respondToBookingCheckIn } from '../controllers/booking.js';
import { verifyToken } from '../utils/verifyUser.js';
import { requestReschedule, respondReschedule } from '../controllers/bookingReschedule.controller.js';
import { updateStayJourney } from '../controllers/stayBookingJourney.controller.js';
import { confirmServiceArrival, sendServiceArrivalUpdate, setCustomerBookingReminders } from '../controllers/booking.js';
import { recordServicePayment } from '../controllers/servicePayment.controller.js';

const router = express.Router();

router.post('/calculate', calculateBookingDetails);
router.post('/', verifyToken, createBooking);
router.get('/booked-dates/:listingId', getBookedDates);
router.get('/host/:hostId', verifyToken, getHostBookings);
router.get('/user/:userId', verifyToken, getUserBookings);
router.get('/helper-summary/:helperId', verifyToken, getHelperBookingSummary);
router.get('/service-summary/:serviceId', verifyToken, getServiceBookingSummary);
router.get('/listing-summary/:listingId', verifyToken, getListingBookingSummary);
router.get('/event-summary/:eventId', verifyToken, getEventBookingSummary);
router.post('/update/:bookingId', verifyToken, updateBookingStatus);
router.post('/:bookingId/dispute', verifyToken, openBookingDispute);
router.post('/:bookingId/payment-recovery', verifyToken, recoverBookingPayment);
router.get('/:bookingId/live-location', verifyToken, getProviderLocation);
router.put('/:bookingId/live-location', verifyToken, updateProviderLocation);
router.delete('/:bookingId/live-location', verifyToken, stopProviderLocation);
router.post('/:bookingId/check-ins', verifyToken, requestBookingCheckIn);
router.post('/:bookingId/stay-journey', verifyToken, updateStayJourney);
router.post('/:bookingId/confirm-arrival', verifyToken, confirmServiceArrival);
router.post('/:bookingId/service-payment', verifyToken, recordServicePayment);
router.post('/:bookingId/arrival-update', verifyToken, sendServiceArrivalUpdate);
router.put('/:bookingId/reminders', verifyToken, setCustomerBookingReminders);
router.post('/:bookingId/check-ins/:checkInId/respond', verifyToken, respondToBookingCheckIn);
router.post('/:bookingId/reschedule', verifyToken, requestReschedule);
router.post('/:bookingId/reschedule/respond', verifyToken, respondReschedule);
router.get('/:id', verifyToken, getBookingById);

export default router;
