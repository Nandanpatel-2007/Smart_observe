import { Router, type NextFunction, type Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../../config/firebase.ts';
import {
  requireOrganizationMember,
  type AuthenticatedRequest,
} from '../../middleware/auth.ts';
import { ServiceHttpError } from '../../utils/firestoreErrors.ts';
import { validateResourceId } from '../auth/auth.validation.ts';
import {
  getOrganizationMonitoringSnapshot,
  updateOrganizationIncidentStatus,
} from './monitoring.service.ts';
import type { IncidentStatus } from '../../../src/types/veilops.ts';

export interface MonitoringRouterDeps {
  getAuth: () => Auth;
  getDb: () => Firestore;
}

const defaultDeps: MonitoringRouterDeps = {
  getAuth: getAdminAuth,
  getDb: getAdminDb,
};

const VALID_INCIDENT_STATUSES: IncidentStatus[] = ['Open', 'Investigating', 'Resolved'];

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

export function createMonitoringRouter(deps: MonitoringRouterDeps = defaultDeps) {
  const router = Router({ mergeParams: true });

  // All tenant monitoring endpoints enforce Firebase ID token verification,
  // route parameter validation, active org status, and live Firestore membership.
  router.use(requireOrganizationMember({ allowPlatformAdmin: false }, deps));

  router.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const snapshot = await getOrganizationMonitoringSnapshot(
        req.organizationContext!.organizationId,
        deps
      );
      res.status(200).json(snapshot);
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  router.patch('/incidents/:incidentId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const idCheck = validateResourceId(req.params.incidentId, 'incidentId');
      if (!idCheck.success || !idCheck.data) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid incidentId parameter.',
            issues: idCheck.issues,
          },
        });
        return;
      }

      const nextStatus = req.body?.status as IncidentStatus;
      if (!VALID_INCIDENT_STATUSES.includes(nextStatus)) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Status must be one of: Open, Investigating, Resolved.',
          },
        });
        return;
      }

      const incident = await updateOrganizationIncidentStatus(
        req.organizationContext!.organizationId,
        idCheck.data,
        nextStatus,
        req.user!.uid,
        deps
      );
      res.status(200).json({ incident });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  return router;
}

export const monitoringRouter = createMonitoringRouter();
