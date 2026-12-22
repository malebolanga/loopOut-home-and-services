import mongoose from 'mongoose';
import User from '../models/user.model.js';
import Helper from '../models/helper.model.js';
import Service from '../models/service.model.js';
import OnDemandJob from '../models/OnDemandJob.js';
import TyreProvider from '../models/TyreProvider.js';
import MechanicProvider from '../models/MechanicProvider.js';
import Notification from '../models/notification.model.js';

const EARTH_RADIUS_KM = 6371;
const ONLINE_STALE_MS = 10 * 60 * 1000;
const ALLOWED_TYPES = new Set(['cleaning', 'domestic', 'maid', 'nanny', 'handyman', 'errand', 'moving', 'carwash', 'tyre', 'mechanic', 'barber', 'beauty', 'tattoo', 'chef', 'photography', 'baker', 'tutor', 'sneaker', 'washingmat', 'animals', 'landscaping', 'catering', 'daycare', 'storage', 'other']);
const ALLOWED_TYRE_VEHICLES = new Set(['car', 'bakkie', 'truck', 'motorcycle', 'other']);
const ALLOWED_TYRE_ISSUES = new Set(['puncture', 'flat-tyre', 'stuck-wheel', 'spare-wheel', 'multiple-tyres', 'other']);
const ALLOWED_MECHANIC_VEHICLES = new Set(['car', 'bakkie', 'truck', 'motorcycle', 'other']);
const ALLOWED_MECHANIC_ISSUES = new Set(['engine-no-start', 'gearbox', 'battery', 'overheating', 'brakes', 'clutch', 'electrical', 'engine-repair', 'other']);
const QUOTE_REQUIRED_TYPES = new Set(['tyre', 'mechanic']);
const VEHICLE_ISSUE_LABELS = {
  puncture: 'a puncture', 'flat-tyre': 'a flat tyre', 'stuck-wheel': 'a stuck wheel', 'spare-wheel': 'a spare wheel fitting',
  'multiple-tyres': 'multiple tyre problems', 'engine-no-start': 'an engine that will not start', gearbox: 'a gearbox or gear problem',
  battery: 'a battery or jump-start problem', overheating: 'an overheating engine', brakes: 'a brake problem', clutch: 'a clutch problem',
  electrical: 'an electrical fault', 'engine-repair': 'an engine repair', other: 'another vehicle problem',
};
const userId = (req) => req.user?.id;
const distanceKm = (aLat, aLng, bLat, bLng) => {
  const rad = (value) => value * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const term = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(term));
};
const validCoords = (lat, lng) => Number.isFinite(Number(lat)) && Number(lat) >= -90 && Number(lat) <= 90 && Number.isFinite(Number(lng)) && Number(lng) >= -180 && Number(lng) <= 180;

const notify = async (recipient, title, message, job, extra = {}) => {
  try {
    await Notification.create({
      userId: recipient,
      type: 'booking',
      title,
      message,
      data: { serviceRequestId: String(job._id), link: '/work-now', ...extra },
    });
  } catch (error) {
    console.warn('[onDemand] notification failed:', error.message);
  }
};

const redactTyrePickupForProvider = (job) => {
  const result = job.toObject ? job.toObject() : { ...job };
  if (QUOTE_REQUIRED_TYPES.has(result.serviceType)) {
    result.address = 'Exact pickup location shared after you approve the provider quote.';
    delete result.latitude;
    delete result.longitude;
    if (result.customer && typeof result.customer === 'object') delete result.customer.phone;
  }
  return result;
};

export const getWorkerAvailability = async (req, res) => {
  const user = await User.findById(userId(req)).select('workerAvailability');
  if (!user) return res.status(404).json({ message: 'Account not found.' });
  res.json({ availability: user.workerAvailability || { online: false, serviceTypes: [] } });
};

