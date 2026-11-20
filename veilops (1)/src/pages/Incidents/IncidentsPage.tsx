import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { IncidentItem } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { ColumnDef, DataTable } from '@/src/components/shared/DataTable';
import { StatusBadge } from '@/src/components/shared/StatusBadge';

export function IncidentsPage() {
  const { incidents, selectedOrgId, setSelectedIncidentId } = useVeilOps();
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      const matchOrg = selectedOrgId === 'all' || inc.orgId === selectedOrgId;
      const matchStatus = statusFilter === 'All' || inc.status === statusFilter;
      const matchQ =
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.affectedTarget.toLowerCase().includes(q) ||
        inc.id.toLowerCase().includes(q);
      return matchOrg && matchStatus && matchQ;
    });
  }, [incidents, selectedOrgId, statusFilter, search]);

  const columns: ColumnDef<IncidentItem>[] = [
    {
      key: 'title',
      header: 'Incident Title',
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">{r.title}</p>
          <p className="text-[11px] font-mono text-[#69758A] dark:text-[#A5B1C5]">{r.id}</p>
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      sortValue: (r) => r.severity,
      render: (r) => <StatusBadge label={r.severity} />,
    },
    {
      key: 'target',
      header: 'Affected Server or App',
      sortValue: (r) => r.affectedTarget,
      render: (r) => <span className="text-xs">{r.affectedTarget}</span>,
    },
    {
      key: 'time',
      header: 'Time Detected',
      render: (r) => (
        <span className="text-xs text-[#69758A] dark:text-[#A5B1C5]">{r.detectedAt}</span>
      ),
    },
    {
      key: 'status',
      header: 'Current Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incidents"
        description="All detected system problems. Click any incident to see its cause, recommended solution, and update its status."
        meta={`${filtered.length} INCIDENTS`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#69758A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search incidents or servers..."
            className="w-full h-9 pl-9 pr-3 text-xs rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] focus:outline-none focus:border-[#0EA5C6]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
          {['All', 'Open', 'Investigating', 'Resolved'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                statusFilter === st
                  ? 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] font-semibold'
                  : 'text-[#69758A] dark:text-[#A5B1C5]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id}
        pageSize={10}
        onRowClick={(inc) => setSelectedIncidentId(inc.id)}
      />
    </div>
  );
}
