import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

// ─── Compliance Service ─────────────────────────────────────────────────────
describe('LicensingComplianceService', async () => {
  const { LicensingComplianceService } = await import('../../../dist-app/src/services/licensing/licensingComplianceService.js');
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');

  let compliance: any;
  let orgId: string;
  let licenseId: string;

  before(() => {
    const orgSvc = new LicensingOrganizationService(db, silent);
    const rightsSvc = new LicensingRightsCatalogService(db, silent);
    const licenseSvc = new LicensingLicenseService(db, silent);
    compliance = new LicensingComplianceService(db, silent);

    const org = orgSvc.create('Compliance Test Org', 'brand');
    orgId = org.org_id;

    const assetId = randomUUID();
    const right = rightsSvc.createRight(assetId, 'commercial', 'worldwide');

    // License with end_date in the past for expiration test
    const lic = licenseSvc.create(right.right_id, assetId, orgId, {
      startDate: '2025-01-01',
      endDate: '2025-06-01',
      feeCents: 5000,
    });
    licenseId = lic.license_id;
    // Activate it so checkLicenseCompliance sees status = 'active'
    licenseSvc.updateStatus(licenseId, 'active', 'admin');
  });

  it('1. logEvent creates compliance record', () => {
    const ev = compliance.logEvent(licenseId, orgId, 'warning', 'medium', 'Test warning event');
    assert.ok(ev.event_id);
    assert.equal(ev.license_id, licenseId);
    assert.equal(ev.org_id, orgId);
    assert.equal(ev.event_type, 'warning');
    assert.equal(ev.severity, 'medium');
    assert.equal(ev.description, 'Test warning event');
    assert.equal(ev.resolved_at, null);
  });

  it('2. resolveEvent marks resolved', () => {
    const ev = compliance.logEvent(null, orgId, 'breach', 'high', 'Breach to resolve');
    assert.equal(ev.resolved_at, null);

    const resolved = compliance.resolveEvent(ev.event_id, 'Fixed the issue', 'resolver-user');
    assert.ok(resolved.resolved_at);
    assert.equal(resolved.resolution, 'Fixed the issue');
    assert.equal(resolved.resolved_by, 'resolver-user');
  });

  it('3. getEventsByOrg returns events', () => {
    const events = compliance.getEventsByOrg(orgId);
    assert.ok(events.length >= 2, 'should have at least 2 events logged above');
    for (const e of events) {
      assert.equal(e.org_id, orgId);
    }
  });

  it('4. getComplianceDashboard returns counts', () => {
    const dash = compliance.getComplianceDashboard(orgId);
    assert.equal(typeof dash.activeBreaches, 'number');
    assert.equal(typeof dash.warnings, 'number');
    assert.equal(typeof dash.overdueReports, 'number');
    assert.equal(typeof dash.upcomingExpirations, 'number');
    assert.equal(typeof dash.totalEvents, 'number');
    assert.equal(typeof dash.unresolvedEvents, 'number');
    assert.ok(dash.totalEvents >= 2, 'should count the events we created');
  });

  it('5. checkLicenseCompliance detects expired license', () => {
    const result = compliance.checkLicenseCompliance(licenseId);
    assert.equal(result.compliant, false);
    assert.ok(result.issues.includes('expired'), `expected 'expired' in issues, got: ${JSON.stringify(result.issues)}`);
  });
});

