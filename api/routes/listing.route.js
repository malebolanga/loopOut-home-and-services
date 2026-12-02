import express from 'express';
import { createListing, deleteListing, updateListing, getListing, getListings, getSimilarListings, getKinds, reportListing } from '../controllers/listing.controller.js';
import { verifyToken } from '../utils/verifyUser.js';
import { requireOfferingType } from '../utils/requireOfferingType.js';

const router = express.Router();

router.post('/create', verifyToken, requireOfferingType('property'), createListing);
router.delete('/delete/:id', verifyToken, deleteListing);
router.put('/update/:id', verifyToken, updateListing);
router.post('/update/:id', verifyToken, updateListing);
router.get('/get/:id', getListing);
router.get('/get', getListings);
router.get('/similar/:id', getSimilarListings);
router.get('/kinds', getKinds);
router.post('/report/:id', verifyToken, reportListing);
export default router;