export const updateWorkerAvailability = async (req, res) => {
  const id = userId(req);
  const online = req.body.online === true;
  const { latitude, longitude } = req.body;
  if (online && !validCoords(latitude, longitude)) return res.status(400).json({ message: 'Allow location access to go online for nearby service requests.' });

  const [helpers, services, tyreProvider, mechanicProvider] = await Promise.all([
    Helper.find({ userRef: id }).select('type'),
    Service.find({ $or: [{ userRef: id }, { creator: id }] }).select('type'),
    TyreProvider.exists({ userRef: id, status: 'active' }),
    MechanicProvider.exists({ userRef: id, status: 'active' }),
  ]);
  if (!helpers.length && !services.length && !tyreProvider && !mechanicProvider) return res.status(403).json({ message: 'Create a helper, service, tyre, or mechanic profile before going online.' });
  const serviceTypes = [...new Set([
    ...helpers.map((item) => String(item.type || '').trim().toLowerCase()),
    ...services.map((item) => String(item.type || '').trim().toLowerCase()),
    ...(tyreProvider ? ['tyre'] : []),
    ...(mechanicProvider ? ['mechanic'] : []),
  ].filter((type) => ALLOWED_TYPES.has(type)))];
  if (online && !serviceTypes.length) return res.status(400).json({ message: 'Your current listings do not match an on-demand service category yet.' });

  const availability = { online, serviceTypes: online ? serviceTypes : [], updatedAt: new Date() };
  if (online) {
    availability.latitude = Number(latitude);
    availability.longitude = Number(longitude);
  }
  const update = online
    ? { $set: { workerAvailability: availability } }
    : { $set: { 'workerAvailability.online': false, 'workerAvailability.serviceTypes': [], 'workerAvailability.updatedAt': new Date() }, $unset: { 'workerAvailability.latitude': 1, 'workerAvailability.longitude': 1 } };
  const user = await User.findByIdAndUpdate(id, update, { new: true }).select('workerAvailability');
  res.json({ availability: user.workerAvailability });
};

export const createOnDemandJob = async (req, res) => {
  const customerId = userId(req);
  const serviceType = String(req.body.serviceType || '').trim().toLowerCase();
  const submittedDescription = String(req.body.description || '').trim().slice(0, 1200);
  const vehicleType = String(req.body.vehicleType || '').trim().slice(0, 40);
  const issueType = String(req.body.issueType || '').trim().slice(0, 80);
  const spareWheelStatus = String(req.body.spareWheelStatus || 'not-sure').trim();
  const wheelLockKeyStatus = String(req.body.wheelLockKeyStatus || 'not-sure').trim();
  const description = submittedDescription || (QUOTE_REQUIRED_TYPES.has(serviceType) && issueType !== 'other'
    ? `Vehicle help requested: ${VEHICLE_ISSUE_LABELS[issueType] || 'a vehicle problem'} (${vehicleType || 'vehicle'}).`
    : '');
  const address = String(req.body.address || '').trim().slice(0, 500);
  const latitude = Number(req.body.latitude);
  const longitude = Number(req.body.longitude);
  const scheduledFor = new Date(req.body.scheduledFor);
  const budget = Number(req.body.budget || 0);
  const radiusKm = Math.min(50, Math.max(1, Number(req.body.radiusKm) || 15));
  if (serviceType === 'tyre' && (!ALLOWED_TYRE_VEHICLES.has(vehicleType) || !ALLOWED_TYRE_ISSUES.has(issueType))) {
    return res.status(400).json({ message: 'Choose the vehicle type and tyre issue so the right professional can respond.' });
  }
  const readinessStatuses = new Set(['available', 'not-available', 'not-sure']);
  if (serviceType === 'tyre' && vehicleType !== 'motorcycle' && (!readinessStatuses.has(spareWheelStatus) || !readinessStatuses.has(wheelLockKeyStatus))) {
    return res.status(400).json({ message: 'Choose whether the spare wheel and locking wheel nut key are available.' });
  }
  if (serviceType === 'mechanic' && (!ALLOWED_MECHANIC_VEHICLES.has(vehicleType) || !ALLOWED_MECHANIC_ISSUES.has(issueType))) {
    return res.status(400).json({ message: 'Choose the vehicle type and repair issue so the right mechanic can respond.' });
  }
  if (!ALLOWED_TYPES.has(serviceType) || !description || !address || !validCoords(latitude, longitude) || !Number.isFinite(scheduledFor.getTime()) || scheduledFor <= new Date() || !Number.isFinite(budget) || budget < 0) {
    return res.status(400).json({ message: 'Enter a service, job description, future time, address and valid location.' });
  }

  const onlineWorkers = await User.find({
    _id: { $ne: customerId },
    'workerAvailability.online': true,
    'workerAvailability.serviceTypes': serviceType,
    'workerAvailability.updatedAt': { $gte: new Date(Date.now() - ONLINE_STALE_MS) },
    ...(QUOTE_REQUIRED_TYPES.has(serviceType) ? { kycStatus: 'verified' } : {}),
  }).select('_id username workerAvailability');
  let eligibleProviders = null;
  if (serviceType === 'tyre') {
    const profiles = await TyreProvider.find({
      userRef: { $in: onlineWorkers.map((worker) => worker._id) },
      status: 'active',
      vehicleTypes: vehicleType,
      issueTypes: issueType,
    }).select('userRef');
    eligibleProviders = new Set(profiles.map((profile) => String(profile.userRef)));
  } else if (serviceType === 'mechanic') {
    const profiles = await MechanicProvider.find({
      userRef: { $in: onlineWorkers.map((worker) => worker._id) },
      status: 'active',
      vehicleTypes: vehicleType,
      issueTypes: issueType,
    }).select('userRef');
    eligibleProviders = new Set(profiles.map((profile) => String(profile.userRef)));
  }
  const candidates = onlineWorkers.filter((worker) => {
    const location = worker.workerAvailability || {};
    return (!QUOTE_REQUIRED_TYPES.has(serviceType) || eligibleProviders.has(String(worker._id)))
      && validCoords(location.latitude, location.longitude)
      && distanceKm(latitude, longitude, Number(location.latitude), Number(location.longitude)) <= radiusKm;
  });
  const job = await OnDemandJob.create({
    customer: customerId,
    serviceType,
    vehicleType,
    issueType,
    spareWheelStatus: serviceType === 'tyre' && vehicleType !== 'motorcycle' ? spareWheelStatus : 'not-applicable',
    wheelLockKeyStatus: serviceType === 'tyre' && vehicleType !== 'motorcycle' ? wheelLockKeyStatus : 'not-applicable',
    description, address, latitude, longitude, scheduledFor, budget, radiusKm,
    offeredTo: candidates.map((worker) => worker._id), status: 'searching',
  });
  const customer = await User.findById(customerId).select('username');
  await Promise.all(candidates.map((worker) => notify(
    worker._id,
    'Nearby service request',
    `${customer?.username || 'A customer'} needs ${serviceType} help${QUOTE_REQUIRED_TYPES.has(serviceType) ? ` for ${VEHICLE_ISSUE_LABELS[issueType] || 'a vehicle problem'} (${vehicleType})` : ''} ${distanceKm(latitude, longitude, worker.workerAvailability.latitude, worker.workerAvailability.longitude).toFixed(1)} km away. Open Work Now to respond.`,
    job,
    { link: '/work-now?view=requests' },
  )));
  res.status(201).json({ job, matchedWorkers: candidates.length });
};

