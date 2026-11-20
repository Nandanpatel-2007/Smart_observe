export type HealthStatus = 'Healthy' | 'Needs Attention' | 'Critical';

export type CollectorConnectionStatus = 'Online' | 'Offline' | 'Needs Attention';

export type IncidentStatus = 'Open' | 'Investigating' | 'Resolved';

export type IncidentSeverity = 'Critical' | 'Warning' | 'Low';

export interface Organization {
  id: string;
  name: string;
  industry: string;
  location: string;
  serverCount: number;
  collectorCount: number;
  infrastructureHealth: number;
  activeIncidents: number;
}

export interface ServerItem {
  id: string;
  name: string;
  role: string;
  orgId: string;
  orgName: string;
  status: HealthStatus;
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  lastUpdated: string;
  operatingSystem: string;
  location: string;
  collectorName: string;
  summaryNote: string;
}

export interface CollectorItem {
  id: string;
  name: string;
  orgId: string;
  orgName: string;
  connectionStatus: CollectorConnectionStatus;
  lastCommunication: string;
  healthStatus: HealthStatus;
  location: string;
  version: string;
  protectedItemsCount: number;
  approvedSummariesSent: number;
  note: string;
}

export interface AIInsightItem {
  id: string;
  title: string;
  orgId: string;
  severity: IncidentSeverity;
  affectedSystem: string;
  detectedAt: string;
  whatHappened: string;
  whyImportant: string;
  whatToDo: string;
  relatedIncidentId: string;
}

export interface IncidentItem {
  id: string;
  title: string;
  orgId: string;
  severity: IncidentSeverity;
  affectedTarget: string;
  detectedAt: string;
  status: IncidentStatus;
  description: string;
  relatedInsightTitle: string;
  possibleCause: string;
  recommendedSolution: string;
  history: { time: string; message: string }[];
}

export interface DataProtectionRule {
  id: string;
  title: string;
  categoryType: 'Approved' | 'Blocked';
  examples: string;
  policyStatus: 'Active' | 'Paused';
  lastUpdated: string;
  itemsHandled24h: number;
}

export interface ActivityAuditRecord {
  id: string;
  dateTime: string;
  orgId: string;
  collectorName: string;
  informationType: string;
  decision: 'Approved' | 'Blocked';
  transmissionStatus: 'Sent to Cloud' | 'Stopped Locally';
  details: string;
  sampleFields: Record<string, string | number | boolean>;
}

export interface HealthTrendPoint {
  time: string;
  healthScore: number;
  cpuAvg: number;
  memoryAvg: number;
  diskAvg: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  route: string;
}
