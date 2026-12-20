import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { connectDatabase } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import tripRoutes from './routes/tripRoutes.js';
import participantRoutes from './routes/participantRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import settlementRoutes from './routes/settlementRoutes.js';
import invitationRoutes from './routes/invitationRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import utilRoutes from './routes/utilRoutes.js';
import { provisionAdminFromEnv } from './utils/adminProvision.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const app = express();
app.set('trust proxy', 1);

// Security headers (frameguard disabled so preview iframes work cleanly)
app.use(
  helmet({
    frameguard: false,
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

// CORS configuration from environment variables (explicit origins support credentials)
const rawOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || rawOrigins.length === 0) {
        return callback(null, true);
      }
      if (rawOrigins.includes(origin) || origin === process.env.APP_URL) {
        return callback(null, true);
      }
      return callback(new Error('CORS origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Health & utility endpoints (available even if DB is disconnected)
app.use('/api', utilRoutes);

// REST API routes
app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/participants', participantRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/admin', adminRoutes);

// API 404 handler
app.use('/api', notFoundHandler);

// Local vendor libraries served from node_modules for reliability
app.use('/vendor/chart.js', express.static(path.join(ROOT_DIR, 'node_modules/chart.js/dist')));
app.use('/vendor/lucide', express.static(path.join(ROOT_DIR, 'node_modules/lucide/dist/umd')));

// Generated local travel assets
app.use('/assets/images', express.static(path.join(ROOT_DIR, 'src/assets/images')));

// Plain HTML5 / CSS3 / Vanilla JS frontend
app.use(express.static(FRONTEND_DIR));

// SPA History API fallback for all frontend routes:
// /, /how-it-works, /arunachal-example, /itemized-gst, /login, /signup, /dashboard
app.get('*', (req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

app.use(errorHandler);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const connected = await connectDatabase();
  if (connected) {
    await provisionAdminFromEnv().catch((err) => {
      console.warn('[Admin] Provisioning check skipped:', err?.message || err);
    });
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Tripmate running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