export const listOnDemandJobs = async (req, res) => {
  const id = userId(req);
  const [jobs, viewer] = await Promise.all([
    OnDemandJob.find({ $or: [{ customer: id }, { offeredTo: id }, { acceptedBy: id }] })
      .sort({ createdAt: -1 }).limit(100)
      .populate('customer', 'username avatar phone')
      .populate('acceptedBy', 'username avatar phone'),
    User.findById(id).select('workerAvailability.latitude workerAvailability.longitude'),
  ]);
  const tyreProviderIds = jobs.filter((job) => job.serviceType === 'tyre' && job.acceptedBy).map((job) => job.acceptedBy._id || job.acceptedBy);
  const mechanicProviderIds = jobs.filter((job) => job.serviceType === 'mechanic' && job.acceptedBy).map((job) => job.acceptedBy._id || job.acceptedBy);
  const tyreProfiles = tyreProviderIds.length
    ? await TyreProvider.find({ userRef: { $in: tyreProviderIds } }).select('userRef businessName').lean()
    : [];
  const tyreNamesByUser = new Map(tyreProfiles.map((profile) => [String(profile.userRef), profile.businessName]));
  const mechanicProfiles = mechanicProviderIds.length
    ? await MechanicProvider.find({ userRef: { $in: mechanicProviderIds } }).select('userRef businessName').lean()
    : [];
  const mechanicNamesByUser = new Map(mechanicProfiles.map((profile) => [String(profile.userRef), profile.businessName]));
  const safeJobs = jobs.map((job) => {
    const result = job.toObject();
    if (result.serviceType === 'tyre' && result.acceptedBy) {
      result.acceptedBy.tyreProviderName = tyreNamesByUser.get(String(result.acceptedBy._id || result.acceptedBy)) || '';
    }
    if (result.serviceType === 'mechanic' && result.acceptedBy) {
      result.acceptedBy.mechanicProviderName = mechanicNamesByUser.get(String(result.acceptedBy._id || result.acceptedBy)) || '';
    }
    const isCustomer = String(result.customer?._id || result.customer) === String(id);
    const isAssignedWorker = String(result.acceptedBy?._id || result.acceptedBy || '') === String(id);
    if (!isCustomer && !isAssignedWorker) {
      result.address = 'Exact address shared after a worker accepts.';
      delete result.latitude;
      delete result.longitude;
      delete result.quoteAmount;
      delete result.quoteNote;
      delete result.quoteStatus;
      delete result.quoteSubmittedAt;
      delete result.quoteReviewedAt;
      if (result.customer && typeof result.customer === 'object') delete result.customer.phone;
    }
    if (QUOTE_REQUIRED_TYPES.has(result.serviceType) && !isCustomer && (!isAssignedWorker || result.quoteStatus !== 'approved')) {
      result.address = isAssignedWorker ? 'Exact pickup location shared after the rider approves the quote.' : 'Exact address shared after a worker accepts.';
      delete result.latitude;
      delete result.longitude;
      if (result.customer && typeof result.customer === 'object') delete result.customer.phone;
    }
    if (QUOTE_REQUIRED_TYPES.has(result.serviceType) && !isCustomer && validCoords(viewer?.workerAvailability?.latitude, viewer?.workerAvailability?.longitude)) {
      result.approximateDistanceKm = Number(distanceKm(
        Number(viewer.workerAvailability.latitude),
        Number(viewer.workerAvailability.longitude),
        Number(result.latitude ?? job.latitude),
        Number(result.longitude ?? job.longitude),
      ).toFixed(1));
    }
    return result;
  });
  res.json({ jobs: safeJobs });
};

