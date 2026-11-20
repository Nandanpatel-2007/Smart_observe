import { Clock, Lightbulb, Sparkles } from 'lucide-react';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { IncidentStatus } from '@/src/types/veilops';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';
import { StatusBadge } from '@/src/components/shared/StatusBadge';

const STATUS_OPTIONS: IncidentStatus[] = ['Open', 'Investigating', 'Resolved'];

export function IncidentWorkspaceDrawer() {
  const {
    incidents,
    selectedIncidentId,
    setSelectedIncidentId,
    updateIncidentStatus,
  } = useVeilOps();

  const incident = incidents.find((i) => i.id === selectedIncidentId) ?? null;
  if (!incident) return null;

  return (
    <DetailDrawer
      open={Boolean(incident)}
      onClose={() => setSelectedIncidentId(null)}
      title={incident.title}
      subtitle={`${incident.id} · ${incident.affectedTarget} · Detected ${incident.detectedAt}`}
      widthClass="max-w-xl"
    >
      {/* Status & Severity Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
        <div className="flex items-center gap-2">
          <StatusBadge label={incident.severity} />
          <StatusBadge label={incident.status} />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
          {STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => updateIncidentStatus(incident.id, st)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                incident.status === st
                  ? 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] font-semibold'
                  : 'text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Problem Description */}
      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5]">
          Problem Description
        </h3>
        <p className="text-sm text-[#172033] dark:text-[#F3F6FC] leading-relaxed">
          {incident.description}
        </p>
      </div>

      {/* Related AI Insight */}
      <div className="p-4 rounded-lg bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0EA5C6] dark:text-[#35C6D8]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Related AI Insight</span>
        </div>
        <p className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
          {incident.relatedInsightTitle || 'No linked AI insight yet.'}
        </p>
      </div>

      {/* Possible Cause */}
      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5]">
          Possible Cause
        </h3>
        <p className="text-sm text-[#172033] dark:text-[#F3F6FC] leading-relaxed">
          {incident.possibleCause || 'Root cause analysis pending.'}
        </p>
      </div>

      {/* Recommended Solution */}
      <div className="p-4 rounded-lg bg-[#16A34A]/8 dark:bg-[#25C78A]/10 border border-[#16A34A]/25 dark:border-[#25C78A]/25 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#16A34A] dark:text-[#25C78A]">
          <Lightbulb className="w-4 h-4" />
          <span>Recommended Solution</span>
        </div>
        <p className="text-sm text-[#172033] dark:text-[#F3F6FC] leading-relaxed">
          {incident.recommendedSolution || 'No remediation steps recorded yet.'}
        </p>
      </div>

      {/* Incident History */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" />
          <span>Incident History</span>
        </h3>
        {Array.isArray(incident.history) && incident.history.length > 0 ? (
          <div className="space-y-2.5">
            {incident.history.map((entry, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 text-xs pb-2.5 border-b last:border-b-0 border-[#E5EAF1] dark:border-[#1F2E47]"
              >
                <span className="font-mono text-[#69758A] dark:text-[#A5B1C5] shrink-0 tabular-nums">
                  {entry.time}
                </span>
                <span className="text-[#172033] dark:text-[#F3F6FC]">{entry.message}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
            No incident history recorded yet.
          </p>
        )}
      </div>
    </DetailDrawer>
  );
}
