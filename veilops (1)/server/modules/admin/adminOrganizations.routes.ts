import { Router } from 'express';
import {
  requireFirebaseAuth,
  requirePlatformAdmin,
  type AuthenticatedRequest,
} from '../../middleware/auth.ts';
import { ServiceHttpError } from '../../utils/firestoreErrors.ts';
import { validateRejectionReason } from '../auth/auth.validation.ts';
import {
  approveOrganizationRegistration,
  listOrganizationRegistrations,
  listOrganizations,
  rejectOrganizationRegistration,
  updateOrganizationLifecycleStatus,
} from './adminOrganizations.service.ts';

export const adminOrganizationsRouter = Router();

// All routes in this router require a verified Firebase token with platformAdmin: true
adminOrganizationsRouter.use(requireFirebaseAuth, requirePlatformAdmin);

function handleServiceError(error: unknown, res: any, next: any) {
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

adminOrganizationsRouter.get('/registrations', async (_req, res, next) => {
  try {
    const registrations = await listOrganizationRegistrations();
    res.status(200).json({ registrations });
  } catch (error) {
    handleServiceError(error, res, next);
  }
});

adminOrganizationsRouter.get('/', async (_req, res, next) => {
  try {
    const organizations = await listOrganizations();
    res.status(200).json({ organizations });
  } catch (error) {
    handleServiceError(error, res, next);
  }
});

adminOrganizationsRouter.post(
  '/registrations/:registrationId/approve',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const registrationId = String(req.params.registrationId || '').trim();
      const result = await approveOrganizationRegistration(registrationId, req.user!);
      res.status(200).json({
        message: 'Organization approved and activated.',
        ...result,
      });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  }
);

adminOrganizationsRouter.post(
  '/registrations/:registrationId/reject',
  async (req: AuthenticatedRequest, res, next) => {
    try {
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

      const registrationId = String(req.params.registrationId || '').trim();
      const registration = await rejectOrganizationRegistration(
        registrationId,
        validation.data.reason,
        req.user!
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

adminOrganizationsRouter.post(
  '/:organizationId/suspend',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const organizationId = String(req.params.organizationId || '').trim();
      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 500)
          : undefined;
      const organization = await updateOrganizationLifecycleStatus(
        organizationId,
        'suspended',
        req.user!,
        reason
      );
      res.status(200).json({
        message: 'Organization suspended.',
        organization,
      });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  }
);

adminOrganizationsRouter.post(
  '/:organizationId/activate',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const organizationId = String(req.params.organizationId || '').trim();
      const organization = await updateOrganizationLifecycleStatus(
        organizationId,
        'active',
        req.user!
      );
      res.status(200).json({
        message: 'Organization activated.',
        organization,
      });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  }
);
