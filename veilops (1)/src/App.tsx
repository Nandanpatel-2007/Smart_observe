/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { VeilOpsProvider } from '@/src/context/VeilOpsContext';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { AppLayout } from '@/src/components/layout/AppLayout';
import { IncidentWorkspaceDrawer } from '@/src/components/incidents/IncidentWorkspaceDrawer';
import {
  PendingApprovalGuard,
  ProtectedRoute,
  PublicAuthRoute,
} from '@/src/components/auth/RouteGuards';

import { LoginPage } from '@/src/pages/Auth/LoginPage';
import { RegisterOrganizationPage } from '@/src/pages/Auth/RegisterOrganizationPage';
import { ForgotPasswordPage } from '@/src/pages/Auth/ForgotPasswordPage';
import { PendingApprovalPage } from '@/src/pages/Auth/PendingApprovalPage';
import { UnauthorizedPage } from '@/src/pages/Auth/UnauthorizedPage';
import { SuperAdminOrganizationsPage } from '@/src/pages/Admin/SuperAdminOrganizationsPage';

import { OverviewPage } from '@/src/pages/Overview/OverviewPage';
import { InfrastructurePage } from '@/src/pages/Infrastructure/InfrastructurePage';
import { CollectorsPage } from '@/src/pages/Collectors/CollectorsPage';
import { AIInsightsPage } from '@/src/pages/AIInsights/AIInsightsPage';
import { IncidentsPage } from '@/src/pages/Incidents/IncidentsPage';
import { PrivacyCenterPage } from '@/src/pages/Privacy/PrivacyCenterPage';
import { DataProtectionPage } from '@/src/pages/DataProtection/DataProtectionPage';
import { ActivityAuditPage } from '@/src/pages/ActivityAudit/ActivityAuditPage';
import { OrganizationsPage } from '@/src/pages/Organizations/OrganizationsPage';
import { SettingsPage } from '@/src/pages/Settings/SettingsPage';

function DemoModeEntry() {
  const { enterDemoMode, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthenticated) {
      enterDemoMode();
    }
    navigate('/', { replace: true });
  }, [enterDemoMode, isAuthenticated, navigate]);

  return null;
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppLayout>{children}</AppLayout>
      <IncidentWorkspaceDrawer />
    </>
  );
}

export default function App() {
  return (
    <VeilOpsProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Authentication Routes */}
            <Route
              path="/login"
              element={
                <PublicAuthRoute>
                  <LoginPage />
                </PublicAuthRoute>
              }
            />
            <Route
              path="/register"
              element={
                <PublicAuthRoute allowUnregisteredUser>
                  <RegisterOrganizationPage />
                </PublicAuthRoute>
              }
            />
            <Route
              path="/forgot-password"
              element={
                <PublicAuthRoute>
                  <ForgotPasswordPage />
                </PublicAuthRoute>
              }
            />
            <Route
              path="/pending-approval"
              element={
                <PendingApprovalGuard>
                  <PendingApprovalPage />
                </PendingApprovalGuard>
              }
            />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route path="/demo" element={<DemoModeEntry />} />

            {/* Super Admin Console (Strict platformAdmin role, disabled in Demo Mode) */}
            <Route
              path="/admin/organizations"
              element={
                <ProtectedRoute allowedRoles={['platformAdmin']} allowInDemo={false}>
                  <DashboardShell>
                    <SuperAdminOrganizationsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />

            {/* Preserved Dashboard Routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <OverviewPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/infrastructure"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <InfrastructurePage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/collectors"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <CollectorsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ai-insights"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <AIInsightsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/incidents"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <IncidentsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/privacy-center"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <PrivacyCenterPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/data-protection"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <DataProtectionPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/activity-audit"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <ActivityAuditPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/organizations"
              element={
                <ProtectedRoute allowedRoles={['platformAdmin', 'organizationAdmin']}>
                  <DashboardShell>
                    <OrganizationsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <DashboardShell>
                    <SettingsPage />
                  </DashboardShell>
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </VeilOpsProvider>
  );
}
