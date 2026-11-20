import { useMemo } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { AI_INSIGHTS } from '@/src/data/mock/veilopsData';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { StatusBadge } from '@/src/components/shared/StatusBadge';

export function AIInsightsPage() {
  const { selectedOrgId, setSelectedIncidentId } = useVeilOps();

  const insights = useMemo(
    () =>
      selectedOrgId === 'all'
        ? AI_INSIGHTS
        : AI_INSIGHTS.filter((i) => i.orgId === selectedOrgId),
    [selectedOrgId]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Insights"
        description="Unusual activities detected across your systems, explained in plain language with clear next steps."
        meta={`${insights.length} SIMULATED AI INSIGHTS`}
      />

      {insights.length === 0 ? (
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-10 text-center">
          <p className="text-sm font-semibold">No unusual activity detected</p>
          <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-1">
            All monitored systems for this organization are behaving normally.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {insights.map((ins) => (
            <article
              key={ins.id}
              className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8] shrink-0 mt-1" />
                    <div>
                      <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {ins.title}
                      </h2>
                      <p className="text-xs text-[#69758A] dark:text-[#A5B1C5] mt-0.5">
                        {ins.detectedAt}
                      </p>
                    </div>
                  </div>
                  <StatusBadge label={ins.severity} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <p className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      What happened?
                    </p>
                    <p className="mt-1 text-[#69758A] dark:text-[#A5B1C5] leading-relaxed">
                      {ins.whatHappened}
                    </p>
                  </div>
                  <div className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <p className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      Why is it important?
                    </p>
                    <p className="mt-1 text-[#69758A] dark:text-[#A5B1C5] leading-relaxed">
                      {ins.whyImportant}
                    </p>
                  </div>
                  <div className="p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                    <p className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      Which system is affected?
                    </p>
                    <p className="mt-1 font-medium text-[#0EA5C6] dark:text-[#35C6D8]">
                      {ins.affectedSystem}
                    </p>
                  </div>
                  <div className="p-3 rounded-md bg-[#16A34A]/8 dark:bg-[#25C78A]/10 border border-[#16A34A]/20 dark:border-[#25C78A]/20">
                    <p className="font-semibold text-[#16A34A] dark:text-[#25C78A]">
                      What should the company do?
                    </p>
                    <p className="mt-1 text-[#172033] dark:text-[#F3F6FC] leading-relaxed">
                      {ins.whatToDo}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between text-xs">
                <span className="text-[#69758A] dark:text-[#A5B1C5]">
                  Simulated AI explanation (Demo)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIncidentId(ins.relatedIncidentId)}
                  className="inline-flex items-center gap-1 font-semibold text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
                >
                  View Related Incident <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
