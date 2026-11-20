import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  INITIAL_INCIDENTS,
  INITIAL_NOTIFICATIONS,
  ORGANIZATIONS,
} from '@/src/data/mock/veilopsData';
import {
  IncidentItem,
  IncidentStatus,
  NotificationItem,
  Organization,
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
  incidents: IncidentItem[];
  updateIncidentStatus: (id: string, status: IncidentStatus) => void;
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
  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState<string | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [incidents, setIncidents] = useState<IncidentItem[]>(INITIAL_INCIDENTS);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [preferences, setPreferences] = useState<SimplePreferences>({
    displayName: 'Alex Morgan',
    email: 'alex.morgan@company.com',
    roleLabel: 'Operations Manager',
    emailAlerts: true,
    privacyAlerts: true,
    dailySummary: true,
    compactView: false,
    startPage: '/',
  });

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

  const pushToast = (toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const updateIncidentStatus = (id: string, status: IncidentStatus) => {
    setIncidents((prev) =>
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
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast({ title: 'All notifications marked as read', type: 'info' });
  };

  const updatePreferences = (patch: Partial<SimplePreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
    pushToast({ title: 'Settings saved (Demo)', type: 'success' });
  };

  const selectedOrg =
    selectedOrgId === 'all'
      ? null
      : ORGANIZATIONS.find((o) => o.id === selectedOrgId) ?? null;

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
        incidents,
        updateIncidentStatus,
        selectedIncidentId,
        setSelectedIncidentId,
        notifications,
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
