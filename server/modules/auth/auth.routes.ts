import { Router } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { env } from '../../config/env.ts';
import {
  checkFirestoreConnection,
  getAdminAuth,
  getAdminDb,
  type FirestoreConnectionCheckResult,
} from '../../config/firebase.ts';
import {
  createRequireFirebaseAuth,
  requirePlatformAdmin,
  type AuthenticatedRequest,
} from '../../middleware/auth.ts';
import { authRateLimiter } from '../../middleware/rateLimit.ts';
import { ServiceHttpError } from '../../utils/firestoreErrors.ts';
import {
  getAuthenticatedUserContext,
  getRegistrationStatus,
  registerOrganization,
} from './auth.service.ts';
import { validateRegisterOrganizationPayload } from './auth.validation.ts';

export interface AuthRouterDeps {
  getAuth: () => Auth;
  getDb: () => Firestore;
  checkFirestore: () => Promise<FirestoreConnectionCheckResult>;
}

const defaultDeps: AuthRouterDeps = {
  getAuth: getAdminAuth,
  getDb: getAdminDb,
  checkFirestore: checkFirestoreConnection,
};

export function createAuthRouter(deps: AuthRouterDeps = defaultDeps) {
  const router = Router();
  const verifyFirebaseAuth = createRequireFirebaseAuth(deps);

  // Verified current-user context (derives identity & membership strictly from Firebase ID token + Firestore)
  router.get('/me', verifyFirebaseAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const context = await getAuthenticatedUserContext(req.user!, deps);
      res.status(200).json({
        authenticated: true,
        projectId: env.firebaseProjectId,
        user: context,
      });
    } catch (error) {
      next(error);
    }
  });

  // Register a new company with mandatory pending-approval status
  router.post(
    '/register-organization',
    authRateLimiter,
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const validation = validateRegisterOrganizationPayload(req.body);
        if (!validation.success || !validation.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Please correct the highlighted registration fields.',
              issues: validation.issues,
            },
          });
          return;
        }

        const registration = await registerOrganization(req.user!, validation.data, deps);
        res.status(201).json({
          message: 'Company registration submitted and is pending VEILOPS Super Admin review.',
          registration: {
            id: registration.id,
            companyLegalName: registration.companyLegalName,
            status: registration.status,
            submittedAt: registration.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof ServiceHttpError) {
          res.status(error.statusCode).json({
            error: {
              code: error.code,
              message: error.message,
            },
          });
          return;
        }
        next(error);
      }
    }
  );

  // Check current authenticated applicant's company registration status
  router.get(
    '/registration-status',
    authRateLimiter,
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const statusResult = await getRegistrationStatus(req.user!, deps);
        res.status(200).json(statusResult);
      } catch (error) {
        if (error instanceof ServiceHttpError) {
          res.status(error.statusCode).json({
            error: {
              code: error.code,
              message: error.message,
            },
          });
          return;
        }
        next(error);
      }
    }
  );

  // Restricted diagnostic check for Admin SDK Firestore connectivity (Super Admin only)
  router.get(
    '/firestore-status',
    verifyFirebaseAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const result = await deps.checkFirestore();
      res.status(result.connected ? 200 : 503).json(result);
    }
  );

  return router;
}

export const authRouter = createAuthRouter();
