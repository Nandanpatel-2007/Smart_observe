import type { TenantOrganizationItem, VeilOpsRole } from '../../types/auth.ts';

export type OrganizationVisibilityMode =
  | 'demo'
  | 'platformAdmin'
  | 'organizationAdmin'
  | 'organizationMember'
  | 'denied';

export interface OrganizationViewPolicy {
  mode: OrganizationVisibilityMode;
  canSwitchOrganizations: boolean;
  canManagePlatformOrganizations: boolean;
  showDemoOrganizations: boolean;
  showPlatformWideInfo: boolean;
}

export function resolveOrganizationViewPolicy(params: {
  demoMode: boolean;
  role: VeilOpsRole | null;
  userOrganizationId: string | null;
}): OrganizationViewPolicy {
  if (params.demoMode) {
    return {
      mode: 'demo',
      canSwitchOrganizations: true,
      canManagePlatformOrganizations: false,
      showDemoOrganizations: true,
      showPlatformWideInfo: true,
    };
  }

  if (params.role === 'platformAdmin') {
    return {
      mode: 'platformAdmin',
      canSwitchOrganizations: false,
      canManagePlatformOrganizations: true,
      showDemoOrganizations: false,
      showPlatformWideInfo: true,
    };
  }

  if (params.role === 'organizationAdmin' && params.userOrganizationId) {
    return {
      mode: 'organizationAdmin',
      canSwitchOrganizations: false,
      canManagePlatformOrganizations: false,
      showDemoOrganizations: false,
      showPlatformWideInfo: false,
    };
  }

  if (params.role === 'organizationMember' && params.userOrganizationId) {
    return {
      mode: 'organizationMember',
      canSwitchOrganizations: false,
      canManagePlatformOrganizations: false,
      showDemoOrganizations: false,
      showPlatformWideInfo: false,
    };
  }

  return {
    mode: 'denied',
    canSwitchOrganizations: false,
    canManagePlatformOrganizations: false,
    showDemoOrganizations: false,
    showPlatformWideInfo: false,
  };
}

/**
 * Defense-in-depth client filter ensuring non-Super-Admin views can never display
 * another tenant's organization or platform-wide metadata even if state is tampered with.
 */
export function filterAuthorizedOrganizations(
  organizations: TenantOrganizationItem[],
  policy: OrganizationViewPolicy,
  verifiedOrgId: string | null
): TenantOrganizationItem[] {
  if (policy.mode === 'platformAdmin') {
    return organizations;
  }

  if (
    (policy.mode === 'organizationAdmin' || policy.mode === 'organizationMember') &&
    verifiedOrgId
  ) {
    return organizations
      .filter((org) => org.id === verifiedOrgId)
      .map((org) => {
        const base: TenantOrganizationItem = {
          id: org.id,
          legalName: org.legalName,
          companyEmail: org.companyEmail,
          website: org.website ?? null,
          industry: org.industry,
          companySize: org.companySize,
          country: org.country,
          status: org.status,
          createdAt: org.createdAt,
          updatedAt: org.updatedAt,
          approvedAt: org.approvedAt,
          memberRole:
            policy.mode === 'organizationAdmin' ? 'organizationAdmin' : 'organizationMember',
        };

        if (policy.mode === 'organizationAdmin') {
          if (org.ownerEmail) base.ownerEmail = org.ownerEmail;
          if (typeof org.memberCount === 'number') base.memberCount = org.memberCount;
        }

        return base;
      });
  }

  return [];
}