export const respondToOnDemandJob = async (req, res) => {
  const id = userId(req);
  const jobId = req.params.jobId;
  if (!mongoose.isValidObjectId(jobId)) return res.status(400).json({ message: 'Invalid service request.' });
  const action = req.body.action;
  if (action === 'accept') {
    const job = await OnDemandJob.findOneAndUpdate(
      { _id: jobId, status: 'searching', offeredTo: id, acceptedBy: null },
      { $set: { acceptedBy: id, status: 'accepted', 'milestones.acceptedAt': new Date() } },
      { new: true },
    ).populate('customer', 'username avatar phone');
    if (!job) return res.status(409).json({ message: 'This request was already claimed or is no longer available.' });
    await notify(job.customer._id, 'Worker accepted your request', `A nearby worker accepted your ${job.serviceType} request.`, job, { status: job.status, link: '/work-now?view=requested' });
    return res.json({ job: redactTyrePickupForProvider(job) });
  }
  if (action === 'decline') {
    const job = await OnDemandJob.findOneAndUpdate(
      { _id: jobId, status: 'searching', offeredTo: id },
      { $addToSet: { declinedBy: id } },
      { new: true },
    );
    if (!job) return res.status(409).json({ message: 'This request is no longer available.' });
    if (job.offeredTo.length && job.offeredTo.every((workerId) => job.declinedBy.some((declinedId) => String(declinedId) === String(workerId)))) {
      const unmatchedJob = await OnDemandJob.findOneAndUpdate({ _id: job._id, status: 'searching', acceptedBy: null }, { $set: { status: 'unmatched' } }, { new: true });
      if (unmatchedJob) await notify(unmatchedJob.customer, 'No worker accepted yet', 'No nearby worker accepted this request. Try again later or choose a specific provider.', unmatchedJob, { status: 'unmatched', link: '/work-now?view=completed' });
    }
    return res.json({ job: redactTyrePickupForProvider(job) });
  }
  return res.status(400).json({ message: 'Choose accept or decline.' });
};

