import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { createApiApp } from '../app.ts';
import {
  requireOrganizationAdmin,
  requireOrganizationMember,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { removeOrganizationMember } from '../modules/admin/adminOrganizations.service.ts';

interface StoredUser {
  uid: string;
  email: string;
  name: string;
  customClaims: Record<string, unknown>;
  revokedAt?: number;
}

/**
 * Minimal in-memory Firestore & Firebase Auth backing store for testing the
 * real Express app, real middlewares, real validation, and real transactions.
 */
class InMemoryFirestore {
  private docs = new Map<string, Record<string, unknown>>();
  public queryCount = 0;

  seed(path: string, data: Record<string, unknown>) {
    this.docs.set(path, structuredClone(data));
  }

  read(path: string): Record<string, unknown> | undefined {
    const val = this.docs.get(path);
    return val ? structuredClone(val) : undefined;
  }

  collection(colPath: string): any {
    return new InMemoryCollectionRef(this, colPath);
  }

  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const staged = new Map(this.docs);
    const tx = {
      get: async (target: any) => {
        if (target instanceof InMemoryDocRef) {
          this.queryCount += 1;
          const data = staged.get(target.path);
          return {
            exists: data !== undefined,
            id: target.id,
            data: () => (data ? structuredClone(data) : undefined),
          };
        }
        return target.get(staged);
      },
      set: (docRef: InMemoryDocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        const current = staged.get(docRef.path) || {};
        staged.set(
          docRef.path,
          opts?.merge ? { ...current, ...structuredClone(data) } : structuredClone(data)
        );
      },
      delete: (docRef: InMemoryDocRef) => {
        staged.delete(docRef.path);
      },
    };
    const result = await fn(tx);
    this.docs = staged;
    return result;
  }

  getDoc(path: string, source: Map<string, Record<string, unknown>> = this.docs) {
    this.queryCount += 1;
    const data = source.get(path);
    const id = path.split('/').pop() || '';
    return {
      exists: data !== undefined,
      id,
      data: () => (data ? structuredClone(data) : undefined),
    };
  }

  setDoc(path: string, data: Record<string, unknown>, opts?: { merge?: boolean }) {
    const current = this.docs.get(path) || {};
    this.docs.set(
      path,
      opts?.merge ? { ...current, ...structuredClone(data) } : structuredClone(data)
    );
  }

  queryCollection(
    colPath: string,
    filters: Array<{ field: string; value: unknown }>,
    orderField: string | null,
    orderDir: 'asc' | 'desc',
    limitCount: number | null,
    source: Map<string, Record<string, unknown>> = this.docs
  ) {
    this.queryCount += 1;
    const prefix = `${colPath}/`;
    const matched: Array<{ id: string; data: Record<string, unknown> }> = [];

    for (const [docPath, docData] of source.entries()) {
      if (!docPath.startsWith(prefix)) continue;
      const rest = docPath.slice(prefix.length);
      if (rest.includes('/')) continue; // direct children only

      const passes = filters.every((f) => docData[f.field] === f.value);
      if (passes) {
        matched.push({ id: rest, data: structuredClone(docData) });
      }
    }

    if (orderField) {
      matched.sort((a, b) => {
        const av = String(a.data[orderField] ?? '');
        const bv = String(b.data[orderField] ?? '');
        return orderDir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
      });
    }

    const sliced = limitCount !== null ? matched.slice(0, limitCount) : matched;
    return {
      empty: sliced.length === 0,
      size: sliced.length,
      docs: sliced.map((item) => ({
        id: item.id,
        exists: true,
        data: () => item.data,
      })),
    };
  }
}

class InMemoryDocRef {
  public id: string;
  public path: string;
  private store: InMemoryFirestore;

  constructor(store: InMemoryFirestore, path: string) {
    this.store = store;
    this.path = path;
    this.id = path.split('/').pop() || '';
  }

  collection(subPath: string) {
    return new InMemoryCollectionRef(this.store, `${this.path}/${subPath}`);
  }

  async get() {
    return this.store.getDoc(this.path);
  }

  async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
    this.store.setDoc(this.path, data, opts);
  }
}

class InMemoryCollectionRef {
  private store: InMemoryFirestore;
  private path: string;
  private filters: Array<{ field: string; value: unknown }> = [];
  private orderField: string | null = null;
  private orderDir: 'asc' | 'desc' = 'asc';
  private limitCount: number | null = null;

  constructor(
    store: InMemoryFirestore,
    path: string,
    filters: Array<{ field: string; value: unknown }> = [],
    orderField: string | null = null,
    orderDir: 'asc' | 'desc' = 'asc',
    limitCount: number | null = null
  ) {
    this.store = store;
    this.path = path;
    this.filters = filters;
    this.orderField = orderField;
    this.orderDir = orderDir;
    this.limitCount = limitCount;
  }

  doc(id: string) {
    return new InMemoryDocRef(this.store, `${this.path}/${id}`);
  }

  where(field: string, _op: string, value: unknown) {
    return new InMemoryCollectionRef(
      this.store,
      this.path,
      [...this.filters, { field, value }],
      this.orderField,
      this.orderDir,
      this.limitCount
    );
  }

  orderBy(field: string, dir: 'asc' | 'desc' = 'asc') {
    return new InMemoryCollectionRef(
      this.store,
      this.path,
      this.filters,
      field,
      dir,
      this.limitCount
    );
  }

  limit(n: number) {
    return new InMemoryCollectionRef(
      this.store,
      this.path,
      this.filters,
      this.orderField,
      this.orderDir,
      n
    );
  }

