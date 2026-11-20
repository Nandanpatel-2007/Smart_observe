import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '../../config/firebase.ts';
import type { AuthenticatedFirebaseUser } from '../../middleware/auth.ts';
import type {
  AuthenticatedUserContext,
  OrganizationDocument,
  OrganizationMemberDocument,
  OrganizationRegistrationDocument,
  UserProfileDocument,
} from '../../types/auth.ts';
import {
  ServiceHttpError,
  isFirestoreUnavailableError,
  toFirestoreUnavailableError,
} from '../../utils/firestoreErrors.ts';
import type { RegisterOrganizationInput } from './auth.validation.ts';

export interface AuthServiceDeps {
  getDb: () => Firestore;
}

const defaultDeps: AuthServiceDeps = {
  getDb: getAdminDb,
};

export interface RegistrationStatusResult {
  hasRegistration: boolean;
  registrationId: string | null;
  companyLegalName: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'none';
  organizationId: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

async function findRegistrationByUid(
  db: Firestore,
  uid: string
): Promise<OrganizationRegistrationDocument | null> {
  const userSnap = await db.collection('users').doc(uid).get();
  if (userSnap.exists) {
    const userData = userSnap.data() as Partial<UserProfileDocument>;
    if (userData.registrationId) {
      const regSnap = await db
        .collection('organizationRegistrations')
        .doc(userData.registrationId)
        .get();
      if (regSnap.exists) {
        return regSnap.data() as OrganizationRegistrationDocument;
      }
    }
  }

  const querySnap = await db
    .collection('organizationRegistrations')
    .where('applicantUid', '==', uid)
    .limit(1)
    .get();

  if (!querySnap.empty) {
    return querySnap.docs[0].data() as OrganizationRegistrationDocument;
  }

  return null;
}

export async function getAuthenticatedUserContext(
  user: AuthenticatedFirebaseUser,
  deps: AuthServiceDeps = defaultDeps
): Promise<AuthenticatedUserContext> {
  // Super Admin verified directly via cryptographic Firebase ID token custom claim;
  // platform Super Admins do not require an organization membership.
  if (user.platformAdmin) {
    let firestoreSynced = false;
    try {
      const db = deps.getDb();
      await db.collection('platformAdmins').doc(user.uid).get();
      firestoreSynced = true;
    } catch (error) {
      if (!isFirestoreUnavailableError(error)) {
        throw error;
      }
    }

    return {
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      displayName: user.name || user.email || 'VEILOPS Super Admin',
      platformAdmin: true,
      role: 'platformAdmin',
      authorizationStatus: 'active',
      organizationId: null,
      organizationName: 'VEILOPS Platform',
      organizationStatus: 'active',
      registrationId: null,
      registrationStatus: null,
      rejectionReason: null,
      firestoreProfileSynced: firestoreSynced,
      firestoreNote: firestoreSynced
        ? undefined
        : 'Super Admin verified via Firebase ID token claim. Backend Firestore credentials are pending for organization database operations.',
    };
  }

  try {
    const db = deps.getDb();
    const userSnap = await db.collection('users').doc(user.uid).get();
    const userDoc = userSnap.exists ? (userSnap.data() as UserProfileDocument) : null;
    const registration = await findRegistrationByUid(db, user.uid);

    const orgId =
      userDoc?.organizationId || user.organizationId || registration?.organizationId || null;

    if (orgId) {
      const orgSnap = await db.collection('organizations').doc(orgId).get();
      if (orgSnap.exists) {
        const orgDoc = orgSnap.data() as OrganizationDocument;
        const memberSnap = await db
          .collection('organizations')
          .doc(orgId)
          .collection('members')
          .doc(user.uid)
          .get();
        const memberDoc = memberSnap.exists
          ? (memberSnap.data() as OrganizationMemberDocument)
          : null;

        // 1. Suspended organization denies access immediately regardless of token claims
        if (orgDoc.status === 'suspended') {
          return {
            uid: user.uid,
            email: user.email,
            emailVerified: user.emailVerified,
            displayName: userDoc?.fullName || user.name || user.email,
            platformAdmin: false,
            role: null,
            authorizationStatus: 'suspended',
            organizationId: orgDoc.id,
            organizationName: orgDoc.legalName,
            organizationStatus: orgDoc.status,
            registrationId: registration?.id ?? userDoc?.registrationId ?? null,
            registrationStatus: registration?.status ?? userDoc?.registrationStatus ?? 'suspended',
            rejectionReason: orgDoc.suspensionReason ?? null,
            firestoreProfileSynced: true,
          };
        }

        // 2. Non-active organization (pending / rejected) cannot grant active access
        if (orgDoc.status !== 'active') {
          return {
            uid: user.uid,
            email: user.email,
            emailVerified: user.emailVerified,
            displayName: userDoc?.fullName || user.name || user.email,
            platformAdmin: false,
            role: null,
            authorizationStatus: orgDoc.status === 'rejected' ? 'rejected' : 'pending',
            organizationId: orgDoc.id,
            organizationName: orgDoc.legalName,
            organizationStatus: orgDoc.status,
            registrationId: registration?.id ?? userDoc?.registrationId ?? null,
            registrationStatus: registration?.status ?? userDoc?.registrationStatus ?? 'pending',
            rejectionReason: registration?.rejectionReason ?? null,
            firestoreProfileSynced: true,
          };
        }

        // 3. Organization is active: require an existing active Firestore membership document.
        // Never fall back to stale token claims or user profile role if membership is missing/removed.
        if (memberDoc) {
          if (memberDoc.status === 'suspended') {
            return {
              uid: user.uid,
              email: user.email,
              emailVerified: user.emailVerified,
              displayName: userDoc?.fullName || memberDoc.fullName || user.name || user.email,
              platformAdmin: false,
              role: null,
              authorizationStatus: 'suspended',
              organizationId: orgDoc.id,
              organizationName: orgDoc.legalName,
              organizationStatus: orgDoc.status,
              registrationId: registration?.id ?? userDoc?.registrationId ?? null,
              registrationStatus: registration?.status ?? userDoc?.registrationStatus ?? 'approved',
              rejectionReason: 'Your membership in this organization has been suspended.',
              firestoreProfileSynced: true,
            };
          }

          if (
            memberDoc.status === 'active' &&
            (memberDoc.role === 'organizationAdmin' || memberDoc.role === 'organizationMember')
          ) {
            return {
              uid: user.uid,
              email: user.email,
              emailVerified: user.emailVerified,
              displayName: userDoc?.fullName || memberDoc.fullName || user.name || user.email,
              platformAdmin: false,
              role: memberDoc.role,
              authorizationStatus: 'active',
              organizationId: orgDoc.id,
              organizationName: orgDoc.legalName,
              organizationStatus: orgDoc.status,
              registrationId: registration?.id ?? userDoc?.registrationId ?? null,
              registrationStatus: 'approved',
              rejectionReason: null,
              firestoreProfileSynced: true,
            };
          }
        }
      }
    }

    // Preserve pending / rejected / suspended registration view for applicants awaiting review
    if (registration && registration.status !== 'approved') {
      const authStatus =
        registration.status === 'rejected'
          ? 'rejected'
          : registration.status === 'suspended'
          ? 'suspended'
          : 'pending';

      return {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: registration.adminFullName || user.name || user.email,
        platformAdmin: false,
        role: null,
        authorizationStatus: authStatus,
        organizationId: registration.organizationId,
        organizationName: registration.companyLegalName,
        organizationStatus: registration.status === 'rejected' ? 'rejected' : 'pending',
        registrationId: registration.id,
        registrationStatus: registration.status,
        rejectionReason: registration.rejectionReason,
        firestoreProfileSynced: true,
      };
    }

    // Missing membership or removed member: fail closed (no role, no active organization access)
    return {
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      displayName: userDoc?.fullName || user.name || user.email,
      platformAdmin: false,
      role: null,
      authorizationStatus: 'unregistered',
      organizationId: null,
      organizationName: null,
      organizationStatus: null,
      registrationId: registration?.id ?? null,
      registrationStatus: registration?.status ?? null,
      rejectionReason: null,
      firestoreProfileSynced: true,
    };
  } catch (error) {
    if (isFirestoreUnavailableError(error)) {
      return {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: user.name || user.email,
        platformAdmin: false,
        role: null,
        authorizationStatus: 'unregistered',
        organizationId: null,
        organizationName: null,
        organizationStatus: null,
        registrationId: null,
        registrationStatus: null,
        rejectionReason: null,
        firestoreProfileSynced: false,
        firestoreNote:
          'Backend Firestore Admin credentials are not configured in this environment, so organization membership cannot yet be verified.',
      };
    }
    throw error;
  }
}

export async function registerOrganization(
  user: AuthenticatedFirebaseUser,
  input: RegisterOrganizationInput,
  deps: AuthServiceDeps = defaultDeps
): Promise<OrganizationRegistrationDocument> {
  if (!user.email) {
    throw new ServiceHttpError(
      400,
      'EMAIL_REQUIRED',
      'Authenticated Firebase account must have a valid email address.'
    );
  }

  try {
    const db = deps.getDb();
    const registrationRef = db
      .collection('organizationRegistrations')
      .doc(`reg_${crypto.createHash('sha256').update(user.uid).digest('hex').slice(0, 20)}`);
    const userRef = db.collection('users').doc(user.uid);

    const createdRegistration = await db.runTransaction(async (tx) => {
      const existingReg = await tx.get(registrationRef);
      if (existingReg.exists) {
        throw new ServiceHttpError(
          409,
          'REGISTRATION_ALREADY_EXISTS',
          'An organization registration request has already been submitted for this account.'
        );
      }

      const existingUser = await tx.get(userRef);
      if (existingUser.exists) {
        const userData = existingUser.data() as Partial<UserProfileDocument>;
        if (userData.organizationId || userData.registrationId) {
          throw new ServiceHttpError(
            409,
            'USER_ALREADY_ASSOCIATED',
            'This account is already associated with an organization or pending registration.'
          );
        }
      }

      const duplicateByEmail = await tx.get(
        db
          .collection('organizationRegistrations')
          .where('companyEmail', '==', input.companyEmail)
          .limit(1)
      );
      if (!duplicateByEmail.empty) {
        throw new ServiceHttpError(
          409,
          'DUPLICATE_COMPANY_EMAIL',
          'A company registration using this company email already exists.'
        );
      }

      const now = new Date().toISOString();

      const registrationDoc: OrganizationRegistrationDocument = {
        id: registrationRef.id,
        companyLegalName: input.companyLegalName,
        companyEmail: input.companyEmail,
        website: input.website,
        industry: input.industry,
        companySize: input.companySize,
        country: input.country,
        adminFullName: input.adminFullName,
        adminEmail: user.email!,
        applicantUid: user.uid,
        status: 'pending',
        termsAccepted: true,
        termsAcceptedAt: now,
        organizationId: null,
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: null,
        createdAt: now,
        updatedAt: now,
      };

      const userProfileDoc: UserProfileDocument = {
        uid: user.uid,
        email: user.email!,
        fullName: input.adminFullName,
        organizationId: null,
        organizationName: input.companyLegalName,
        role: null,
        registrationId: registrationRef.id,
        registrationStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      tx.set(registrationRef, registrationDoc);
      tx.set(userRef, userProfileDoc, { merge: true });

      return registrationDoc;
    });

    return createdRegistration;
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

export async function getRegistrationStatus(
  user: AuthenticatedFirebaseUser,
  deps: AuthServiceDeps = defaultDeps
): Promise<RegistrationStatusResult> {
  try {
    const db = deps.getDb();
    const registration = await findRegistrationByUid(db, user.uid);
    if (!registration) {
      return {
        hasRegistration: false,
        registrationId: null,
        companyLegalName: null,
        status: 'none',
        organizationId: null,
        rejectionReason: null,
        submittedAt: null,
        reviewedAt: null,
      };
    }

    return {
      hasRegistration: true,
      registrationId: registration.id,
      companyLegalName: registration.companyLegalName,
      status: registration.status,
      organizationId: registration.organizationId,
      rejectionReason: registration.rejectionReason,
      submittedAt: registration.createdAt,
      reviewedAt: registration.reviewedAt,
    };
  } catch (error) {
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}
