import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '@/src/context/AuthContext';
import {
  ApiClientError,
  fetchOrganizationMonitoring,
  updateOrganizationIncidentStatusApi,
} from '@/src/services/api/authApi';
import {
  createDemoInitialIncidents,
  createDemoInitialNotifications,
  selectMonitoringDataset,
  type PrivacyMetricsView,
  type ProductionMonitoringPayload,
} from '@/src/context/monitoringDataSelector';
import type {
  AIInsightItem,
  ActivityAuditRecord,
  CollectorItem,
  DataProtectionRule,
  HealthTrendPoint,
  IncidentItem,
  IncidentStatus,
  NotificationItem,
  Organization,
  ServerItem,
} from '@/src/types/veilops';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'info' | 'success' | 'warning';
}

export interface SimplePreferences {
  displayName: string;
  email: string;
  roleLabel: string;
  emailAlerts: boolean;
  privacyAlerts: boolean;
  dailySummary: boolean;
  compactView: boolean;
  startPage: string;
}

interface VeilOpsContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (v: boolean) => void;
  selectedOrgId: string | 'all';
  setSelectedOrgId: (id: string | 'all') => void;
  selectedOrg: Organization | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  hasTelemetry: boolean;
  monitoringLoading: boolean;
  monitoringError: string | null;
  refreshMonitoring: () => Promise<void>;
  servers: ServerItem[];
  collectors: CollectorItem[];
  aiInsights: AIInsightItem[];
  activityAudit: ActivityAuditRecord[];
  dataProtectionRules: DataProtectionRule[];
  healthTrend: HealthTrendPoint[];
  privacyMetrics: PrivacyMetricsView;
  demoOrganizations: Organization[];
  incidents: IncidentItem[];
  updateIncidentStatus: (id: string, status: IncidentStatus) => Promise<void>;
  selectedIncidentId: string | null;
  setSelectedIncidentId: (id: string | null) => void;
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  preferences: SimplePreferences;
  updatePreferences: (patch: Partial<SimplePreferences>) => void;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const VeilOpsContext = createContext<VeilOpsContextValue | null>(null);

