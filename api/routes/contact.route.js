import express from 'express';
import rateLimit from 'express-rate-limit';
import { sendEmail } from '../utils/email.js';

const router = express.Router();
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many messages. Please try again in a few minutes.' },
});

router.post('/', contactLimiter, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
    const email = String(req.body?.email || '').trim().slice(0, 254);
    const message = String(req.body?.message || '').trim().slice(0, 5000);
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
      return res.status(400).json({ success: false, message: 'Enter your name, a valid email address, and a message of at least 10 characters.' });
    }
    const recipient = String(process.env.CONTACT_EMAIL || process.env.EMAIL_USER || '').trim();
    if (!recipient) return res.status(503).json({ success: false, message: 'Support messages are temporarily unavailable. Please email support directly.' });
    const text = `A new LoopOut contact message\n\nFrom: ${name}\nReply email: ${email}\n\n${message}`;
    const result = await sendEmail(recipient, `LoopOut contact message from ${name}`, text, undefined, { replyTo: email });
    if (!result?.success) return res.status(503).json({ success: false, message: 'We could not deliver your message right now. Please try again later or email support directly.' });
    return res.status(201).json({ success: true, message: 'Your message was sent to LoopOut support.' });
  } catch (error) {
    return next(error);
  }
});

export default router;
