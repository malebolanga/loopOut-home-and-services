import express from 'express';
import mongoose from 'mongoose';
import { verifyToken } from '../utils/verifyUser.js';
import Listing from '../models/listing.model.js';
import Service from '../models/service.model.js';
import Helper from '../models/helper.model.js';
import Event from '../models/event.model.js';
import Escrow from '../models/escrow.model.js';
import Booking from '../models/Booking.js';
import User from '../models/user.model.js';
import Notification from '../models/notification.model.js';
import Withdrawal from '../models/withdrawal.model.js';
import PaymentIntent from '../models/paymentIntent.model.js';
import ShuttleBooking from '../models/shuttleBooking.model.js';
import { generatePayfastData, isValidPayfastItn } from '../utils/payfast.js';
import { emitUserShuttleEvent } from '../utils/shuttleRealtime.js';

const router = express.Router();

/**
 * POST /api/payment
 * Handles pay-per-listing upgrade (R35).
 * Generates a PayFast redirect URL and fields.
 */
router.post('/', verifyToken, async (req, res) => {
  try {
    const { name, email } = req.body;
    const userId = req.user.id;

    if (!process.env.PAYFAST_MERCHANT_ID || !process.env.PAYFAST_MERCHANT_KEY || !process.env.APP_URL || !process.env.BACKEND_URL) {
      return res.status(503).json({ success: false, message: 'Secure checkout is not configured yet' });
    }

    // Generate PayFast data
    const payfast = generatePayfastData({
      merchant_id: process.env.PAYFAST_MERCHANT_ID,
      merchant_key: process.env.PAYFAST_MERCHANT_KEY,
      amount: '35.00',
      item_name: 'Standard Listing Upgrade',
      name_first: name || 'LoopOut',
      name_last: 'User',
      email_address: email || 'user@example.com',
      m_payment_id: `listing-up-${userId}-${Date.now()}`,
    });

    return res.status(200).json({
      success: true,
      message: 'PayFast session generated',
      payfast
    });
  } catch (error) {
    console.error('Payment generation error:', error);
    return res.status(500).json({ success: false, message: 'Could not initialize payment' });
  }
});

/**
 * POST /api/payment/escrow
 * Handles Escrow Secure Checkout.
 */
