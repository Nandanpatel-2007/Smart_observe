import {
  ACTIVITY_AUDIT_RECORDS,
  AI_INSIGHTS,
  COLLECTORS,
  DATA_PROTECTION_RULES,
  HEALTH_TREND,
  INITIAL_INCIDENTS,
  INITIAL_NOTIFICATIONS,
  ORGANIZATIONS,
  SERVERS,
} from '../data/mock/veilopsData.ts';
import type {
  AIInsightItem,
  ActivityAuditRecord,
  CollectorItem,
  DataProtectionRule,
  HealthTrendPoint,
  IncidentItem,
  NotificationItem,
  Organization,
  ServerItem,
} from '../types/veilops.ts';

export interface PrivacyMetricsView {
  hasPrivacyActivity: boolean;
  blocked24h: number | null;
  protectedItemsFiltered: number | null;
  approvedSummariesSent: number | null;
}

export interface MonitoringDataset {
  hasTelemetry: boolean;
  servers: ServerItem[];
  collectors: CollectorItem[];
  incidents: IncidentItem[];
  aiInsights: AIInsightItem[];
  activityAudit: ActivityAuditRecord[];
  dataProtectionRules: DataProtectionRule[];
  healthTrend: HealthTrendPoint[];
  notifications: NotificationItem[];
  privacyMetrics: PrivacyMetricsView;
  demoOrganizations: Organization[];
}

export interface ProductionMonitoringPayload {
  organizationId: string;
  hasTelemetry: boolean;
  servers: ServerItem[];
  collectors: CollectorItem[];
  incidents: IncidentItem[];
  aiInsights: AIInsightItem[];
  activityAudit: ActivityAuditRecord[];
  dataProtectionRules: DataProtectionRule[];
  healthTrend: HealthTrendPoint[];
  privacyMetrics: PrivacyMetricsView;
}

export const EMPTY_PRODUCTION_DATASET: MonitoringDataset = {
  hasTelemetry: false,
  servers: [],
  collectors: [],
  incidents: [],
  aiInsights: [],
  activityAudit: [],
  dataProtectionRules: [],
  healthTrend: [],
  notifications: [],
  privacyMetrics: {
    hasPrivacyActivity: false,
    blocked24h: null,
    protectedItemsFiltered: null,
    approvedSummariesSent: null,
  },
  demoOrganizations: [],
};

/**
 * Selects the active monitoring dataset.
 * - Demo datasets from veilopsData.ts are strictly isolated to `demoMode === true`.
 * - In authenticated production mode (`demoMode === false`), ONLY verified backend
 *   records are returned. Missing snapshots or API errors ALWAYS resolve to clean empty
 *   arrays — never mock fallbacks.
 */
export function selectMonitoringDataset(params: {
  demoMode: boolean;
  selectedOrgId: string | 'all';
  demoIncidents: IncidentItem[];
  demoNotifications: NotificationItem[];
  productionSnapshot: ProductionMonitoringPayload | null;
}): MonitoringDataset {
  if (params.demoMode) {
    const scope = params.selectedOrgId;
    const servers =
      scope === 'all' ? SERVERS : SERVERS.filter((s) => s.orgId === scope);
    const collectors =
      scope === 'all' ? COLLECTORS : COLLECTORS.filter((c) => c.orgId === scope);
    const incidents =
      scope === 'all'
        ? params.demoIncidents
        : params.demoIncidents.filter((i) => i.orgId === scope);
    const aiInsights =
      scope === 'all' ? AI_INSIGHTS : AI_INSIGHTS.filter((a) => a.orgId === scope);
    const activityAudit =
      scope === 'all'
        ? ACTIVITY_AUDIT_RECORDS
        : ACTIVITY_AUDIT_RECORDS.filter((r) => r.orgId === scope);

    const blocked24h = DATA_PROTECTION_RULES.filter((r) => r.categoryType === 'Blocked').reduce(
      (acc, r) => acc + r.itemsHandled24h,
      0
    );
    const protectedItemsFiltered = COLLECTORS.reduce(
      (acc, c) => acc + c.protectedItemsCount,
      0
    );
    const approvedSummariesSent = COLLECTORS.reduce(
      (acc, c) => acc + c.approvedSummariesSent,
      0
    );

    return {
      hasTelemetry: true,
      servers,
      collectors,
      incidents,
      aiInsights,
      activityAudit,
      dataProtectionRules: DATA_PROTECTION_RULES,
      healthTrend: HEALTH_TREND,
      notifications: params.demoNotifications,
      privacyMetrics: {
        hasPrivacyActivity: true,
        blocked24h,
        protectedItemsFiltered,
        approvedSummariesSent,
      },
      demoOrganizations: ORGANIZATIONS,
    };
  }

  // Production authenticated mode: strictly never fall back to Demo Mode data
  const snap = params.productionSnapshot;
  if (!snap) {
    return EMPTY_PRODUCTION_DATASET;
  }

  return {
    hasTelemetry: snap.hasTelemetry,
    servers: snap.servers,
    collectors: snap.collectors,
    incidents: snap.incidents,
    aiInsights: snap.aiInsights,
    activityAudit: snap.activityAudit,
    dataProtectionRules: snap.dataProtectionRules,
    healthTrend: snap.healthTrend,
    notifications: [],
    privacyMetrics: snap.privacyMetrics,
    demoOrganizations: [],
  };
}

export function createDemoInitialIncidents(): IncidentItem[] {
  return INITIAL_INCIDENTS;
}

export function createDemoInitialNotifications(): NotificationItem[] {
  return INITIAL_NOTIFICATIONS;
}
