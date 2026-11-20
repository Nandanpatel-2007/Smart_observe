export type VeilOpsRole = 'platformAdmin' | 'organizationAdmin' | 'organizationMember';

export type OrganizationStatus = 'pending' | 'active' | 'rejected' | 'suspended';

export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type AuthorizationStatus =
  | 'loading'
  | 'unauthenticated'
  | 'active'
  | 'pending'
  | 'rejected'
  | 'suspended'
  | 'unregistered';

export interface AuthUserProfile {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  platformAdmin: boolean;
  role: VeilOpsRole | null;
  authorizationStatus: Exclude<AuthorizationStatus, 'loading' | 'unauthenticated'>;
  organizationId: string | null;
  organizationName: string | null;
  organizationStatus: OrganizationStatus | null;
  registrationId: string | null;
  registrationStatus: RegistrationStatus | null;
  rejectionReason: string | null;
  firestoreProfileSynced: boolean;
  firestoreNote?: string;
}

export interface OrganizationRegistrationFormPayload {
  companyLegalName: string;
  companyEmail: string;
  website?: string;
  industry: string;
  companySize: string;
  country: string;
  adminFullName: string;
  adminEmail: string;
  password: string;
  termsAccepted: boolean;
}

export interface RegisterOrganizationApiPayload {
  companyLegalName: string;
  companyEmail: string;
  website?: string;
  industry: string;
  companySize: string;
  country: string;
  adminFullName: string;
  termsAccepted: boolean;
}

export interface RegistrationStatusResponse {
  hasRegistration: boolean;
  registrationId: string | null;
  companyLegalName: string | null;
  status: RegistrationStatus | 'none';
  organizationId: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface AdminRegistrationItem {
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
  organizationId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrganizationItem {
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
  suspendedAt?: string;
  suspensionReason?: string | null;
}

export interface TenantOrganizationItem {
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
  memberRole?: 'organizationAdmin' | 'organizationMember';
  ownerEmail?: string;
  memberCount?: number;
  ownerUid?: string;
  registrationId?: string;
  claimsSyncStatus?: 'pending' | 'synced' | 'failed';
  claimsSyncError?: string | null;
  suspendedAt?: string;
  suspensionReason?: string | null;
}

export interface OrganizationsVisibilityResponse {
  scope: 'platform' | 'organization';
  viewerRole: VeilOpsRole;
  organizations: TenantOrganizationItem[];
}