router.post('/escrow', verifyToken, async (req, res) => {
  try {
    const { name, email, serviceId } = req.body;
    const userId = req.user.id;
    if (!serviceId || !mongoose.Types.ObjectId.isValid(serviceId)) {
      return res.status(400).json({ success: false, message: 'A valid item is required.' });
    }

    const itemTypes = [['listing', Listing], ['helper', Helper], ['service', Service], ['event', Event]];
    let item;
    let itemType;
    for (const [type, Model] of itemTypes) {
      item = await Model.findById(serviceId);
      if (item) { itemType = type; break; }
    }
    if (!item) return res.status(404).json({ success: false, message: 'Item not found.' });

    if (itemType === 'listing' && (
      item.listingType === 'property'
      || ['rent', 'rent-short', 'rent-long', 'apartment', 'over', 'hotel', 'land', 'resort'].includes(String(item.type || '').toLowerCase())
      || ['night', 'month'].includes(String(item.pricePeriod || '').toLowerCase())
    )) {
      return res.status(400).json({ success: false, message: 'Accommodation payments are arranged directly between the guest and host.' });
    }

    const providerId = item.userRef || item.creator;
    const basePrice = Number(item.regularPrice ?? item.price);
    const hasOffer = itemType === 'listing' && item.offer && Number(item.discountPrice) > 0 && Number(item.discountPrice) < basePrice;
    const unitPrice = hasOffer ? Number(item.discountPrice) : basePrice;
    const requestedQty = parseInt(req.body?.quantity, 10);
    const supportsDurationQty = itemType === 'listing' && !['rent', 'rent-long', 'rent-short', 'sale'].includes(item.type) && item.pricePeriod !== 'month';
    const quantity = supportsDurationQty && Number.isFinite(requestedQty) ? Math.min(90, Math.max(1, requestedQty)) : 1;
    const itemPrice = Number((unitPrice * quantity).toFixed(2));
    if (!providerId || !Number.isFinite(itemPrice) || itemPrice < 5) {
      return res.status(400).json({ success: false, message: 'This item cannot be purchased.' });
    }
    const paymentIntent = await PaymentIntent.create({
      purchaserId: userId, providerId, itemId: item._id, itemType, amount: itemPrice,
    });

    const safeAmount = itemPrice.toFixed(2);
    const safeItemName = `Secure Escrow: ${item.name}`.substring(0, 99);
    
    const payfast = generatePayfastData({
      merchant_id: process.env.PAYFAST_MERCHANT_ID,
      merchant_key: process.env.PAYFAST_MERCHANT_KEY,
      amount: safeAmount,
      item_name: safeItemName,
      name_first: name || 'LoopOut',
      name_last: 'Client',
      email_address: email || 'user@example.com',
      m_payment_id: `escrow-${paymentIntent._id}`,
    });

    return res.status(200).json({
      success: true,
      message: 'Escrow Secure Checkout initialized',
      payfast
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not initialize escrow payment' });
  }
});

/**
 * POST /api/payment/itn
 * PayFast Instant Transaction Notification (Webhook).
 * PayFast calls this to confirm a payment was actually completed.
 */
router.post('/itn', async (req, res) => {
  try {
    const itnData = req.body;
    if (!isValidPayfastItn(itnData)) {
      return res.status(400).send('Invalid payment notification');
    }
    if (itnData.merchant_id !== process.env.PAYFAST_MERCHANT_ID) {
      return res.status(400).send('Unexpected merchant');
    }

    if (itnData.payment_status === 'COMPLETE') {
      const paymentId = itnData.m_payment_id;
      
      if (paymentId.startsWith('escrow-')) {
        const intentId = paymentId.slice('escrow-'.length);
        const intent = await PaymentIntent.findById(intentId);
        if (!intent || intent.status === 'paid') return res.status(200).send('OK');
        if (Number(itnData.amount_gross) !== intent.amount) {
          return res.status(400).send('Unexpected payment amount');
        }

        // Find existing booking or create one
        let booking = await Booking.findOne({ 
          $or: [{ listing: intent.itemId }, { helper: intent.itemId }, { service: intent.itemId }, { event: intent.itemId }],
          user: intent.purchaserId,
          status: 'pending'
        }).sort({ createdAt: -1 });

        if (booking) {
          booking.status = 'confirmed';
          booking.paymentMethod = 'PayFast Escrow';
          booking.paymentStatus = 'Paid into LoopOut Escrow';
          booking.paymentConfirmedBy = 'PayFast ITN verified';
          booking.paymentFailureReason = '';
          booking.lastPaymentAttemptAt = new Date();
          await booking.save();
        }

        // Record in Escrow model
        const newEscrow = new Escrow({
          bookingId: booking ? booking._id : new mongoose.Types.ObjectId(),
          clientId: intent.purchaserId,
          providerId: intent.providerId,
          amount: intent.amount,
          status: 'held',
          paymentId: itnData.pf_payment_id,
          mPaymentId: paymentId
        });

        await newEscrow.save();
        intent.status = 'paid';
        intent.payfastPaymentId = itnData.pf_payment_id;
        await intent.save();
        
        // Notify both parties
        // (Implementation for professional notification could go here)
      } else if (paymentId.startsWith('listing-up-')) {
        console.log(`[PAYMENT SUCCESS] Listing upgrade confirmed for payment ID: ${paymentId}`);
        // Handle listing upgrade logic
      } else if (paymentId.startsWith('promo-')) {
        const [, promotionPackage, userId, listingId] = paymentId.split('-');
        const expectedAmount = promotionPackage === 'premium' ? 100 : 40;
        if (!['standard', 'premium'].includes(promotionPackage) || Number(itnData.amount_gross) !== expectedAmount) {
          return res.status(400).send('Unexpected promotion payment');
        }

        const listing = await Listing.findOne({ _id: listingId, userRef: userId });
        if (!listing) return res.status(404).send('Listing not found');

        listing.isPromoted = true;
        listing.promotionPackage = promotionPackage;
        await listing.save();
      } else if (paymentId.startsWith('shuttle-')) {
        const shuttleBookingId = paymentId.slice('shuttle-'.length);
        const shuttleBooking = await ShuttleBooking.findById(shuttleBookingId).populate('shuttleRef');
        if (!shuttleBooking) return res.status(404).send('Shuttle booking not found');
        if (shuttleBooking.status === 'paid') return res.status(200).send('OK');
        if (Number(itnData.amount_gross) !== Number(shuttleBooking.totalPrice)) {
          return res.status(400).send('Unexpected shuttle payment amount');
        }

        shuttleBooking.status = 'paid';
        shuttleBooking.paymentStatus = 'paid';
        shuttleBooking.paymentFailureReason = '';
        shuttleBooking.paidAt = new Date();
        shuttleBooking.paymentMethod = 'PayFast Card / Instant EFT';
        await shuttleBooking.save();

        await Promise.all([
          Notification.create({
            userId: shuttleBooking.passengerRef,
            type: 'shuttle',
            title: '🎉 Payment Confirmed via PayFast!',
            message: `Your payment of R${shuttleBooking.totalPrice} for ${shuttleBooking.shuttleRef?.originCity || ''} → ${shuttleBooking.shuttleRef?.destinationCity || ''} succeeded. Ticket ${shuttleBooking.ticketCode} is active!`,
            data: { bookingId: shuttleBooking._id, shuttleId: shuttleBooking.shuttleRef?._id, ticketCode: shuttleBooking.ticketCode, route: '/shuttles?tab=my-tickets' },
          }),
          Notification.create({
            userId: shuttleBooking.driverRef,
            type: 'shuttle',
            title: '✅ Passenger Paid Online',
            message: `${shuttleBooking.passengerName} paid R${shuttleBooking.totalPrice} via PayFast for ticket ${shuttleBooking.ticketCode}. Seat confirmed.`,
            data: { bookingId: shuttleBooking._id, shuttleId: shuttleBooking.shuttleRef?._id, route: `/shuttles?tab=driver-desk&bookingId=${shuttleBooking._id}` },
          }),
        ]).catch(() => {});

        emitUserShuttleEvent([shuttleBooking.passengerRef, shuttleBooking.driverRef], 'booking:updated', {
          bookingId: String(shuttleBooking._id),
          shuttleId: String(shuttleBooking.shuttleRef?._id || shuttleBooking.shuttleRef),
          status: 'paid',
        });
      }
    } else if (['FAILED', 'CANCELLED'].includes(String(itnData.payment_status || '').toUpperCase())) {
      const paymentId = String(itnData.m_payment_id || '');
      const paymentOutcome = String(itnData.payment_status).toUpperCase();
      const reason = paymentOutcome === 'CANCELLED'
        ? 'Payment was cancelled before completion. You can retry checkout or pay the provider directly.'
        : 'Online payment failed at checkout. Retry payment or switch to direct payment.';

      if (paymentId.startsWith('escrow-')) {
        const intentId = paymentId.slice('escrow-'.length);
        const intent = await PaymentIntent.findById(intentId);
        if (intent && intent.status !== 'paid') {
          intent.status = paymentOutcome === 'CANCELLED' ? 'cancelled' : 'failed';
          intent.failureReason = reason;
          await intent.save();

          const booking = await Booking.findOne({
            $or: [{ listing: intent.itemId }, { helper: intent.itemId }, { service: intent.itemId }, { event: intent.itemId }],
            user: intent.purchaserId,
            status: { $in: ['pending', 'confirmed'] },
          }).sort({ createdAt: -1 });

          if (booking) {
            booking.paymentStatus = 'Payment failed — action needed';
            booking.paymentFailureReason = reason;
            booking.lastPaymentAttemptAt = new Date();
            await booking.save();
          }

          await Notification.create({
            userId: intent.purchaserId,
            type: 'booking',
            title: 'Payment not completed — retry or recover',
            message: `${reason} Open Upcoming Bookings to recover or arrange payment directly.`,
            data: { bookingId: booking?._id, paymentIntentId: intent._id, link: '/upcoming-bookings', status: intent.status },
          }).catch(() => {});
        }
      } else if (paymentId.startsWith('shuttle-')) {
        const shuttleBookingId = paymentId.slice('shuttle-'.length);
        const shuttleBooking = await ShuttleBooking.findById(shuttleBookingId);
        if (shuttleBooking && shuttleBooking.status !== 'paid') {
          shuttleBooking.paymentStatus = paymentOutcome === 'CANCELLED' ? 'cancelled' : 'failed';
          shuttleBooking.paymentFailureReason = reason;
          await shuttleBooking.save();

          await Notification.create({
            userId: shuttleBooking.passengerRef,
            type: 'shuttle',
            title: 'Shuttle payment not completed',
            message: `${reason} Your seat remains held until your payment deadline.`,
            data: { bookingId: shuttleBooking._id, ticketCode: shuttleBooking.ticketCode, route: '/shuttles?tab=my-tickets' },
          }).catch(() => {});

          emitUserShuttleEvent([shuttleBooking.passengerRef, shuttleBooking.driverRef], 'booking:updated', {
            bookingId: String(shuttleBooking._id),
            shuttleId: String(shuttleBooking.shuttleRef),
            status: shuttleBooking.status,
            paymentStatus: shuttleBooking.paymentStatus,
          });
        }
      }
    }

    // PayFast expects a 200 OK after receiving ITN
    res.status(200).send('OK');
  } catch (error) {
    console.error('ITN Error:', error);
    res.status(500).send('Error');
  }
});

/**
 * POST /api/payment/withdrawal
 * Initiates a host fund extraction request.
 */
router.post('/withdrawal', verifyToken, async (req, res) => {
  try {
    const { amount, accountDetails } = req.body;
    const userId = req.user.id;

    if (!userId || !amount || !accountDetails) {
      return res.status(400).json({ success: false, message: 'All biological and financial parameters are required.' });
    }

    const newWithdrawal = new Withdrawal({
      userId,
      amount,
      accountDetails,
      status: 'pending'
    });

    await newWithdrawal.save();

    res.status(200).json({
      success: true,
      message: 'Neural Extraction Sequence Initiated. Verification in progress.',
      withdrawal: newWithdrawal
    });
  } catch (error) {
    console.error('Withdrawal error:', error);
    res.status(500).json({ success: false, message: 'Neural extraction engine failed.' });
  }
});

export default router;
