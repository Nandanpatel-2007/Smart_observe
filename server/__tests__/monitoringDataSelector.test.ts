import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_PRODUCTION_DATASET,
  createDemoInitialIncidents,
  createDemoInitialNotifications,
  selectMonitoringDataset,
} from '../../src/context/monitoringDataSelector.ts';

describe('Monitoring Dataset Isolation (Production vs Demo Mode)', () => {
  it('returns strictly empty dataset in production mode when snapshot is null (loading/error)', () => {
    const dataset = selectMonitoringDataset({
      demoMode: false,
      selectedOrgId: 'all',
      demoIncidents: createDemoInitialIncidents(),
      demoNotifications: createDemoInitialNotifications(),
      productionSnapshot: null,
    });

    assert.deepEqual(dataset, EMPTY_PRODUCTION_DATASET);
    assert.equal(dataset.hasTelemetry, false);
    assert.equal(dataset.servers.length, 0);
    assert.equal(dataset.collectors.length, 0);
    assert.equal(dataset.incidents.length, 0);
    assert.equal(dataset.aiInsights.length, 0);
    assert.equal(dataset.activityAudit.length, 0);
    assert.equal(dataset.dataProtectionRules.length, 0);
    assert.equal(dataset.healthTrend.length, 0);
    assert.equal(dataset.notifications.length, 0);
    assert.equal(dataset.demoOrganizations.length, 0);
    assert.equal(dataset.privacyMetrics.hasPrivacyActivity, false);
    assert.equal(dataset.privacyMetrics.blocked24h, null);
    assert.equal(dataset.privacyMetrics.protectedItemsFiltered, null);
    assert.equal(dataset.privacyMetrics.approvedSummariesSent, null);
  });

  it('never injects mock rules, servers, or notifications when backend snapshot is empty', () => {
    const dataset = selectMonitoringDataset({
      demoMode: false,
      selectedOrgId: 'org_veilops_test_01',
      demoIncidents: createDemoInitialIncidents(),
      demoNotifications: createDemoInitialNotifications(),
      productionSnapshot: {
        organizationId: 'org_veilops_test_01',
        hasTelemetry: false,
        servers: [],
        collectors: [],
        incidents: [],
        aiInsights: [],
        activityAudit: [],
        dataProtectionRules: [],
        healthTrend: [],
        privacyMetrics: {
          hasPrivacyActivity: false,
          blocked24h: null,
          protectedItemsFiltered: null,
          approvedSummariesSent: null,
        },
      },
    });

    assert.equal(dataset.hasTelemetry, false);
    assert.equal(dataset.servers.length, 0);
    assert.equal(dataset.collectors.length, 0);
    assert.equal(dataset.dataProtectionRules.length, 0);
    assert.equal(dataset.notifications.length, 0);
    assert.equal(dataset.demoOrganizations.length, 0);
    assert.equal(dataset.privacyMetrics.hasPrivacyActivity, false);
  });

  it('passes through verified production telemetry cleanly without demo records', () => {
    const dataset = selectMonitoringDataset({
      demoMode: false,
      selectedOrgId: 'org_veilops_test_01',
      demoIncidents: createDemoInitialIncidents(),
      demoNotifications: createDemoInitialNotifications(),
      productionSnapshot: {
        organizationId: 'org_veilops_test_01',
        hasTelemetry: true,
        servers: [
          {
            id: 'srv_real_01',
            name: 'prod-web-01',
            role: 'API Gateway',
            orgId: 'org_veilops_test_01',
            orgName: 'VEILOPS Test Company',
            status: 'Healthy',
            cpuUsage: 32,
            memoryUsage: 48,
            diskUsage: 41,
            lastUpdated: '1 min ago',
            operatingSystem: 'Ubuntu 24.04',
            location: 'ap-south-1',
            collectorName: 'collector-prod-01',
            summaryNote: 'Normal operating baseline.',
          },
        ],
        collectors: [],
        incidents: [],
        aiInsights: [],
        activityAudit: [],
        dataProtectionRules: [],
        healthTrend: [{ time: '12:00', healthScore: 99, cpuAvg: 32, memoryAvg: 48, diskAvg: 41 }],
        privacyMetrics: {
          hasPrivacyActivity: false,
          blocked24h: null,
          protectedItemsFiltered: null,
          approvedSummariesSent: null,
        },
      },
    });

    assert.equal(dataset.hasTelemetry, true);
    assert.equal(dataset.servers.length, 1);
    assert.equal(dataset.servers[0].name, 'prod-web-01');
    assert.equal(dataset.demoOrganizations.length, 0);
    assert.equal(dataset.notifications.length, 0);
  });

  it('preserves full Demo Mode datasets and organization scoping only when demoMode=true', () => {
    const allDemo = selectMonitoringDataset({
      demoMode: true,
      selectedOrgId: 'all',
      demoIncidents: createDemoInitialIncidents(),
      demoNotifications: createDemoInitialNotifications(),
      productionSnapshot: null,
    });

    assert.equal(allDemo.hasTelemetry, true);
    assert.ok(allDemo.servers.length > 0);
    assert.ok(allDemo.collectors.length > 0);
    assert.ok(allDemo.incidents.length > 0);
    assert.ok(allDemo.dataProtectionRules.length === 5);
    assert.ok(allDemo.demoOrganizations.some((o) => o.id === 'org-acme'));
    assert.equal(allDemo.privacyMetrics.hasPrivacyActivity, true);

    const acmeDemo = selectMonitoringDataset({
      demoMode: true,
      selectedOrgId: 'org-acme',
      demoIncidents: createDemoInitialIncidents(),
      demoNotifications: createDemoInitialNotifications(),
      productionSnapshot: null,
    });
    assert.ok(acmeDemo.servers.length > 0);
    assert.ok(acmeDemo.servers.every((s) => s.orgId === 'org-acme'));
    assert.ok(acmeDemo.collectors.every((c) => c.orgId === 'org-acme'));
  });
});
