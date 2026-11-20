import crypto from 'node:crypto';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../../config/firebase.ts';
import type { AuthenticatedFirebaseUser } from '../../middleware/auth.ts';
import type {
  OrganizationDocument,
  OrganizationMemberDocument,
  OrganizationRegistrationDocument,
} from '../../types/auth.ts';
import {
  ServiceHttpError,
  isFirestoreUnavailableError,
  toFirestoreUnavailableError,
} from '../../utils/firestoreErrors.ts';

export interface AdminOrgServiceDeps {
  getDb: () => Firestore;
  getAuth: () => Auth;
}

const defaultDeps: AdminOrgServiceDeps = {
  getDb: getAdminDb,
  getAuth: getAdminAuth,
};

export interface ApprovalResult {
  organization: OrganizationDocument;
  registration: OrganizationRegistrationDocument;
  claimsSynced: boolean;
  claimsSyncError: string | null;
}

export interface ClaimSyncSummary {
  organizationId: string;
  claimsSynced: boolean;
  syncedMemberCount: number;
  revokedMemberCount: number;
  failedMembers: Array<{ uid: string; error: string }>;
}

export interface LifecycleUpdateResult {
  organization: OrganizationDocument;
  claimsSynced: boolean;
  affectedMemberCount: number;
  failedMembers: Array<{ uid: string; error: string }>;
}

async function assignOrganizationClaimsSafely(
  adminAuth: Auth,
  uid: string,
  organizationId: string,
  organizationRole: 'organizationAdmin' | 'organizationMember'
): Promise<{ synced: boolean; error: string | null }> {
  try {
    const targetUser = await adminAuth.getUser(uid);
    const existingClaims = targetUser.customClaims || {};
    await adminAuth.setCustomUserClaims(uid, {
      ...existingClaims,
      organizationId,
      organizationRole,
    });
    return { synced: true, error: null };
  } catch (error) {
    return {
      synced: false,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to synchronize Firebase custom claims.',
    };
  }
}

async function clearOrganizationClaimsAndRevokeTokens(
  adminAuth: Auth,
  uid: string
): Promise<{ synced: boolean; error: string | null }> {
  try {
    const targetUser = await adminAuth.getUser(uid);
    const existingClaims = { ...(targetUser.customClaims || {}) };

    // Remove obsolete organization-scoped claims while preserving platformAdmin and unrelated claims
    delete existingClaims.organizationId;
    delete existingClaims.organizationRole;

    await adminAuth.setCustomUserClaims(uid, existingClaims);
    await adminAuth.revokeRefreshTokens(uid);
    return { synced: true, error: null };
  } catch (error) {
    return {
      synced: false,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to clear organization claims or revoke refresh tokens.',
    };
  }
}

