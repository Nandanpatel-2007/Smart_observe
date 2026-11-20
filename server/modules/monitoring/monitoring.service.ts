import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '../../config/firebase.ts';
import type {
  AIInsightItem,
  ActivityAuditRecord,
  CollectorItem,
  DataProtectionRule,
  HealthTrendPoint,
  IncidentItem,
  IncidentStatus,
  ServerItem,
} from '../../../src/types/veilops.ts';
import {
  ServiceHttpError,
  isFirestoreUnavailableError,
  toFirestoreUnavailableError,
} from '../../utils/firestoreErrors.ts';

export interface MonitoringServiceDeps {
  getDb: () => Firestore;
}

const defaultDeps: MonitoringServiceDeps = {
  getDb: getAdminDb,
};

export interface PrivacyMetricsSummary {
  hasPrivacyActivity: boolean;
  blocked24h: number | null;
  protectedItemsFiltered: number | null;
  approvedSummariesSent: number | null;
}

export interface OrganizationMonitoringSnapshot {
  organizationId: string;
  hasTelemetry: boolean;
  servers: ServerItem[];
  collectors: CollectorItem[];
  incidents: IncidentItem[];
  aiInsights: AIInsightItem[];
  activityAudit: ActivityAuditRecord[];
  dataProtectionRules: DataProtectionRule[];
  healthTrend: HealthTrendPoint[];
  privacyMetrics: PrivacyMetricsSummary;
}

function mapDocs<T>(docs: Array<{ id: string; data: () => Record<string, unknown> }>): T[] {
  return docs.map((d) => ({
    id: d.id,
    ...d.data(),
  })) as T[];
}

/**
 * Retrieves real monitoring telemetry, collectors, incidents, AI insights,
 * data-protection policies, and audit logs strictly from Firestore under
 * `organizations/{organizationId}`. Never synthesizes or falls back to sample data.
 */
export async function getOrganizationMonitoringSnapshot(
  organizationId: string,
  deps: MonitoringServiceDeps = defaultDeps
): Promise<OrganizationMonitoringSnapshot> {
  try {
    const db = deps.getDb();
    const orgRef = db.collection('organizations').doc(organizationId);

    const [
      serversSnap,
      collectorsSnap,
      incidentsSnap,
      insightsSnap,
      auditSnap,
      rulesSnap,
      trendsSnap,
    ] = await Promise.all([
      orgRef.collection('servers').limit(100).get(),
      orgRef.collection('collectors').limit(100).get(),
      orgRef.collection('incidents').limit(100).get(),
      orgRef.collection('aiInsights').limit(100).get(),
      orgRef.collection('activityAudit').limit(100).get(),
      orgRef.collection('dataProtectionRules').limit(100).get(),
      orgRef.collection('healthTrends').limit(48).get(),
    ]);

    const servers = mapDocs<ServerItem>(serversSnap.docs);
    const collectors = mapDocs<CollectorItem>(collectorsSnap.docs);
    const incidents = mapDocs<IncidentItem>(incidentsSnap.docs);
    const aiInsights = mapDocs<AIInsightItem>(insightsSnap.docs);
    const activityAudit = mapDocs<ActivityAuditRecord>(auditSnap.docs);
    const dataProtectionRules = mapDocs<DataProtectionRule>(rulesSnap.docs);
    const healthTrend = mapDocs<HealthTrendPoint>(trendsSnap.docs);

    const hasTelemetry =
      servers.length > 0 ||
      collectors.length > 0 ||
      incidents.length > 0 ||
      aiInsights.length > 0 ||
      healthTrend.length > 0;

    const hasPrivacyActivity =
      collectors.length > 0 || activityAudit.length > 0 || dataProtectionRules.length > 0;

    const privacyMetrics: PrivacyMetricsSummary = hasPrivacyActivity
      ? {
          hasPrivacyActivity: true,
          blocked24h: dataProtectionRules
            .filter((r) => r.categoryType === 'Blocked')
            .reduce(
              (acc, r) => acc + (typeof r.itemsHandled24h === 'number' ? r.itemsHandled24h : 0),
              0
            ),
          protectedItemsFiltered: collectors.reduce(
            (acc, c) =>
              acc + (typeof c.protectedItemsCount === 'number' ? c.protectedItemsCount : 0),
            0
          ),
          approvedSummariesSent: collectors.reduce(
            (acc, c) =>
              acc + (typeof c.approvedSummariesSent === 'number' ? c.approvedSummariesSent : 0),
            0
          ),
        }
      : {
          hasPrivacyActivity: false,
          blocked24h: null,
          protectedItemsFiltered: null,
          approvedSummariesSent: null,
        };

    return {
      organizationId,
      hasTelemetry,
      servers,
      collectors,
      incidents,
      aiInsights,
      activityAudit,
      dataProtectionRules,
      healthTrend,
      privacyMetrics,
    };
  } catch (error) {
    if (error instanceof ServiceHttpError) {
      throw error;
    }
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}

export async function updateOrganizationIncidentStatus(
  organizationId: string,
  incidentId: string,
  status: IncidentStatus,
  actorUid: string,
  deps: MonitoringServiceDeps = defaultDeps
): Promise<IncidentItem> {
  try {
    const db = deps.getDb();
    const incidentRef = db
      .collection('organizations')
      .doc(organizationId)
      .collection('incidents')
      .doc(incidentId);

    const snap = await incidentRef.get();
    if (!snap.exists) {
      throw new ServiceHttpError(404, 'INCIDENT_NOT_FOUND', 'Incident record not found.');
    }

    const current = snap.data() as IncidentItem;
    const now = new Date().toISOString();
    const updatedHistory = [
      ...(Array.isArray(current.history) ? current.history : []),
      {
        time: now,
        message: `Status changed to ${status} by ${actorUid}.`,
      },
    ];

    const updated: IncidentItem = {
      ...current,
      id: snap.id,
      status,
      history: updatedHistory,
    };

    await incidentRef.set(updated, { merge: true });
    return updated;
  } catch (error) {
    if (error instanceof ServiceHttpError) {
      throw error;
    }
    if (isFirestoreUnavailableError(error)) {
      throw toFirestoreUnavailableError();
    }
    throw error;
  }
}
