export type VeilOpsRole = 'platformAdmin' | 'organizationAdmin' | 'organizationMember';

export type OrganizationStatus = 'pending' | 'active' | 'rejected' | 'suspended';

export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type ClaimsSyncStatus = 'pending' | 'synced' | 'failed';

export type AuthorizationStatus =
  | 'active'
  | 'pending'
  | 'rejected'
  | 'suspended'
  | 'unregistered';

export interface OrganizationAccessContext {
  organizationId: string;
  role: VeilOpsRole;
  bypassViaPlatformAdmin: boolean;
  organizationStatus: OrganizationStatus;
}

export interface OrganizationDocument {
  id: string;
  legalName: string;
  companyEmail: string;
  website: string | null;
  industry: string;
  companySize: string;
  country: string;
  status: OrganizationStatus;
  ownerUid: string;
  ownerEmail: string;
  registrationId: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  suspendedAt?: string;
  suspendedBy?: string;
  suspensionReason?: string | null;
  claimsSyncStatus?: ClaimsSyncStatus;
  claimsSyncError?: string | null;
  claimsSyncedAt?: string | null;
}

export interface OrganizationMemberDocument {
  uid: string;
  email: string;
  fullName: string;
  role: Exclude<VeilOpsRole, 'platformAdmin'>;
  status: 'active' | 'suspended' | 'removed';
  joinedAt: string;
  updatedAt: string;
}

export interface UserProfileDocument {
  uid: string;
  email: string;
  fullName: string;
  organizationId: string | null;
  organizationName: string | null;
  role: VeilOpsRole | null;
  registrationId: string | null;
  registrationStatus: RegistrationStatus | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAdminDocument {
  uid: string;
  email: string;
  active: boolean;
  createdAt: string;
}

export interface OrganizationRegistrationDocument {
  id: string;
  companyLegalName: string;
  companyEmail: string;
  website: string | null;
  industry: string;
  companySize: string;
  country: string;
  adminFullName: string;
  adminEmail: string;
  applicantUid: string;
  status: RegistrationStatus;
  termsAccepted: boolean;
  termsAcceptedAt: string;
  organizationId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  claimsSyncStatus?: ClaimsSyncStatus;
  claimsSyncError?: string | null;
  claimsSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthenticatedUserContext {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  platformAdmin: boolean;
  role: VeilOpsRole | null;
  authorizationStatus: AuthorizationStatus;
  organizationId: string | null;
  organizationName: string | null;
  organizationStatus: OrganizationStatus | null;
  registrationId: string | null;
  registrationStatus: RegistrationStatus | null;
  rejectionReason: string | null;
  firestoreProfileSynced: boolean;
  firestoreNote?: string;
}

