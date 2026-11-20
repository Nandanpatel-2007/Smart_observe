import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Laptop,
  Radio,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import type { CollectorItem } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { KpiCard } from '@/src/components/shared/KpiCard';
import { ColumnDef, DataTable } from '@/src/components/shared/DataTable';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';
import { MonitoringErrorBanner } from '@/src/components/shared/MonitoringErrorBanner';

const ARCHITECTURE_STEPS = [
  {
    title: 'Company Computers',
    desc: 'Your servers and workplace computers generate system health and activity data.',
    icon: Laptop,
  },
  {
    title: 'Local Collector',
    desc: 'A lightweight Tier 1 software agent runs safely inside your company network.',
    icon: Radio,
  },
  {
    title: 'Privacy Filter',
    desc: 'Automatically removes passwords, API keys, raw logs, and personal information.',
    icon: ShieldCheck,
  },
  {
    title: 'Approved Metadata',
    desc: 'Creates clean, safe summaries like CPU %, memory %, and alert status.',
    icon: CheckCircle2,
  },
  {
    title: 'VEILOPS Cloud',
    desc: 'Receives only approved summaries so you can monitor everything safely.',
    icon: Cloud,
  },
];

export function CollectorsPage() {
  const { demoMode } = useAuth();
  const { collectors, monitoringLoading, monitoringError, refreshMonitoring } = useVeilOps();
  const [selectedCollector, setSelectedCollector] = useState<CollectorItem | null>(null);

  const online = collectors.filter((c) => c.connectionStatus === 'Online').length;
  const offline = collectors.filter((c) => c.connectionStatus === 'Offline').length;
  const attention = collectors.filter(
    (c) => c.connectionStatus === 'Needs Attention'
  ).length;

  const columns: ColumnDef<CollectorItem>[] = [
    {
      key: 'name',
      header: 'Collector Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">{r.name}</p>
          <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5]">{r.location}</p>
        </div>
      ),
    },
    {
      key: 'org',
      header: 'Organization',
      sortValue: (r) => r.orgName,
      render: (r) => <span className="text-xs">{r.orgName}</span>,
    },
    {
      key: 'conn',
      header: 'Connection Status',
      sortValue: (r) => r.connectionStatus,
      render: (r) => <StatusBadge label={r.connectionStatus} />,
    },
    {
      key: 'comm',
      header: 'Last Communication',
      render: (r) => (
        <span className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
          {r.lastCommunication}
        </span>
      ),
    },
    {
      key: 'health',
      header: 'Health Status',
      sortValue: (r) => r.healthStatus,
      render: (r) => <StatusBadge label={r.healthStatus} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tier 1 Local Collectors"
        description="Local collectors run inside your company network, filter out sensitive information, and send only approved health summaries."
        meta={demoMode ? 'DEMO MODE · SIMULATED COLLECTOR STATUS' : 'TIER 1 LOCAL COLLECTORS'}
      />

      {!demoMode && monitoringError && (
        <MonitoringErrorBanner
          message={monitoringError}
          onRetry={refreshMonitoring}
          loading={monitoringLoading}
        />
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Collectors" value={collectors.length} icon={Radio} />
        <KpiCard
          title="Online Collectors"
          value={online}
          deltaTone={collectors.length === 0 ? 'neutral' : 'positive'}
          icon={CheckCircle2}
        />
        <KpiCard
          title="Offline Collectors"
          value={offline}
          deltaTone={
            collectors.length === 0 ? 'neutral' : offline > 0 ? 'negative' : 'positive'
          }
          icon={XCircle}
        />
        <KpiCard
          title="Needing Attention"
          value={attention}
          deltaTone={
            collectors.length === 0 ? 'neutral' : attention > 0 ? 'negative' : 'positive'
          }
          icon={AlertTriangle}
        />
      </div>

      {/* Simple Visual Explanation Diagram */}
      <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            How Tier 1 Local Collectors Protect Your Data
          </h2>
          <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
            Company Computers → Local Collector → Privacy Filter → Approved Metadata → VEILOPS Cloud
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {ARCHITECTURE_STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="flex items-stretch gap-2">
                <div className="flex-1 p-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-2">
                  <div className="flex items-center justify-between">
                    <Icon className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                    <span className="text-[11px] font-mono text-[#69758A] dark:text-[#A5B1C5]">
                      Step {idx + 1}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    {step.title}
                  </p>
                  <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] leading-relaxed">
                    {step.desc}
                  </p>
                </div>
                {idx < ARCHITECTURE_STEPS.length - 1 && (
                  <div className="hidden md:flex items-center text-[#69758A] dark:text-[#7E8CA6]">
                    <ArrowRight className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {!demoMode && monitoringLoading ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg px-6 py-12 text-center text-xs text-[#69758A] dark:text-[#A5B1C5]">
          Loading registered collectors...
        </div>
      ) : (
        <DataTable
          data={collectors}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={8}
          onRowClick={(col) => setSelectedCollector(col)}
          emptyTitle="No collectors connected yet."
          emptyDescription="Your company must install and register its VEILOPS Local Collector inside your environment before approved health summaries can appear here."
        />
      )}

      <DetailDrawer
        open={Boolean(selectedCollector)}
        onClose={() => setSelectedCollector(null)}
        title={selectedCollector ? selectedCollector.name : ''}
        subtitle={
          selectedCollector
            ? `${selectedCollector.orgName} · ${selectedCollector.location}`
            : ''
        }
      >
        {selectedCollector && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-2">
              <StatusBadge label={selectedCollector.connectionStatus} />
              <StatusBadge label={selectedCollector.healthStatus} />
            </div>

            <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-xs leading-relaxed">
              {selectedCollector.note}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Sensitive Items Filtered Locally</span>
                <p className="text-lg font-mono font-semibold text-[#16A34A] dark:text-[#25C78A] mt-1 tabular-nums">
                  {selectedCollector.protectedItemsCount.toLocaleString()}
                </p>
              </div>
              <div className="p-3.5 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">Approved Summaries Sent</span>
                <p className="text-lg font-mono font-semibold mt-1 tabular-nums">
                  {selectedCollector.approvedSummariesSent.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="text-xs text-[#69758A] dark:text-[#A5B1C5] space-y-1">
              <p>Collector Version: {selectedCollector.version}</p>
              <p>Last Communication: {selectedCollector.lastCommunication}</p>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