export async function listOrganizationRegistrations(
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<OrganizationRegistrationDocument[]> {
  try {
    const db = deps.getDb();
    const snap = await db
      .collection('organizationRegistrations')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as OrganizationRegistrationDocument);
  } catch (error) {
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}

export async function listOrganizations(
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<OrganizationDocument[]> {
  try {
    const db = deps.getDb();
    const snap = await db
      .collection('organizations')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as OrganizationDocument);
  } catch (error) {
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}

export async function approveOrganizationRegistration(
  registrationId: string,
  adminUser: AuthenticatedFirebaseUser,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<ApprovalResult> {
  try {
    const db = deps.getDb();
    const adminAuth = deps.getAuth();
    const regRef = db.collection('organizationRegistrations').doc(registrationId);

    // Atomic transaction: if organization, initial admin membership, user profile,
    // or registration update fails, nothing is activated.
    const result = await db.runTransaction(async (tx) => {
      const regSnap = await tx.get(regRef);
      if (!regSnap.exists) {
        throw new ServiceHttpError(404, 'REGISTRATION_NOT_FOUND', 'Registration request not found.');
      }

      const reg = regSnap.data() as OrganizationRegistrationDocument;
      if (reg.status !== 'pending') {
        throw new ServiceHttpError(
          409,
          'REGISTRATION_NOT_PENDING',
          `Registration is already "${reg.status}" and cannot be approved again.`
        );
      }

      const orgId = `org_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const orgRef = db.collection('organizations').doc(orgId);
      const memberRef = orgRef.collection('members').doc(reg.applicantUid);
      const userRef = db.collection('users').doc(reg.applicantUid);
      const now = new Date().toISOString();

      const organizationDoc: OrganizationDocument = {
        id: orgId,
        legalName: reg.companyLegalName,
        companyEmail: reg.companyEmail,
        website: reg.website,
        industry: reg.industry,
        companySize: reg.companySize,
        country: reg.country,
        status: 'active',
        ownerUid: reg.applicantUid,
        ownerEmail: reg.adminEmail,
        registrationId: reg.id,
        createdAt: now,
        updatedAt: now,
        approvedAt: now,
        approvedBy: adminUser.uid,
        claimsSyncStatus: 'pending',
        claimsSyncError: null,
        claimsSyncedAt: null,
      };

      const memberDoc: OrganizationMemberDocument = {
        uid: reg.applicantUid,
        email: reg.adminEmail,
        fullName: reg.adminFullName,
        role: 'organizationAdmin',
        status: 'active',
        joinedAt: now,
        updatedAt: now,
      };

      const updatedRegistration: OrganizationRegistrationDocument = {
        ...reg,
        status: 'approved',
        organizationId: orgId,
        reviewedBy: adminUser.uid,
        reviewedAt: now,
        rejectionReason: null,
        claimsSyncStatus: 'pending',
        claimsSyncError: null,
        claimsSyncedAt: null,
        updatedAt: now,
      };

      tx.set(orgRef, organizationDoc);
      tx.set(memberRef, memberDoc);
      tx.set(
        userRef,
        {
          organizationId: orgId,
          organizationName: reg.companyLegalName,
          role: 'organizationAdmin',
          registrationStatus: 'approved',
          updatedAt: now,
        },
        { merge: true }
      );
      tx.set(regRef, updatedRegistration);

      return {
        organization: organizationDoc,
        registration: updatedRegistration,
        applicantUid: reg.applicantUid,
      };
    });

    // Synchronize Firebase Auth custom claims explicitly and persist sync status
    const claimResult = await assignOrganizationClaimsSafely(
      adminAuth,
      result.applicantUid,
      result.organization.id,
      'organizationAdmin'
    );

    const syncTimestamp = new Date().toISOString();
    const syncPatch = claimResult.synced
      ? {
          claimsSyncStatus: 'synced' as const,
          claimsSyncError: null,
          claimsSyncedAt: syncTimestamp,
          updatedAt: syncTimestamp,
        }
      : {
          claimsSyncStatus: 'failed' as const,
          claimsSyncError: claimResult.error,
          claimsSyncedAt: null,
          updatedAt: syncTimestamp,
        };

    await Promise.all([
      db.collection('organizations').doc(result.organization.id).set(syncPatch, { merge: true }),
      regRef.set(syncPatch, { merge: true }),
    ]);

    return {
      organization: { ...result.organization, ...syncPatch },
      registration: { ...result.registration, ...syncPatch },
      claimsSynced: claimResult.synced,
      claimsSyncError: claimResult.error,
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

export async function reconcileOrganizationClaims(
  organizationId: string,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<ClaimSyncSummary> {
  try {
    const db = deps.getDb();
    const adminAuth = deps.getAuth();
    const orgRef = db.collection('organizations').doc(organizationId);
    const orgSnap = await orgRef.get();

    if (!orgSnap.exists) {
      throw new ServiceHttpError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
    }

    const org = orgSnap.data() as OrganizationDocument;
    const membersSnap = await orgRef.collection('members').get();

    let syncedMemberCount = 0;
    let revokedMemberCount = 0;
    const failedMembers: Array<{ uid: string; error: string }> = [];

    for (const memberDocSnap of membersSnap.docs) {
      const member = memberDocSnap.data() as OrganizationMemberDocument;
      const uid = member.uid || memberDocSnap.id;

      if (org.status === 'active' && member.status === 'active') {
        const res = await assignOrganizationClaimsSafely(
          adminAuth,
          uid,
          organizationId,
          member.role
        );
        if (res.synced) {
          syncedMemberCount += 1;
        } else {
          failedMembers.push({ uid, error: res.error || 'Unknown claim sync error.' });
        }
      } else {
        const res = await clearOrganizationClaimsAndRevokeTokens(adminAuth, uid);
        if (res.synced) {
          revokedMemberCount += 1;
        } else {
          failedMembers.push({ uid, error: res.error || 'Unknown claim revocation error.' });
        }
      }
    }

    const allSucceeded = failedMembers.length === 0;
    const now = new Date().toISOString();
    const syncPatch = allSucceeded
      ? {
          claimsSyncStatus: 'synced' as const,
          claimsSyncError: null,
          claimsSyncedAt: now,
          updatedAt: now,
        }
      : {
          claimsSyncStatus: 'failed' as const,
          claimsSyncError: failedMembers.map((f) => `${f.uid}: ${f.error}`).join('; '),
          updatedAt: now,
        };

    await orgRef.set(syncPatch, { merge: true });
    if (org.registrationId) {
      await db
        .collection('organizationRegistrations')
        .doc(org.registrationId)
        .set(syncPatch, { merge: true });
    }

    return {
      organizationId,
      claimsSynced: allSucceeded,
      syncedMemberCount,
      revokedMemberCount,
      failedMembers,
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

export async function reconcileRegistrationClaims(
  registrationId: string,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<ClaimSyncSummary> {
  try {
    const db = deps.getDb();
    const regSnap = await db.collection('organizationRegistrations').doc(registrationId).get();
    if (!regSnap.exists) {
      throw new ServiceHttpError(404, 'REGISTRATION_NOT_FOUND', 'Registration request not found.');
    }

    const reg = regSnap.data() as OrganizationRegistrationDocument;
    if (reg.status !== 'approved' || !reg.organizationId) {
      throw new ServiceHttpError(
        409,
        'REGISTRATION_NOT_APPROVED',
        'Custom claims can only be synchronized for approved registrations with an organization.'
      );
    }

    return reconcileOrganizationClaims(reg.organizationId, deps);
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

export async function rejectOrganizationRegistration(
  registrationId: string,
  reason: string,
  adminUser: AuthenticatedFirebaseUser,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<OrganizationRegistrationDocument> {
  try {
    const db = deps.getDb();
    const regRef = db.collection('organizationRegistrations').doc(registrationId);

    return await db.runTransaction(async (tx) => {
      const regSnap = await tx.get(regRef);
      if (!regSnap.exists) {
        throw new ServiceHttpError(404, 'REGISTRATION_NOT_FOUND', 'Registration request not found.');
      }

      const reg = regSnap.data() as OrganizationRegistrationDocument;
      if (reg.status !== 'pending') {
        throw new ServiceHttpError(
          409,
          'REGISTRATION_NOT_PENDING',
          `Only pending registrations can be rejected (current status: "${reg.status}").`
        );
      }

      const now = new Date().toISOString();
      const updated: OrganizationRegistrationDocument = {
        ...reg,
        status: 'rejected',
        reviewedBy: adminUser.uid,
        reviewedAt: now,
        rejectionReason: reason,
        updatedAt: now,
      };

      tx.set(regRef, updated);
      tx.set(
        db.collection('users').doc(reg.applicantUid),
        {
          registrationStatus: 'rejected',
          updatedAt: now,
        },
        { merge: true }
      );

      return updated;
    });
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

export async function updateOrganizationLifecycleStatus(
  organizationId: string,
  nextStatus: 'suspended' | 'active',
  adminUser: AuthenticatedFirebaseUser,
  reason?: string,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<LifecycleUpdateResult> {
  try {
    const db = deps.getDb();
    const adminAuth = deps.getAuth();
    const orgRef = db.collection('organizations').doc(organizationId);

    const updatedOrg = await db.runTransaction(async (tx) => {
      const orgSnap = await tx.get(orgRef);
      if (!orgSnap.exists) {
        throw new ServiceHttpError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
      }

      const org = orgSnap.data() as OrganizationDocument;
      const now = new Date().toISOString();

      const updated: OrganizationDocument = {
        ...org,
        status: nextStatus,
        updatedAt: now,
        ...(nextStatus === 'suspended'
          ? {
              suspendedAt: now,
              suspendedBy: adminUser.uid,
              suspensionReason: reason || 'Suspended by VEILOPS Super Admin.',
            }
          : {
              suspensionReason: null,
            }),
      };

      tx.set(orgRef, updated);
      return updated;
    });

    // Propagate suspension/activation to Firebase custom claims and refresh tokens
    const membersSnap = await orgRef.collection('members').get();
    let affectedMemberCount = 0;
    const failedMembers: Array<{ uid: string; error: string }> = [];

    for (const memberSnap of membersSnap.docs) {
      const member = memberSnap.data() as OrganizationMemberDocument;
      const uid = member.uid || memberSnap.id;

      if (nextStatus === 'suspended') {
        const res = await clearOrganizationClaimsAndRevokeTokens(adminAuth, uid);
        if (res.synced) {
          affectedMemberCount += 1;
        } else {
          failedMembers.push({ uid, error: res.error || 'Token revocation failed.' });
        }
      } else if (member.status === 'active') {
        const res = await assignOrganizationClaimsSafely(
          adminAuth,
          uid,
          organizationId,
          member.role
        );
        if (res.synced) {
          affectedMemberCount += 1;
        } else {
          failedMembers.push({ uid, error: res.error || 'Claim sync failed.' });
        }
      }
    }

    return {
      organization: updatedOrg,
      claimsSynced: failedMembers.length === 0,
      affectedMemberCount,
      failedMembers,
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

export async function removeOrganizationMember(
  organizationId: string,
  targetUid: string,
  deps: AdminOrgServiceDeps = defaultDeps
): Promise<{ removed: boolean; claimsRevoked: boolean; claimSyncError: string | null }> {
  try {
    const db = deps.getDb();
    const adminAuth = deps.getAuth();
    const orgRef = db.collection('organizations').doc(organizationId);
    const memberRef = orgRef.collection('members').doc(targetUid);
    const userRef = db.collection('users').doc(targetUid);

    await db.runTransaction(async (tx) => {
      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists) {
        throw new ServiceHttpError(404, 'MEMBER_NOT_FOUND', 'Organization member not found.');
      }

      const now = new Date().toISOString();
      tx.delete(memberRef);
      tx.set(
        userRef,
        {
          organizationId: null,
          organizationName: null,
          role: null,
          updatedAt: now,
        },
        { merge: true }
      );
    });

    const revokeResult = await clearOrganizationClaimsAndRevokeTokens(adminAuth, targetUid);
    return {
      removed: true,
      claimsRevoked: revokeResult.synced,
      claimSyncError: revokeResult.error,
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