  async get(source?: Map<string, Record<string, unknown>>) {
    return this.store.queryCollection(
      this.path,
      this.filters,
      this.orderField,
      this.orderDir,
      this.limitCount,
      source
    );
  }
}

class InMemoryFirebaseAuth {
  private users = new Map<string, StoredUser>();
  private tokens = new Map<string, { uid: string; claimsOverride?: Record<string, unknown> }>();
  public failSetCustomUserClaimsForUid: string | null = null;

  registerUser(user: StoredUser, token: string, claimsOverride?: Record<string, unknown>) {
    this.users.set(user.uid, structuredClone(user));
    this.tokens.set(token, { uid: user.uid, claimsOverride });
  }

  getUserSync(uid: string): StoredUser | undefined {
    return this.users.get(uid);
  }

  async verifyIdToken(token: string) {
    const entry = this.tokens.get(token);
    if (!entry) {
      const err = new Error('Invalid Firebase ID token') as Error & { code?: string };
      err.code = 'auth/argument-error';
      throw err;
    }
    const u = this.users.get(entry.uid)!;
    const claims = entry.claimsOverride ?? u.customClaims;
    return {
      uid: u.uid,
      email: u.email,
      email_verified: true,
      name: u.name,
      firebase: { sign_in_provider: 'password' },
      ...claims,
    };
  }

  async getUser(uid: string) {
    const u = this.users.get(uid);
    if (!u) {
      throw new Error(`User ${uid} not found`);
    }
    return {
      uid: u.uid,
      email: u.email,
      customClaims: structuredClone(u.customClaims),
    };
  }

  async setCustomUserClaims(uid: string, claims: Record<string, unknown>) {
    if (this.failSetCustomUserClaimsForUid === uid) {
      throw new Error('Simulated Firebase Auth IAM error during setCustomUserClaims');
    }
    const u = this.users.get(uid);
    if (!u) throw new Error(`User ${uid} not found`);
    u.customClaims = structuredClone(claims);
  }

  async revokeRefreshTokens(uid: string) {
    const u = this.users.get(uid);
    if (!u) throw new Error(`User ${uid} not found`);
    u.revokedAt = Date.now();
  }
}

