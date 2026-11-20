import { Router } from 'express';
import { env } from '../../config/env.ts';
import { checkFirestoreConnection } from '../../config/firebase.ts';
import {
  requireFirebaseAuth,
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

export const authRouter = Router();

// Verified current-user context (derives identity & claims strictly from Firebase ID token + Firestore)
authRouter.get('/me', requireFirebaseAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const context = await getAuthenticatedUserContext(req.user!);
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
authRouter.post(
  '/register-organization',
  authRateLimiter,
  requireFirebaseAuth,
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

      const registration = await registerOrganization(req.user!, validation.data);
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
authRouter.get(
  '/registration-status',
  authRateLimiter,
  requireFirebaseAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const statusResult = await getRegistrationStatus(req.user!);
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

// Protected diagnostic check for Admin SDK Firestore connectivity
authRouter.get('/firestore-status', requireFirebaseAuth, async (_req, res) => {
  const result = await checkFirestoreConnection();
  res.status(result.connected ? 200 : 503).json(result);
});
