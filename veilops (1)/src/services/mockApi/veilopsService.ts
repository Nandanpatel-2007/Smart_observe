import {
  ACTIVITY_AUDIT_RECORDS,
  AI_INSIGHTS,
  COLLECTORS,
  DATA_PROTECTION_RULES,
  HEALTH_TREND,
  INITIAL_INCIDENTS,
  ORGANIZATIONS,
  SERVERS,
} from '@/src/data/mock/veilopsData';

/**
 * Frontend service abstraction prepared for future integration with
 * the Python Local Collector and VEILOPS Cloud API.
 */
export const veilopsService = {
  getOrganizations: () => ORGANIZATIONS,
  getServers: (orgId: string | 'all') =>
    orgId === 'all' ? SERVERS : SERVERS.filter((s) => s.orgId === orgId),
  getCollectors: (orgId: string | 'all') =>
    orgId === 'all' ? COLLECTORS : COLLECTORS.filter((c) => c.orgId === orgId),
  getAIInsights: (orgId: string | 'all') =>
    orgId === 'all' ? AI_INSIGHTS : AI_INSIGHTS.filter((i) => i.orgId === orgId),
  getIncidents: (orgId: string | 'all') =>
    orgId === 'all' ? INITIAL_INCIDENTS : INITIAL_INCIDENTS.filter((i) => i.orgId === orgId),
  getDataProtectionRules: () => DATA_PROTECTION_RULES,
  getActivityAudit: (orgId: string | 'all') =>
    orgId === 'all'
      ? ACTIVITY_AUDIT_RECORDS
      : ACTIVITY_AUDIT_RECORDS.filter((r) => r.orgId === orgId),
  getHealthTrend: () => HEALTH_TREND,
};