export const submitOnDemandQuote = async (req, res) => {
  const id = userId(req);
  const { jobId } = req.params;
  const amount = Number(req.body.amount);
  const note = String(req.body.note || '').trim().slice(0, 500);
  if (!mongoose.isValidObjectId(jobId)) return res.status(400).json({ message: 'Invalid service request.' });
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return res.status(400).json({ message: 'Enter a valid quote amount greater than R0.' });
  if (note.length < 8) return res.status(400).json({ message: 'Explain what the quote includes, such as call-out, labour, parts, or exclusions.' });

  const job = await OnDemandJob.findOneAndUpdate(
    {
      _id: jobId,
      acceptedBy: id,
      serviceType: { $in: [...QUOTE_REQUIRED_TYPES] },
      status: 'accepted',
      quoteStatus: { $in: ['not_submitted', 'rejected', null] },
    },
    { $set: { quoteAmount: amount, quoteNote: note, quoteStatus: 'pending', quoteSubmittedAt: new Date(), quoteReviewedAt: null } },
    { new: true },
  );
  if (!job) return res.status(409).json({ message: 'A quote can only be sent for an accepted roadside request before travel. You may revise a declined quote.' });
  const serviceLabel = job.serviceType === 'mechanic' ? 'mechanic' : 'tyre professional';
  await notify(job.customer, 'Provider quote needs your approval', `Your ${serviceLabel} quoted R${amount.toFixed(2)}. Review it before they travel to you.`, job, { quoteStatus: job.quoteStatus, quoteAmount: amount, link: '/work-now?view=requested' });
  return res.json({ job: redactTyrePickupForProvider(job) });
};

export const respondToOnDemandQuote = async (req, res) => {
  const id = userId(req);
  const { jobId } = req.params;
  const { action } = req.body;
  if (!mongoose.isValidObjectId(jobId)) return res.status(400).json({ message: 'Invalid service request.' });
  if (!['approve', 'decline'].includes(action)) return res.status(400).json({ message: 'Choose approve or decline for this quote.' });

  const job = await OnDemandJob.findOneAndUpdate(
    { _id: jobId, customer: id, serviceType: { $in: [...QUOTE_REQUIRED_TYPES] }, status: 'accepted', quoteStatus: 'pending' },
    { $set: { quoteStatus: action === 'approve' ? 'approved' : 'rejected', quoteReviewedAt: new Date() } },
    { new: true },
  );
  if (!job) return res.status(409).json({ message: 'There is no pending provider quote to review.' });
  const message = action === 'approve'
    ? `The rider approved your R${Number(job.quoteAmount).toFixed(2)} quote. You may now travel to the pickup.`
    : 'The rider declined your quote. You may send a revised quote before travelling.';
  await notify(job.acceptedBy, action === 'approve' ? 'Provider quote approved' : 'Provider quote declined', message, job, { quoteStatus: job.quoteStatus, quoteAmount: job.quoteAmount, link: '/work-now?view=requests' });
  return res.json({ job });
};

