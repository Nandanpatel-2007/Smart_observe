import crypto from 'node:crypto';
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

export async function listOrganizationRegistrations(): Promise<
  OrganizationRegistrationDocument[]
> {
  try {
    const db = getAdminDb();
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

export async function listOrganizations(): Promise<OrganizationDocument[]> {
  try {
    const db = getAdminDb();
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
  adminUser: AuthenticatedFirebaseUser
): Promise<{ organization: OrganizationDocument; registration: OrganizationRegistrationDocument }> {
  try {
    const db = getAdminDb();
    const regRef = db.collection('organizationRegistrations').doc(registrationId);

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

    // Assign organizationAdmin claim while preserving any existing platformAdmin flag
    const adminAuth = getAdminAuth();
    const targetUser = await adminAuth.getUser(result.applicantUid);
    const existingClaims = targetUser.customClaims || {};
    await adminAuth.setCustomUserClaims(result.applicantUid, {
      ...existingClaims,
      organizationId: result.organization.id,
      organizationRole: 'organizationAdmin',
    });

    return {
      organization: result.organization,
      registration: result.registration,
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

export async function rejectOrganizationRegistration(
  registrationId: string,
  reason: string,
  adminUser: AuthenticatedFirebaseUser
): Promise<OrganizationRegistrationDocument> {
  try {
    const db = getAdminDb();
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
  reason?: string
): Promise<OrganizationDocument> {
  try {
    const db = getAdminDb();
    const orgRef = db.collection('organizations').doc(organizationId);

    return await db.runTransaction(async (tx) => {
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
