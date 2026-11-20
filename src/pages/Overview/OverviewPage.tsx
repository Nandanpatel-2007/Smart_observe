import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Radio,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ACTIVITY_AUDIT_RECORDS,
  AI_INSIGHTS,
  COLLECTORS,
  HEALTH_TREND,
  SERVERS,
} from '@/src/data/mock/veilopsData';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { KpiCard } from '@/src/components/shared/KpiCard';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { ChartCard } from '@/src/components/charts/ChartCard';

export function OverviewPage() {
  const { selectedOrgId, selectedOrg, incidents, setSelectedIncidentId } = useVeilOps();
  const navigate = useNavigate();

  const servers = useMemo(
    () => (selectedOrgId === 'all' ? SERVERS : SERVERS.filter((s) => s.orgId === selectedOrgId)),
    [selectedOrgId]
  );
  const collectors = useMemo(
    () =>
      selectedOrgId === 'all' ? COLLECTORS : COLLECTORS.filter((c) => c.orgId === selectedOrgId),
    [selectedOrgId]
  );
  const scopedIncidents = useMemo(
    () =>
      selectedOrgId === 'all' ? incidents : incidents.filter((i) => i.orgId === selectedOrgId),
    [incidents, selectedOrgId]
  );
  const insights = useMemo(
    () =>
      selectedOrgId === 'all' ? AI_INSIGHTS : AI_INSIGHTS.filter((a) => a.orgId === selectedOrgId),
    [selectedOrgId]
  );
  const recentAudit = useMemo(
    () =>
      selectedOrgId === 'all'
        ? ACTIVITY_AUDIT_RECORDS
        : ACTIVITY_AUDIT_RECORDS.filter((r) => r.orgId === selectedOrgId),
    [selectedOrgId]
  );

  const attentionServers = servers.filter((s) => s.status !== 'Healthy').length;
  const openIncidents = scopedIncidents.filter((i) => i.status !== 'Resolved');
  const onlineCollectors = collectors.filter((c) => c.connectionStatus === 'Online').length;
  const healthPercent = servers.length
    ? Math.round(
        ((servers.filter((s) => s.status === 'Healthy').length +
          servers.filter((s) => s.status === 'Needs Attention').length * 0.6) /
          servers.length) *
          100
      )
    : 100;

  return (
    <div className="space-y-6">
      {/* Clear Welcome & Status Headline */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            {selectedOrg ? `${selectedOrg.name} Overview` : 'System Overview'}
          </h1>
          <p className="mt-1 text-sm text-[#69758A] dark:text-[#A5B1C5]">
            {attentionServers === 0
              ? 'Your infrastructure is healthy. All monitored servers are running smoothly.'
              : `Your infrastructure is mostly healthy — ${attentionServers} ${
                  attentionServers === 1 ? 'server needs' : 'servers need'
                } attention. All sensitive data protection checks passed in this demo.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/privacy-center')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#16A34A]/10 dark:bg-[#25C78A]/12 border border-[#16A34A]/25 dark:border-[#25C78A]/25 text-xs font-semibold text-[#16A34A] dark:text-[#25C78A] whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-4 h-4" />
          Monitor Everything · Expose Nothing Sensitive
        </button>
      </div>

      {/* 4 Core Summary Cards answering the 4 main questions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Infrastructure Health"
          value={`${healthPercent}%`}
          delta={attentionServers === 0 ? 'All Healthy' : `${attentionServers} need attention`}
          deltaTone={attentionServers === 0 ? 'positive' : 'negative'}
          detail={`${servers.length} computers & servers monitored`}
          icon={Server}
          onClick={() => navigate('/infrastructure')}
        />
        <KpiCard
          title="Active Incidents"
          value={openIncidents.length}
          delta={openIncidents.length === 0 ? 'No open issues' : 'Review open items'}
          deltaTone={openIncidents.length === 0 ? 'positive' : 'negative'}
          detail="Detected problems needing review"
          icon={AlertTriangle}
          onClick={() => navigate('/incidents')}
        />
        <KpiCard
          title="Connected Collectors"
          value={`${onlineCollectors} / ${collectors.length}`}
          delta={onlineCollectors === collectors.length ? 'All connected' : 'Check offline units'}
          deltaTone={onlineCollectors === collectors.length ? 'positive' : 'neutral'}
          detail="Tier 1 local privacy collectors (Demo)"
          icon={Radio}
          onClick={() => navigate('/collectors')}
        />
        <KpiCard
          title="Privacy Protection Status"
          value="Protected"
          delta="100% Filtered"
          deltaTone="positive"
          detail="All sensitive data protection checks passed"
          icon={ShieldCheck}
          onClick={() => navigate('/privacy-center')}
        />
      </div>

      {/* Charts: Overall System Health & Infrastructure Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard
          title="Overall System Health"
          subtitle="Simple health score over the last 6 hours (Demo data)"
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={HEALTH_TREND}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#8E9DB5' }} />
              <YAxis domain={[85, 100]} tick={{ fontSize: 11, fill: '#8E9DB5' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#121D30',
                  borderColor: '#1F2E47',
                  color: '#F3F6FC',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="healthScore"
                name="Health Score (%)"
                stroke="#35C6D8"
                fill="#35C6D8"
                fillOpacity={0.18}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Infrastructure Performance"
          subtitle="Average CPU, Memory, and Disk usage across company servers (%)"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={HEALTH_TREND}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#8E9DB5' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#8E9DB5' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#121D30',
                  borderColor: '#1F2E47',
                  color: '#F3F6FC',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="cpuAvg" name="CPU %" stroke="#35C6D8" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="memoryAvg" name="Memory %" stroke="#648BFF" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="diskAvg" name="Disk %" stroke="#F4B740" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Bottom 3 Columns: Recent Alerts, AI Recommendations, Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Alerts */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Recent Alerts
            </h2>
            <button
              type="button"
              onClick={() => navigate('/incidents')}
              className="text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:underline inline-flex items-center gap-1"
            >
              All incidents <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-3 flex-1">
            {openIncidents.length === 0 ? (
              <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] text-xs text-[#69758A] dark:text-[#A5B1C5] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-[#25C78A]" />
                No active alerts right now.
              </div>
            ) : (
              openIncidents.slice(0, 3).map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => setSelectedIncidentId(inc.id)}
                  className="w-full text-left p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] hover:border-[#0EA5C6]/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
                      {inc.title}
                    </span>
                    <StatusBadge label={inc.severity} showIcon={false} />
                  </div>
                  <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5]">
                    {inc.affectedTarget} · {inc.detectedAt}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>

        {/* AI Recommendations */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
              AI Recommendations
            </h2>
            <button
              type="button"
              onClick={() => navigate('/ai-insights')}
              className="text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:underline inline-flex items-center gap-1"
            >
              View insights <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-3 flex-1">
            {insights.slice(0, 3).map((ins) => (
              <button
                key={ins.id}
                type="button"
                onClick={() => navigate('/ai-insights')}
                className="w-full text-left p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] hover:border-[#0EA5C6]/50 transition-colors"
              >
                <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {ins.title}
                </p>
                <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5] line-clamp-2">
                  {ins.whatToDo}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Recent Activity */}
        <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Recent Privacy & Activity
            </h2>
            <button
              type="button"
              onClick={() => navigate('/activity-audit')}
              className="text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:underline inline-flex items-center gap-1"
            >
              Audit log <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-3 flex-1">
            {recentAudit.slice(0, 3).map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => navigate('/activity-audit')}
                className="w-full text-left p-3 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47] hover:border-[#0EA5C6]/50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC] truncate">
                    {rec.collectorName}
                  </span>
                  <StatusBadge label={rec.decision} showIcon={false} />
                </div>
                <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5] truncate">
                  {rec.informationType}
                </p>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
