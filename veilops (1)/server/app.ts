import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.ts';
import { isFirebaseAdminInitialized } from './config/firebase.ts';
import { apiRateLimiter } from './middleware/rateLimit.ts';
import { errorHandler, notFoundApiHandler } from './middleware/errorHandler.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { adminOrganizationsRouter } from './modules/admin/adminOrganizations.routes.ts';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers configured to work smoothly with Vite and iframe previews
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  // Strict request body size limits
  app.use(express.json({ limit: env.apiBodyLimit }));
  app.use(express.urlencoded({ extended: false, limit: env.apiBodyLimit }));

  // Rate limit API endpoints
  app.use('/api', apiRateLimiter);

  // Health check endpoint
  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'veilops-cloud-api',
      version: '0.1.0',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      firebaseConfigured: isFirebaseAdminInitialized(),
      firebaseProjectId: env.firebaseProjectId,
    });
  });

  // Authentication and organization registration routes
  app.use('/api/v1/auth', authRouter);

  // Super Admin organization management routes (requires platformAdmin: true)
  app.use('/api/v1/admin/organizations', adminOrganizationsRouter);

  // Catch unknown /api routes with structured JSON
  app.use('/api', notFoundApiHandler);

  // Global safe error handler
  app.use(errorHandler);

  return app;
}

