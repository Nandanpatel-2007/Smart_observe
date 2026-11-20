import { Building2, Check, Radio, Server } from 'lucide-react';
import { ORGANIZATIONS } from '@/src/data/mock/veilopsData';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { PageHeader } from '@/src/components/shared/PageHeader';

export function OrganizationsPage() {
  const { selectedOrgId, setSelectedOrgId, pushToast } = useVeilOps();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organizations"
        description="Companies registered on the VEILOPS platform. Select an organization to filter all dashboards to that company."
        meta={`${ORGANIZATIONS.length} DEMO ORGANIZATIONS`}
        actions={
          selectedOrgId !== 'all' ? (
            <button
              type="button"
              onClick={() => {
                setSelectedOrgId('all');
                pushToast({ title: 'Showing all organizations', type: 'info' });
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#E5EAF1] dark:border-[#1F2E47]"
            >
              Show All Organizations
            </button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {ORGANIZATIONS.map((org) => {
          const isActive = selectedOrgId === org.id;
          return (
            <div
              key={org.id}
              className={`bg-white dark:bg-[#121D30] border rounded-lg p-5 flex flex-col justify-between gap-4 ${
                isActive
                  ? 'border-[#0EA5C6] dark:border-[#35C6D8]'
                  : 'border-[#E5EAF1] dark:border-[#1F2E47]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                    <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      {org.name}
                    </h2>
                  </div>
                </div>
                <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                  {org.industry} · {org.location}
                </p>

                <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1">
                      <Server className="w-3 h-3" /> Servers
                    </span>
                    <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                      {org.serverCount}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <span className="text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1">
                      <Radio className="w-3 h-3" /> Collectors
                    </span>
                    <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                      {org.collectorCount}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <span className="text-[#69758A] dark:text-[#A5B1C5]">Infra Health</span>
                    <p className="text-base font-mono font-semibold text-[#16A34A] dark:text-[#25C78A] mt-0.5 tabular-nums">
                      {org.infrastructureHealth}%
                    </p>
                  </div>
                  <div className="p-3 rounded bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <span className="text-[#69758A] dark:text-[#A5B1C5]">Active Incidents</span>
                    <p className="text-base font-mono font-semibold mt-0.5 tabular-nums">
                      {org.activeIncidents}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedOrgId(isActive ? 'all' : org.id);
                  pushToast({
                    title: isActive
                      ? 'Switched to All Organizations'
                      : `Viewing ${org.name}`,
                    type: 'success',
                  });
                }}
                className={`w-full py-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  isActive
                    ? 'bg-[#16A34A]/15 text-[#16A34A] dark:text-[#25C78A]'
                    : 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020]'
                }`}
              >
                {isActive && <Check className="w-3.5 h-3.5" />}
                {isActive ? 'Currently Selected (Click to Reset)' : 'View Organization'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
