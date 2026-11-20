import express from 'express';
import helmet from 'helmet';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { env } from './config/env.ts';
import {
  checkFirestoreConnection,
  getAdminAuth,
  getAdminDb,
  isFirebaseAdminInitialized,
  type FirestoreConnectionCheckResult,
} from './config/firebase.ts';
import { apiRateLimiter } from './middleware/rateLimit.ts';
import { errorHandler, notFoundApiHandler } from './middleware/errorHandler.ts';
import { createAuthRouter } from './modules/auth/auth.routes.ts';
import { createAdminOrganizationsRouter } from './modules/admin/adminOrganizations.routes.ts';
import { createOrganizationsRouter } from './modules/organizations/organizations.routes.ts';
import { createMonitoringRouter } from './modules/monitoring/monitoring.routes.ts';

export interface ApiAppDeps {
  getAuth?: () => Auth;
  getDb?: () => Firestore;
  checkFirestore?: () => Promise<FirestoreConnectionCheckResult>;
  disableRateLimit?: boolean;
  registerExtraRoutes?: (app: express.Express) => void;
}

export function createApiApp(deps: ApiAppDeps = {}) {
  const app = express();

  const resolvedDeps = {
    getAuth: deps.getAuth ?? getAdminAuth,
    getDb: deps.getDb ?? getAdminDb,
    checkFirestore: deps.checkFirestore ?? checkFirestoreConnection,
  };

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
  if (!deps.disableRateLimit) {
    app.use('/api', apiRateLimiter);
  }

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
  app.use('/api/v1/auth', createAuthRouter(resolvedDeps));

  // Tenant monitoring telemetry routes (must be mounted before /api/v1/organizations/:organizationId catch-all)
  app.use(
    '/api/v1/organizations/:organizationId/monitoring',
    createMonitoringRouter(resolvedDeps)
  );

  // Role-scoped organization visibility routes
  app.use('/api/v1/organizations', createOrganizationsRouter(resolvedDeps));

  // Super Admin organization management routes (requires platformAdmin: true)
  app.use('/api/v1/admin/organizations', createAdminOrganizationsRouter(resolvedDeps));

  // Optional hook for mounting additional routes (e.g., integration test tenant routes)
  if (deps.registerExtraRoutes) {
    deps.registerExtraRoutes(app);
  }

  // Catch unknown /api routes with structured JSON
  app.use('/api', notFoundApiHandler);

  // Global safe error handler
  app.use(errorHandler);

  return app;
}