// ─── Enforcement Service ────────────────────────────────────────────────────
describe('LicensingEnforcementService', async () => {
  const { LicensingEnforcementService } = await import('../../../dist-app/src/services/licensing/licensingEnforcementService.js');
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');

  let enforcement: any;
  let licenseSvc: any;
  let orgId: string;
  const unlicensedAssetId = randomUUID();
  const exclusiveAssetId = randomUUID();
  let exclusiveLicenseId: string;
  let expiredLicenseId: string;

  before(() => {
    const orgSvc = new LicensingOrganizationService(db, silent);
    const rightsSvc = new LicensingRightsCatalogService(db, silent);
    licenseSvc = new LicensingLicenseService(db, silent);
    enforcement = new LicensingEnforcementService(db, silent);

    const org = orgSvc.create('Enforcement Test Org', 'agency');
    orgId = org.org_id;

    // Create an exclusive license for an asset (active, not expired)
    const exRight = rightsSvc.createRight(exclusiveAssetId, 'commercial', 'worldwide', 'exclusive');
    const exLic = licenseSvc.create(exRight.right_id, exclusiveAssetId, orgId, {
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      exclusivity: 'exclusive',
      feeCents: 20000,
    });
    exclusiveLicenseId = exLic.license_id;
    licenseSvc.updateStatus(exclusiveLicenseId, 'active', 'admin');

    // Create an expired license for checkExpirations test
    const expAssetId = randomUUID();
    const expRight = rightsSvc.createRight(expAssetId, 'print', 'US');
    const expLic = licenseSvc.create(expRight.right_id, expAssetId, orgId, {
      startDate: '2024-01-01',
      endDate: '2025-01-01',
      feeCents: 3000,
    });
    expiredLicenseId = expLic.license_id;
    licenseSvc.updateStatus(expiredLicenseId, 'active', 'admin');
  });

  it('6. enforceAtCommercePoint allows unlicensed asset', () => {
    const result = enforcement.enforceAtCommercePoint(unlicensedAssetId, 'purchase');
    assert.equal(result.allowed, true);
    assert.equal(result.activeLicenses, 0);
    assert.ok(result.reason.includes('unlicensed'));
  });

  it('7. enforceAtCommercePoint blocks exclusive licensed asset', () => {
    const result = enforcement.enforceAtCommercePoint(exclusiveAssetId, 'purchase');
    assert.equal(result.allowed, false);
    assert.equal(result.activeLicenses, 1);
    assert.ok(result.reason.includes('exclusive'));
  });

  it('8. suspendLicense changes status + logs event', () => {
    const suspended = enforcement.suspendLicense(exclusiveLicenseId, 'Terms violation', 'admin-user');
    assert.equal(suspended.status, 'suspended');

    // Check that a compliance event was logged
    const events = db.prepare(
      "SELECT * FROM licensing_compliance_events WHERE license_id = ? AND event_type = 'warning'",
    ).all(exclusiveLicenseId);
    assert.ok(events.length >= 1, 'should have logged a warning compliance event');
    assert.ok(events.some((e: any) => e.description.includes('suspended')));

    // Restore active for subsequent tests if needed
    licenseSvc.updateStatus(exclusiveLicenseId, 'active', 'admin');
  });

  it('9. revokeLicense changes status + logs breach event', () => {
    // Use a separate license so we don't interfere with the exclusive one
    const assetId2 = randomUUID();
    const rightsSvc2 = new LicensingRightsCatalogService(db, silent);
    const right2 = rightsSvc2.createRight(assetId2, 'web', 'worldwide');
    const lic2 = licenseSvc.create(right2.right_id, assetId2, orgId, {
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      feeCents: 1000,
    });
    licenseSvc.updateStatus(lic2.license_id, 'active', 'admin');

    const revoked = enforcement.revokeLicense(lic2.license_id, 'Fraud detected', 'admin-user');
    assert.equal(revoked.status, 'revoked');

    const events = db.prepare(
      "SELECT * FROM licensing_compliance_events WHERE license_id = ? AND event_type = 'breach'",
    ).all(lic2.license_id);
    assert.ok(events.length >= 1, 'should have logged a breach compliance event');
    assert.ok(events.some((e: any) => e.severity === 'critical'));
  });

  it('10. checkExpirations auto-expires past-due licenses', () => {
    const count = enforcement.checkExpirations();
    assert.ok(count >= 1, 'should expire at least the past-due license');

    const lic = licenseSvc.get(expiredLicenseId);
    assert.equal(lic.status, 'expired');

    // Should also have logged a term_expiration compliance event
    const events = db.prepare(
      "SELECT * FROM licensing_compliance_events WHERE license_id = ? AND event_type = 'term_expiration'",
    ).all(expiredLicenseId);
    assert.ok(events.length >= 1, 'should have logged a term_expiration event');
  });
});

