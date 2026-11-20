import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  Check,
  Globe,
  Mail,
  PauseCircle,
  PlayCircle,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ORGANIZATIONS } from '@/src/data/mock/veilopsData';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { PageHeader } from '@/src/components/shared/PageHeader';
import {
  activateOrganization,
  ApiClientError,
  fetchVisibleOrganizations,
  suspendOrganization,
  syncOrganizationClaims,
} from '@/src/services/api/authApi';
import type { TenantOrganizationItem } from '@/src/types/auth';
import {
  filterAuthorizedOrganizations,
  resolveOrganizationViewPolicy,
} from './organizationVisibility';

function formatOrgDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function OrganizationStatusPill({ status }: { status: string }) {
  const isActive = status === 'active';
  const isSuspended = status === 'suspended';
  const badgeClasses = isActive
    ? 'bg-[#16A34A]/12 text-[#16A34A] dark:text-[#25C78A] border-[#16A34A]/30 dark:border-[#25C78A]/30'
    : isSuspended
    ? 'bg-[#D97706]/12 text-[#D97706] dark:text-[#F4B740] border-[#D97706]/30 dark:border-[#F4B740]/30'
    : 'bg-[#69758A]/12 text-[#69758A] dark:text-[#A5B1C5] border-[#69758A]/30';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold capitalize rounded border ${badgeClasses}`}
    >
      {status}
    </span>
  );
}

export function OrganizationsPage() {
  const { demoMode, role, profile } = useAuth();
  const { selectedOrgId, setSelectedOrgId, pushToast } = useVeilOps();

  const policy = useMemo(
    () =>
      resolveOrganizationViewPolicy({
        demoMode,
        role,
        userOrganizationId: profile?.organizationId ?? null,
      }),
    [demoMode, role, profile?.organizationId]
  );

  const [organizations, setOrganizations] = useState<TenantOrganizationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(!demoMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAuthorizedOrganizations = useCallback(async () => {
    if (policy.showDemoOrganizations || policy.mode === 'denied') {
      setOrganizations([]);
      setLoading(false);
      setLoadError(null);
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetchVisibleOrganizations();
      const scoped = filterAuthorizedOrganizations(
        response.organizations,
        policy,
        profile?.organizationId ?? null
      );
      setOrganizations(scoped);
    } catch (error) {
      setOrganizations([]);
      setLoadError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to load authorized organization details from the server.'
      );
    } finally {
      setLoading(false);
    }
  }, [policy, profile?.organizationId]);

  useEffect(() => {
    loadAuthorizedOrganizations();
  }, [loadAuthorizedOrganizations]);

  const handleSuperAdminLifecycle = async (orgId: string, action: 'suspend' | 'activate') => {
    if (!policy.canManagePlatformOrganizations) return;
    setBusyId(orgId);
    try {
      const res =
        action === 'suspend'
          ? await suspendOrganization(orgId)
          : await activateOrganization(orgId);
      pushToast({ title: res.message, type: 'success' });
      await loadAuthorizedOrganizations();
    } catch (error) {
      pushToast({
        title: 'Organization update failed',
        description: error instanceof Error ? error.message : 'Unable to update organization.',
        type: 'warning',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncClaims = async (orgId: string) => {
    if (!policy.canManagePlatformOrganizations) return;
    setBusyId(orgId);
    try {
      const res = await syncOrganizationClaims(orgId);
      pushToast({
        title: res.message,
        type: res.claimsSynced ? 'success' : 'warning',
      });
      await loadAuthorizedOrganizations();
    } catch (error) {
      pushToast({
        title: 'Claim sync failed',
        description: error instanceof Error ? error.message : 'Unable to reconcile claims.',
        type: 'warning',
      });
    } finally {
      setBusyId(null);
    }
  };

  // Preserved Demo Mode Experience (explicitly isolated from authenticated sessions)
  if (policy.showDemoOrganizations) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Organizations"
          description="Companies registered on the VEILOPS platform. Select an organization to filter all dashboards to that company."
          meta={`${ORGANIZATIONS.length} DEMO ORGANIZATIONS`}
          actions={
            selectedOrgId !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedOrgId('all');
                  pushToast({ title: 'Showing all organizations', type: 'info' });
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#E5EAF1] dark:border-[#1F2E47]"
              >
                Show All Organizations
              </button>
            ) : null
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {ORGANIZATIONS.map((org) => {
            const isActive = selectedOrgId === org.id;
            return (
              <div
                key={org.id}
                className={`bg-white dark:bg-[#121D30] border rounded-lg p-5 flex flex-col justify-between gap-4 ${
                  isActive
                    ? 'border-[#0EA5C6] dark:border-[#35C6D8]'
                    : 'border-[#E5EAF1] dark:border-[#1F2E47]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                      <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {org.name}
                      </h2>
                    </div>
                  </div>
                  <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                    {org.industry} · {org.location}
                  </p>

                  <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                      <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1">
                        <Server className="w-3 h-3" /> Servers
                      </span>
                      <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                        {org.serverCount}
                      </p>
                    </div>
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                      <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1">
                        <Radio className="w-3 h-3" /> Collectors
                      </span>
                      <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                        {org.collectorCount}
                      </p>
                    </div>
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                      <span className="text-[#69758A] dark:text-[#A5B1C5]">Infra Health</span>
                      <p className="text-base font-mono font-semibold text-[#16A34A] dark:text-[#25C78A] mt-0.5 tabular-nums">
                        {org.infrastructureHealth}%
                      </p>
                    </div>
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                      <span className="text-[#69758A] dark:text-[#A5B1C5]">Active Incidents</span>
                      <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                        {org.activeIncidents}
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrgId(isActive ? 'all' : org.id);
                    pushToast({
                      title: isActive
                        ? 'Switched to All Organizations'
                        : `Viewing ${org.name}`,
                      type: 'success',
                    });
                  }}
                  className={`w-full py-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-[#16A34A]/15 text-[#16A34A] dark:text-[#25C78A]'
                      : 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020]'
                  }`}
                >
                  {isActive && <Check className="w-3.5 h-3.5" />}
                  {isActive ? 'Currently Selected (Click to Reset)' : 'View Organization'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Authenticated VEILOPS Super Admin View (Real registered organizations + management)
  if (policy.mode === 'platformAdmin') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Organizations"
          description="Registered organizations verified from the VEILOPS backend. Manage organization lifecycle status and authorization claims."
          meta={`${organizations.length} REGISTERED ${
            organizations.length === 1 ? 'ORGANIZATION' : 'ORGANIZATIONS'
          }`}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadAuthorizedOrganizations}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#E5EAF1] dark:border-[#1F2E47] bg-white dark:bg-[#121D30] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <Link
                to="/admin/organizations"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020]"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Platform Approvals</span>
              </Link>
            </div>
          }
        />

        {loadError && (
          <div
            role="alert"
            className="p-4 rounded-lg bg-[#D97706]/10 dark:bg-[#F4B740]/10 border border-[#D97706]/30 dark:border-[#F4B740]/30 text-xs text-[#92400E] dark:text-[#F4B740] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            Loading registered organizations...
          </div>
        ) : organizations.length === 0 ? (
          <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            No approved organizations recorded yet. Review incoming company registrations in{' '}
            <Link to="/admin/organizations" className="text-[#0EA5C6] dark:text-[#35C6D8] underline">
              Platform Approvals
            </Link>
            .
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {organizations.map((org) => (
              <div
                key={org.id}
                data-testid={`platform-org-card-${org.id}`}
                className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8] shrink-0" />
                      <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
                        {org.legalName}
                      </h2>
                    </div>
                    <OrganizationStatusPill status={org.status} />
                  </div>

                  <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                    {org.industry} · {org.country} · {org.companySize} employees
                  </p>

                  <div className="grid grid-cols-1 gap-2.5 pt-1 text-xs">
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between gap-2">
                      <span className="text-[#69758A] dark:text-[#A5B1C5]">Owner</span>
                      <span className="font-medium text-[#172033] dark:text-[#F3F6FC] truncate">
                        {org.ownerEmail || '—'}
                      </span>
                    </div>
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between gap-2">
                      <span className="text-[#69758A] dark:text-[#A5B1C5]">Company Email</span>
                      <span className="font-medium text-[#172033] dark:text-[#F3F6FC] truncate">
                        {org.companyEmail}
                      </span>
                    </div>
                    <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between gap-2">
                      <span className="text-[#69758A] dark:text-[#A5B1C5]">Approved</span>
                      <span className="font-mono text-[#172033] dark:text-[#F3F6FC] tabular-nums">
                        {formatOrgDate(org.approvedAt || org.createdAt)}
                      </span>
                    </div>
                  </div>

                  {org.claimsSyncStatus === 'failed' && (
                    <div className="p-2.5 rounded bg-[#D97706]/10 border border-[#D97706]/30 text-[11px] text-[#92400E] dark:text-[#F4B740]">
                      Custom claim sync failed. Reconcile claims before member sign-in.
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {org.status === 'active' ? (
                    <button
                      type="button"
                      disabled={busyId === org.id}
                      onClick={() => handleSuperAdminLifecycle(org.id, 'suspend')}
                      className="flex-1 py-2 px-3 rounded-md border border-[#D97706]/40 text-[#D97706] dark:text-[#F4B740] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      <span>Suspend</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === org.id}
                      onClick={() => handleSuperAdminLifecycle(org.id, 'activate')}
                      className="flex-1 py-2 px-3 rounded-md border border-[#16A34A]/40 text-[#16A34A] dark:text-[#25C78A] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      <span>Activate</span>
                    </button>
                  )}

                  {org.claimsSyncStatus === 'failed' && (
                    <button
                      type="button"
                      disabled={busyId === org.id}
                      onClick={() => handleSyncClaims(org.id)}
                      className="py-2 px-3 rounded-md bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-xs font-semibold disabled:opacity-50"
                    >
                      Sync Claims
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Authenticated Single-Tenant View: Organization Admin or Organization Member
  const isOrgAdmin = policy.mode === 'organizationAdmin';
  const ownOrg = organizations[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Organization"
        description={
          isOrgAdmin
            ? 'Verified company profile and workspace details scoped exclusively to your organization.'
            : 'Assigned organization workspace verified from your active membership.'
        }
        meta={isOrgAdmin ? 'ORGANIZATION ADMIN · SINGLE-TENANT VIEW' : 'ORGANIZATION MEMBER · ASSIGNED WORKSPACE'}
      />

      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-[#D97706]/10 dark:bg-[#F4B740]/10 border border-[#D97706]/30 dark:border-[#F4B740]/30 text-xs text-[#92400E] dark:text-[#F4B740] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
          Loading your organization profile...
        </div>
      ) : !ownOrg ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
          No active organization membership was found for your account.
        </div>
      ) : (
        <div
          data-testid="scoped-organization-card"
          className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-5 max-w-3xl"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAF1] dark:border-[#1F2E47] pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-5 h-5 text-[#0EA5C6] dark:text-[#35C6D8]" />
                <h2 className="text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {ownOrg.legalName}
                </h2>
              </div>
              <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                {ownOrg.industry} · {ownOrg.country}
              </p>
            </div>
            <OrganizationStatusPill status={ownOrg.status} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
              <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" /> Company Email
              </span>
              <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC] mt-1 truncate">
                {ownOrg.companyEmail}
              </p>
            </div>

            <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
              <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Company Size
              </span>
              <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC] mt-1">
                {ownOrg.companySize} employees
              </p>
            </div>

            <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
              <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" /> Website
              </span>
              <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC] mt-1 truncate">
                {ownOrg.website || 'Not specified'}
              </p>
            </div>

            <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
              <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> Your Verified Role
              </span>
              <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC] mt-1">
                {isOrgAdmin ? 'Organization Admin' : 'Organization Member'}
              </p>
            </div>

            {isOrgAdmin && ownOrg.ownerEmail && (
              <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Organization Owner</span>
                <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC] mt-1 truncate">
                  {ownOrg.ownerEmail}
                </p>
              </div>
            )}

            {isOrgAdmin && typeof ownOrg.memberCount === 'number' && (
              <div className="p-3.5 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Active Organization Members</span>
                <p className="text-sm font-mono font-semibold text-[#172033] dark:text-[#F3F6FC] mt-1 tabular-nums">
                  {ownOrg.memberCount}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
