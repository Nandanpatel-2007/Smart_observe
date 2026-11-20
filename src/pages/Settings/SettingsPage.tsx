import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { PageHeader } from '@/src/components/shared/PageHeader';

export function SettingsPage() {
  const { demoMode } = useAuth();
  const { theme, setTheme, preferences, updatePreferences } = useVeilOps();
  const [displayName, setDisplayName] = useState(preferences.displayName);
  const [email, setEmail] = useState(preferences.email);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your account details, light or dark theme, and display preferences."
        meta={demoMode ? 'DEMO MODE · SAVED LOCALLY' : 'ACCOUNT & DISPLAY SETTINGS'}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Profile Settings */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            {demoMode ? 'Profile Settings (Demo)' : 'Verified Account Profile'}
          </h2>
          {demoMode ? (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Full Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Work Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
              </div>
              <button
                type="button"
                onClick={() => updatePreferences({ displayName, email })}
                className="px-4 py-2 rounded-md bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] font-semibold"
              >
                Save Profile
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Full Name</span>
                <p className="text-sm font-medium mt-0.5 text-[#172033] dark:text-[#F3F6FC]">
                  {preferences.displayName || '—'}
                </p>
              </div>
              <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Work Email</span>
                <p className="text-sm font-medium mt-0.5 text-[#172033] dark:text-[#F3F6FC]">
                  {preferences.email || '—'}
                </p>
              </div>
              <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Verified Role</span>
                <p className="text-sm font-medium mt-0.5 text-[#172033] dark:text-[#F3F6FC]">
                  {preferences.roleLabel}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Theme Selection */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Theme Selection
            </h2>
            <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
              Choose dark navy mode or clean light mode.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-md border text-xs font-medium ${
                theme === 'dark'
                  ? 'border-[#35C6D8] bg-[#35C6D8]/12 text-[#35C6D8]'
                  : 'border-[#E5EAF1] dark:border-[#1F2E47]'
              }`}
            >
              <Moon className="w-4 h-4" />
              Dark Mode
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-md border text-xs font-medium ${
                theme === 'light'
                  ? 'border-[#0EA5C6] bg-[#0EA5C6]/10 text-[#0EA5C6]'
                  : 'border-[#E5EAF1] dark:border-[#1F2E47]'
              }`}
            >
              <Sun className="w-4 h-4" />
              Light Mode
            </button>
          </div>
        </section>

        {/* Notification Preferences */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Notification Preferences
          </h2>
          {[
            {
              key: 'emailAlerts' as const,
              title: 'Email Alerts for New Incidents',
              desc: 'Receive an email when a server needs attention.',
            },
            {
              key: 'privacyAlerts' as const,
              title: 'Privacy Block Notifications',
              desc: 'Notify when a local collector blocks sensitive information.',
            },
            {
              key: 'dailySummary' as const,
              title: 'Daily Health Summary',
              desc: 'Send one simple morning summary of system health.',
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] cursor-pointer"
            >
              <div>
                <p className="font-semibold">{item.title}</p>
                <p className="text-[#69758A] dark:text-[#A5B1C5] mt-0.5">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={preferences[item.key]}
                onChange={(e) => updatePreferences({ [item.key]: e.target.checked })}
                className="w-4 h-4 accent-[#35C6D8]"
              />
            </label>
          ))}
        </section>

        {/* Application Preferences */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Application Preferences
          </h2>
          <div>
            <label className="block font-medium mb-1">Default Landing Page</label>
            <select
              value={preferences.startPage}
              onChange={(e) => updatePreferences({ startPage: e.target.value })}
              className="w-full h-9 px-3 rounded border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
            >
              <option value="/">Overview</option>
              <option value="/infrastructure">Infrastructure</option>
              <option value="/incidents">Incidents</option>
              <option value="/privacy-center">Privacy Center</option>
            </select>
          </div>
          <label className="flex items-center justify-between p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] cursor-pointer">
            <div>
              <p className="font-semibold">Compact Table View</p>
              <p className="text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
                Display tighter rows in infrastructure and audit tables.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.compactView}
              onChange={(e) => updatePreferences({ compactView: e.target.checked })}
              className="w-4 h-4 accent-[#35C6D8]"
            />
          </label>
        </section>
      </div>
    </div>
  );
}
