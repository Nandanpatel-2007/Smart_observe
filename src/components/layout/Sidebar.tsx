import { NavLink, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ShieldCheck, X } from 'lucide-react';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { useAuth } from '@/src/context/AuthContext';
import { NAV_SECTIONS } from './navigationConfig';
import { VeilOpsLogo } from './VeilOpsLogo';

export function Sidebar() {
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    selectedOrg,
    preferences,
  } = useVeilOps();
  const { demoMode, profile, role } = useAuth();
  const location = useLocation();

  const isItemActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname === path;
  };

  const displayName = demoMode
    ? preferences.displayName
    : profile?.displayName || profile?.email || 'Authenticated User';

  const orgSubtitle = demoMode
    ? selectedOrg
      ? selectedOrg.name
      : 'All Organizations'
    : profile?.organizationName || 'VEILOPS Platform';

  const renderNavContent = (isMobile: boolean) => {
    const collapsed = !isMobile && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#0E1628] border-r border-[#E5EAF1] dark:border-[#1F2E47]">
        {/* Top sidebar lockup */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5EAF1] dark:border-[#1F2E47] shrink-0">
          <NavLink
            to="/"
            onClick={() => isMobile && setMobileSidebarOpen(false)}
            className="focus-visible:outline-none"
          >
            <VeilOpsLogo showText={!collapsed} />
          </NavLink>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close menu"
              className="p-1.5 rounded-md text-[#69758A] hover:text-[#172033] dark:hover:text-[#F3F6FC]"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded-md text-[#69758A] dark:text-[#A5B1C5] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] hover:text-[#172033] dark:hover:text-[#F3F6FC] transition-colors"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Sections */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {NAV_SECTIONS.map((section) => {
            const visibleItems = section.items.filter((item) => {
              if (demoMode) {
                return !item.hideInDemo;
              }
              if (!item.allowedRoles) return true;
              return role ? item.allowedRoles.includes(role) : false;
            });

            if (visibleItems.length === 0) return null;

            return (
              <div key={section.title}>
                {!collapsed && (
                  <p className="px-2.5 mb-2 text-[11px] font-semibold tracking-wider uppercase text-[#69758A] dark:text-[#7E8CA6]">
                    {section.title}
                  </p>
                )}
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = isItemActive(item.path);
                    return (
                      <li key={item.path}>
                        <NavLink
                          to={item.path}
                          title={collapsed ? item.label : undefined}
                          onClick={() => isMobile && setMobileSidebarOpen(false)}
                          className={`group flex items-center gap-3 px-2.5 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#0EA5C6]/12 dark:bg-[#35C6D8]/14 text-[#0EA5C6] dark:text-[#35C6D8]'
                              : 'text-[#69758A] dark:text-[#A5B1C5] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] hover:text-[#172033] dark:hover:text-[#F3F6FC]'
                          } ${collapsed ? 'justify-center' : ''}`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active
                                ? 'text-[#0EA5C6] dark:text-[#35C6D8]'
                                : 'text-[#69758A] dark:text-[#8E9DB5] group-hover:text-[#172033] dark:group-hover:text-[#F3F6FC]'
                            }`}
                            aria-hidden="true"
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Bottom privacy promise & user summary */}
        <div className="p-3 border-t border-[#E5EAF1] dark:border-[#1F2E47] shrink-0">
          {!collapsed ? (
            <div className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#16A34A] dark:text-[#25C78A]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Privacy Filter Active</span>
              </div>
              <p className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC] truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5] truncate">
                {orgSubtitle}
              </p>
            </div>
          ) : (
            <div
              title={`${displayName} · Privacy Filter Active`}
              className="mx-auto w-8 h-8 rounded-md bg-[#0EA5C6]/15 dark:bg-[#35C6D8]/15 text-[#0EA5C6] dark:text-[#35C6D8] flex items-center justify-center text-xs font-bold"
            >
              {displayName
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-[70px]' : 'w-[244px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
