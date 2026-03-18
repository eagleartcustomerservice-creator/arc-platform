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

// --- Organization Service ---
describe('LicensingOrganizationService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  let svc: any;

  before(() => { svc = new LicensingOrganizationService(db, silent); });

  it('create organization', () => {
    const org = svc.create('Acme Gallery', 'gallery', 'acme.com', 'billing@acme.com');
    assert.ok(org.org_id);
    assert.equal(org.name, 'Acme Gallery');
    assert.equal(org.org_type, 'gallery');
    assert.equal(org.status, 'active');
    assert.equal(org.onboarding_status, 'pending');
    assert.equal(org.tier, 'standard');
  });

  it('list returns records', () => {
    svc.create('Beta Museum', 'museum');
    const all = svc.list();
    assert.ok(all.length >= 2, 'should have at least 2 orgs');
    const names = all.map((o: any) => o.name);
    assert.ok(names.includes('Acme Gallery'));
    assert.ok(names.includes('Beta Museum'));
  });
});

// --- Rights Catalog Service ---
describe('LicensingRightsCatalogService', async () => {
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  let svc: any;
  const assetId = randomUUID();

  before(() => { svc = new LicensingRightsCatalogService(db, silent); });

  it('create right for asset', () => {
    const right = svc.createRight(assetId, 'print', 'worldwide', 'exclusive', 'flat', 5000);
    assert.ok(right.right_id);
    assert.equal(right.asset_id, assetId);
    assert.equal(right.right_type, 'print');
    assert.equal(right.territory, 'worldwide');
    assert.equal(right.exclusivity, 'exclusive');
    assert.equal(right.base_price_cents, 5000);
  });

  it('search filters by type', () => {
    svc.createRight(randomUUID(), 'web', 'US', 'non-exclusive', 'per_use', 100);
    const printResults = svc.search({ rightType: 'print' });
    assert.ok(printResults.length >= 1);
    for (const r of printResults) {
      assert.equal(r.right_type, 'print');
    }
    const webResults = svc.search({ rightType: 'web' });
    assert.ok(webResults.length >= 1);
    for (const r of webResults) {
      assert.equal(r.right_type, 'web');
    }
  });
});

// --- License Service ---
describe('LicensingLicenseService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');

  let orgSvc: any;
  let rightsSvc: any;
  let licenseSvc: any;
  let orgId: string;
  let rightId: string;
  const assetId = randomUUID();

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    rightsSvc = new LicensingRightsCatalogService(db, silent);
    licenseSvc = new LicensingLicenseService(db, silent);

    const org = orgSvc.create('License Test Org', 'brand');
    orgId = org.org_id;
    const right = rightsSvc.createRight(assetId, 'commercial', 'worldwide');
    rightId = right.right_id;
  });

  it('create with proof hash', () => {
    const license = licenseSvc.create(rightId, assetId, orgId, {
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      feeCents: 10000,
      maxImpressions: 1000,
      maxUnits: 500,
    });
    assert.ok(license.license_id);
    assert.equal(license.right_id, rightId);
    assert.equal(license.org_id, orgId);
    assert.equal(license.status, 'draft');
    assert.ok(license.license_hash, 'should have proof hash');
    assert.ok(license.canonical_json, 'should have canonical JSON');
    assert.equal(license.fee_cents, 10000);
  });

  it('activate changes status', () => {
    const license = licenseSvc.create(rightId, assetId, orgId, {
      startDate: '2026-03-01',
      feeCents: 5000,
    });
    assert.equal(license.status, 'draft');

    const activated = licenseSvc.updateStatus(license.license_id, 'active', 'admin-user');
    assert.equal(activated.status, 'active');
    assert.ok(activated.approved_by, 'should set approved_by');
    assert.ok(activated.approved_at, 'should set approved_at');
  });

  it('check caps -- within limits passes', () => {
    const license = licenseSvc.create(rightId, assetId, orgId, {
      startDate: '2026-04-01',
      maxImpressions: 1000,
      maxUnits: 500,
    });
    const result = licenseSvc.checkCaps(license.license_id, 500, 200);
    assert.equal(result.withinCaps, true);
    assert.deepEqual(result.exceeded, []);
  });

  it('check caps -- exceeded fails', () => {
    const license = licenseSvc.create(rightId, assetId, orgId, {
      startDate: '2026-05-01',
      maxImpressions: 1000,
      maxUnits: 500,
    });
    const result = licenseSvc.checkCaps(license.license_id, 1500, 600);
    assert.equal(result.withinCaps, false);
    assert.ok(result.exceeded.includes('impressions'));
    assert.ok(result.exceeded.includes('units'));
  });
});
