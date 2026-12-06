import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { verifyCsrfOrigin } from './middleware/auth.js';
import { apiLimiter } from './middleware/rateLimit.js';
import aiRoutes from './routes/aiRoutes.js';
import authRoutes from './routes/authRoutes.js';
import meetingRoutes from './routes/meetingRoutes.js';
import { stripMongoOperators } from './utils/sanitize.js';

export function createExpressApp() {
  const app = express();

  // Required behind Cloud Run / reverse proxies for secure cookies & rate limiting
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => callback(null, origin || true),
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Sanitize incoming JSON bodies against NoSQL operator injection
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
      req.body = stripMongoOperators(req.body);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'VisioMeet AI' });
  });

  app.use('/api', apiLimiter, verifyCsrfOrigin);
  app.use('/api/auth', authRoutes);
  app.use('/api/meetings', meetingRoutes);
  app.use('/api/ai', aiRoutes);

  app.use((err, _req, res, _next) => {
    console.error('[Server] Unhandled error:', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error.',
    });
  });

  return app;
}
