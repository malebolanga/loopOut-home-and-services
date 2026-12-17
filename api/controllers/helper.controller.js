import Helper from '../models/helper.model.js';
import User from '../models/user.model.js';
import Booking from '../models/Booking.js';
import { errorHandler } from '../utils/error.js';
import { createAreaNotifications } from '../utils/notificationUtils.js';
import { validateListingText, validateImages } from '../utils/moderationHelper.js';

/**
 * @description Create a new helper profile.
 * The user's ID is attached to `req.user` by the `verifyToken` middleware.
 */
export const createHelper = async (req, res, next) => {
  try {

    const imageCheck = await validateImages(req.body.imageUrls);
    if (!imageCheck.valid) {
      return next(errorHandler(400, imageCheck.message));
    }

    const textCheck = validateListingText(req.body, req.user?.id);
    if (!textCheck.valid) {
      return next(errorHandler(400, textCheck.message));
    }

    const profileData = { ...req.body };
    ['userRef', 'creator', 'rating', 'comments', 'bookingsCount'].forEach((field) => delete profileData[field]);
    Object.keys(profileData).filter((field) => field.startsWith('$')).forEach((field) => delete profileData[field]);
    const helper = await Helper.create({
      ...profileData,
      userRef: req.user.id
    });
    // Create notifications for users in the area
    createAreaNotifications(helper, 'helper');

    return res.status(201).json(helper);
  } catch (error) {
    next(errorHandler(500, error.message));
  }
};

/**
 * @description Get a specific helper profile by its ID.
 */
export const getHelper = async (req, res, next) => {
  try {
    const helper = await Helper.findById(req.params.id).populate('userRef');
    if (!helper) {
      return next(errorHandler(404, 'Helper not found!'));
    }
    res.status(200).json(helper);

  } catch (error) {
    next(error);
  }
};

/**
 * @description Get a list of helpers with search and sort functionality.
 */
export const getHelpers = async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 9;
    const startIndex = parseInt(req.query.startIndex) || 0;
    const sort = req.query.sort || 'createdAt';
    const order = req.query.order || 'desc';
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);
    const price = {};
    if (Number.isFinite(minPrice)) price.$gte = minPrice;
    if (Number.isFinite(maxPrice)) price.$lte = maxPrice;

    const helpers = await Helper.find({
      ...(req.query.userId && { userRef: req.query.userId }),
      ...(req.query.type && { type: req.query.type }),
      ...(req.query.category && { type: req.query.category }),
      ...(req.query.providerType && { providerType: req.query.providerType }),
      ...(Object.keys(price).length && { regularPrice: price }),
      ...(req.query.address && { address: { $regex: req.query.address, $options: 'i' } }),
      ...(req.query.location && { address: { $regex: req.query.location, $options: 'i' } }),
      ...(req.query.searchTerm && {
        $or: [
          { name: { $regex: req.query.searchTerm, $options: 'i' } },
          { description: { $regex: req.query.searchTerm, $options: 'i' } },
          { skills: { $regex: req.query.searchTerm, $options: 'i' } },
          { address: { $regex: req.query.searchTerm, $options: 'i' } }
        ],
      }),
    })
      .sort({ [sort]: order })
      .limit(limit)
      .skip(startIndex)
      .populate('userRef', 'username avatar');

    return res.status(200).json(helpers);
  } catch (error) {
    next(error);
  }
};

/**
 * @description Update an existing helper profile.
 */
