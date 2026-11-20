import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  FileCheck2,
  Filter,
  Lock,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { KpiCard } from '@/src/components/shared/KpiCard';
import { MonitoringErrorBanner } from '@/src/components/shared/MonitoringErrorBanner';

const PRIVACY_STEPS = [
  {
    step: '1',
    title: 'Data is collected locally',
    desc: 'The Tier 1 Local Collector gathers system health and activity inside your company network.',
    icon: Database,
  },
  {
    step: '2',
    title: 'Sensitive information is filtered',
    desc: 'Passwords, API keys, raw logs, and personal information are automatically removed locally.',
    icon: Filter,
  },
  {
    step: '3',
    title: 'Approved metadata is created',
    desc: 'Only safe numeric performance summaries (CPU, Memory, Disk, Health) are packaged.',
    icon: FileCheck2,
  },
  {
    step: '4',
    title: 'Only approved metadata is sent to the cloud',
    desc: 'VEILOPS Cloud receives safe summaries — never your private company files or secrets.',
    icon: Cloud,
  },
];

const STAYS_INSIDE = [
  { name: 'Passwords', detail: 'Employee and system passwords never leave your computers.' },
  { name: 'API keys', detail: 'Secret integration keys and tokens are stripped before leaving.' },
  { name: 'Raw logs', detail: 'Full application error logs and messages remain inside your network.' },
  { name: 'Personal information', detail: 'Customer names, emails, phone numbers, and patient IDs are blocked.' },
  { name: 'Sensitive files', detail: 'Company documents, databases, and internal records stay private.' },
];

const SENT_TO_CLOUD = [
  { name: 'CPU usage', detail: 'Processor load percentages.' },
  { name: 'Memory usage', detail: 'RAM usage percentages to spot memory growth early.' },
  { name: 'Disk usage', detail: 'Storage capacity percentages so servers do not run out of space.' },
  { name: 'System health', detail: 'Simple status indicators: Healthy, Needs Attention, or Critical.' },
  { name: 'Approved performance metrics', detail: 'Safe response times and alert summaries without private content.' },
];

export function PrivacyCenterPage() {
  const { demoMode } = useAuth();
  const { privacyMetrics, monitoringLoading, monitoringError, refreshMonitoring } =
    useVeilOps();
  const navigate = useNavigate();

  const hasActivity = privacyMetrics.hasPrivacyActivity;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Privacy Center"
        description="Monitor everything. Expose nothing sensitive. See exactly what stays inside your company and what goes to the cloud."
        meta={
          demoMode
            ? 'DEMO MODE · PRIVACY PROTECTION OVERVIEW'
            : 'PRIVACY ARCHITECTURE & VERIFIED STATS'
        }
        actions={
          <button
            type="button"
            onClick={() => navigate('/activity-audit')}
            className="px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020]"
          >
            View Activity Audit →
          </button>
        }
      />

      {!demoMode && monitoringError && (
        <MonitoringErrorBanner
          message={monitoringError}
          onRetry={refreshMonitoring}
          loading={monitoringLoading}
        />
      )}

      {!demoMode && !monitoringLoading && !hasActivity && !monitoringError && (
        <div className="p-4 rounded-lg bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-xs text-[#69758A] dark:text-[#A5B1C5]">
          Privacy monitoring statistics will appear when real collection activity begins.
        </div>
      )}

      {/* Privacy Activity & Blocked Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Sensitive Items Blocked (24h)"
          value={
            hasActivity && privacyMetrics.blocked24h !== null
              ? privacyMetrics.blocked24h.toLocaleString()
              : '—'
          }
          delta={hasActivity ? 'Stopped locally' : 'Awaiting activity'}
          deltaTone={hasActivity ? 'positive' : 'neutral'}
          detail="Passwords, keys, raw logs & personal data"
          icon={ShieldCheck}
        />
        <KpiCard
          title="Protected Items Filtered"
          value={
            hasActivity && privacyMetrics.protectedItemsFiltered !== null
              ? privacyMetrics.protectedItemsFiltered.toLocaleString()
              : '—'
          }
          delta={hasActivity ? undefined : 'No collector metrics yet'}
          deltaTone={hasActivity ? 'positive' : 'neutral'}
          detail="Across registered Tier 1 local collectors"
          icon={Lock}
        />
        <KpiCard
          title="Approved Summaries Sent"
          value={
            hasActivity && privacyMetrics.approvedSummariesSent !== null
              ? privacyMetrics.approvedSummariesSent.toLocaleString()
              : '—'
          }
          delta={hasActivity ? undefined : 'No uploads yet'}
          deltaTone="neutral"
          detail="Safe performance metrics only"
          icon={Cloud}
        />
      </div>

      {/* 4-Step Visual Diagram */}
      <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            How VEILOPS Protects Company Information
          </h2>
          <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
            Four simple steps ensure sensitive data never leaves your company environment
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {PRIVACY_STEPS.map((s, idx) => {
            const Icon = s.icon;
            return (
              <div key={s.step} className="flex items-stretch gap-2">
                <div className="flex-1 p-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="w-6 h-6 rounded-md bg-[#0EA5C6]/15 dark:bg-[#35C6D8]/15 text-[#0EA5C6] dark:text-[#35C6D8] flex items-center justify-center text-xs font-bold font-mono">
                      {s.step}
                    </span>
                    <Icon className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                  </div>
                  <h3 className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    {s.title}
                  </h3>
                  <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] leading-relaxed">
                    {s.desc}
                  </p>
                </div>
                {idx < PRIVACY_STEPS.length - 1 && (
                  <div className="hidden md:flex items-center text-[#69758A] dark:text-[#7E8CA6]">
                    <ArrowRight className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Two Clearly Separated Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#121D30] border border-[#DC2626]/25 dark:border-[#F06472]/25 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldX className="w-5 h-5 text-[#DC2626] dark:text-[#F06472]" />
            <div>
              <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Information that stays inside the company
              </h2>
              <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                Never uploaded to the VEILOPS Cloud
              </p>
            </div>
          </div>

          <ul className="space-y-2.5">
            {STAYS_INSIDE.map((item) => (
              <li
                key={item.name}
                className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]"
              >
                <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {item.name}
                </p>
                <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
                  {item.detail}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white dark:bg-[#121D30] border border-[#16A34A]/25 dark:border-[#25C78A]/25 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-[#25C78A]" />
            <div>
              <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Approved information sent to the cloud
              </h2>
              <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                Safe numeric metrics & health summaries only
              </p>
            </div>
          </div>

          <ul className="space-y-2.5">
            {SENT_TO_CLOUD.map((item) => (
              <li
                key={item.name}
                className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]"
              >
                <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {item.name}
                </p>
                <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
                  {item.detail}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
