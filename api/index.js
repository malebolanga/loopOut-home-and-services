import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import compression from 'compression';
import cors from 'cors';
import userRouter from './routes/user.route.js';
import authRouter from './routes/auth.route.js';
import listingRouter from './routes/listing.route.js';
import commentRouter from './routes/comment.route.js';
import serviceRouter from './routes/service.route.js';
import sellRouter from './routes/sell.route.js';
import https from 'https';
import fs from 'fs';
import carwashRoutes from './routes/carwash.route.js';
import helperRouter from './routes/helper.route.js';
import serviceCommentRouter from './routes/service-comment.route.js';
import eventRouter from './routes/event.route.js';
import cookieParser from 'cookie-parser';
import helperCommentRouter from './routes/helper-comment.route.js';
import eventCommentRouter from './routes/event-comment.route.js';
import tripRouter from './routes/trip.js';
import notificationRoute from './routes/notification.route.js';
import messageRouter from './routes/message.route.js';
import paymentRouter from './routes/payment.route.js';
import promotionRouter from './routes/promotion.route.js';
import wishlistRouter from './routes/favorites.route.js';
import exploreRouter from './routes/explore.route.js';
import bookingRouter from './routes/bookingRoutes.js';
import lookingForRouter from './routes/lookingFor.route.js';
import shuttleRouter from './routes/shuttle.route.js';
import shuttleBookingRouter from './routes/shuttleBooking.route.js';
import onDemandRouter from './routes/onDemand.route.js';
import taxiRouter from './routes/taxi.route.js';
import { dispatchPendingTaxiRides } from './controllers/taxi.controller.js';
import aiHelpRouter from './routes/ai-help.route.js';
import verificationRouter from './routes/verification.route.js';
import sosRouter from './routes/sos.route.js';
import aiRouter from './routes/ai.route.js';
import lunchRouter from './routes/lunch.route.js';
import { autoCompletePickupOrders } from './controllers/lunch.controller.js';
import uploadRouter from './routes/upload.route.js';
import contactRouter from './routes/contact.route.js';
import statsRouter from './routes/stats.route.js';
import searchRouter from './routes/search.route.js';
import { initBookingScheduler } from './utils/bookingScheduler.js';
import path from 'path';
dotenv.config();
dotenv.config({ path: new URL('./.env', import.meta.url) });
mongoose.set('bufferCommands', false);

const criticalProductionVariables = ['MONGO', 'JWT_SECRET'];
const recommendedProductionVariables = ['CLIENT_URL', 'APP_URL', 'BACKEND_URL', 'EMAIL_USER', 'EMAIL_PASS', 'FIREBASE_SERVICE_ACCOUNT_JSON'];
if (process.env.NODE_ENV === 'production') {
    const missingCritical = criticalProductionVariables.filter((name) => !process.env[name]);
    if (missingCritical.length) throw new Error(`Missing required production environment variables: ${missingCritical.join(', ')}`);
    const missingRecommended = recommendedProductionVariables.filter((name) => !process.env[name]);
    if (missingRecommended.length) console.warn(`[WARNING] Missing recommended production environment variables: ${missingRecommended.join(', ')}.`);
}
const connectDatabase = async () => {
    if (process.env.NODE_ENV === 'test') return;
    if (!process.env.MONGO) throw new Error('MongoDB is not configured. Set MONGO before starting the API.');

    await mongoose.connect(process.env.MONGO, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 25,
    });
    console.log('Connected to MongoDB');
    initBookingScheduler();
};
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
// Capacitor serves bundled Android files from http://localhost, https://localhost, or capacitor://localhost.
// Origins are matched EXACTLY (by parsed hostname for localhost). Prefix/suffix matching such as
// startsWith('http://localhost') or endsWith('.onrender.com') would also trust look-alike hosts like
// http://localhost.evil.com or any other app hosted on Render, and CORS here allows credentials.
const firebaseHostingOrigins = ['https://central-cinema-218106.web.app', 'https://central-cinema-218106.firebaseapp.com'];
const extraAllowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
const normalizeOrigin = (value) => (value || '').trim().replace(/\/+$/, '');
const allowedOrigins = [
  'capacitor://localhost',
  'ionic://localhost',
  ...firebaseHostingOrigins,
  process.env.CLIENT_URL,
  process.env.APP_URL,
  process.env.RENDER_EXTERNAL_URL,
  ...extraAllowedOrigins,
].filter(Boolean).map(normalizeOrigin);

