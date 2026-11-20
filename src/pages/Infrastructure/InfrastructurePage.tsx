import { useMemo, useState } from 'react';
import { Search, Server } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import type { ServerItem } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { ColumnDef, DataTable } from '@/src/components/shared/DataTable';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';
import { MonitoringErrorBanner } from '@/src/components/shared/MonitoringErrorBanner';

export function InfrastructurePage() {
  const { demoMode } = useAuth();
  const { servers: sourceServers, monitoringLoading, monitoringError, refreshMonitoring } =
    useVeilOps();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedServer, setSelectedServer] = useState<ServerItem | null>(null);

  const servers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceServers.filter((s) => {
      const matchStatus = statusFilter === 'All' || s.status === statusFilter;
      const matchQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q);
      return matchStatus && matchQ;
    });
  }, [sourceServers, search, statusFilter]);

  const columns: ColumnDef<ServerItem>[] = [
    {
      key: 'name',
      header: 'Server Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">{r.name}</p>
          <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5]">
            {r.role} · {r.orgName}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
    {
      key: 'cpu',
      header: 'CPU Usage',
      align: 'right',
      sortValue: (r) => r.cpuUsage,
      render: (r) => (
        <span
          className={`font-mono text-xs font-semibold ${
            r.cpuUsage >= 85
              ? 'text-[#DC2626] dark:text-[#F06472]'
              : r.cpuUsage >= 70
              ? 'text-[#D97706] dark:text-[#F4B740]'
              : ''
          }`}
        >
          {r.cpuUsage}%
        </span>
      ),
    },
    {
      key: 'memory',
      header: 'Memory Usage',
      align: 'right',
      sortValue: (r) => r.memoryUsage,
      render: (r) => <span className="font-mono text-xs">{r.memoryUsage}%</span>,
    },
    {
      key: 'disk',
      header: 'Disk Usage',
      align: 'right',
      sortValue: (r) => r.diskUsage,
      render: (r) => <span className="font-mono text-xs">{r.diskUsage}%</span>,
    },
    {
      key: 'updated',
      header: 'Last Updated',
      align: 'right',
      render: (r) => (
        <span className="text-xs text-[#69758A] dark:text-[#A5B1C5]">{r.lastUpdated}</span>
      ),
    },
  ];

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'All';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Infrastructure"
        description="Monitored company servers and computers reporting approved summaries through Local Collectors."
        meta={
          demoMode
            ? `DEMO · ${servers.length} SERVERS SHOWN`
            : `${servers.length} MONITORED SERVERS`
        }
      />

      {!demoMode && monitoringError && (
        <MonitoringErrorBanner
          message={monitoringError}
          onRetry={refreshMonitoring}
          loading={monitoringLoading}
        />
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#69758A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search servers by name or role..."
            className="w-full h-9 pl-9 pr-3 text-xs rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] focus:outline-none focus:border-[#0EA5C6]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
          {['All', 'Healthy', 'Needs Attention', 'Critical'].map((st) => (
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

      {!demoMode && monitoringLoading ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg px-6 py-12 text-center text-xs text-[#69758A] dark:text-[#A5B1C5]">
          Loading verified infrastructure telemetry...
        </div>
      ) : (
        <DataTable
          data={servers}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={10}
          onRowClick={(srv) => setSelectedServer(srv)}
          emptyTitle={hasFilters ? 'No matching servers' : 'No monitored infrastructure connected.'}
          emptyDescription={
            hasFilters
              ? "Try clearing your search or selecting 'All' statuses."
              : 'Install and register an authorized VEILOPS Tier 1 Local Collector to begin reporting approved server metrics.'
          }
        />
      )}

      {/* Server Detail Panel */}
      <DetailDrawer
        open={Boolean(selectedServer)}
        onClose={() => setSelectedServer(null)}
        title={selectedServer ? selectedServer.name : ''}
        subtitle={
          selectedServer
            ? `${selectedServer.orgName} · ${selectedServer.location}`
            : ''
        }
      >
        {selectedServer && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <StatusBadge label={selectedServer.status} />
              <span className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                Updated {selectedServer.lastUpdated}
              </span>
            </div>

            <div className="p-4 rounded-lg bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-sm">
              {selectedServer.summaryNote}
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'CPU Usage', val: selectedServer.cpuUsage },
                { label: 'Memory Usage', val: selectedServer.memoryUsage },
                { label: 'Disk Usage', val: selectedServer.diskUsage },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3.5 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]"
                >
                  <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">{m.label}</p>
                  <p className="text-xl font-mono font-semibold tabular-nums mt-1">{m.val}%</p>
                  <div className="w-full h-1.5 bg-[#E5EAF1] dark:bg-[#1F2E47] rounded-full mt-2 overflow-hidden">
                    <div
                      className={`h-full ${
                        m.val >= 85
                          ? 'bg-[#DC2626] dark:bg-[#F06472]'
                          : m.val >= 70
                          ? 'bg-[#D97706] dark:bg-[#F4B740]'
                          : 'bg-[#16A34A] dark:bg-[#25C78A]'
                      }`}
                      style={{ width: `${m.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Server className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                <span>System Information</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[#69758A] dark:text-[#A5B1C5]">
                <span>Role: {selectedServer.role}</span>
                <span>OS: {selectedServer.operatingSystem}</span>
                <span>Location: {selectedServer.location}</span>
                <span>Protected by: {selectedServer.collectorName}</span>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
