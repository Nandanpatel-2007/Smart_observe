import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '../../config/firebase.ts';
import type {
  AuthenticatedFirebaseUser,
} from '../../middleware/auth.ts';
import type {
  OrganizationAccessContext,
  OrganizationDocument,
  OrganizationMemberDocument,
  OrganizationStatus,
  UserProfileDocument,
  VeilOpsRole,
} from '../../types/auth.ts';
import {
  ServiceHttpError,
  isFirestoreUnavailableError,
  toFirestoreUnavailableError,
} from '../../utils/firestoreErrors.ts';

export interface OrganizationsServiceDeps {
  getDb: () => Firestore;
}

const defaultDeps: OrganizationsServiceDeps = {
  getDb: getAdminDb,
};

export interface ScopedOrganizationView {
  id: string;
  legalName: string;
  companyEmail: string;
  website: string | null;
  industry: string;
  companySize: string;
  country: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  memberRole: 'organizationAdmin' | 'organizationMember';
  ownerEmail?: string;
  memberCount?: number;
}

export interface RoleScopedOrganizationsResult {
  scope: 'platform' | 'organization';
  viewerRole: VeilOpsRole;
  organizations: Array<OrganizationDocument | ScopedOrganizationView>;
}

function toMemberScopedOrganization(
  orgDoc: OrganizationDocument
): ScopedOrganizationView {
  return {
    id: orgDoc.id,
    legalName: orgDoc.legalName,
    companyEmail: orgDoc.companyEmail,
    website: orgDoc.website ?? null,
    industry: orgDoc.industry,
    companySize: orgDoc.companySize,
    country: orgDoc.country,
    status: orgDoc.status,
    createdAt: orgDoc.createdAt,
    updatedAt: orgDoc.updatedAt,
    approvedAt: orgDoc.approvedAt,
    memberRole: 'organizationMember',
  };
}

function toAdminScopedOrganization(
  orgDoc: OrganizationDocument,
  memberCount: number
): ScopedOrganizationView {
  return {
    ...toMemberScopedOrganization(orgDoc),
    memberRole: 'organizationAdmin',
    ownerEmail: orgDoc.ownerEmail,
    memberCount,
  };
}

/**
 * Resolves visible organizations strictly from the authenticated Firebase user and
 * live Firestore organization + membership records. Never accepts client-supplied
 * organization identifiers or query parameters as authorization.
 */
export async function getVisibleOrganizationsForUser(
  user: AuthenticatedFirebaseUser,
  deps: OrganizationsServiceDeps = defaultDeps
): Promise<RoleScopedOrganizationsResult> {
  try {
    const db = deps.getDb();

    // 1. Platform Super Admin: returns real registered organizations from Firestore
    if (user.platformAdmin === true) {
      const snap = await db
        .collection('organizations')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      const organizations = snap.docs.map((d) => d.data() as OrganizationDocument);
      return {
        scope: 'platform',
        viewerRole: 'platformAdmin',
        organizations,
      };
    }

    // 2. Tenant users (Organization Admin / Organization Member):
    // Derive organization strictly from server-side user profile / claim reference,
    // then independently verify active org + active Firestore membership document.
    const userSnap = await db.collection('users').doc(user.uid).get();
    const userDoc = userSnap.exists ? (userSnap.data() as UserProfileDocument) : null;
    const candidateOrgId = userDoc?.organizationId || user.organizationId || null;

    if (!candidateOrgId) {
      throw new ServiceHttpError(
        403,
        'FORBIDDEN_ORGANIZATION_MEMBERSHIP',
        'Access denied. You do not belong to an active organization.'
      );
    }

    const orgRef = db.collection('organizations').doc(candidateOrgId);
    const orgSnap = await orgRef.get();
    if (!orgSnap.exists) {
      throw new ServiceHttpError(
        403,
        'FORBIDDEN_ORGANIZATION_ACCESS',
        'Access denied. Organization record does not exist.'
      );
    }

    const orgDoc = orgSnap.data() as OrganizationDocument;
    if (orgDoc.status === 'suspended') {
      throw new ServiceHttpError(
        403,
        'ORGANIZATION_SUSPENDED',
        'Organization access is currently suspended.'
      );
    }

    if (orgDoc.status !== 'active') {
      throw new ServiceHttpError(
        403,
        'ORGANIZATION_NOT_ACTIVE',
        'Organization is not active.'
      );
    }

    const memberSnap = await orgRef.collection('members').doc(user.uid).get();
    if (!memberSnap.exists) {
      throw new ServiceHttpError(
        403,
        'FORBIDDEN_ORGANIZATION_MEMBERSHIP',
        'Access denied. You do not belong to this organization.'
      );
    }

    const memberDoc = memberSnap.data() as OrganizationMemberDocument;
    if (memberDoc.status !== 'active') {
      throw new ServiceHttpError(
        403,
        'MEMBERSHIP_INACTIVE',
        'Your organization membership is inactive or suspended.'
      );
    }

    // Derive role strictly from Firestore membership document
    if (memberDoc.role === 'organizationAdmin') {
      const membersSnap = await orgRef
        .collection('members')
        .where('status', '==', 'active')
        .get();
      const memberCount =
        typeof membersSnap.size === 'number' ? membersSnap.size : membersSnap.docs.length;
      return {
        scope: 'organization',
        viewerRole: 'organizationAdmin',
        organizations: [toAdminScopedOrganization(orgDoc, memberCount)],
      };
    }

    if (memberDoc.role === 'organizationMember') {
      return {
        scope: 'organization',
        viewerRole: 'organizationMember',
        organizations: [toMemberScopedOrganization(orgDoc)],
      };
    }

    throw new ServiceHttpError(
      403,
      'FORBIDDEN_ORGANIZATION_ROLE',
      'Access denied. Invalid organization membership role.'
    );
  } catch (error) {
    if (error instanceof ServiceHttpError) {
      throw error;
    }
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}

/**
 * Fetches a single organization after `requireOrganizationMember` has verified
 * token, route param, active org status, and live membership.
 */
export async function getAuthorizedOrganizationById(
  accessContext: OrganizationAccessContext,
  deps: OrganizationsServiceDeps = defaultDeps
): Promise<{
  scope: 'platform' | 'organization';
  viewerRole: VeilOpsRole;
  organization: OrganizationDocument | ScopedOrganizationView;
}> {
  try {
    const db = deps.getDb();
    const orgRef = db.collection('organizations').doc(accessContext.organizationId);
    const orgSnap = await orgRef.get();

    if (!orgSnap.exists) {
      throw new ServiceHttpError(
        403,
        'FORBIDDEN_ORGANIZATION_ACCESS',
        'Access denied for the requested organization.'
      );
    }

    const orgDoc = orgSnap.data() as OrganizationDocument;

    if (accessContext.role === 'platformAdmin') {
      return {
        scope: 'platform',
        viewerRole: 'platformAdmin',
        organization: orgDoc,
      };
    }

    if (accessContext.role === 'organizationAdmin') {
      const membersSnap = await orgRef
        .collection('members')
        .where('status', '==', 'active')
        .get();
      const memberCount =
        typeof membersSnap.size === 'number' ? membersSnap.size : membersSnap.docs.length;
      return {
        scope: 'organization',
        viewerRole: 'organizationAdmin',
        organization: toAdminScopedOrganization(orgDoc, memberCount),
      };
    }

    return {
      scope: 'organization',
      viewerRole: 'organizationMember',
      organization: toMemberScopedOrganization(orgDoc),
    };
  } catch (error) {
    if (error instanceof ServiceHttpError) {
      throw error;
    }
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}
