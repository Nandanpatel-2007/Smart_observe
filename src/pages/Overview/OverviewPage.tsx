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
import { useAuth } from '@/src/context/AuthContext';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { KpiCard } from '@/src/components/shared/KpiCard';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { ChartCard } from '@/src/components/charts/ChartCard';
import { MonitoringErrorBanner } from '@/src/components/shared/MonitoringErrorBanner';

export function OverviewPage() {
  const { demoMode, profile } = useAuth();
  const {
    selectedOrg,
    servers,
    collectors,
    incidents,
    aiInsights,
    activityAudit,
    healthTrend,
    privacyMetrics,
    hasTelemetry,
    monitoringLoading,
    monitoringError,
    refreshMonitoring,
    setSelectedIncidentId,
  } = useVeilOps();
  const navigate = useNavigate();

  const attentionServers = servers.filter((s) => s.status !== 'Healthy').length;
  const openIncidents = incidents.filter((i) => i.status !== 'Resolved');
  const onlineCollectors = collectors.filter((c) => c.connectionStatus === 'Online').length;

  const healthPercent = useMemo(() => {
    if (servers.length === 0) return null;
    return Math.round(
      ((servers.filter((s) => s.status === 'Healthy').length +
        servers.filter((s) => s.status === 'Needs Attention').length * 0.6) /
        servers.length) *
        100
    );
  }, [servers]);

  const headlineTitle = demoMode
    ? selectedOrg
      ? `${selectedOrg.name} Overview`
      : 'System Overview'
    : profile?.organizationName
    ? `${profile.organizationName} Overview`
    : 'System Overview';

  const headlineSubtitle = useMemo(() => {
    if (!demoMode && !hasTelemetry) {
      return 'No infrastructure data available yet. Connect an authorized VEILOPS Local Collector to start monitoring.';
    }
    if (attentionServers === 0) {
      return 'Your infrastructure is healthy. All monitored servers are running smoothly.';
    }
    return `Your infrastructure is mostly healthy — ${attentionServers} ${
      attentionServers === 1 ? 'server needs' : 'servers need'
    } attention.${demoMode ? ' Simulated telemetry shown in Demo Mode.' : ''}`;
  }, [demoMode, hasTelemetry, attentionServers]);

  return (
    <div className="space-y-6">
      {/* Clear Welcome & Status Headline */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            {headlineTitle}
          </h1>
          <p className="mt-1 text-sm text-[#69758A] dark:text-[#A5B1C5]">{headlineSubtitle}</p>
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

      {!demoMode && monitoringError && (
        <MonitoringErrorBanner
          message={monitoringError}
          onRetry={refreshMonitoring}
          loading={monitoringLoading}
        />
      )}

      {/* 4 Core Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Infrastructure Health"
          value={healthPercent !== null ? `${healthPercent}%` : '—'}
          delta={
            healthPercent === null
              ? 'No data yet'
              : attentionServers === 0
              ? 'All Healthy'
              : `${attentionServers} need attention`
          }
          deltaTone={
            healthPercent === null ? 'neutral' : attentionServers === 0 ? 'positive' : 'negative'
          }
          detail={
            servers.length === 0
              ? 'No infrastructure data available yet.'
              : `${servers.length} computers & servers monitored`
          }
          icon={Server}
          onClick={() => navigate('/infrastructure')}
        />
        <KpiCard
          title="Active Incidents"
          value={openIncidents.length}
          delta={
            openIncidents.length === 0
              ? hasTelemetry || demoMode
                ? 'No open issues'
                : 'No incidents detected'
              : 'Review open items'
          }
          deltaTone={
            openIncidents.length === 0
              ? hasTelemetry || demoMode
                ? 'positive'
                : 'neutral'
              : 'negative'
          }
          detail={
            openIncidents.length === 0
              ? 'No incidents detected.'
              : 'Detected problems needing review'
          }
          icon={AlertTriangle}
          onClick={() => navigate('/incidents')}
        />
        <KpiCard
          title="Connected Collectors"
          value={`${onlineCollectors} / ${collectors.length}`}
          delta={
            collectors.length === 0
              ? 'None registered'
              : onlineCollectors === collectors.length
              ? 'All connected'
              : 'Check offline units'
          }
          deltaTone={
            collectors.length === 0
              ? 'neutral'
              : onlineCollectors === collectors.length
              ? 'positive'
              : 'neutral'
          }
          detail={
            demoMode
              ? 'Tier 1 local privacy collectors (Demo)'
              : collectors.length === 0
              ? 'No collectors connected yet.'
              : 'Verified Tier 1 local privacy collectors'
          }
          icon={Radio}
          onClick={() => navigate('/collectors')}
        />
        <KpiCard
          title="Privacy Protection Status"
          value={
            privacyMetrics.hasPrivacyActivity
              ? 'Active'
              : 'Awaiting Data'
          }
          delta={
            demoMode
              ? 'DEMO · Filtered'
              : privacyMetrics.hasPrivacyActivity
              ? `${(privacyMetrics.blocked24h ?? 0).toLocaleString()} blocked (24h)`
              : 'No collection yet'
          }
          deltaTone={privacyMetrics.hasPrivacyActivity ? 'positive' : 'neutral'}
          detail={
            privacyMetrics.hasPrivacyActivity
              ? 'Local privacy filtering active before cloud upload'
              : 'Privacy monitoring statistics will appear when real collection activity begins.'
          }
          icon={ShieldCheck}
          onClick={() => navigate('/privacy-center')}
        />
      </div>

      {/* Charts: Overall System Health & Infrastructure Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard
          title="Overall System Health"
          subtitle={
            demoMode
              ? 'Simple health score over the last 6 hours (Demo data)'
              : 'Verified system health trend from connected collectors'
          }
        >
          {healthTrend.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-dashed border-[#E5EAF1] dark:border-[#1F2E47]">
              <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                No infrastructure data available yet.
              </p>
              <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5] max-w-sm">
                Health score trends will appear once your Local Collector begins sending approved telemetry.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={healthTrend}>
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
          )}
        </ChartCard>

        <ChartCard
          title="Infrastructure Performance"
          subtitle={
            demoMode
              ? 'Average CPU, Memory, and Disk usage across company servers (%) — Demo data'
              : 'Average CPU, Memory, and Disk usage across company servers (%)'
          }
        >
          {healthTrend.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] border border-dashed border-[#E5EAF1] dark:border-[#1F2E47]">
              <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                No infrastructure data available yet.
              </p>
              <p className="mt-1 text-xs text-[#69758A] dark:text-[#A5B1C5] max-w-sm">
                CPU, memory, and disk averages will populate when servers report verified summaries.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={healthTrend}>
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
          )}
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
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-[#25C78A] shrink-0" />
                <span>No incidents detected.</span>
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
            {aiInsights.length === 0 ? (
              <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] text-xs text-[#69758A] dark:text-[#A5B1C5]">
                AI insights will appear after your infrastructure starts sending monitoring data.
              </div>
            ) : (
              aiInsights.slice(0, 3).map((ins) => (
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
              ))
            )}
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
            {activityAudit.length === 0 ? (
              <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#0E1628] text-xs text-[#69758A] dark:text-[#A5B1C5]">
                No audit activity recorded yet.
              </div>
            ) : (
              activityAudit.slice(0, 3).map((rec) => (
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
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
