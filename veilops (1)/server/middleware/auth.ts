import type { NextFunction, Request, Response } from 'express';
import { getAdminAuth } from '../config/firebase.ts';
import type { VeilOpsRole } from '../types/auth.ts';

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
}

function extractOrgRole(value: unknown): Exclude<VeilOpsRole, 'platformAdmin'> | null {
  if (value === 'organizationAdmin' || value === 'organizationMember') {
    return value;
  }
  return null;
}

export async function requireFirebaseAuth(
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
    const decoded = await getAdminAuth().verifyIdToken(idToken);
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
}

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
