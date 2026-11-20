import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import {
  activateOrganization,
  ApiClientError,
  approveRegistration,
  fetchAdminOrganizations,
  fetchAdminRegistrations,
  rejectRegistration,
  suspendOrganization,
} from '@/src/services/api/authApi';
import type { AdminOrganizationItem, AdminRegistrationItem } from '@/src/types/auth';

export function SuperAdminOrganizationsPage() {
  const { profile } = useAuth();
  const { pushToast } = useVeilOps();

  const [registrations, setRegistrations] = useState<AdminRegistrationItem[]>([]);
  const [organizations, setOrganizations] = useState<AdminOrganizationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const [regRes, orgRes] = await Promise.all([
        fetchAdminRegistrations(),
        fetchAdminOrganizations(),
      ]);
      setRegistrations(regRes.registrations);
      setOrganizations(orgRes.organizations);
    } catch (error) {
      setBackendError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to load organization administration records.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleApprove = async (registrationId: string) => {
    setBusyId(registrationId);
    try {
      const res = await approveRegistration(registrationId);
      pushToast({ title: res.message, type: 'success' });
      await loadData();
    } catch (error) {
      pushToast({
        title: 'Approval failed',
        description: error instanceof Error ? error.message : 'Unable to approve organization.',
        type: 'warning',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (registrationId: string) => {
    if (rejectReason.trim().length < 5) {
      pushToast({
        title: 'Rejection reason required',
        description: 'Enter at least 5 characters explaining the decision.',
        type: 'warning',
      });
      return;
    }

    setBusyId(registrationId);
    try {
      const res = await rejectRegistration(registrationId, rejectReason.trim());
      pushToast({ title: res.message, type: 'info' });
      setRejectTargetId(null);
      setRejectReason('');
      await loadData();
    } catch (error) {
      pushToast({
        title: 'Rejection failed',
        description: error instanceof Error ? error.message : 'Unable to reject registration.',
        type: 'warning',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleLifecycle = async (orgId: string, action: 'suspend' | 'activate') => {
    setBusyId(orgId);
    try {
      const res =
        action === 'suspend'
          ? await suspendOrganization(orgId)
          : await activateOrganization(orgId);
      pushToast({ title: res.message, type: 'success' });
      await loadData();
    } catch (error) {
      pushToast({
        title: 'Action failed',
        description: error instanceof Error ? error.message : 'Unable to update organization.',
        type: 'warning',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingRegistrations = registrations.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Organization Approvals"
        description="Verified Super Admin console for reviewing pending company registrations and managing organization access."
        meta={`VERIFIED CLAIM · platformAdmin: ${String(Boolean(profile?.platformAdmin))}`}
        actions={
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#E5EAF1] dark:border-[#1F2E47] bg-white dark:bg-[#121D30] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Records</span>
          </button>
        }
      />

      <div className="p-4 rounded-lg bg-[#16A34A]/10 dark:bg-[#25C78A]/10 border border-[#16A34A]/25 dark:border-[#25C78A]/25 flex items-center gap-3 text-xs">
        <ShieldCheck className="w-4 h-4 text-[#16A34A] dark:text-[#25C78A] shrink-0" />
        <span>
          Authenticated as VEILOPS Super Admin ({profile?.email}). Custom claim{' '}
          <code className="font-mono">platformAdmin: true</code> verified via Firebase ID token.
        </span>
      </div>

      {backendError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-[#D97706]/10 dark:bg-[#F4B740]/10 border border-[#D97706]/30 dark:border-[#F4B740]/30 text-xs text-[#92400E] dark:text-[#F4B740] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Backend Firestore Connection Notice</p>
            <p>{backendError}</p>
          </div>
        </div>
      )}

      {/* Pending Registrations */}
      <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Pending Organization Registrations</h2>
            <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
              Approve or decline incoming company onboarding requests.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#69758A] dark:text-[#A5B1C5]">
            {pendingRegistrations.length} pending
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            Loading pending registrations...
          </div>
        ) : pendingRegistrations.length === 0 ? (
          <div className="p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            No pending company registrations at this time.
          </div>
        ) : (
          <div className="divide-y divide-[#E5EAF1] dark:divide-[#1F2E47]">
            {pendingRegistrations.map((reg) => (
              <div key={reg.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                      <h3 className="text-sm font-semibold">{reg.companyLegalName}</h3>
                    </div>
                    <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                      {reg.industry} · {reg.companySize} employees · {reg.country}
                    </p>
                    <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                      Applicant: {reg.adminFullName} ({reg.adminEmail}) · Company Email:{' '}
                      {reg.companyEmail}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === reg.id}
                      onClick={() => handleApprove(reg.id)}
                      className="px-3 py-1.5 rounded-md bg-[#16A34A] dark:bg-[#25C78A] text-white dark:text-[#0B1020] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === reg.id}
                      onClick={() => {
                        setRejectTargetId(rejectTargetId === reg.id ? null : reg.id);
                        setRejectReason('');
                      }}
                      className="px-3 py-1.5 rounded-md border border-[#DC2626]/40 text-[#DC2626] dark:text-[#F06472] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>

                {rejectTargetId === reg.id && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Enter clear rejection reason (min 5 chars)..."
                      className="flex-1 min-w-[240px] h-9 px-3 text-xs rounded-md border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                    />
                    <button
                      type="button"
                      disabled={busyId === reg.id}
                      onClick={() => handleReject(reg.id)}
                      className="h-9 px-3.5 rounded-md bg-[#DC2626] text-white text-xs font-semibold"
                    >
                      Confirm Rejection
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active & Suspended Organizations */}
      <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Registered Organizations</h2>
            <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
              Activate or suspend tenant access across the platform.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#69758A] dark:text-[#A5B1C5]">
            {organizations.length} total
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            Loading organizations...
          </div>
        ) : organizations.length === 0 ? (
          <div className="p-6 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            No approved organizations recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F8FC] dark:bg-[#0E1628] text-[#69758A] dark:text-[#A5B1C5] border-b border-[#E5EAF1] dark:border-[#1F2E47]">
                <tr>
                  <th className="px-5 py-3 font-medium">Company</th>
                  <th className="px-5 py-3 font-medium">Owner</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1F2E47]">
                {organizations.map((org) => (
                  <tr key={org.id}>
                    <td className="px-5 py-3.5 font-medium">{org.legalName}</td>
                    <td className="px-5 py-3.5 text-[#69758A] dark:text-[#A5B1C5]">
                      {org.ownerEmail}
                    </td>
                    <td className="px-5 py-3.5 capitalize">{org.status}</td>
                    <td className="px-5 py-3.5 text-right">
                      {org.status === 'active' ? (
                        <button
                          type="button"
                          disabled={busyId === org.id}
                          onClick={() => handleLifecycle(org.id, 'suspend')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#D97706]/40 text-[#D97706] dark:text-[#F4B740] font-semibold"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Suspend</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === org.id}
                          onClick={() => handleLifecycle(org.id, 'activate')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#16A34A]/40 text-[#16A34A] dark:text-[#25C78A] font-semibold"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>Activate</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