// ─── Renewal Service ────────────────────────────────────────────────────────
describe('LicensingRenewalService', async () => {
  const { LicensingRenewalService } = await import('../../../dist-app/src/services/licensing/licensingRenewalService.js');
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');

  let renewal: any;
  let licenseSvc: any;
  let orgId: string;
  let soonExpiringLicenseId: string;
  let autoRenewLicenseId: string;

  before(() => {
    const orgSvc = new LicensingOrganizationService(db, silent);
    const rightsSvc = new LicensingRightsCatalogService(db, silent);
    licenseSvc = new LicensingLicenseService(db, silent);
    renewal = new LicensingRenewalService(db, silent);

    const org = orgSvc.create('Renewal Test Org', 'gallery');
    orgId = org.org_id;

    const assetId = randomUUID();
    const right = rightsSvc.createRight(assetId, 'print', 'worldwide');

    // License expiring in ~15 days (within 30-day window)
    const soonEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const soonLic = licenseSvc.create(right.right_id, assetId, orgId, {
      startDate: '2026-01-01',
      endDate: soonEnd,
      feeCents: 8000,
      maxImpressions: 500,
      maxUnits: 100,
      exclusivity: 'non-exclusive',
    });
    soonExpiringLicenseId = soonLic.license_id;
    licenseSvc.updateStatus(soonExpiringLicenseId, 'active', 'admin');

    // License expiring in ~5 days with auto_renew = 1 (within 7-day window)
    const autoEnd = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const assetId2 = randomUUID();
    const right2 = rightsSvc.createRight(assetId2, 'web', 'US');
    const autoLic = licenseSvc.create(right2.right_id, assetId2, orgId, {
      startDate: '2026-01-01',
      endDate: autoEnd,
      feeCents: 4000,
    });
    autoRenewLicenseId = autoLic.license_id;
    licenseSvc.updateStatus(autoRenewLicenseId, 'active', 'admin');
    // Set auto_renew flag directly
    db.prepare('UPDATE licensing_licenses SET auto_renew = 1 WHERE license_id = ?').run(autoRenewLicenseId);
  });

  it('11. getUpcomingRenewals returns expiring licenses', () => {
    const upcoming = renewal.getUpcomingRenewals(30);
    assert.ok(upcoming.length >= 1, 'should find at least the soon-expiring license');
    const ids = upcoming.map((l: any) => l.license_id);
    assert.ok(ids.includes(soonExpiringLicenseId), 'should include the 15-day-out license');
  });

  it('12. initiateRenewal creates new license from original', () => {
    const renewed = renewal.initiateRenewal(soonExpiringLicenseId);
    assert.ok(renewed.license_id);
    assert.notEqual(renewed.license_id, soonExpiringLicenseId);
    assert.equal(renewed.status, 'draft');
    assert.equal(renewed.org_id, orgId);
    assert.ok(renewed.notes.includes(soonExpiringLicenseId));
    assert.ok(renewed.license_hash, 'should have a proof hash');
  });

  it('13. renewal has same terms as original', () => {
    const original = licenseSvc.get(soonExpiringLicenseId);
    const renewed = renewal.initiateRenewal(soonExpiringLicenseId);

    assert.equal(renewed.right_id, original.right_id);
    assert.equal(renewed.asset_id, original.asset_id);
    assert.equal(renewed.org_id, original.org_id);
    assert.equal(renewed.territory, original.territory);
    assert.equal(renewed.exclusivity, original.exclusivity);
    assert.equal(renewed.fee_cents, original.fee_cents);
    assert.equal(renewed.max_impressions, original.max_impressions);
    assert.equal(renewed.max_units, original.max_units);
  });

  it('14. getRenewalHistory finds renewal chain', () => {
    const history = renewal.getRenewalHistory(soonExpiringLicenseId);
    assert.ok(history.length >= 1, 'should find at least one renewal');
    for (const h of history) {
      assert.ok(h.notes.includes(soonExpiringLicenseId));
    }
  });

  it('15. getAutoRenewCandidates returns auto-renew licenses', () => {
    const candidates = renewal.getAutoRenewCandidates();
    assert.ok(candidates.length >= 1, 'should find at least the auto-renew license');
    const ids = candidates.map((l: any) => l.license_id);
    assert.ok(ids.includes(autoRenewLicenseId), 'should include the auto-renew license');
    for (const c of candidates) {
      assert.equal(c.auto_renew, 1);
    }
  });
});
