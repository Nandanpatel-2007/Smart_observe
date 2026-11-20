import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogOut, ShieldOff } from 'lucide-react';
import { AuthLayout } from '@/src/components/auth/AuthLayout';
import { useAuth } from '@/src/context/AuthContext';

export function UnauthorizedPage() {
  const { role, profile, logout } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout maxWidthClass="max-w-md">
      <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="w-11 h-11 rounded-lg bg-[#DC2626]/12 text-[#DC2626] dark:text-[#F06472] flex items-center justify-center">
          <ShieldOff className="w-5 h-5" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Access Restricted
          </h1>
          <p className="text-sm text-[#69758A] dark:text-[#A5B1C5]">
            Your current role ({role || 'unassigned'}) does not have permission to view this
            resource.
          </p>
          {profile?.email && (
            <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
              Signed in as {profile.email}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link
            to="/"
            className="flex-1 h-10 px-4 rounded-lg bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Overview</span>
          </Link>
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
