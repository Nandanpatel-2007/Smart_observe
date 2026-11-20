import type { NextFunction, Request, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../config/firebase.ts';
import { validateResourceId } from '../modules/auth/auth.validation.ts';
import type {
  OrganizationAccessContext,
  OrganizationDocument,
  OrganizationMemberDocument,
  VeilOpsRole,
} from '../types/auth.ts';
import { isFirestoreUnavailableError } from '../utils/firestoreErrors.ts';

export interface FirebaseMiddlewareDeps {
  getAuth: () => Auth;
  getDb: () => Firestore;
}

const defaultDeps: FirebaseMiddlewareDeps = {
  getAuth: getAdminAuth,
  getDb: getAdminDb,
};

export interface AuthenticatedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  signInProvider: string | null;
  platformAdmin: boolean;
  organizationId: string | null;
  organizationRole: Exclude<VeilOpsRole, 'platformAdmin'> | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedFirebaseUser;
  organizationContext?: OrganizationAccessContext;
}

export interface OrganizationAccessOptions {
  /** Route parameter name carrying organizationId. Defaults to 'organizationId'. */
  paramName?: string;
  /**
   * Explicit opt-in Super Admin bypass. Defaults to false (fail-closed) so
   * platformAdmins only cross tenant boundaries on routes that explicitly allow it.
   */
  allowPlatformAdmin?: boolean;
}

function extractOrgRole(value: unknown): Exclude<VeilOpsRole, 'platformAdmin'> | null {
  if (value === 'organizationAdmin' || value === 'organizationMember') {
    return value;
  }
  return null;
}

export function createRequireFirebaseAuth(deps: Pick<FirebaseMiddlewareDeps, 'getAuth'> = defaultDeps) {
  return async function requireFirebaseAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: {
          code: 'MISSING_AUTH_TOKEN',
          message: 'Authentication required. Provide a Bearer Firebase ID token.',
        },
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({
        error: {
          code: 'MISSING_AUTH_TOKEN',
          message: 'Authentication token is empty.',
        },
      });
      return;
    }

    try {
      const decoded = await deps.getAuth().verifyIdToken(idToken);
      req.user = {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email : null,
        emailVerified: Boolean(decoded.email_verified),
        name: typeof decoded.name === 'string' ? decoded.name : null,
        signInProvider: decoded.firebase?.sign_in_provider ?? null,
        platformAdmin: decoded.platformAdmin === true,
        organizationId:
          typeof decoded.organizationId === 'string' && decoded.organizationId.trim()
            ? decoded.organizationId.trim()
            : null,
        organizationRole: extractOrgRole(decoded.organizationRole),
      };
      next();
    } catch (error) {
      const err = error as { code?: string };
      const isExpired = err?.code === 'auth/id-token-expired';

      res.status(401).json({
        error: {
          code: isExpired ? 'AUTH_TOKEN_EXPIRED' : 'INVALID_AUTH_TOKEN',
          message: isExpired
            ? 'Firebase ID token has expired. Please sign in again.'
            : 'Invalid Firebase ID token.',
        },
      });
    }
  };
}

export const requireFirebaseAuth = createRequireFirebaseAuth();

export function requirePlatformAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      error: {
        code: 'MISSING_AUTH_TOKEN',
        message: 'Authentication required.',
      },
    });
    return;
  }

  if (!req.user.platformAdmin) {
    res.status(403).json({
      error: {
        code: 'FORBIDDEN_PLATFORM_ADMIN_REQUIRED',
        message: 'Access denied. Verified VEILOPS Super Admin privileges are required.',
      },
    });
    return;
  }

  next();
}

