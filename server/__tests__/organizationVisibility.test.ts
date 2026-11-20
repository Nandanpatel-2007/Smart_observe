import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterAuthorizedOrganizations,
  resolveOrganizationViewPolicy,
} from '../../src/pages/Organizations/organizationVisibility.ts';
import type { TenantOrganizationItem } from '../../src/types/auth.ts';

describe('Role-Based Organization Visibility Policy', () => {
  const TEST_COMPANY: TenantOrganizationItem = {
    id: 'org_veilops_test_01',
    legalName: 'VEILOPS Test Company',
    companyEmail: 'ops@veilopstest.com',
    website: 'https://veilopstest.com',
    industry: 'Cybersecurity',
    companySize: '51-250',
    country: 'India',
    status: 'active',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    ownerEmail: 'admin@veilopstest.com',
    memberCount: 4,
    ownerUid: 'uid-test-admin',
    registrationId: 'reg_1234567890abcdef1234',
    claimsSyncStatus: 'synced',
  };

  const OTHER_REAL_COMPANY: TenantOrganizationItem = {
    id: 'org_other_company_02',
    legalName: 'Other Tenant Inc',
    companyEmail: 'security@other.com',
    website: null,
    industry: 'Finance',
    companySize: '251-1000',
    country: 'United States',
    status: 'active',
    createdAt: '2026-11-11T00:00:00.000Z',
    updatedAt: '2026-11-11T00:00:00.000Z',
    ownerEmail: 'owner@other.com',
    memberCount: 12,
  };

  const LEAKED_DEMO_COMPANY: TenantOrganizationItem = {
    id: 'org-acme',
    legalName: 'Acme Financial Services',
    companyEmail: 'demo@acme.example',
    website: null,
    industry: 'Financial Services',
    companySize: '500+',
    country: 'United States',
    status: 'active',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };

  it('preserves Demo Mode switching strictly when demoMode=true', () => {
    const policy = resolveOrganizationViewPolicy({
      demoMode: true,
      role: null,
      userOrganizationId: null,
    });
    assert.equal(policy.mode, 'demo');
    assert.equal(policy.canSwitchOrganizations, true);
    assert.equal(policy.showDemoOrganizations, true);
    assert.equal(policy.canManagePlatformOrganizations, false);
  });

  it('grants VEILOPS Super Admin real platform organization list and management without demo orgs', () => {
    const policy = resolveOrganizationViewPolicy({
      demoMode: false,
      role: 'platformAdmin',
      userOrganizationId: null,
    });
    assert.equal(policy.mode, 'platformAdmin');
    assert.equal(policy.canSwitchOrganizations, false);
    assert.equal(policy.canManagePlatformOrganizations, true);
    assert.equal(policy.showDemoOrganizations, false);
    assert.equal(policy.showPlatformWideInfo, true);

    const visible = filterAuthorizedOrganizations(
      [TEST_COMPANY, OTHER_REAL_COMPANY],
      policy,
      null
    );
    assert.equal(visible.length, 2);
    assert.equal(visible[0].legalName, 'VEILOPS Test Company');
    assert.equal(visible[1].legalName, 'Other Tenant Inc');
  });

  it('scopes Organization Admin strictly to their own organization (VEILOPS Test Company) and strips other orgs and demo orgs', () => {
    const policy = resolveOrganizationViewPolicy({
      demoMode: false,
      role: 'organizationAdmin',
      userOrganizationId: TEST_COMPANY.id,
    });
    assert.equal(policy.mode, 'organizationAdmin');
    assert.equal(policy.canSwitchOrganizations, false);
    assert.equal(policy.canManagePlatformOrganizations, false);
    assert.equal(policy.showDemoOrganizations, false);
    assert.equal(policy.showPlatformWideInfo, false);

    // Even if tampered payload contains other orgs or demo orgs, only VEILOPS Test Company survives
    const visible = filterAuthorizedOrganizations(
      [LEAKED_DEMO_COMPANY, TEST_COMPANY, OTHER_REAL_COMPANY],
      policy,
      TEST_COMPANY.id
    );
    assert.equal(visible.length, 1);
    assert.equal(visible[0].id, TEST_COMPANY.id);
    assert.equal(visible[0].legalName, 'VEILOPS Test Company');
    assert.equal(visible[0].ownerEmail, 'admin@veilopstest.com');
    assert.equal(visible[0].memberCount, 4);
    assert.equal(visible[0].ownerUid, undefined);
    assert.equal(visible[0].registrationId, undefined);
    assert.equal(visible[0].claimsSyncStatus, undefined);
  });

  it('scopes Organization Member strictly to their assigned organization without admin/platform fields', () => {
    const policy = resolveOrganizationViewPolicy({
      demoMode: false,
      role: 'organizationMember',
      userOrganizationId: TEST_COMPANY.id,
    });
    assert.equal(policy.mode, 'organizationMember');
    assert.equal(policy.canSwitchOrganizations, false);
    assert.equal(policy.canManagePlatformOrganizations, false);
    assert.equal(policy.showDemoOrganizations, false);
    assert.equal(policy.showPlatformWideInfo, false);

    const visible = filterAuthorizedOrganizations(
      [LEAKED_DEMO_COMPANY, TEST_COMPANY, OTHER_REAL_COMPANY],
      policy,
      TEST_COMPANY.id
    );
    assert.equal(visible.length, 1);
    assert.equal(visible[0].id, TEST_COMPANY.id);
    assert.equal(visible[0].legalName, 'VEILOPS Test Company');
    assert.equal(visible[0].memberRole, 'organizationMember');
    assert.equal(visible[0].ownerEmail, undefined);
    assert.equal(visible[0].memberCount, undefined);
    assert.equal(visible[0].ownerUid, undefined);
  });

  it('denies access when non-Super-Admin lacks a verified organizationId', () => {
    const policy = resolveOrganizationViewPolicy({
      demoMode: false,
      role: 'organizationAdmin',
      userOrganizationId: null,
    });
    assert.equal(policy.mode, 'denied');
    const visible = filterAuthorizedOrganizations([TEST_COMPANY], policy, null);
    assert.equal(visible.length, 0);
  });
});
