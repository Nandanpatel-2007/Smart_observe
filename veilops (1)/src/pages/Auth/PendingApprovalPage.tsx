import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { AuthLayout } from '@/src/components/auth/AuthLayout';
import { useAuth } from '@/src/context/AuthContext';
import { fetchRegistrationStatus, ApiClientError } from '@/src/services/api/authApi';
import { useVeilOps } from '@/src/context/VeilOpsContext';

export function PendingApprovalPage() {
  const { profile, authorizationStatus, refreshAuthState, logout } = useAuth();
  const { pushToast } = useVeilOps();
  const navigate = useNavigate();

  const [refreshing, setRefreshing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const isRejected = authorizationStatus === 'rejected';
  const isSuspended = authorizationStatus === 'suspended';
  const isUnregistered = authorizationStatus === 'unregistered';

  const statusLabel = isRejected
    ? 'Registration Declined'
    : isSuspended
    ? 'Organization Suspended'
    : isUnregistered
    ? 'Organization Registration Incomplete'
    : 'Pending Review';

  const handleRefreshStatus = async () => {
    setRefreshing(true);
    setStatusNote(null);

    try {
      const updated = await refreshAuthState(true);
      if (updated?.authorizationStatus === 'active') {
        pushToast({
          title: 'Organization approved',
          description: 'Welcome to your VEILOPS workspace.',
          type: 'success',
        });
        navigate('/', { replace: true });
        return;
      }

      if (updated?.firestoreProfileSynced === false && updated.firestoreNote) {
        setStatusNote(updated.firestoreNote);
        return;
      }

      const regStatus = await fetchRegistrationStatus();
      if (!regStatus.hasRegistration) {
        setStatusNote('No submitted company registration was found for this account yet.');
      } else if (regStatus.status === 'pending') {
        setStatusNote('Your registration is still pending VEILOPS Super Admin review.');
      } else if (regStatus.status === 'rejected') {
        setStatusNote(
          regStatus.rejectionReason || 'Your registration request was declined.'
        );
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        setStatusNote(error.message);
      } else {
        setStatusNote('Unable to check registration status right now. Please try again.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout maxWidthClass="max-w-lg">
      <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div
            className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${
              isRejected || isSuspended
                ? 'bg-[#DC2626]/12 text-[#DC2626] dark:text-[#F06472]'
                : 'bg-[#D97706]/12 text-[#D97706] dark:text-[#F4B740]'
            }`}
          >
            {isRejected || isSuspended ? (
              <ShieldAlert className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )}
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5]">
              {statusLabel}
            </p>
            <h1 className="text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
              {profile?.organizationName || 'Organization Onboarding'}
            </h1>
            <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
              Signed in as {profile?.email || 'Authenticated user'}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-2 text-sm text-[#69758A] dark:text-[#A5B1C5]">
          {isRejected ? (
            <>
              <p className="text-[#172033] dark:text-[#F3F6FC] font-medium">
                Your organization registration was not approved.
              </p>
              {profile?.rejectionReason && (
                <p className="text-xs text-[#DC2626] dark:text-[#F06472]">
                  Reviewer note: {profile.rejectionReason}
                </p>
              )}
            </>
          ) : isSuspended ? (
            <p>
              Access for this organization is currently suspended. Contact VEILOPS platform
              support or your organization administrator for assistance.
            </p>
          ) : isUnregistered ? (
            <p>
              Your Firebase account is signed in, but no active or pending company registration
              is linked yet. If you haven&apos;t completed company onboarding, submit your
              company details below.
            </p>
          ) : (
            <p>
              Your company registration has been received and is awaiting verification by a
              VEILOPS Super Admin. For security, organizations cannot self-activate or access
              monitoring dashboards until approval is completed.
            </p>
          )}
        </div>

        {(statusNote || profile?.firestoreNote) && (
          <div className="p-3.5 rounded-lg bg-[#0EA5C6]/10 dark:bg-[#35C6D8]/10 border border-[#0EA5C6]/30 dark:border-[#35C6D8]/30 text-xs text-[#172033] dark:text-[#F3F6FC] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8] shrink-0 mt-0.5" />
            <span>{statusNote || profile?.firestoreNote}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleRefreshStatus}
            disabled={refreshing}
            className="flex-1 min-w-[170px] h-10 px-4 rounded-lg bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Checking Status...' : 'Refresh Registration Status'}</span>
          </button>

          {isUnregistered && (
            <Link
              to="/register"
              className="h-10 px-4 rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] text-xs font-semibold flex items-center justify-center hover:bg-[#F0F4FA] dark:hover:bg-[#19263B]"
            >
              Complete Registration
            </Link>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="h-10 px-4 rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] text-xs font-semibold text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC] flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
