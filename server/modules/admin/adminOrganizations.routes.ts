import { Router, type NextFunction, type Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../../config/firebase.ts';
import {
  createRequireFirebaseAuth,
  requirePlatformAdmin,
  type AuthenticatedRequest,
} from '../../middleware/auth.ts';
import { ServiceHttpError } from '../../utils/firestoreErrors.ts';
import {
  validateRejectionReason,
  validateResourceId,
} from '../auth/auth.validation.ts';
import {
  approveOrganizationRegistration,
  listOrganizationRegistrations,
  listOrganizations,
  reconcileOrganizationClaims,
  reconcileRegistrationClaims,
  rejectOrganizationRegistration,
  updateOrganizationLifecycleStatus,
} from './adminOrganizations.service.ts';

export interface AdminOrganizationsRouterDeps {
  getAuth: () => Auth;
  getDb: () => Firestore;
}

const defaultDeps: AdminOrganizationsRouterDeps = {
  getAuth: getAdminAuth,
  getDb: getAdminDb,
};

function handleServiceError(error: unknown, res: Response, next: NextFunction) {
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

export function createAdminOrganizationsRouter(
  deps: AdminOrganizationsRouterDeps = defaultDeps
) {
  const router = Router();
  const verifyFirebaseAuth = createRequireFirebaseAuth(deps);

  // All routes in this router require a verified Firebase token with platformAdmin: true
  router.use(verifyFirebaseAuth, requirePlatformAdmin);

  router.get('/registrations', async (_req, res, next) => {
    try {
      const registrations = await listOrganizationRegistrations(deps);
      res.status(200).json({ registrations });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  router.get('/', async (_req, res, next) => {
    try {
      const organizations = await listOrganizations(deps);
      res.status(200).json({ organizations });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  router.post(
    '/registrations/:registrationId/approve',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.registrationId, 'registrationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid registrationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const result = await approveOrganizationRegistration(idCheck.data, req.user!, deps);
        if (!result.claimsSynced) {
          // Never silently report complete success when custom-claim synchronization failed
          res.status(207).json({
            partialSuccess: true,
            message:
              'Organization approved in Firestore, but custom-claim synchronization failed. Use sync-claims to reconcile.',
            ...result,
          });
          return;
        }

        res.status(200).json({
          partialSuccess: false,
          message: 'Organization approved, activated, and custom claims synchronized.',
          ...result,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  router.post(
    '/registrations/:registrationId/sync-claims',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.registrationId, 'registrationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid registrationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const summary = await reconcileRegistrationClaims(idCheck.data, deps);
        res.status(summary.claimsSynced ? 200 : 502).json({
          message: summary.claimsSynced
            ? 'Custom claims reconciled successfully.'
            : 'Custom-claim reconciliation failed for one or more members.',
          ...summary,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  router.post(
    '/registrations/:registrationId/reject',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.registrationId, 'registrationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid registrationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const validation = validateRejectionReason(req.body);
        if (!validation.success || !validation.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Please provide a valid rejection reason (5-500 characters).',
              issues: validation.issues,
            },
          });
          return;
        }

        const registration = await rejectOrganizationRegistration(
          idCheck.data,
          validation.data.reason,
          req.user!,
          deps
        );
        res.status(200).json({
          message: 'Organization registration rejected.',
          registration,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  router.post(
    '/:organizationId/sync-claims',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.organizationId, 'organizationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid organizationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const summary = await reconcileOrganizationClaims(idCheck.data, deps);
        res.status(summary.claimsSynced ? 200 : 502).json({
          message: summary.claimsSynced
            ? 'Organization custom claims synchronized.'
            : 'Custom-claim synchronization failed for one or more members.',
          ...summary,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  router.post(
    '/:organizationId/suspend',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.organizationId, 'organizationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid organizationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const reason =
          typeof req.body?.reason === 'string' && req.body.reason.trim()
            ? req.body.reason.trim().slice(0, 500)
            : undefined;
        const result = await updateOrganizationLifecycleStatus(
          idCheck.data,
          'suspended',
          req.user!,
          reason,
          deps
        );
        res.status(result.claimsSynced ? 200 : 207).json({
          message: result.claimsSynced
            ? 'Organization suspended and member sessions revoked.'
            : 'Organization suspended in Firestore, but some member token revocations failed.',
          ...result,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  router.post(
    '/:organizationId/activate',
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idCheck = validateResourceId(req.params.organizationId, 'organizationId');
        if (!idCheck.success || !idCheck.data) {
          res.status(400).json({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid organizationId parameter.',
              issues: idCheck.issues,
            },
          });
          return;
        }

        const result = await updateOrganizationLifecycleStatus(
          idCheck.data,
          'active',
          req.user!,
          undefined,
          deps
        );
        res.status(result.claimsSynced ? 200 : 207).json({
          message: result.claimsSynced
            ? 'Organization activated and member claims synchronized.'
            : 'Organization activated in Firestore, but custom-claim synchronization failed for one or more members.',
          ...result,
        });
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  return router;
}

export const adminOrganizationsRouter = createAdminOrganizationsRouter();
