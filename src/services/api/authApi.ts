import { getCurrentIdToken } from '../firebase/authService';
import type {
  AdminOrganizationItem,
  AdminRegistrationItem,
  AuthUserProfile,
  OrganizationsVisibilityResponse,
  RegisterOrganizationApiPayload,
  RegistrationStatusResponse,
} from '@/src/types/auth';
import type { ProductionMonitoringPayload } from '@/src/context/monitoringDataSelector';
import type { IncidentItem, IncidentStatus } from '@/src/types/veilops';

export interface ApiErrorIssue {
  field: string;
  message: string;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  issues?: ApiErrorIssue[];

  constructor(status: number, code: string, message: string, issues?: ApiErrorIssue[]) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

async function authorizedFetch<T>(
  path: string,
  options: RequestInit = {},
  explicitToken?: string
): Promise<T> {
  const token = explicitToken ?? (await getCurrentIdToken(false));
  if (!token) {
    throw new ApiClientError(
      401,
      'MISSING_AUTH_TOKEN',
      'Your session has expired. Please sign in again.'
    );
  }

  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errObj = payload?.error;
    throw new ApiClientError(
      response.status,
      errObj?.code || 'API_REQUEST_FAILED',
      errObj?.message || `Request failed with status ${response.status}.`,
      errObj?.issues
    );
  }

  return payload as T;
}

export async function fetchAuthMe(
  explicitToken?: string
): Promise<{ authenticated: boolean; projectId: string; user: AuthUserProfile }> {
  return authorizedFetch('/api/v1/auth/me', { method: 'GET' }, explicitToken);
}

export async function fetchVisibleOrganizations(): Promise<OrganizationsVisibilityResponse> {
  return authorizedFetch('/api/v1/organizations', { method: 'GET' });
}

export async function submitOrganizationRegistration(
  data: RegisterOrganizationApiPayload,
  explicitToken?: string
): Promise<{
  message: string;
  registration: {
    id: string;
    companyLegalName: string;
    status: string;
    submittedAt: string;
  };
}> {
  return authorizedFetch(
    '/api/v1/auth/register-organization',
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    explicitToken
  );
}

export async function fetchRegistrationStatus(
  explicitToken?: string
): Promise<RegistrationStatusResponse> {
  return authorizedFetch('/api/v1/auth/registration-status', { method: 'GET' }, explicitToken);
}

export async function fetchAdminRegistrations(): Promise<{
  registrations: AdminRegistrationItem[];
}> {
  return authorizedFetch('/api/v1/admin/organizations/registrations', { method: 'GET' });
}

export async function fetchAdminOrganizations(): Promise<{
  organizations: AdminOrganizationItem[];
}> {
  return authorizedFetch('/api/v1/admin/organizations', { method: 'GET' });
}

export async function approveRegistration(registrationId: string): Promise<{
  message: string;
  organization: AdminOrganizationItem;
  registration: AdminRegistrationItem;
}> {
  return authorizedFetch(
    `/api/v1/admin/organizations/registrations/${encodeURIComponent(registrationId)}/approve`,
    { method: 'POST' }
  );
}

export async function rejectRegistration(
  registrationId: string,
  reason: string
): Promise<{
  message: string;
  registration: AdminRegistrationItem;
}> {
  return authorizedFetch(
    `/api/v1/admin/organizations/registrations/${encodeURIComponent(registrationId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export async function suspendOrganization(
  organizationId: string,
  reason?: string
): Promise<{
  message: string;
  organization: AdminOrganizationItem;
}> {
  return authorizedFetch(
    `/api/v1/admin/organizations/${encodeURIComponent(organizationId)}/suspend`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export async function activateOrganization(organizationId: string): Promise<{
  message: string;
  organization: AdminOrganizationItem;
}> {
  return authorizedFetch(
    `/api/v1/admin/organizations/${encodeURIComponent(organizationId)}/activate`,
    { method: 'POST' }
  );
}

export async function syncOrganizationClaims(organizationId: string): Promise<{
  message: string;
  claimsSynced: boolean;
  syncedMemberCount: number;
}> {
  return authorizedFetch(
    `/api/v1/admin/organizations/${encodeURIComponent(organizationId)}/sync-claims`,
    { method: 'POST' }
  );
}

export async function fetchOrganizationMonitoring(
  organizationId: string
): Promise<ProductionMonitoringPayload> {
  return authorizedFetch(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/monitoring`,
    { method: 'GET' }
  );
}

export async function updateOrganizationIncidentStatusApi(
  organizationId: string,
  incidentId: string,
  status: IncidentStatus
): Promise<{ incident: IncidentItem }> {
  return authorizedFetch(
    `/api/v1/organizations/${encodeURIComponent(organizationId)}/monitoring/incidents/${encodeURIComponent(incidentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
}
