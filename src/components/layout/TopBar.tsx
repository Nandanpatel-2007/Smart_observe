import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Check, LogIn, LogOut, Menu, Moon, Search, Sun, User } from 'lucide-react';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { useAuth } from '@/src/context/AuthContext';
import { ALL_NAV_ITEMS } from './navigationConfig';
import { VeilOpsLogo } from './VeilOpsLogo';

export function TopBar() {
  const {
    theme,
    toggleTheme,
    setMobileSidebarOpen,
    selectedOrgId,
    setSelectedOrgId,
    searchQuery,
    setSearchQuery,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    servers,
    aiInsights,
    demoOrganizations,
    incidents,
    preferences,
  } = useVeilOps();
  const { demoMode, profile, role, logout, exitDemoMode } = useAuth();

  const location = useLocation();
  const navigate = useNavigate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const activeNav = useMemo(() => {
    return ALL_NAV_ITEMS.find((i) => i.path === location.pathname) ?? ALL_NAV_ITEMS[0];
  }, [location.pathname]);

  const roleLabel = demoMode
    ? preferences.roleLabel
    : role === 'platformAdmin'
    ? 'VEILOPS Super Admin'
    : role === 'organizationAdmin'
    ? 'Organization Admin'
    : 'Organization Member';

  const accountName = demoMode
    ? preferences.displayName
    : profile?.displayName || profile?.email || 'Account';

  const handleSignOut = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const handleExitDemo = () => {
    setProfileOpen(false);
    exitDemoMode();
    navigate('/login', { replace: true });
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const pageMatches = ALL_NAV_ITEMS.filter((p) => {
      if (demoMode && p.hideInDemo) return false;
      if (!demoMode && p.allowedRoles && (!role || !p.allowedRoles.includes(role))) return false;
      return p.label.toLowerCase().includes(q);
    }).map((p) => ({
      id: `page-${p.path}`,
      title: p.label,
      subtitle: 'Go to page',
      route: p.path,
    }));

    const serverMatches = servers
      .filter((s) => s.name.toLowerCase().includes(q) || s.role.toLowerCase().includes(q))
      .slice(0, 3)
      .map((s) => ({
        id: s.id,
        title: s.name,
        subtitle: `Server · ${s.status}`,
        route: '/infrastructure',
      }));

    const incidentMatches = incidents
      .filter((i) => i.title.toLowerCase().includes(q) || i.affectedTarget.toLowerCase().includes(q))
      .slice(0, 3)
      .map((i) => ({
        id: i.id,
        title: i.title,
        subtitle: `Incident · ${i.status}`,
        route: '/incidents',
      }));

    const insightMatches = aiInsights
      .filter((a) => a.title.toLowerCase().includes(q))
      .slice(0, 2)
      .map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: `AI Insight · ${a.affectedSystem}`,
        route: '/ai-insights',
      }));

    return [...pageMatches, ...serverMatches, ...incidentMatches, ...insightMatches].slice(0, 7);
  }, [searchQuery, servers, incidents, aiInsights, demoMode, role]);

  return (
    <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#0E1628]/95 backdrop-blur border-b border-[#E5EAF1] dark:border-[#1F2E47] px-4 lg:px-6 flex items-center justify-between gap-3">
      {/* Left: Mobile menu, VEILOPS brand (visible on smaller screens + active page title) */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-md text-[#69758A] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B]"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="lg:hidden">
          <VeilOpsLogo />
        </div>

        <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
          <span className="font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
            {activeNav.label}
          </span>
        </div>

        {demoMode ? (
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border border-[#D97706]/35 dark:border-[#F4B740]/35 bg-[#F4B740]/12 text-[#B45309] dark:text-[#F4B740] whitespace-nowrap shrink-0">
            DEMO MODE · Simulated Data
          </span>
        ) : (
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border border-[#0EA5C6]/35 dark:border-[#35C6D8]/35 bg-[#0EA5C6]/10 dark:bg-[#35C6D8]/12 text-[#0EA5C6] dark:text-[#35C6D8] whitespace-nowrap shrink-0">
            {roleLabel}
          </span>
        )}
      </div>

      {/* Right: Organization Selector, Search, Notifications, Theme, Profile */}
      <div className="flex items-center gap-2.5 shrink-0">
        {demoMode && (
          <button
            type="button"
            onClick={handleExitDemo}
            className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#121D30] text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
        )}

        {/* Organization Selector (Demo Mode only; authenticated sessions are strictly single-tenant or platform-scoped) */}
        {demoMode ? (
          <select
            aria-label="Select organization"
            value={selectedOrgId}
            onChange={(e) => setSelectedOrgId(e.target.value)}
            className="hidden sm:block h-8 px-2.5 text-xs rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-[#172033] dark:text-[#F3F6FC] focus:outline-none focus:border-[#0EA5C6] dark:focus:border-[#35C6D8]"
          >
            <option value="all">All Organizations</option>
            {demoOrganizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        ) : profile?.organizationName ? (
          <span
            data-testid="scoped-organization-label"
            className="hidden sm:inline-flex items-center h-8 px-2.5 text-xs font-medium rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-[#172033] dark:text-[#F3F6FC] whitespace-nowrap"
          >
            {profile.organizationName}
          </span>
        ) : null}

        {/* Search */}
        <div className="relative hidden md:block w-52 lg:w-64">
          <Search className="w-3.5 h-3.5 text-[#69758A] dark:text-[#A5B1C5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search servers, incidents..."
            aria-label="Search VEILOPS"
            className="w-full h-8 pl-8 pr-3 text-xs rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-[#172033] dark:text-[#F3F6FC] placeholder:text-[#69758A] focus:outline-none focus:border-[#0EA5C6] dark:focus:border-[#35C6D8]"
          />
          {searchFocused && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-9 bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-md shadow-xl overflow-hidden z-40">
              {searchResults.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onMouseDown={() => {
                    navigate(res.route);
                    setSearchQuery('');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#F6F8FC] dark:hover:bg-[#19263B] border-b last:border-b-0 border-[#E5EAF1] dark:border-[#1F2E47]"
                >
                  <p className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC] truncate">
                    {res.title}
                  </p>
                  <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5] truncate">
                    {res.subtitle}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            className="relative h-8 w-8 rounded-md flex items-center justify-center border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#121D30] text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC]"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] dark:bg-[#F06472] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-10 w-80 bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg shadow-xl z-40 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between">
                <span className="text-xs font-semibold">Notifications</span>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
                  >
                    <Check className="w-3 h-3" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E5EAF1] dark:divide-[#1F2E47]">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[#69758A] dark:text-[#A5B1C5]">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setNotifOpen(false);
                        navigate(n.route);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-[#F6F8FC] dark:hover:bg-[#19263B] ${
                        n.read ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
                          {n.title}
                        </span>
                        <span className="text-[11px] text-[#69758A] dark:text-[#A5B1C5] shrink-0">
                          {n.time}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5]">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark Mode Switcher */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="h-8 w-8 rounded-md flex items-center justify-center border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#121D30] text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC]"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            aria-label="Profile menu"
            className="h-8 px-2.5 rounded-md flex items-center gap-2 border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#121D30] text-xs font-medium hover:bg-[#F0F4FA] dark:hover:bg-[#19263B]"
          >
            <User className="w-3.5 h-3.5 text-[#0EA5C6] dark:text-[#35C6D8]" />
            <span className="hidden md:inline whitespace-nowrap max-w-[120px] truncate">
              {accountName.split(' ')[0]}
            </span>
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-10 w-60 bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg shadow-xl z-40 py-1.5">
              <div className="px-3.5 py-2 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
                <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
                  {accountName}
                </p>
                <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5] truncate">
                  {roleLabel}
                </p>
              </div>
              {!demoMode && role === 'platformAdmin' && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate('/admin/organizations');
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F6F8FC] dark:hover:bg-[#19263B]"
                >
                  Platform Approvals
                </button>
              )}
              {(demoMode ||
                role === 'platformAdmin' ||
                role === 'organizationAdmin' ||
                role === 'organizationMember') && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate('/organizations');
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F6F8FC] dark:hover:bg-[#19263B]"
                >
                  Organizations
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate('/settings');
                }}
                className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F6F8FC] dark:hover:bg-[#19263B]"
              >
                Settings
              </button>
              <div className="my-1 border-t border-[#E5EAF1] dark:border-[#1F2E47]" />
              {demoMode ? (
                <button
                  type="button"
                  onClick={handleExitDemo}
                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:bg-[#F6F8FC] dark:hover:bg-[#19263B] flex items-center gap-2"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Exit Demo & Sign In</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#DC2626] dark:text-[#F06472] hover:bg-[#F6F8FC] dark:hover:bg-[#19263B] flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