describe('VEILOPS Multi-Tenant Security & Authorization Integration Suite', () => {
  const store = new InMemoryFirestore();
  const auth = new InMemoryFirebaseAuth();

  const deps = {
    getDb: () => store as unknown as Firestore,
    getAuth: () => auth as unknown as Auth,
    checkFirestore: async () => ({
      connected: true,
      projectId: 'veilops-4c278',
      databaseId: '(default)',
    }),
    disableRateLimit: true,
  };

  let server: http.Server;
  let baseUrl = '';

  const ORG_A_ID = 'org_aaaa1111bbbb2222';
  const ORG_B_ID = 'org_cccc3333dddd4444';
  const ORG_SUSPENDED_ID = 'org_eeee5555ffff6666';
  const REG_PENDING_ID = 'reg_11112222333344445555';
  const REG_SYNC_TEST_ID = 'reg_66667777888899990000';

  const TOKEN_SUPER_ADMIN = 'token-super-admin';
  const TOKEN_ORG_A_ADMIN = 'token-org-a-admin';
  const TOKEN_ORG_A_MEMBER = 'token-org-a-member';
  const TOKEN_ORG_B_ADMIN = 'token-org-b-admin';
  const TOKEN_REMOVED_WITH_STALE_CLAIM = 'token-removed-stale';
  const TOKEN_SUSPENDED_MEMBER = 'token-suspended-member';
  const TOKEN_PENDING_APPLICANT = 'token-pending-applicant';
  const TOKEN_SYNC_APPLICANT = 'token-sync-applicant';

  before(async () => {
    // Seed organizations
    store.seed(`organizations/${ORG_A_ID}`, {
      id: ORG_A_ID,
      legalName: 'Alpha Cloud Corp',
      companyEmail: 'sec@alpha.com',
      website: 'https://alpha.com',
      industry: 'Technology & Cloud',
      companySize: '51-250',
      country: 'India',
      status: 'active',
      ownerUid: 'uid-org-a-admin',
      ownerEmail: 'admin@alpha.com',
      registrationId: 'reg_aaaa0000111122223333',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
    store.seed(`organizations/${ORG_B_ID}`, {
      id: ORG_B_ID,
      legalName: 'Beta Finance Ltd',
      companyEmail: 'sec@beta.com',
      website: 'https://beta.com',
      industry: 'Financial Services',
      companySize: '251-1000',
      country: 'United States',
      status: 'active',
      ownerUid: 'uid-org-b-admin',
      ownerEmail: 'admin@beta.com',
      registrationId: 'reg_bbbb0000111122223333',
      createdAt: '2026-11-02T00:00:00.000Z',
      updatedAt: '2026-11-02T00:00:00.000Z',
    });
    store.seed(`organizations/${ORG_SUSPENDED_ID}`, {
      id: ORG_SUSPENDED_ID,
      legalName: 'Suspended Co',
      companyEmail: 'sec@suspended.com',
      website: null,
      industry: 'Other',
      companySize: '1-50',
      country: 'UK',
      status: 'suspended',
      ownerUid: 'uid-suspended-member',
      ownerEmail: 'owner@suspended.com',
      registrationId: 'reg_cccc0000111122223333',
      suspensionReason: 'Compliance review',
      createdAt: '2026-11-03T00:00:00.000Z',
      updatedAt: '2026-11-03T00:00:00.000Z',
    });

    // Seed memberships
    store.seed(`organizations/${ORG_A_ID}/members/uid-org-a-admin`, {
      uid: 'uid-org-a-admin',
      email: 'admin@alpha.com',
      fullName: 'Alpha Admin',
      role: 'organizationAdmin',
      status: 'active',
      joinedAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
    store.seed(`organizations/${ORG_A_ID}/members/uid-org-a-member`, {
      uid: 'uid-org-a-member',
      email: 'member@alpha.com',
      fullName: 'Alpha Member',
      role: 'organizationMember',
      status: 'active',
      joinedAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
    store.seed(`organizations/${ORG_B_ID}/members/uid-org-b-admin`, {
      uid: 'uid-org-b-admin',
      email: 'admin@beta.com',
      fullName: 'Beta Admin',
      role: 'organizationAdmin',
      status: 'active',
      joinedAt: '2026-11-02T00:00:00.000Z',
      updatedAt: '2026-11-02T00:00:00.000Z',
    });
    store.seed(`organizations/${ORG_SUSPENDED_ID}/members/uid-suspended-member`, {
      uid: 'uid-suspended-member',
      email: 'owner@suspended.com',
      fullName: 'Suspended Owner',
      role: 'organizationAdmin',
      status: 'active',
      joinedAt: '2026-11-03T00:00:00.000Z',
      updatedAt: '2026-11-03T00:00:00.000Z',
    });

    // Seed user profiles (including removed member who still has stale userDoc role/org)
    store.seed('users/uid-org-a-admin', {
      uid: 'uid-org-a-admin',
      email: 'admin@alpha.com',
      fullName: 'Alpha Admin',
      organizationId: ORG_A_ID,
      organizationName: 'Alpha Cloud Corp',
      role: 'organizationAdmin',
    });
    store.seed('users/uid-org-a-member', {
      uid: 'uid-org-a-member',
      email: 'member@alpha.com',
      fullName: 'Alpha Member',
      organizationId: ORG_A_ID,
      organizationName: 'Alpha Cloud Corp',
      role: 'organizationMember',
    });
    store.seed('users/uid-removed-stale', {
      uid: 'uid-removed-stale',
      email: 'removed@alpha.com',
      fullName: 'Removed User',
      organizationId: ORG_A_ID,
      organizationName: 'Alpha Cloud Corp',
      role: 'organizationAdmin', // Stale role on user doc; membership doc intentionally absent!
    });
    store.seed('users/uid-suspended-member', {
      uid: 'uid-suspended-member',
      email: 'owner@suspended.com',
      fullName: 'Suspended Owner',
      organizationId: ORG_SUSPENDED_ID,
      organizationName: 'Suspended Co',
      role: 'organizationAdmin',
    });
    store.seed('users/uid-pending-applicant', {
      uid: 'uid-pending-applicant',
      email: 'pending@gamma.com',
      fullName: 'Gamma Applicant',
      organizationId: null,
      organizationName: 'Gamma Ops',
      role: null,
      registrationId: REG_PENDING_ID,
      registrationStatus: 'pending',
    });

    // Pending & approval test registrations
    store.seed(`organizationRegistrations/${REG_PENDING_ID}`, {
      id: REG_PENDING_ID,
      companyLegalName: 'Gamma Ops LLC',
      companyEmail: 'sec@gamma.com',
      website: null,
      industry: 'Technology & Cloud',
      companySize: '1-50',
      country: 'Canada',
      adminFullName: 'Gamma Applicant',
      adminEmail: 'pending@gamma.com',
      applicantUid: 'uid-pending-applicant',
      status: 'pending',
      termsAccepted: true,
      termsAcceptedAt: '2026-11-04T00:00:00.000Z',
      organizationId: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: '2026-11-04T00:00:00.000Z',
      updatedAt: '2026-11-04T00:00:00.000Z',
    });
    store.seed(`organizationRegistrations/${REG_SYNC_TEST_ID}`, {
      id: REG_SYNC_TEST_ID,
      companyLegalName: 'Delta Robotics Inc',
      companyEmail: 'sec@delta.com',
      website: 'https://delta.example.com',
      industry: 'Manufacturing & Industrial',
      companySize: '51-250',
      country: 'Germany',
      adminFullName: 'Delta Founder',
      adminEmail: 'founder@delta.com',
      applicantUid: 'uid-sync-applicant',
      status: 'pending',
      termsAccepted: true,
      termsAcceptedAt: '2026-11-05T00:00:00.000Z',
      organizationId: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: '2026-11-05T00:00:00.000Z',
      updatedAt: '2026-11-05T00:00:00.000Z',
    });

    // Register Firebase Auth identities
    auth.registerUser(
      {
        uid: 'uid-super-admin',
        email: 'superadmin@veilops.io',
        name: 'VEILOPS Super Admin',
        customClaims: { platformAdmin: true },
      },
      TOKEN_SUPER_ADMIN
    );
    auth.registerUser(
      {
        uid: 'uid-org-a-admin',
        email: 'admin@alpha.com',
        name: 'Alpha Admin',
        customClaims: { organizationId: ORG_A_ID, organizationRole: 'organizationAdmin' },
      },
      TOKEN_ORG_A_ADMIN
    );
    auth.registerUser(
      {
        uid: 'uid-org-a-member',
        email: 'member@alpha.com',
        name: 'Alpha Member',
        customClaims: { organizationId: ORG_A_ID, organizationRole: 'organizationMember' },
      },
      TOKEN_ORG_A_MEMBER
    );
    auth.registerUser(
      {
        uid: 'uid-org-b-admin',
        email: 'admin@beta.com',
        name: 'Beta Admin',
        customClaims: { organizationId: ORG_B_ID, organizationRole: 'organizationAdmin' },
      },
      TOKEN_ORG_B_ADMIN
    );
    // Removed member still holding a stale ID token with organizationAdmin claim!
    auth.registerUser(
      {
        uid: 'uid-removed-stale',
        email: 'removed@alpha.com',
        name: 'Removed User',
        customClaims: { organizationId: ORG_A_ID, organizationRole: 'organizationAdmin' },
      },
      TOKEN_REMOVED_WITH_STALE_CLAIM
    );
    auth.registerUser(
      {
        uid: 'uid-suspended-member',
        email: 'owner@suspended.com',
        name: 'Suspended Owner',
        customClaims: {
          organizationId: ORG_SUSPENDED_ID,
          organizationRole: 'organizationAdmin',
        },
      },
      TOKEN_SUSPENDED_MEMBER
    );
    auth.registerUser(
      {
        uid: 'uid-pending-applicant',
        email: 'pending@gamma.com',
        name: 'Gamma Applicant',
        customClaims: {},
      },
      TOKEN_PENDING_APPLICANT
    );
    auth.registerUser(
      {
        uid: 'uid-sync-applicant',
        email: 'founder@delta.com',
        name: 'Delta Founder',
        customClaims: { customTier: 'enterprise-early' },
      },
      TOKEN_SYNC_APPLICANT
    );

    const app = createApiApp({
      ...deps,
      registerExtraRoutes: (apiApp) => {
        // Mount real tenant test routes exercising requireOrganizationMember & requireOrganizationAdmin
        apiApp.get(
          '/api/v1/test-tenant/organizations/:organizationId/telemetry',
          requireOrganizationMember({}, deps),
          (req: AuthenticatedRequest, res) => {
            res.status(200).json({
              organizationId: req.organizationContext?.organizationId,
              role: req.organizationContext?.role,
            });
          }
        );

        apiApp.post(
          '/api/v1/test-tenant/organizations/:organizationId/settings',
          requireOrganizationAdmin({}, deps),
          (req: AuthenticatedRequest, res) => {
            res.status(200).json({
              updatedOrganizationId: req.organizationContext?.organizationId,
              role: req.organizationContext?.role,
            });
          }
        );

        apiApp.get(
          '/api/v1/test-tenant/organizations/:organizationId/support-view',
          requireOrganizationMember({ allowPlatformAdmin: true }, deps),
          (req: AuthenticatedRequest, res) => {
            res.status(200).json({
              organizationId: req.organizationContext?.organizationId,
              role: req.organizationContext?.role,
              bypassViaPlatformAdmin: req.organizationContext?.bypassViaPlatformAdmin,
            });
          }
        );
      },
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function api(path: string, options: { method?: string; token?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const json = (await res.json().catch(() => null)) as Record<string, any> | null;
    return { status: res.status, json };
  }

  it('1. Rejects unauthenticated and invalid-token requests across all protected routes', async () => {
    const endpoints = [
      ['GET', '/api/v1/auth/me'],
      ['GET', '/api/v1/auth/registration-status'],
      ['GET', '/api/v1/auth/firestore-status'],
      ['POST', '/api/v1/auth/register-organization'],
      ['GET', '/api/v1/admin/organizations/registrations'],
      ['GET', `/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`],
      ['POST', `/api/v1/test-tenant/organizations/${ORG_A_ID}/settings`],
    ];

    for (const [method, path] of endpoints) {
      const noToken = await api(path, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(noToken.status, 401, `Expected 401 for unauthenticated ${method} ${path}`);

      const badToken = await api(path, {
        method,
        token: 'forged.jwt.token',
        body: method === 'POST' ? {} : undefined,
      });
      assert.equal(badToken.status, 401, `Expected 401 for invalid token ${method} ${path}`);
    }
  });

  it('2. Prevents cross-tenant IDOR/BOLA: Organization A cannot access Organization B', async () => {
    const ownAccess = await api(`/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`, {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(ownAccess.status, 200);
    assert.equal(ownAccess.json?.organizationId, ORG_A_ID);

    // Org A Admin tries accessing Org B (even attempting body/query spoofing)
    const crossTenantMember = await api(
      `/api/v1/test-tenant/organizations/${ORG_B_ID}/telemetry?organizationId=${ORG_A_ID}`,
      { token: TOKEN_ORG_A_ADMIN }
    );
    assert.equal(crossTenantMember.status, 403);
    assert.equal(crossTenantMember.json?.error?.code, 'FORBIDDEN_ORGANIZATION_MEMBERSHIP');

    const crossTenantAdmin = await api(
      `/api/v1/test-tenant/organizations/${ORG_B_ID}/settings`,
      {
        method: 'POST',
        token: TOKEN_ORG_A_ADMIN,
        body: { organizationId: ORG_A_ID, role: 'organizationAdmin', platformAdmin: true },
      }
    );
    assert.equal(crossTenantAdmin.status, 403);
    assert.equal(crossTenantAdmin.json?.error?.code, 'FORBIDDEN_ORGANIZATION_MEMBERSHIP');
  });

  it('3. Denies removed member immediately even with stale token claim and stale user profile role', async () => {
    // Direct middleware check
    const tenantAccess = await api(`/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`, {
      token: TOKEN_REMOVED_WITH_STALE_CLAIM,
    });
    assert.equal(tenantAccess.status, 403);
    assert.equal(tenantAccess.json?.error?.code, 'FORBIDDEN_ORGANIZATION_MEMBERSHIP');

    // /me must NEVER grant role or active status from stale claims/userDoc
    const meRes = await api('/api/v1/auth/me', { token: TOKEN_REMOVED_WITH_STALE_CLAIM });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json?.user?.role, null);
    assert.equal(meRes.json?.user?.authorizationStatus, 'unregistered');
    assert.equal(meRes.json?.user?.organizationId, null);

    // Also verify removeOrganizationMember helper clears claims and revokes refresh tokens
    // without breaking platformAdmin if present
    auth.registerUser(
      {
        uid: 'uid-temp-member',
        email: 'temp@alpha.com',
        name: 'Temp Member',
        customClaims: {
          organizationId: ORG_A_ID,
          organizationRole: 'organizationMember',
          platformAdmin: true,
        },
      },
      'token-temp-member'
    );
    store.seed(`organizations/${ORG_A_ID}/members/uid-temp-member`, {
      uid: 'uid-temp-member',
      email: 'temp@alpha.com',
      fullName: 'Temp Member',
      role: 'organizationMember',
      status: 'active',
      joinedAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });

    const removal = await removeOrganizationMember(ORG_A_ID, 'uid-temp-member', deps);
    assert.equal(removal.removed, true);
    assert.equal(removal.claimsRevoked, true);
    const updatedUser = auth.getUserSync('uid-temp-member')!;
    assert.equal(updatedUser.customClaims.organizationId, undefined);
    assert.equal(updatedUser.customClaims.organizationRole, undefined);
    assert.equal(updatedUser.customClaims.platformAdmin, true);
    assert.ok(updatedUser.revokedAt && updatedUser.revokedAt > 0);
  });

  it('4. Denies suspended organization immediately and revokes member claims/tokens on suspension', async () => {
    // Existing suspended organization is denied immediately despite valid member claim
    const tenantRes = await api(
      `/api/v1/test-tenant/organizations/${ORG_SUSPENDED_ID}/telemetry`,
      { token: TOKEN_SUSPENDED_MEMBER }
    );
    assert.equal(tenantRes.status, 403);
    assert.equal(tenantRes.json?.error?.code, 'ORGANIZATION_SUSPENDED');

    const meRes = await api('/api/v1/auth/me', { token: TOKEN_SUSPENDED_MEMBER });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json?.user?.authorizationStatus, 'suspended');
    assert.equal(meRes.json?.user?.role, null);

    // Super Admin suspends Org B -> Org B Admin loses access immediately & tokens/claims are revoked
    const suspendRes = await api(`/api/v1/admin/organizations/${ORG_B_ID}/suspend`, {
      method: 'POST',
      token: TOKEN_SUPER_ADMIN,
      body: { reason: 'Security audit hold' },
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.json?.claimsSynced, true);

    const orgBUser = auth.getUserSync('uid-org-b-admin')!;
    assert.equal(orgBUser.customClaims.organizationId, undefined);
    assert.equal(orgBUser.customClaims.organizationRole, undefined);
    assert.ok(orgBUser.revokedAt && orgBUser.revokedAt > 0);

    const blockedAfterSuspend = await api(
      `/api/v1/test-tenant/organizations/${ORG_B_ID}/telemetry`,
      { token: TOKEN_ORG_B_ADMIN }
    );
    assert.equal(blockedAfterSuspend.status, 403);
    assert.equal(blockedAfterSuspend.json?.error?.code, 'ORGANIZATION_SUSPENDED');

    // Re-activate Org B so later state stays clean
    const reactivateRes = await api(`/api/v1/admin/organizations/${ORG_B_ID}/activate`, {
      method: 'POST',
      token: TOKEN_SUPER_ADMIN,
    });
    assert.equal(reactivateRes.status, 200);
    assert.equal(auth.getUserSync('uid-org-b-admin')?.customClaims.organizationRole, 'organizationAdmin');
  });

  it('5. Prevents ordinary organizationMember from accessing Organization Admin routes', async () => {
    const memberRead = await api(`/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`, {
      token: TOKEN_ORG_A_MEMBER,
    });
    assert.equal(memberRead.status, 200);
    assert.equal(memberRead.json?.role, 'organizationMember');

    const memberAdminAttempt = await api(
      `/api/v1/test-tenant/organizations/${ORG_A_ID}/settings`,
      {
        method: 'POST',
        token: TOKEN_ORG_A_MEMBER,
        body: { role: 'organizationAdmin' },
      }
    );
    assert.equal(memberAdminAttempt.status, 403);
    assert.equal(memberAdminAttempt.json?.error?.code, 'FORBIDDEN_ORGANIZATION_ADMIN_REQUIRED');

    const orgAdminAttempt = await api(
      `/api/v1/test-tenant/organizations/${ORG_A_ID}/settings`,
      { method: 'POST', token: TOKEN_ORG_A_ADMIN }
    );
    assert.equal(orgAdminAttempt.status, 200);
    assert.equal(orgAdminAttempt.json?.role, 'organizationAdmin');
  });

  it('6. Blocks pending applicant from organization resources and diagnostic routes while allowing /me & /registration-status', async () => {
    const meRes = await api('/api/v1/auth/me', { token: TOKEN_PENDING_APPLICANT });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json?.user?.authorizationStatus, 'pending');
    assert.equal(meRes.json?.user?.role, null);

    const statusRes = await api('/api/v1/auth/registration-status', {
      token: TOKEN_PENDING_APPLICANT,
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json?.status, 'pending');

    const tenantAttempt = await api(`/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`, {
      token: TOKEN_PENDING_APPLICANT,
    });
    assert.equal(tenantAttempt.status, 403);

    const firestoreStatusAttempt = await api('/api/v1/auth/firestore-status', {
      token: TOKEN_PENDING_APPLICANT,
    });
    assert.equal(firestoreStatusAttempt.status, 403);
    assert.equal(
      firestoreStatusAttempt.json?.error?.code,
      'FORBIDDEN_PLATFORM_ADMIN_REQUIRED'
    );

    // Also verify org admins cannot access /firestore-status or /admin/organizations/*
    const orgAdminFirestoreAttempt = await api('/api/v1/auth/firestore-status', {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(orgAdminFirestoreAttempt.status, 403);

    const orgAdminPlatformAttempt = await api('/api/v1/admin/organizations', {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(orgAdminPlatformAttempt.status, 403);
  });

  it('7. Preserves Super Admin access without requiring org membership and enforces explicit bypass opt-in', async () => {
    const meRes = await api('/api/v1/auth/me', { token: TOKEN_SUPER_ADMIN });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json?.user?.platformAdmin, true);
    assert.equal(meRes.json?.user?.role, 'platformAdmin');
    assert.equal(meRes.json?.user?.authorizationStatus, 'active');

    const fsRes = await api('/api/v1/auth/firestore-status', { token: TOKEN_SUPER_ADMIN });
    assert.equal(fsRes.status, 200);
    assert.equal(fsRes.json?.connected, true);

    const adminListRes = await api('/api/v1/admin/organizations', { token: TOKEN_SUPER_ADMIN });
    assert.equal(adminListRes.status, 200);

    // Default tenant route (allowPlatformAdmin: false) blocks even platformAdmin if not a member
    const strictTenant = await api(`/api/v1/test-tenant/organizations/${ORG_A_ID}/telemetry`, {
      token: TOKEN_SUPER_ADMIN,
    });
    assert.equal(strictTenant.status, 403);

    // Explicit opt-in route (allowPlatformAdmin: true) allows platformAdmin cleanly
    const supportTenant = await api(
      `/api/v1/test-tenant/organizations/${ORG_A_ID}/support-view`,
      { token: TOKEN_SUPER_ADMIN }
    );
    assert.equal(supportTenant.status, 200);
    assert.equal(supportTenant.json?.bypassViaPlatformAdmin, true);
  });

  it('8. Rejects invalid organizationId and registrationId route parameters with HTTP 400 before querying Firestore', async () => {
    const badIds = ['ab', 'bad id!', 'org$123', 'x'.repeat(70)];

    for (const badId of badIds) {
      const encoded = encodeURIComponent(badId);
      const queriesBefore = store.queryCount;

      const approveBad = await api(`/api/v1/admin/organizations/registrations/${encoded}/approve`, {
        method: 'POST',
        token: TOKEN_SUPER_ADMIN,
      });
      assert.equal(approveBad.status, 400);
      assert.equal(approveBad.json?.error?.code, 'VALIDATION_ERROR');

      const rejectBad = await api(`/api/v1/admin/organizations/registrations/${encoded}/reject`, {
        method: 'POST',
        token: TOKEN_SUPER_ADMIN,
        body: { reason: 'Invalid request test' },
      });
      assert.equal(rejectBad.status, 400);

      const suspendBad = await api(`/api/v1/admin/organizations/${encoded}/suspend`, {
        method: 'POST',
        token: TOKEN_SUPER_ADMIN,
      });
      assert.equal(suspendBad.status, 400);

      const tenantBad = await api(`/api/v1/test-tenant/organizations/${encoded}/telemetry`, {
        token: TOKEN_ORG_A_ADMIN,
      });
      assert.equal(tenantBad.status, 400);
      assert.equal(tenantBad.json?.error?.code, 'VALIDATION_ERROR');

      // Confirm zero Firestore queries executed for any invalid parameter
      assert.equal(store.queryCount, queriesBefore);
    }
  });

  it('9. Reports failed custom-claim sync explicitly, preserves unrelated claims, and recovers via Super Admin sync-claims', async () => {
    // Simulate transient Firebase Auth failure during approval
    auth.failSetCustomUserClaimsForUid = 'uid-sync-applicant';

    const partialApprove = await api(
      `/api/v1/admin/organizations/registrations/${REG_SYNC_TEST_ID}/approve`,
      {
        method: 'POST',
        token: TOKEN_SUPER_ADMIN,
      }
    );

    assert.equal(partialApprove.status, 207);
    assert.equal(partialApprove.json?.partialSuccess, true);
    assert.equal(partialApprove.json?.claimsSynced, false);
    assert.ok(partialApprove.json?.claimsSyncError);
    assert.equal(partialApprove.json?.organization?.claimsSyncStatus, 'failed');
    assert.equal(partialApprove.json?.registration?.claimsSyncStatus, 'failed');

    const createdOrgId = partialApprove.json?.organization?.id as string;
    assert.ok(createdOrgId);

    // Clear simulated Auth failure and run Super Admin reconciliation endpoint
    auth.failSetCustomUserClaimsForUid = null;

    const reconcileRes = await api(
      `/api/v1/admin/organizations/${createdOrgId}/sync-claims`,
      {
        method: 'POST',
        token: TOKEN_SUPER_ADMIN,
      }
    );

    assert.equal(reconcileRes.status, 200);
    assert.equal(reconcileRes.json?.claimsSynced, true);
    assert.equal(reconcileRes.json?.syncedMemberCount, 1);

    // Verify custom claims applied AND unrelated customTier claim preserved
    const reconciledUser = auth.getUserSync('uid-sync-applicant')!;
    assert.equal(reconciledUser.customClaims.organizationId, createdOrgId);
    assert.equal(reconciledUser.customClaims.organizationRole, 'organizationAdmin');
    assert.equal(reconciledUser.customClaims.customTier, 'enterprise-early');

    const updatedOrgDoc = store.read(`organizations/${createdOrgId}`);
    assert.equal(updatedOrgDoc?.claimsSyncStatus, 'synced');
    assert.equal(updatedOrgDoc?.claimsSyncError, null);
  });

  it('10. Enforces role-aware /api/v1/organizations visibility and blocks query/route tampering', async () => {
    // 1. Unauthenticated request is rejected with 401
    const unauthRes = await api('/api/v1/organizations');
    assert.equal(unauthRes.status, 401);

    // 2. Super Admin sees real registered organizations (and zero demo orgs)
    const superRes = await api('/api/v1/organizations', { token: TOKEN_SUPER_ADMIN });
    assert.equal(superRes.status, 200);
    assert.equal(superRes.json?.scope, 'platform');
    assert.equal(superRes.json?.viewerRole, 'platformAdmin');
    const superOrgs = superRes.json?.organizations as Array<{ id: string; legalName: string }>;
    assert.ok(superOrgs.length >= 3);
    assert.ok(superOrgs.some((o) => o.id === ORG_A_ID && o.legalName === 'Alpha Cloud Corp'));
    assert.ok(superOrgs.some((o) => o.id === ORG_B_ID && o.legalName === 'Beta Finance Ltd'));
    assert.ok(!superOrgs.some((o) => o.legalName === 'Acme Financial Services'));

    // 3. Organization Admin sees ONLY their own organization, ignoring query param spoofing
    const orgAdminRes = await api(
      `/api/v1/organizations?organizationId=${ORG_B_ID}&org=org-acme`,
      { token: TOKEN_ORG_A_ADMIN }
    );
    assert.equal(orgAdminRes.status, 200);
    assert.equal(orgAdminRes.json?.scope, 'organization');
    assert.equal(orgAdminRes.json?.viewerRole, 'organizationAdmin');
    assert.equal(orgAdminRes.json?.organizations?.length, 1);
    assert.equal(orgAdminRes.json?.organizations?.[0]?.id, ORG_A_ID);
    assert.equal(orgAdminRes.json?.organizations?.[0]?.legalName, 'Alpha Cloud Corp');
    assert.equal(orgAdminRes.json?.organizations?.[0]?.ownerUid, undefined);
    assert.equal(orgAdminRes.json?.organizations?.[0]?.registrationId, undefined);
    assert.equal(typeof orgAdminRes.json?.organizations?.[0]?.memberCount, 'number');

    // Cross-org direct lookup by Org A Admin on Org B is rejected with 403
    const orgAdminCross = await api(`/api/v1/organizations/${ORG_B_ID}`, {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(orgAdminCross.status, 403);
    assert.equal(orgAdminCross.json?.error?.code, 'FORBIDDEN_ORGANIZATION_MEMBERSHIP');

    // 4. Organization Member sees ONLY their assigned organization, with admin/platform fields redacted
    const orgMemberRes = await api(
      `/api/v1/organizations?organizationId=${ORG_B_ID}`,
      { token: TOKEN_ORG_A_MEMBER }
    );
    assert.equal(orgMemberRes.status, 200);
    assert.equal(orgMemberRes.json?.scope, 'organization');
    assert.equal(orgMemberRes.json?.viewerRole, 'organizationMember');
    assert.equal(orgMemberRes.json?.organizations?.length, 1);
    assert.equal(orgMemberRes.json?.organizations?.[0]?.id, ORG_A_ID);
    assert.equal(orgMemberRes.json?.organizations?.[0]?.memberRole, 'organizationMember');
    assert.equal(orgMemberRes.json?.organizations?.[0]?.ownerEmail, undefined);
    assert.equal(orgMemberRes.json?.organizations?.[0]?.memberCount, undefined);
    assert.equal(orgMemberRes.json?.organizations?.[0]?.ownerUid, undefined);
    assert.equal(orgMemberRes.json?.organizations?.[0]?.registrationId, undefined);

    const orgMemberCurrent = await api('/api/v1/organizations/current', {
      token: TOKEN_ORG_A_MEMBER,
    });
    assert.equal(orgMemberCurrent.status, 200);
    assert.equal(orgMemberCurrent.json?.organization?.id, ORG_A_ID);

    // Cross-org lookup by Org A Member on Org B is rejected with 403
    const orgMemberCross = await api(`/api/v1/organizations/${ORG_B_ID}`, {
      token: TOKEN_ORG_A_MEMBER,
    });
    assert.equal(orgMemberCross.status, 403);

    // 5. Removed, suspended, and pending users are denied /api/v1/organizations
    const removedRes = await api('/api/v1/organizations', {
      token: TOKEN_REMOVED_WITH_STALE_CLAIM,
    });
    assert.equal(removedRes.status, 403);

    const suspendedRes = await api('/api/v1/organizations', {
      token: TOKEN_SUSPENDED_MEMBER,
    });
    assert.equal(suspendedRes.status, 403);
    assert.equal(suspendedRes.json?.error?.code, 'ORGANIZATION_SUSPENDED');

    const pendingRes = await api('/api/v1/organizations', {
      token: TOKEN_PENDING_APPLICANT,
    });
    assert.equal(pendingRes.status, 403);
  });

  it('11. Enforces tenant isolation on /monitoring and returns clean empty state without synthetic data', async () => {
    // 1. Unauthenticated access rejected with 401
    const unauthMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`);
    assert.equal(unauthMon.status, 401);

    // 2. Invalid organizationId rejected with 400
    const badOrgMon = await api('/api/v1/organizations/bad!/monitoring', {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(badOrgMon.status, 400);
    assert.equal(badOrgMon.json?.error?.code, 'VALIDATION_ERROR');

    // 3. Cross-tenant Org B Admin blocked from Org A monitoring
    const crossTenantMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_ORG_B_ADMIN,
    });
    assert.equal(crossTenantMon.status, 403);
    assert.equal(crossTenantMon.json?.error?.code, 'FORBIDDEN_ORGANIZATION_MEMBERSHIP');

    // 4. Removed, suspended, pending, and non-member platformAdmin blocked from tenant telemetry
    const removedMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_REMOVED_WITH_STALE_CLAIM,
    });
    assert.equal(removedMon.status, 403);

    const suspendedMon = await api(`/api/v1/organizations/${ORG_SUSPENDED_ID}/monitoring`, {
      token: TOKEN_SUSPENDED_MEMBER,
    });
    assert.equal(suspendedMon.status, 403);
    assert.equal(suspendedMon.json?.error?.code, 'ORGANIZATION_SUSPENDED');

    const pendingMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_PENDING_APPLICANT,
    });
    assert.equal(pendingMon.status, 403);

    const superMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_SUPER_ADMIN,
    });
    assert.equal(superMon.status, 403);

    // 5. Verified Org A Member receives strictly empty telemetry (zero synthetic/sample data)
    const emptyMon = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_ORG_A_MEMBER,
    });
    assert.equal(emptyMon.status, 200);
    assert.equal(emptyMon.json?.organizationId, ORG_A_ID);
    assert.equal(emptyMon.json?.hasTelemetry, false);
    assert.deepEqual(emptyMon.json?.servers, []);
    assert.deepEqual(emptyMon.json?.collectors, []);
    assert.deepEqual(emptyMon.json?.incidents, []);
    assert.deepEqual(emptyMon.json?.aiInsights, []);
    assert.deepEqual(emptyMon.json?.activityAudit, []);
    assert.deepEqual(emptyMon.json?.dataProtectionRules, []);
    assert.deepEqual(emptyMon.json?.healthTrend, []);
    assert.deepEqual(emptyMon.json?.privacyMetrics, {
      hasPrivacyActivity: false,
      blocked24h: null,
      protectedItemsFiltered: null,
      approvedSummariesSent: null,
    });

    // 6. Real Firestore incident record for Org A updates securely & never leaks to Org B
    const REAL_INCIDENT_ID = 'inc_real_0001';
    store.seed(`organizations/${ORG_A_ID}/incidents/${REAL_INCIDENT_ID}`, {
      orgId: ORG_A_ID,
      orgName: 'Alpha Cloud Corp',
      title: 'High memory utilization on node-01',
      severity: 'High',
      status: 'Open',
      affectedTarget: 'node-01.alpha.internal',
      detectedAt: '2026-11-20T12:00:00.000Z',
      description: 'Memory remained above 90% for 10 minutes.',
      relatedInsightTitle: 'Heap growth trend detected',
      possibleCause: 'Worker cache growth.',
      recommendedSolution: 'Restart worker pool and inspect cache limits.',
      history: [{ time: '2026-11-20T12:00:00.000Z', message: 'Incident opened by collector.' }],
    });

    const orgAMonWithIncident = await api(`/api/v1/organizations/${ORG_A_ID}/monitoring`, {
      token: TOKEN_ORG_A_ADMIN,
    });
    assert.equal(orgAMonWithIncident.status, 200);
    assert.equal(orgAMonWithIncident.json?.hasTelemetry, true);
    assert.equal(orgAMonWithIncident.json?.incidents?.length, 1);
    assert.equal(orgAMonWithIncident.json?.incidents?.[0]?.id, REAL_INCIDENT_ID);

    const orgBStillEmpty = await api(`/api/v1/organizations/${ORG_B_ID}/monitoring`, {
      token: TOKEN_ORG_B_ADMIN,
    });
    assert.equal(orgBStillEmpty.status, 200);
    assert.equal(orgBStillEmpty.json?.hasTelemetry, false);
    assert.deepEqual(orgBStillEmpty.json?.incidents, []);

    // Incident PATCH validation & tenant isolation checks
    const badIncidentIdPatch = await api(
      `/api/v1/organizations/${ORG_A_ID}/monitoring/incidents/bad!`,
      {
        method: 'PATCH',
        token: TOKEN_ORG_A_ADMIN,
        body: { status: 'Investigating' },
      }
    );
    assert.equal(badIncidentIdPatch.status, 400);

    const badStatusPatch = await api(
      `/api/v1/organizations/${ORG_A_ID}/monitoring/incidents/${REAL_INCIDENT_ID}`,
      {
        method: 'PATCH',
        token: TOKEN_ORG_A_ADMIN,
        body: { status: 'FakeStatus' },
      }
    );
    assert.equal(badStatusPatch.status, 400);

    const missingIncidentPatch = await api(
      `/api/v1/organizations/${ORG_A_ID}/monitoring/incidents/inc_missing_9999`,
      {
        method: 'PATCH',
        token: TOKEN_ORG_A_ADMIN,
        body: { status: 'Investigating' },
      }
    );
    assert.equal(missingIncidentPatch.status, 404);

    const crossTenantPatch = await api(
      `/api/v1/organizations/${ORG_A_ID}/monitoring/incidents/${REAL_INCIDENT_ID}`,
      {
        method: 'PATCH',
        token: TOKEN_ORG_B_ADMIN,
        body: { status: 'Resolved' },
      }
    );
    assert.equal(crossTenantPatch.status, 403);

    const validPatch = await api(
      `/api/v1/organizations/${ORG_A_ID}/monitoring/incidents/${REAL_INCIDENT_ID}`,
      {
        method: 'PATCH',
        token: TOKEN_ORG_A_ADMIN,
        body: { status: 'Investigating' },
      }
    );
    assert.equal(validPatch.status, 200);
    assert.equal(validPatch.json?.incident?.status, 'Investigating');
    assert.equal(validPatch.json?.incident?.history?.length, 2);
  });
});
