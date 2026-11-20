import { useMemo, useState } from 'react';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import type { ActivityAuditRecord } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { ColumnDef, DataTable } from '@/src/components/shared/DataTable';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';
import { MonitoringErrorBanner } from '@/src/components/shared/MonitoringErrorBanner';

export function ActivityAuditPage() {
  const { demoMode } = useAuth();
  const {
    activityAudit,
    monitoringLoading,
    monitoringError,
    refreshMonitoring,
  } = useVeilOps();
  const [decisionFilter, setDecisionFilter] = useState<'All' | 'Approved' | 'Blocked'>('All');
  const [selectedRecord, setSelectedRecord] = useState<ActivityAuditRecord | null>(null);

  const records = useMemo(() => {
    return activityAudit.filter((r) => {
      return decisionFilter === 'All' || r.decision === decisionFilter;
    });
  }, [activityAudit, decisionFilter]);

  const columns: ColumnDef<ActivityAuditRecord>[] = [
    {
      key: 'time',
      header: 'Date & Time',
      render: (r) => (
        <span className="text-xs text-[#69758A] dark:text-[#A5B1C5] tabular-nums">
          {r.dateTime}
        </span>
      ),
    },
    {
      key: 'collector',
      header: 'Collector',
      sortValue: (r) => r.collectorName,
      render: (r) => <span className="text-xs font-semibold">{r.collectorName}</span>,
    },
    {
      key: 'type',
      header: 'Type of Information',
      render: (r) => <span className="text-xs">{r.informationType}</span>,
    },
    {
      key: 'decision',
      header: 'Approved or Blocked',
      sortValue: (r) => r.decision,
      render: (r) => <StatusBadge label={r.decision} />,
    },
    {
      key: 'status',
      header: 'Transmission Status',
      render: (r) => <StatusBadge label={r.transmissionStatus} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Audit"
        description="History of verified metadata transmission approvals and local filtering blocks."
        meta={
          demoMode ? 'DEMO · SIMULATED DEMO RECORDS' : `${records.length} AUDIT RECORDS`
        }
      />

      {!demoMode && monitoringError && (
        <MonitoringErrorBanner
          message={monitoringError}
          onRetry={refreshMonitoring}
          loading={monitoringLoading}
        />
      )}

      <div className="flex items-center gap-1 p-1 w-fit rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
        {(['All', 'Approved', 'Blocked'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setDecisionFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              decisionFilter === tab
                ? 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] font-semibold'
                : 'text-[#69758A] dark:text-[#A5B1C5]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {!demoMode && monitoringLoading ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg px-6 py-12 text-center text-xs text-[#69758A] dark:text-[#A5B1C5]">
          Loading audit activity records...
        </div>
      ) : (
        <DataTable
          data={records}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={10}
          onRowClick={(rec) => setSelectedRecord(rec)}
          emptyTitle={
            decisionFilter === 'All'
              ? 'No audit activity recorded yet.'
              : `No ${decisionFilter.toLowerCase()} audit records.`
          }
          emptyDescription="Real privacy filtering and approved transmission records will appear here once an authorized Local Collector sends activity."
        />
      )}

      <DetailDrawer
        open={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title={
          selectedRecord
            ? demoMode
              ? `${selectedRecord.id} · Simulated Demo Record`
              : `${selectedRecord.id} · Verified Audit Record`
            : ''
        }
        subtitle={
          selectedRecord
            ? `${selectedRecord.dateTime} · ${selectedRecord.collectorName}`
            : ''
        }
      >
        {selectedRecord && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <StatusBadge label={selectedRecord.decision} />
              <StatusBadge label={selectedRecord.transmissionStatus} />
            </div>
            <p className="text-sm text-[#172033] dark:text-[#F3F6FC] leading-relaxed">
              {selectedRecord.details}
            </p>
            <div>
              <p className="font-semibold text-[#69758A] dark:text-[#A5B1C5] mb-2">
                {demoMode ? 'Simulated Record Summary (Demo)' : 'Verified Record Summary'}
              </p>
              <pre className="p-3.5 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] font-mono text-xs overflow-x-auto">
                {JSON.stringify(selectedRecord.sampleFields, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