export const updateOnDemandJobStatus = async (req, res) => {
  const id = userId(req);
  const { status } = req.body;
  const previousStatuses = { enroute: ['accepted'], ongoing: ['accepted', 'enroute'], completed: ['ongoing'] };
  if (!Object.hasOwn(previousStatuses, status)) return res.status(400).json({ message: 'Invalid service status.' });
  if (!mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Invalid service request.' });
  const existing = await OnDemandJob.findOne({ _id: req.params.jobId, acceptedBy: id });
  if (!existing || !previousStatuses[status].includes(existing.status)) return res.status(409).json({ message: 'This request cannot move to that status.' });
  if (QUOTE_REQUIRED_TYPES.has(existing.serviceType) && status === 'enroute' && existing.quoteStatus !== 'approved') {
    return res.status(409).json({ message: 'Wait for the rider to approve your quote before travelling to the pickup.' });
  }
  if (QUOTE_REQUIRED_TYPES.has(existing.serviceType) && status === 'ongoing' && existing.status !== 'enroute') {
    return res.status(409).json({ message: 'Mark yourself on the way after quote approval before starting this vehicle service.' });
  }
  const allowedStatuses = QUOTE_REQUIRED_TYPES.has(existing.serviceType) && status === 'ongoing' ? ['enroute'] : previousStatuses[status];
  const statusFilter = {
    _id: existing._id,
    acceptedBy: id,
    status: { $in: allowedStatuses },
    ...(QUOTE_REQUIRED_TYPES.has(existing.serviceType) && status === 'enroute' ? { quoteStatus: 'approved' } : {}),
  };
  const job = await OnDemandJob.findOneAndUpdate(
    statusFilter,
    { $set: { status, [`milestones.${{ enroute: 'enrouteAt', ongoing: 'arrivedAt', completed: 'completedAt' }[status]}`]: new Date() } }, { new: true },
  );
  if (!job) return res.status(409).json({ message: 'This request cannot move to that status.' });
  await notify(job.customer, 'Service request update', `Your ${job.serviceType} request is now ${status.replace('_', ' ')}.`, job, { status, link: status === 'completed' ? '/work-now?view=completed' : '/work-now?view=requested' });
  return res.json({ job });
};

export const cancelOnDemandJob = async (req, res) => {
  const id = userId(req);
  const reason = String(req.body?.reason || 'Customer cancelled the request.').trim();
  if (!reason || reason.length > 240 || !mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Provide a valid request and a reason of up to 240 characters.' });
  const job = await OnDemandJob.findOneAndUpdate(
    { _id: req.params.jobId, customer: id, status: { $in: ['searching', 'unmatched', 'accepted'] } },
    { $set: { status: 'cancelled', cancellationReason: reason, 'milestones.cancelledAt': new Date() } }, { new: true }
  );
  if (!job) return res.status(409).json({ message: 'This request has progressed too far for self-cancellation. Contact the provider or support.' });
  const recipients = job.acceptedBy ? [job.acceptedBy] : job.offeredTo;
  await Promise.all(recipients.map((recipient) => notify(recipient, 'Service request cancelled', `The customer cancelled this request. ${reason}`, job, { status: 'cancelled' })));
  res.json({ job });
};

export const requestOnDemandCheckIn = async (req, res) => {
  const { jobId } = req.params;
  const { prompt } = req.body;
  if (!mongoose.isValidObjectId(jobId) || !['still_on', 'how_far'].includes(prompt)) return res.status(400).json({ message: 'Choose a valid follow-up.' });
  const now = new Date();
  const job = await OnDemandJob.findOneAndUpdate({
    _id: jobId, customer: userId(req), serviceType: { $in: [...QUOTE_REQUIRED_TYPES] },
    status: { $in: ['accepted', 'enroute', 'ongoing'] }, acceptedBy: { $ne: null },
    checkIns: { $not: { $elemMatch: { respondedAt: null, requestedAt: { $gt: new Date(now.getTime() - 120000) } } } },
  }, { $push: { checkIns: { prompt, requestedAt: now } } }, { new: true });
  if (!job) return res.status(409).json({ message: 'This request cannot be followed up right now. Wait two minutes after an unanswered message.' });
  await notify(job.acceptedBy, 'Customer follow-up', prompt === 'still_on' ? 'The customer asks: Are we still on?' : 'The customer asks: How far are you?', job, { link: '/work-now?view=requests' });
  return res.json({ job });
};

export const respondToOnDemandCheckIn = async (req, res) => {
  const { jobId, checkInId } = req.params;
  const { response } = req.body;
  const note = String(req.body.note || '').trim();
  const etaMinutes = req.body.etaMinutes == null || req.body.etaMinutes === '' ? undefined : Number(req.body.etaMinutes);
  if (!mongoose.isValidObjectId(jobId) || !mongoose.isValidObjectId(checkInId) || !['still_on', 'on_the_way', 'running_late'].includes(response)
    || note.length > 240 || (etaMinutes !== undefined && (!Number.isInteger(etaMinutes) || etaMinutes < 1 || etaMinutes > 1440))) {
    return res.status(400).json({ message: 'Choose a valid reply and arrival estimate.' });
  }
  const values = { response, note, respondedAt: new Date(), ...(etaMinutes !== undefined ? { etaMinutes } : {}) };
  const job = await OnDemandJob.findOneAndUpdate({
    _id: jobId, acceptedBy: userId(req), status: { $in: ['accepted', 'enroute', 'ongoing'] },
    ...(response === 'on_the_way' ? { status: 'enroute' } : {}),
    checkIns: { $elemMatch: { _id: checkInId, respondedAt: null } },
  }, { $set: Object.fromEntries(Object.entries(values).map(([key, value]) => [`checkIns.$.${key}`, value])) }, { new: true });
  if (!job) return res.status(409).json({ message: 'This follow-up is no longer available.' });
  const label = { still_on: 'Yes, we are still on.', on_the_way: 'The provider is on the way.', running_late: 'The provider is running late.' }[response];
  await notify(job.customer, 'Provider replied', `${label}${etaMinutes ? ` Estimated arrival in ${etaMinutes} minutes.` : ''}${note ? ` ${note}` : ''}`, job, { link: '/work-now?view=requested' });
  return res.json({ success: true });
};

export const followUpOnDemandJob = async (req, res) => {
  const id = userId(req);
  const { jobId } = req.params;
  if (!mongoose.isValidObjectId(jobId)) return res.status(400).json({ message: 'Invalid service request.' });
  const job = await OnDemandJob.findOne({ _id: jobId, customer: id, status: { $in: ['searching', 'unmatched'] }, acceptedBy: null });
  if (!job) return res.status(409).json({ message: 'This request has already been accepted, cancelled, or closed.' });

  const previousRadius = Number(job.radiusKm) || 15;
  const nextRadius = previousRadius < 50 ? Math.min(50, Math.max(previousRadius + 10, previousRadius * 2)) : 50;
  const onlineWorkers = await User.find({
    _id: { $ne: id, $nin: job.offeredTo || [] },
    'workerAvailability.online': true,
    'workerAvailability.serviceTypes': job.serviceType,
    'workerAvailability.updatedAt': { $gte: new Date(Date.now() - ONLINE_STALE_MS) },
    ...(QUOTE_REQUIRED_TYPES.has(job.serviceType) ? { kycStatus: 'verified' } : {}),
  }).select('_id username workerAvailability');

  let eligibleProviders = null;
  if (job.serviceType === 'tyre') {
    const profiles = await TyreProvider.find({ userRef: { $in: onlineWorkers.map((worker) => worker._id) }, status: 'active', vehicleTypes: job.vehicleType, issueTypes: job.issueType }).select('userRef');
    eligibleProviders = new Set(profiles.map((profile) => String(profile.userRef)));
  } else if (job.serviceType === 'mechanic') {
    const profiles = await MechanicProvider.find({ userRef: { $in: onlineWorkers.map((worker) => worker._id) }, status: 'active', vehicleTypes: job.vehicleType, issueTypes: job.issueType }).select('userRef');
    eligibleProviders = new Set(profiles.map((profile) => String(profile.userRef)));
  }

  const candidates = onlineWorkers.filter((worker) => {
    const location = worker.workerAvailability || {};
    return (!QUOTE_REQUIRED_TYPES.has(job.serviceType) || eligibleProviders.has(String(worker._id)))
      && validCoords(location.latitude, location.longitude)
      && distanceKm(Number(job.latitude), Number(job.longitude), Number(location.latitude), Number(location.longitude)) <= nextRadius;
  });

  const updated = await OnDemandJob.findOneAndUpdate(
    { _id: job._id, customer: id, status: { $in: ['searching', 'unmatched'] }, acceptedBy: null, updatedAt: job.updatedAt },
    {
      $set: { radiusKm: nextRadius, ...(candidates.length ? { status: 'searching' } : {}) },
      ...(candidates.length ? { $addToSet: { offeredTo: { $each: candidates.map((worker) => worker._id) } } } : {}),
    },
    { new: true },
  );
  if (!updated) return res.status(409).json({ message: 'A provider accepted or closed this request while you were following up. Refresh to see the latest status.' });

  if (candidates.length) {
    const customer = await User.findById(id).select('username');
    const issue = VEHICLE_ISSUE_LABELS[job.issueType] || job.issueType;
    await Promise.all(candidates.map((worker) => notify(
      worker._id,
      'Follow-up: nearby service request',
      `${customer?.username || 'A customer'} is still looking for ${job.serviceType} help${QUOTE_REQUIRED_TYPES.has(job.serviceType) ? ` for ${issue} (${job.vehicleType})` : ''} within ${nextRadius} km. Open Work Now to respond.`,
      updated,
      { link: '/work-now?view=requests', status: 'searching' },
    )));
  }

  return res.json({
    job: updated,
    matchedWorkers: candidates.length,
    radiusKm: nextRadius,
    message: candidates.length
      ? `Follow-up sent to ${candidates.length} new ${candidates.length === 1 ? 'professional' : 'professionals'} within ${nextRadius} km. Their replies will appear here automatically.`
      : `No new professionals are online within ${nextRadius} km right now. Your request is saved; check again later for newly available help.`,
  });
};
