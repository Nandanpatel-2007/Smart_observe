import { Router, type NextFunction, type Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../../config/firebase.ts';
import {
  createRequireFirebaseAuth,
  requireOrganizationMember,
  type AuthenticatedRequest,
} from '../../middleware/auth.ts';
import { ServiceHttpError } from '../../utils/firestoreErrors.ts';
import {
  getAuthorizedOrganizationById,
  getVisibleOrganizationsForUser,
} from './organizations.service.ts';

export interface OrganizationsRouterDeps {
  getAuth: () => Auth;
  getDb: () => Firestore;
}

const defaultDeps: OrganizationsRouterDeps = {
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

export function createOrganizationsRouter(
  deps: OrganizationsRouterDeps = defaultDeps
) {
  const router = Router();
  const verifyFirebaseAuth = createRequireFirebaseAuth(deps);

  router.use(verifyFirebaseAuth);

  // Role-aware organization visibility:
  // - platformAdmin -> real registered organizations in Firestore
  // - organizationAdmin / organizationMember -> strictly their single verified organization
  // Query parameters and request body values are intentionally ignored.
  router.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await getVisibleOrganizationsForUser(req.user!, deps);
      res.status(200).json(result);
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  // Returns the authenticated tenant user's own organization (or null for platformAdmin)
  router.get('/current', async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await getVisibleOrganizationsForUser(req.user!, deps);
      if (result.scope === 'platform') {
        res.status(200).json({
          scope: 'platform',
          viewerRole: result.viewerRole,
          organization: null,
        });
        return;
      }

      res.status(200).json({
        scope: 'organization',
        viewerRole: result.viewerRole,
        organization: result.organizations[0] ?? null,
      });
    } catch (error) {
      handleServiceError(error, res, next);
    }
  });

  // Single-organization endpoint protected by live Firestore membership verification
  router.get(
    '/:organizationId',
    requireOrganizationMember({ allowPlatformAdmin: true }, deps),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await getAuthorizedOrganizationById(
          req.organizationContext!,
          deps
        );
        res.status(200).json(result);
      } catch (error) {
        handleServiceError(error, res, next);
      }
    }
  );

  return router;
}

export const organizationsRouter = createOrganizationsRouter();