export const updateHelper = async (req, res, next) => {
  const helper = await Helper.findById(req.params.id);
  if (!helper) {
    return next(errorHandler(404, 'Helper not found!'));
  }
  const ownerId = (helper.userRef?._id || helper.userRef)?.toString();
  let isAuthorized = Boolean(req.user?.id && ownerId && req.user.id === ownerId);

  if (!isAuthorized && req.user?.id) {
    const user = await User.findById(req.user.id).select('isAdmin role');
    if (user?.isAdmin === true || user?.role === 'admin') {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    return next(errorHandler(403, 'You can only update your own helper listing!'));
  }

  try {

    if (req.body.imageUrls) {
      const imageCheck = await validateImages(req.body.imageUrls);
      if (!imageCheck.valid) {
        return next(errorHandler(400, imageCheck.message));
      }
    }

    const profileUpdates = { ...req.body };
    ['userRef', 'creator', 'rating', 'comments', 'bookingsCount'].forEach((field) => delete profileUpdates[field]);
    Object.keys(profileUpdates).filter((field) => field.startsWith('$')).forEach((field) => delete profileUpdates[field]);
    const updatedHelper = await Helper.findByIdAndUpdate(
      req.params.id,
      profileUpdates,
      { new: true }
    );
    res.status(200).json(updatedHelper);
  } catch (error) {
    next(error);
  }
};

/**
 * @description Delete a helper profile.
 */
export const deleteHelper = async (req, res, next) => {
  try {
    const helper = await Helper.findById(req.params.id);

    if (!helper) {
      return next(errorHandler(404, 'Helper not found!'));
    }

    // *** FIX ***
    // The main error was here. The check for ownership must use 'userRef',
    // which is the field defined in your helper.model.js schema.
    // Using 'helper.creator' would cause a crash because it does not exist.
    const ownerId = (helper.userRef?._id || helper.userRef)?.toString();
    let isAuthorized = Boolean(req.user?.id && ownerId && req.user.id === ownerId);

    if (!isAuthorized && req.user?.id) {
      const user = await User.findById(req.user.id).select('isAdmin role');
      if (user?.isAdmin === true || user?.role === 'admin') {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return next(errorHandler(403, 'You can only delete your own helper listing!'));
    }

    const activeBookingCount = await Booking.countDocuments({
      helper: helper._id,
      status: { $in: ['pending', 'confirmed', 'approved', 'assigned', 'enroute', 'ongoing', 'work_completed'] },
      endDate: { $gte: new Date() }
    });
    if (activeBookingCount > 0) {
      return next(errorHandler(409, 'This helper profile has upcoming or active bookings. Please complete or cancel them before deleting.'));
    }

    await Helper.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Helper has been deleted!',
    });
  } catch (error) {
    next(errorHandler(500, `Failed to delete helper: ${error.message}`));
  }
};

// Get Similar Helpers
export const getSimilarHelpers = async (req, res, next) => {
  try {
    const helper = await Helper.findById(req.params.id);
    if (!helper) {
      return next(errorHandler(404, 'Helper not found!'));
    }

    const similarHelpers = await Helper.find({
      _id: { $ne: req.params.id },
      type: helper.type,
    })
      .limit(4)
      .sort({ createdAt: -1 });

    res.status(200).json(similarHelpers);
  } catch (error) {
    next(error);
  }
};

// Rate a Performer of a Helper
export const rateHelperPerformer = async (req, res, next) => {
  try {
    const { id } = req.params; // helperId
    const { performerName, rating } = req.body;

    if (!performerName || rating === undefined || rating === null) {
      return next(errorHandler(400, 'Performer name and rating are required!'));
    }

    const numRating = Number(rating);
    if (isNaN(numRating) || numRating < 1 || numRating > 5) {
      return next(errorHandler(400, 'Rating must be a number between 1 and 5!'));
    }

    const helper = await Helper.findById(id);
    if (!helper) {
      return next(errorHandler(404, 'Helper not found!'));
    }

    const performer = helper.performers.find(p => p.name === performerName);
    if (!performer) {
      return next(errorHandler(404, 'Performer not found!'));
    }

    // Set defaults if not present
    if (performer.rating === undefined || performer.rating === null) {
      performer.rating = 5;
    }
    if (performer.ratingsCount === undefined || performer.ratingsCount === null) {
      performer.ratingsCount = 1;
    }

    // Compute new running average rating
    const currentRatingTotal = performer.rating * performer.ratingsCount;
    performer.ratingsCount += 1;
    performer.rating = Number(((currentRatingTotal + numRating) / performer.ratingsCount).toFixed(1));

    await helper.save();

    res.status(200).json({
      success: true,
      message: 'Performer rated successfully!',
      performer
    });
  } catch (error) {
    next(errorHandler(500, error.message));
  }
};
