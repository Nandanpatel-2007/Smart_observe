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
 * Demo-Mode-only frontend fixture service.
 * Authenticated production views fetch strictly from `/api/v1/organizations/:organizationId/monitoring`.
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
