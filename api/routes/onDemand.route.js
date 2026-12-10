import express from 'express';
import { verifyToken } from '../utils/verifyUser.js';
import { cancelOnDemandJob, createOnDemandJob, getWorkerAvailability, listOnDemandJobs, respondToOnDemandJob, respondToOnDemandQuote, submitOnDemandQuote, updateOnDemandJobStatus, updateWorkerAvailability } from '../controllers/onDemand.controller.js';
import { getTyreProviderProfile, saveTyreProviderProfile } from '../controllers/tyreProvider.controller.js';
import { getMechanicProviderProfile, saveMechanicProviderProfile } from '../controllers/mechanicProvider.controller.js';

const router = express.Router();
const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
router.use(verifyToken);
router.get('/availability', wrap(getWorkerAvailability));
router.put('/availability', wrap(updateWorkerAvailability));
router.get('/tyre-profile', wrap(getTyreProviderProfile));
router.put('/tyre-profile', wrap(saveTyreProviderProfile));
router.get('/mechanic-profile', wrap(getMechanicProviderProfile));
router.put('/mechanic-profile', wrap(saveMechanicProviderProfile));
router.post('/', wrap(createOnDemandJob));
router.get('/', wrap(listOnDemandJobs));
router.post('/:jobId/respond', wrap(respondToOnDemandJob));
router.post('/:jobId/quote', wrap(submitOnDemandQuote));
router.post('/:jobId/quote-response', wrap(respondToOnDemandQuote));
router.patch('/:jobId/status', wrap(updateOnDemandJobStatus));
router.post('/:jobId/cancel', wrap(cancelOnDemandJob));

export default router;
