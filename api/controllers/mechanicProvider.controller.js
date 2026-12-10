import User from '../models/user.model.js';
import MechanicProvider from '../models/MechanicProvider.js';

const ALLOWED_VEHICLES = new Set(['car', 'bakkie', 'truck', 'motorcycle', 'other']);
const ALLOWED_ISSUES = new Set(['engine-no-start', 'gearbox', 'battery', 'overheating', 'brakes', 'clutch', 'electrical', 'engine-repair', 'other']);
const userId = (req) => req.user?.id;

export const getMechanicProviderProfile = async (req, res) => {
  const profile = await MechanicProvider.findOne({ userRef: userId(req) }).lean();
  return res.json({ profile });
};

export const saveMechanicProviderProfile = async (req, res) => {
  const id = userId(req);
  const user = await User.findById(id).select('kycStatus');
  if (!user) return res.status(404).json({ message: 'Account not found.' });
  if (user.kycStatus !== 'verified') return res.status(403).json({ message: 'Complete LoopOut identity verification before registering as a car mechanic.' });

  const businessName = String(req.body.businessName || '').trim().slice(0, 100);
  const description = String(req.body.description || '').trim().slice(0, 800);
  const serviceArea = String(req.body.serviceArea || '').trim().slice(0, 180);
  const vehicleTypes = [...new Set((Array.isArray(req.body.vehicleTypes) ? req.body.vehicleTypes : []).map((value) => String(value).trim()).filter((value) => ALLOWED_VEHICLES.has(value)))];
  const issueTypes = [...new Set((Array.isArray(req.body.issueTypes) ? req.body.issueTypes : []).map((value) => String(value).trim()).filter((value) => ALLOWED_ISSUES.has(value)))];
  if (businessName.length < 2 || description.length < 12 || serviceArea.length < 2 || !vehicleTypes.length || !issueTypes.length) {
    return res.status(400).json({ message: 'Add your professional name, service area, a short description, and the vehicles and repairs you handle.' });
  }

  const profile = await MechanicProvider.findOneAndUpdate(
    { userRef: id },
    { $set: { businessName, description, serviceArea, vehicleTypes, issueTypes, status: 'active' }, $setOnInsert: { userRef: id } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await User.updateOne(
    { _id: id, 'workerAvailability.online': true },
    { $addToSet: { 'workerAvailability.serviceTypes': 'mechanic' }, $set: { 'workerAvailability.updatedAt': new Date() } },
  );
  return res.json({ profile });
};