const isLocalDevOrigin = (origin) => {
  try {
    const { protocol, hostname } = new URL(origin);
    return ['http:', 'https:'].includes(protocol) && ['localhost', '127.0.0.1'].includes(hostname);
  } catch {
    return false;
  }
};

app.use(cors({
  origin: (origin, callback) => {
    // Requests with no Origin header (same-origin, curl, server-to-server) are not browser cross-site requests.
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(normalizeOrigin(origin)) || isLocalDevOrigin(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://www.gstatic.com', 'https://apis.google.com', 'https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://cdnjs.cloudflare.com', 'https://unpkg.com', 'https://cdn.jsdelivr.net'],
            scriptSrcElem: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://www.gstatic.com', 'https://apis.google.com', 'https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://cdnjs.cloudflare.com', 'https://unpkg.com', 'https://cdn.jsdelivr.net'],
            scriptSrcAttr: ["'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'https:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://unpkg.com', 'https://cdnjs.cloudflare.com'],
            connectSrc: ["'self'", 'https:', 'wss:', 'ws:', 'https://*.tile.openstreetmap.org', 'https://www.google-analytics.com', 'https://*.google-analytics.com', ...allowedOrigins],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
            mediaSrc: ["'self'", 'https:', 'blob:', 'data:', 'https://vjs.zencdn.net'],
            frameSrc: ["'self'", 'https://*.google.com', 'https://accounts.google.com', 'https://*.googleusercontent.com', 'https://*.firebaseapp.com'],
            objectSrc: ["'none'"],
        },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: false
}));
app.use(mongoSanitize());
app.use(compression({
  filter: (req, res) => {
    if (req.path?.endsWith('/stream') || req.headers.accept?.includes('text/event-stream')) {
      return false;
    }
    return compression.filter(req, res);
  },
}));
const isProduction = process.env.NODE_ENV === 'production';
// General API limiter — 1 500 req / 5 min per IP. Adjust APP_RATE_LIMIT env var to override.
const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: isProduction ? (parseInt(process.env.APP_RATE_LIMIT) || 1500) : 5000,
  message: { success: false, message: 'Too many requests from this IP, please try again after 5 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.originalUrl.split('?')[0] === '/api/health',
});
const messagesLimiter = rateLimit({ windowMs: 5 * 60 * 1000, limit: 500, message: { success: false, message: 'Too many message requests, please slow down.' }, standardHeaders: true, legacyHeaders: false });
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProduction ? 100 : 1000,
  skipSuccessfulRequests: true,
  skip: (req) => {
    const p = (req.path || '').toLowerCase();
    const url = (req.originalUrl || '').toLowerCase();
    return p.includes('validate-token') || p.includes('signout') || url.includes('validate-token') || url.includes('signout');
  },
  message: { success: false, message: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false
});
// AI endpoints cost money per call and ai-help is open to signed-out visitors, so cap them much lower per IP.
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: isProduction ? (parseInt(process.env.AI_RATE_LIMIT) || 40) : 1000,
  message: { success: false, message: 'Too many AI requests, please try again in a few minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/', authLimiter); app.use('/api/messages', messagesLimiter); app.use(['/api/ai-help', '/api/loopbot', '/api/ai'], aiLimiter); app.use('/api/', apiLimiter);
