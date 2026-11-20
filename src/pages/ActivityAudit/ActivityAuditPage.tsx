import { useMemo, useState } from 'react';
import { ACTIVITY_AUDIT_RECORDS } from '@/src/data/mock/veilopsData';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { ActivityAuditRecord } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { ColumnDef, DataTable } from '@/src/components/shared/DataTable';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';

export function ActivityAuditPage() {
  const { selectedOrgId } = useVeilOps();
  const [decisionFilter, setDecisionFilter] = useState<'All' | 'Approved' | 'Blocked'>('All');
  const [selectedRecord, setSelectedRecord] = useState<ActivityAuditRecord | null>(null);

  const records = useMemo(() => {
    return ACTIVITY_AUDIT_RECORDS.filter((r) => {
      const matchOrg = selectedOrgId === 'all' || r.orgId === selectedOrgId;
      const matchDec = decisionFilter === 'All' || r.decision === decisionFilter;
      return matchOrg && matchDec;
    });
  }, [selectedOrgId, decisionFilter]);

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
        description="History of metadata transmission activity. Click any record to inspect what was sent or stopped locally."
        meta="SIMULATED DEMO RECORDS"
      />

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

      <DataTable
        data={records}
        columns={columns}
        rowKey={(r) => r.id}
        pageSize={10}
        onRowClick={(rec) => setSelectedRecord(rec)}
      />

      <DetailDrawer
        open={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title={selectedRecord ? `${selectedRecord.id} · Simulated Demo Record` : ''}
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
                Simulated Record Summary (Demo)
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