export function VeilOpsProvider({ children }: { children: React.ReactNode }) {
  const { demoMode, isAuthenticated, authorizationStatus, profile, role } = useAuth();

  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [selectedOrgIdState, setSelectedOrgIdState] = useState<string | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Demo-only stateful copies (never exposed when demoMode is false)
  const [demoIncidents, setDemoIncidents] = useState<IncidentItem[]>(createDemoInitialIncidents);
  const [demoNotifications, setDemoNotifications] = useState<NotificationItem[]>(
    createDemoInitialNotifications
  );
  const [demoPreferences, setDemoPreferences] = useState<SimplePreferences>({
    displayName: 'Alex Morgan',
    email: 'alex.morgan@company.com',
    roleLabel: 'Operations Manager',
    emailAlerts: true,
    privacyAlerts: true,
    dailySummary: true,
    compactView: false,
    startPage: '/',
  });

  // Real production monitoring state retrieved from backend API
  const [productionSnapshot, setProductionSnapshot] =
    useState<ProductionMonitoringPayload | null>(null);
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [monitoringError, setMonitoringError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const setTheme = (next: 'dark' | 'light') => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const setSelectedOrgId = useCallback(
    (id: string | 'all') => {
      if (!demoMode) {
        setSelectedOrgIdState('all');
        return;
      }
      setSelectedOrgIdState(id);
    },
    [demoMode]
  );

  // Ensure Demo Mode org filter & drawer never linger into real authenticated sessions
  useEffect(() => {
    if (!demoMode) {
      setSelectedOrgIdState('all');
      setSelectedIncidentId(null);
    }
  }, [demoMode]);

  const refreshMonitoring = useCallback(async () => {
    if (demoMode) {
      setMonitoringError(null);
      setMonitoringLoading(false);
      return;
    }

    if (!isAuthenticated || authorizationStatus !== 'active' || !profile?.organizationId) {
      setProductionSnapshot(null);
      setMonitoringError(null);
      setMonitoringLoading(false);
      return;
    }

    setMonitoringLoading(true);
    setMonitoringError(null);
    try {
      const snapshot = await fetchOrganizationMonitoring(profile.organizationId);
      setProductionSnapshot(snapshot);
    } catch (error) {
      // Never fall back to mock data when API request fails
      setProductionSnapshot(null);
      setMonitoringError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to load monitoring telemetry from the VEILOPS server.'
      );
    } finally {
      setMonitoringLoading(false);
    }
  }, [demoMode, isAuthenticated, authorizationStatus, profile?.organizationId]);

  useEffect(() => {
    refreshMonitoring();
  }, [refreshMonitoring]);

  const selectedOrgId = demoMode ? selectedOrgIdState : 'all';

  const dataset = useMemo(
    () =>
      selectMonitoringDataset({
        demoMode,
        selectedOrgId,
        demoIncidents,
        demoNotifications,
        productionSnapshot,
      }),
    [demoMode, selectedOrgId, demoIncidents, demoNotifications, productionSnapshot]
  );

  const selectedOrg = useMemo(
    () =>
      demoMode && selectedOrgId !== 'all'
        ? dataset.demoOrganizations.find((o) => o.id === selectedOrgId) ?? null
        : null,
    [demoMode, selectedOrgId, dataset.demoOrganizations]
  );

  const updateIncidentStatus = async (id: string, status: IncidentStatus) => {
    if (demoMode) {
      setDemoIncidents((prev) =>
        prev.map((inc) =>
          inc.id === id
            ? {
                ...inc,
                status,
                history: [
                  ...inc.history,
                  {
                    time: 'Just now',
                    message: `Status changed to ${status} (Demo update).`,
                  },
                ],
              }
            : inc
        )
      );
      pushToast({
        title: `Incident ${id} updated`,
        description: `Status is now "${status}".`,
        type: status === 'Resolved' ? 'success' : 'info',
      });
      return;
    }

    if (!profile?.organizationId) {
      return;
    }

    try {
      const res = await updateOrganizationIncidentStatusApi(
        profile.organizationId,
        id,
        status
      );
      setProductionSnapshot((prev) =>
        prev
          ? {
              ...prev,
              incidents: prev.incidents.map((inc) =>
                inc.id === id ? res.incident : inc
              ),
            }
          : prev
      );
      pushToast({
        title: `Incident ${id} updated`,
        description: `Status is now "${status}".`,
        type: status === 'Resolved' ? 'success' : 'info',
      });
    } catch (error) {
      pushToast({
        title: 'Unable to update incident',
        description: error instanceof Error ? error.message : 'Server update failed.',
        type: 'warning',
      });
    }
  };

  const markNotificationRead = (id: string) => {
    if (!demoMode) return;
    setDemoNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    if (!demoMode) return;
    setDemoNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast({ title: 'All notifications marked as read', type: 'info' });
  };

  const preferences: SimplePreferences = useMemo(() => {
    if (demoMode) {
      return demoPreferences;
    }
    return {
      displayName: profile?.displayName || profile?.email || '',
      email: profile?.email || '',
      roleLabel:
        role === 'platformAdmin'
          ? 'VEILOPS Super Admin'
          : role === 'organizationAdmin'
          ? 'Organization Admin'
          : 'Organization Member',
      emailAlerts: demoPreferences.emailAlerts,
      privacyAlerts: demoPreferences.privacyAlerts,
      dailySummary: demoPreferences.dailySummary,
      compactView: demoPreferences.compactView,
      startPage: demoPreferences.startPage,
    };
  }, [demoMode, demoPreferences, profile?.displayName, profile?.email, role]);

  const updatePreferences = (patch: Partial<SimplePreferences>) => {
    setDemoPreferences((prev) => ({ ...prev, ...patch }));
    if (demoMode) {
      pushToast({ title: 'Settings saved (Demo)', type: 'success' });
    } else {
      pushToast({ title: 'Display preferences updated for this session', type: 'info' });
    }
  };

  return (
    <VeilOpsContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        sidebarCollapsed,
        setSidebarCollapsed,
        mobileSidebarOpen,
        setMobileSidebarOpen,
        selectedOrgId,
        setSelectedOrgId,
        selectedOrg,
        searchQuery,
        setSearchQuery,
        hasTelemetry: dataset.hasTelemetry,
        monitoringLoading,
        monitoringError,
        refreshMonitoring,
        servers: dataset.servers,
        collectors: dataset.collectors,
        aiInsights: dataset.aiInsights,
        activityAudit: dataset.activityAudit,
        dataProtectionRules: dataset.dataProtectionRules,
        healthTrend: dataset.healthTrend,
        privacyMetrics: dataset.privacyMetrics,
        demoOrganizations: dataset.demoOrganizations,
        incidents: dataset.incidents,
        updateIncidentStatus,
        selectedIncidentId,
        setSelectedIncidentId,
        notifications: dataset.notifications,
        markNotificationRead,
        markAllNotificationsRead,
        preferences,
        updatePreferences,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </VeilOpsContext.Provider>
  );
}

export function useVeilOps() {
  const ctx = useContext(VeilOpsContext);
  if (!ctx) throw new Error('useVeilOps must be used inside VeilOpsProvider');
  return ctx;
}