app.use('/api/', (req, res, next) => {
  if (process.env.NODE_ENV !== 'test' && req.path !== '/health' && mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: 'Server is reconnecting to the database. Please try again in a moment.',
    });
  }
  return next();
});
app.use((req, res, next) => { const start = Date.now(); res.on('finish', () => console.log(`[API] ${req.method} ${req.url} - ${res.statusCode} (${Date.now() - start}ms)`)); next(); });
app.use('/api/user', userRouter); app.use('/api/auth', authRouter); app.use('/api/search', searchRouter); app.use('/api/listing', listingRouter); app.use('/api/comments', commentRouter); app.use('/api/comment', commentRouter); app.use('/api/helper', helperRouter); app.use('/api/event', eventRouter); app.use('/api/carwash', carwashRoutes); app.use('/api/service-comments', serviceCommentRouter); app.use('/api/service-comment', serviceCommentRouter); app.use('/api/trips', tripRouter); app.use('/api/helper-comments', helperCommentRouter); app.use('/api/helper-comment', helperCommentRouter); app.use('/api/event-comments', eventCommentRouter); app.use('/api/event-comment', eventCommentRouter); app.use('/api/service', serviceRouter); app.use('/api/notifications', notificationRoute); app.use('/api/messages', messageRouter); app.use('/api/payment', paymentRouter); app.use('/api/promotion', promotionRouter); app.use('/api/wishlist', wishlistRouter); app.use('/api/explore', exploreRouter); app.use('/api/bookings', bookingRouter); app.use('/api/looking-for', lookingForRouter); app.use('/api/shuttles', shuttleRouter); app.use('/api/shuttle-bookings', shuttleBookingRouter); app.use('/api/work-now', onDemandRouter); app.use('/api/taxi', taxiRouter); app.use('/api/ai-help', aiHelpRouter); app.use('/api/loopbot', aiHelpRouter); app.use('/api/verification', verificationRouter); app.use('/api/sos', sosRouter); app.use('/api/ai', aiRouter); app.use('/api/sell', sellRouter); app.use('/api/stats', statsRouter); app.use('/api/lunch', lunchRouter); app.use('/api/uploads', uploadRouter); app.use('/api/contact', contactRouter); app.use('/uploads', express.static(path.resolve(__dirname, '../client/public/uploads')), (_req, res) => res.redirect('https://images.pexels.com/photos/1643383/pexels-photo-1643383.jpeg?auto=compress&cs=tinysrgb&w=800'));
app.get('/api/health', (_req, res) => {
    const databaseConnected = mongoose.connection.readyState === 1;
    res.status(databaseConnected ? 200 : 503).json({
        success: databaseConnected,
        service: 'loopout-api',
        database: databaseConnected ? 'connected' : 'unavailable',
        email: process.env.EMAIL_USER && process.env.EMAIL_PASS ? 'configured' : 'unavailable',
    });
});
const distPath = path.resolve(__dirname, '../client/dist'); app.use(express.static(distPath));
app.get('*', (req, res) => { if (req.url.startsWith('/api/')) return res.status(404).json({ success: false, message: 'API endpoint not found' }); if (req.url.startsWith('/assets/')) return res.status(404).send('Asset not found'); if (req.url.startsWith('/uploads/')) return res.status(404).send('Upload not found'); const indexFile = path.join(distPath, 'index.html'); res.sendFile(indexFile, (err) => { if (err) { console.error('Error sending index.html:', err); res.status(500).send('<h1>Server Configuration Error</h1><p>The application was built but the server cannot find the entry point. Please check the build artifacts.</p>'); } }); });
app.use((err, req, res, next) => { const statusCode = err.statusCode || (err.name === 'MulterError' ? 400 : 500); const message = err.message || 'Internal Server Error'; if (statusCode >= 500) console.error(`[SERVER ERROR] ${req.method} ${req.url} → ${statusCode}:`, err.message || err); return res.status(statusCode).json({ success: false, statusCode, message }); });
const startServer = async () => {
    if (process.env.NODE_ENV === 'test') return;

    try {
        await connectDatabase();
        const sweepPickupOrders = () => autoCompletePickupOrders().catch((error) => {
            console.error('Could not auto-complete overdue pickup orders:', error.message);
        });
        sweepPickupOrders();
        const pickupOrderSweep = setInterval(sweepPickupOrders, 60_000);
        pickupOrderSweep.unref?.();
        const taxiDispatchSweep = setInterval(() => dispatchPendingTaxiRides(), 20_000);
        taxiDispatchSweep.unref?.();
        const port = process.env.PORT || 3000;
        const server = app.listen(port, () => console.log(`Server is running on port ${port}!`));
        server.on('error', (error) => {
            if (error.code === 'EADDRINUSE') {
                console.error(`Port ${port} is already in use. Stop the other API process before starting this server.`);
            } else {
                console.error(`API server failed to start: ${error.message}`);
            }
            process.exit(1);
        });
    } catch (error) {
        console.error(`MongoDB connection failed; API did not start: ${error.message}`);
        process.exit(1);
    }
};

startServer();
export default app;
