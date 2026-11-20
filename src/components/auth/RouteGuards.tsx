import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import type { VeilOpsRole } from '@/src/types/auth';
import { VeilOpsLogo } from '@/src/components/layout/VeilOpsLogo';

export function AuthLoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F8FC] dark:bg-[#0B1020] text-[#172033] dark:text-[#F3F6FC] p-6">
      <div className="flex flex-col items-center gap-4">
        <VeilOpsLogo />
        <div className="flex items-center gap-2 text-sm text-[#69758A] dark:text-[#A5B1C5]">
          <Loader2 className="w-4 h-4 animate-spin text-[#0EA5C6] dark:text-[#35C6D8]" />
          <span>Verifying secure session...</span>
        </div>
      </div>
    </div>
  );
}

export function ProtectedRoute({
  children,
  allowedRoles,
  allowInDemo = true,
}: {
  children: React.ReactNode;
  allowedRoles?: VeilOpsRole[];
  allowInDemo?: boolean;
}) {
  const {
    isInitializing,
    isAuthenticated,
    authorizationStatus,
    role,
    demoMode,
  } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <AuthLoadingScreen />;
  }

  // Demo Mode is strictly isolated and allowed only on standard dashboard demonstration pages
  if (demoMode && allowInDemo) {
    return <>{children}</>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (
    authorizationStatus === 'pending' ||
    authorizationStatus === 'rejected' ||
    authorizationStatus === 'suspended' ||
    authorizationStatus === 'unregistered'
  ) {
    return <Navigate to="/pending-approval" replace />;
  }

  if (allowedRoles && (!role || !allowedRoles.includes(role))) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

export function PublicAuthRoute({
  children,
  allowUnregisteredUser = false,
}: {
  children: React.ReactNode;
  allowUnregisteredUser?: boolean;
}) {
  const { isInitializing, isAuthenticated, authorizationStatus } = useAuth();

  if (isInitializing) {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated) {
    if (authorizationStatus === 'active') {
      return <Navigate to="/" replace />;
    }
    if (allowUnregisteredUser && authorizationStatus === 'unregistered') {
      return <>{children}</>;
    }
    return <Navigate to="/pending-approval" replace />;
  }

  return <>{children}</>;
}

export function PendingApprovalGuard({ children }: { children: React.ReactNode }) {
  const { isInitializing, isAuthenticated, authorizationStatus } = useAuth();

  if (isInitializing) {
    return <AuthLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (authorizationStatus === 'active') {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