function createRequireOrganizationAccess(
  requiredRoles: Array<Exclude<VeilOpsRole, 'platformAdmin'>>,
  options: OrganizationAccessOptions = {},
  deps: FirebaseMiddlewareDeps = defaultDeps
) {
  const verifyToken = createRequireFirebaseAuth(deps);
  const paramName = options.paramName || 'organizationId';
  const allowPlatformAdmin = options.allowPlatformAdmin === true;

  return async function requireOrganizationAccess(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    // 1. Always ensure Firebase ID token is verified first
    if (!req.user) {
      let tokenVerified = false;
      await verifyToken(req, res, () => {
        tokenVerified = true;
      });
      if (!tokenVerified || !req.user) {
        return;
      }
    }

    // 2. Validate organizationId strictly from route parameter (never body or query)
    const idValidation = validateResourceId(req.params[paramName], paramName);
    if (!idValidation.success || !idValidation.data) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: `Invalid "${paramName}" route parameter.`,
          issues: idValidation.issues,
        },
      });
      return;
    }

    const organizationId = idValidation.data;

    try {
      const db = deps.getDb();
      const orgRef = db.collection('organizations').doc(organizationId);
      const orgSnap = await orgRef.get();

      if (!orgSnap.exists) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_ORGANIZATION_ACCESS',
            message: 'Access denied for the requested organization.',
          },
        });
        return;
      }

      const orgDoc = orgSnap.data() as OrganizationDocument;

      // Explicit Super Admin bypass only when explicitly opted in by the route
      if (allowPlatformAdmin && req.user.platformAdmin === true) {
        req.organizationContext = {
          organizationId,
          role: 'platformAdmin',
          bypassViaPlatformAdmin: true,
          organizationStatus: orgDoc.status,
        };
        next();
        return;
      }

      // 3. Organization must be active
      if (orgDoc.status === 'suspended') {
        res.status(403).json({
          error: {
            code: 'ORGANIZATION_SUSPENDED',
            message: 'Organization access is currently suspended.',
          },
        });
        return;
      }

      if (orgDoc.status !== 'active') {
        res.status(403).json({
          error: {
            code: 'ORGANIZATION_NOT_ACTIVE',
            message: 'Organization is not active.',
          },
        });
        return;
      }

      // 4. Verify live Firestore membership for the token-derived UID
      const memberSnap = await orgRef.collection('members').doc(req.user.uid).get();
      if (!memberSnap.exists) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_ORGANIZATION_MEMBERSHIP',
            message: 'Access denied. You do not belong to this organization.',
          },
        });
        return;
      }

      const memberDoc = memberSnap.data() as OrganizationMemberDocument;
      if (memberDoc.status !== 'active') {
        res.status(403).json({
          error: {
            code: 'MEMBERSHIP_INACTIVE',
            message: 'Your organization membership is inactive or suspended.',
          },
        });
        return;
      }

      // 5. Derive role strictly from Firestore membership document (never from token claims or request input)
      const memberRole = memberDoc.role;
      if (memberRole !== 'organizationAdmin' && memberRole !== 'organizationMember') {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_ORGANIZATION_ROLE',
            message: 'Access denied. Invalid organization membership role.',
          },
        });
        return;
      }

      if (!requiredRoles.includes(memberRole)) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_ORGANIZATION_ADMIN_REQUIRED',
            message: 'Access denied. Organization Administrator privileges are required.',
          },
        });
        return;
      }

      req.organizationContext = {
        organizationId,
        role: memberRole,
        bypassViaPlatformAdmin: false,
        organizationStatus: orgDoc.status,
      };
      next();
    } catch (error) {
      if (isFirestoreUnavailableError(error)) {
        res.status(503).json({
          error: {
            code: 'FIRESTORE_UNAVAILABLE',
            message: 'Organization authorization service is temporarily unavailable.',
          },
        });
        return;
      }
      next(error);
    }
  };
}

export function requireOrganizationMember(
  options: OrganizationAccessOptions = {},
  deps: FirebaseMiddlewareDeps = defaultDeps
) {
  return createRequireOrganizationAccess(
    ['organizationAdmin', 'organizationMember'],
    options,
    deps
  );
}

export function requireOrganizationAdmin(
  options: OrganizationAccessOptions = {},
  deps: FirebaseMiddlewareDeps = defaultDeps
) {
  return createRequireOrganizationAccess(['organizationAdmin'], options, deps);
}
