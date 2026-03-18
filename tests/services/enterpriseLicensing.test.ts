/**
 * Enterprise Licensing Service Tests
 *
 * Tests for license lifecycle (create → activate → track usage → terminate),
 * client management, subscription lifecycle, and revenue recording.
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EnterpriseLicensingService } from '../../dist-app/services/enterpriseLicensing.js';

// ============================================================
// READ-ONLY TESTS (shared DB)
// ============================================================

describe('EnterpriseLicensingService', () => {
  let db: any;
  let service: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new EnterpriseLicensingService(db);

    const now = new Date().toISOString();

    // Seed artist person (FK for master_assets.creator_person_id)
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('ent-artist1', 'artist', 'Enterprise Artist', ?, ?)`
    ).run(now, now);

    // Seed master asset (FK for license_agreements.master_id)
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('ent-master1', 'Enterprise Art', 'ent-artist1', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('e'.repeat(64), now, now);
  });

  it('should return all seeded license types', () => {
    const types = service.getLicenseTypes();
    assert.ok(Array.isArray(types), 'getLicenseTypes should return an array');
    assert.ok(types.length >= 5, `Expected at least 5 license types, got ${types.length}`);

    const codes = types.map((t: any) => t.type_code);
    assert.ok(codes.includes('personal'), 'should include personal license type');
    assert.ok(codes.includes('digital_display'), 'should include digital_display license type');
  });

  it('should retrieve a manually-seeded enterprise client', () => {
    const now = new Date().toISOString();
    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types LIMIT 1').get()?.client_type_id || null;
    db.prepare(
      `INSERT OR IGNORE INTO enterprise_clients
        (client_id, client_type_id, organization_name, organization_type,
         primary_contact_name, primary_contact_email, is_active, is_verified, created_at, updated_at)
       VALUES ('ent-cli-1', ?, 'Test Museum', 'museum', 'Jane Curator', 'jane@museum.org', 1, 0, ?, ?)`
    ).run(clientTypeId, now, now);

    const client = service.getClient('ent-cli-1');
    assert.ok(client, 'getClient should return the client');
    assert.equal(client.organization_name, 'Test Museum');
    assert.equal(client.organization_type, 'museum');
    assert.equal(client.is_verified, 0, 'new client should not be verified');
  });

  it('should calculate license fee with client type multiplier', () => {
    const fee = service.calculateLicenseFee('commercial_local', 'corporation');
    assert.ok(fee.total_fee_cents > 0, 'total_fee_cents should be positive');
    assert.equal(fee.client_type_multiplier, 2.5, 'corporation multiplier should be 2.5');
    assert.ok(fee.base_price_cents > 0, 'base_price_cents should be positive');
    assert.equal(fee.territory_multiplier, 3.0, 'default territory (worldwide) multiplier should be 3.0');
  });

  it('should return subscription plans', () => {
    const plans = service.getSubscriptionPlans();
    assert.ok(Array.isArray(plans), 'getSubscriptionPlans should return an array');
    assert.ok(plans.length >= 3, `Expected at least 3 subscription plans, got ${plans.length}`);

    const plan = plans[0];
    assert.ok(plan.plan_id, 'plan should have a plan_id');
    assert.ok(plan.plan_code, 'plan should have a plan_code');
    assert.ok(plan.billing_amount_cents > 0, 'billing amount should be positive');
    assert.ok(['monthly', 'quarterly', 'annual'].includes(plan.billing_period),
      'billing_period should be monthly, quarterly, or annual');
  });

  it('should list clients with filtering', () => {
    const allClients = service.listClients();
    assert.ok(Array.isArray(allClients), 'listClients should return an array');
    assert.ok(allClients.length >= 1, 'should have at least 1 client');

    const museums = service.listClients({ organization_type: 'museum' });
    assert.ok(museums.length >= 1, 'should find at least 1 museum');
    assert.equal(museums[0].organization_type, 'museum');

    const verified = service.listClients({ is_verified: true });
    assert.equal(verified.length, 0, 'no clients should be verified yet');
  });
});

// ============================================================
// CLIENT MANAGEMENT (fresh DB per test)
// ============================================================

describe('EnterpriseLicensing: Client Management', () => {
  let db: any;
  let service: EnterpriseLicensingService;

  beforeEach(() => {
    db = migrate();
    service = new EnterpriseLicensingService(db);
  });

  it('should create a client via service.createClient', () => {
    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types WHERE type_code = \'museum\' LIMIT 1').get()?.client_type_id;
    assert.ok(clientTypeId, 'museum client_type_id should exist');

    const clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'MoMA Test',
      organization_type: 'museum',
      contact_name: 'Test Contact',
      contact_email: 'test@moma.org',
      contact_phone: '555-1234',
    });

    assert.ok(clientId);
    assert.ok(clientId.startsWith('cli_'));

    const client = service.getClient(clientId);
    assert.ok(client);
    assert.equal(client!.organization_name, 'MoMA Test');
    assert.equal(client!.organization_type, 'museum');
    assert.equal(client!.is_verified, 0);
  });

  it('should verify a client and set verification_date', () => {
    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types LIMIT 1').get()?.client_type_id;
    const clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'Verified Corp',
      organization_type: 'corporation',
      contact_name: 'VP',
      contact_email: 'vp@corp.com',
    });

    service.verifyClient(clientId, 'https://contracts.example.com/agreement.pdf');

    const client = service.getClient(clientId);
    assert.ok(client);
    assert.equal(client!.is_verified, 1);
    assert.ok(client!.verification_date, 'verification_date should be set');
    assert.equal(client!.master_agreement_url, 'https://contracts.example.com/agreement.pdf');
  });
});

// ============================================================
// LICENSE LIFECYCLE (fresh DB per test)
// ============================================================

describe('EnterpriseLicensing: License Lifecycle', () => {
  let db: any;
  let service: EnterpriseLicensingService;
  let clientId: string;

  beforeEach(() => {
    db = migrate();
    service = new EnterpriseLicensingService(db);

    const now = new Date().toISOString();

    // Seed artist + master asset
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('artist-lic', 'artist', 'License Artist', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('master-lic', 'Licensed Artwork', 'artist-lic', 'era1',
               'activated', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('f'.repeat(64), now, now);

    // Create client via service
    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types WHERE type_code = \'museum\' LIMIT 1').get()?.client_type_id;
    clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'License Test Museum',
      organization_type: 'museum',
      contact_name: 'Curator',
      contact_email: 'curator@museum.org',
    });
  });

  it('should create a license agreement in draft status', () => {
    const agreementId = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'digital_display',
      territory: 'national',
      duration_days: 365,
    });

    assert.ok(agreementId);
    assert.ok(agreementId.startsWith('lic_'));

    const license = service.getLicense(agreementId);
    assert.ok(license);
    assert.equal(license!.status, 'draft');
    assert.equal(license!.master_id, 'master-lic');
    assert.equal(license!.client_id, clientId);
    assert.equal(license!.territory, 'national');
    assert.ok(license!.effective_date, 'effective_date should be set');
    assert.ok(license!.license_fee_cents > 0, 'license_fee_cents should be positive');
    assert.ok(license!.agreement_name, 'agreement_name should be set');
  });

  it('should activate a draft license', () => {
    const agreementId = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'personal',
    });

    service.activateLicense(agreementId, 'https://contracts.example.com/signed.pdf');

    const license = service.getLicense(agreementId);
    assert.ok(license);
    assert.equal(license!.status, 'active');
    assert.equal(license!.contract_url, 'https://contracts.example.com/signed.pdf');
  });

  it('should record revenue transaction on activation', () => {
    const agreementId = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'commercial_local',
      territory: 'regional',
    });

    service.activateLicense(agreementId);

    // Verify revenue_transactions has a record
    const txn: any = db.prepare(
      `SELECT * FROM revenue_transactions WHERE source_id = ?`
    ).get(agreementId);

    assert.ok(txn, 'should have a revenue transaction');
    assert.equal(txn.master_id, 'master-lic');
    assert.equal(txn.artist_id, 'artist-lic');
    assert.equal(txn.source_type, 'license_fee');
    assert.ok(txn.gross_revenue_cents > 0);
    assert.ok(txn.artist_pct > 0);
    assert.ok(txn.platform_pct > 0);
    assert.ok(txn.artist_payout_cents > 0);
    assert.ok(txn.platform_fee_cents > 0);
  });

  it('should throw when activating an already active license', () => {
    const agreementId = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'personal',
    });

    service.activateLicense(agreementId);

    assert.throws(() => {
      service.activateLicense(agreementId);
    }, /already activated|not found/);
  });

  it('should terminate an active license', () => {
    const agreementId = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'digital_display',
    });

    service.activateLicense(agreementId);
    service.terminateLicense(agreementId);

    const license = service.getLicense(agreementId);
    assert.ok(license);
    assert.equal(license!.status, 'terminated');
    assert.ok(license!.expiration_date, 'expiration_date should be set on termination');
  });

  it('should list licenses with filters', () => {
    const id1 = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'personal',
    });
    service.activateLicense(id1);

    const id2 = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: 'digital_display',
    });

    const all = service.listLicenses({ client_id: clientId });
    assert.ok(all.length >= 2);

    const active = service.listLicenses({ client_id: clientId, status: 'active' });
    assert.equal(active.length, 1);
    assert.equal(active[0].agreement_id, id1);

    const drafts = service.listLicenses({ client_id: clientId, status: 'draft' });
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].agreement_id, id2);
  });

  it('should reject exclusive license when one already exists', () => {
    // Get a license type that allows exclusivity
    const licenseType: any = db.prepare(
      `SELECT type_code FROM license_types WHERE is_exclusive_available = 1 LIMIT 1`
    ).get();

    if (!licenseType) {
      // Skip if no exclusive types exist
      return;
    }

    const id1 = service.createLicense({
      master_id: 'master-lic',
      client_id: clientId,
      license_type_code: licenseType.type_code,
      is_exclusive: true,
    });
    service.activateLicense(id1);

    // Second exclusive should throw
    assert.throws(() => {
      service.createLicense({
        master_id: 'master-lic',
        client_id: clientId,
        license_type_code: licenseType.type_code,
        is_exclusive: true,
      });
    }, /Exclusive license already exists/);
  });
});

// ============================================================
// USAGE TRACKING (fresh DB per test)
// ============================================================

describe('EnterpriseLicensing: Usage Tracking', () => {
  let db: any;
  let service: EnterpriseLicensingService;
  let agreementId: string;

  beforeEach(() => {
    db = migrate();
    service = new EnterpriseLicensingService(db);

    const now = new Date().toISOString();

    // Seed artist + master + client + license
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('artist-usg', 'artist', 'Usage Artist', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('master-usg', 'Usage Art', 'artist-usg', 'era1',
               'activated', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('a'.repeat(64), now, now);

    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types LIMIT 1').get()?.client_type_id;
    const clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'Usage Museum',
      organization_type: 'museum',
      contact_name: 'Usage Contact',
      contact_email: 'usage@museum.org',
    });

    agreementId = service.createLicense({
      master_id: 'master-usg',
      client_id: clientId,
      license_type_code: 'digital_display',
    });

    service.activateLicense(agreementId);
  });

  it('should track usage events against a license', () => {
    const eventId = service.trackUsage({
      agreement_id: agreementId,
      usage_type: 'display',
      usage_metadata: { venue: 'Main Gallery', resolution: '4K' },
    });

    assert.ok(eventId);
    assert.ok(eventId.startsWith('lue_'));

    // Verify in DB
    const event: any = db.prepare(
      `SELECT * FROM license_usage_events WHERE event_id = ?`
    ).get(eventId);

    assert.ok(event);
    assert.equal(event.agreement_id, agreementId);
    assert.equal(event.event_type, 'display');
    assert.ok(event.event_date);
    assert.ok(event.usage_notes);
    const metadata = JSON.parse(event.usage_notes);
    assert.equal(metadata.venue, 'Main Gallery');
  });

  it('should return accurate usage stats', () => {
    // Track 3 usage events
    service.trackUsage({ agreement_id: agreementId, usage_type: 'display' });
    service.trackUsage({ agreement_id: agreementId, usage_type: 'print' });
    service.trackUsage({ agreement_id: agreementId, usage_type: 'stream' });

    const stats = service.getUsageStats(agreementId);
    assert.equal(stats.total_usage, 3);
    assert.ok(stats.last_usage, 'last_usage should be set');
  });

  it('should return zero usage for a license with no events', () => {
    const stats = service.getUsageStats(agreementId);
    assert.equal(stats.total_usage, 0);
    assert.equal(stats.last_usage, null);
  });

  it('should throw when tracking usage for nonexistent license', () => {
    assert.throws(() => {
      service.trackUsage({
        agreement_id: 'nonexistent-id',
        usage_type: 'display',
      });
    }, /License not found/);
  });
});

// ============================================================
// SUBSCRIPTION LIFECYCLE (fresh DB per test)
// ============================================================

describe('EnterpriseLicensing: Subscription Lifecycle', () => {
  let db: any;
  let service: EnterpriseLicensingService;
  let clientId: string;

  beforeEach(() => {
    db = migrate();
    service = new EnterpriseLicensingService(db);

    const now = new Date().toISOString();

    // Create client via service
    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types WHERE type_code = \'hotel\' LIMIT 1').get()?.client_type_id
      || db.prepare('SELECT client_type_id FROM client_types LIMIT 1').get()?.client_type_id;
    clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'Subscription Hotel',
      organization_type: 'hotel',
      contact_name: 'Manager',
      contact_email: 'manager@hotel.com',
    });
  });

  it('should create a subscription with correct period dates', () => {
    const subscriptionId = service.createSubscription({
      client_id: clientId,
      plan_code: 'museum_basic',
    });

    assert.ok(subscriptionId);
    assert.ok(subscriptionId.startsWith('sub_'));

    // Verify in DB
    const sub: any = db.prepare(
      `SELECT * FROM client_subscriptions WHERE subscription_id = ?`
    ).get(subscriptionId);

    assert.ok(sub);
    assert.equal(sub.client_id, clientId);
    assert.equal(sub.status, 'active');
    assert.ok(sub.start_date);
    assert.ok(sub.current_period_start);
    assert.ok(sub.current_period_end);
    assert.ok(sub.billing_amount_cents > 0);
    assert.ok(sub.next_billing_date);

    // current_period_end should be after current_period_start
    assert.ok(new Date(sub.current_period_end) > new Date(sub.current_period_start));
  });

  it('should throw for invalid plan code', () => {
    assert.throws(() => {
      service.createSubscription({
        client_id: clientId,
        plan_code: 'nonexistent_plan',
      });
    }, /not found/);
  });

  it('should cancel an active subscription', () => {
    const subscriptionId = service.createSubscription({
      client_id: clientId,
      plan_code: 'museum_basic',
    });

    service.cancelSubscription(subscriptionId);

    const sub: any = db.prepare(
      `SELECT * FROM client_subscriptions WHERE subscription_id = ?`
    ).get(subscriptionId);

    assert.equal(sub.status, 'canceled');
    assert.ok(sub.canceled_at, 'canceled_at should be set');
    assert.ok(sub.ended_at, 'ended_at should be set');
  });

  it('should throw when cancelling a non-active subscription', () => {
    const subscriptionId = service.createSubscription({
      client_id: clientId,
      plan_code: 'museum_basic',
    });

    service.cancelSubscription(subscriptionId);

    assert.throws(() => {
      service.cancelSubscription(subscriptionId);
    }, /not found or not active/);
  });

  it('should process billing for a due subscription', () => {
    const subscriptionId = service.createSubscription({
      client_id: clientId,
      plan_code: 'museum_basic',
    });

    // Backdate the next_billing_date to make it due
    db.prepare(
      `UPDATE client_subscriptions
       SET next_billing_date = datetime('now', '-1 day')
       WHERE subscription_id = ?`
    ).run(subscriptionId);

    // Process billing
    service.processSubscriptionBilling(subscriptionId);

    // Verify dates advanced
    const sub: any = db.prepare(
      `SELECT * FROM client_subscriptions WHERE subscription_id = ?`
    ).get(subscriptionId);

    assert.ok(sub.last_billing_date, 'last_billing_date should be set after billing');
    assert.ok(new Date(sub.next_billing_date) > new Date(sub.last_billing_date),
      'next_billing_date should be after last_billing_date');

    // Verify ledger entry was created
    const ledgerEntries: any[] = db.prepare(
      `SELECT * FROM ledger_entries WHERE description LIKE ?`
    ).all(`%${subscriptionId}%`);

    assert.ok(ledgerEntries.length >= 2, 'should have debit and credit ledger entries');
  });

  it('should throw when billing is not yet due', () => {
    const subscriptionId = service.createSubscription({
      client_id: clientId,
      plan_code: 'museum_basic',
    });

    // next_billing_date is in the future by default
    assert.throws(() => {
      service.processSubscriptionBilling(subscriptionId);
    }, /not due yet/);
  });
});

// ============================================================
// REVENUE SUMMARY (fresh DB per test)
// ============================================================

describe('EnterpriseLicensing: Revenue Summary', () => {
  let db: any;
  let service: EnterpriseLicensingService;

  beforeEach(() => {
    db = migrate();
    service = new EnterpriseLicensingService(db);

    const now = new Date().toISOString();

    // Seed artist + master + client
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('artist-rev', 'artist', 'Revenue Artist', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('master-rev', 'Revenue Art', 'artist-rev', 'era1',
               'activated', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('b'.repeat(64), now, now);

    const clientTypeId = db.prepare('SELECT client_type_id FROM client_types LIMIT 1').get()?.client_type_id;
    const clientId = service.createClient({
      client_type_id: clientTypeId,
      organization_name: 'Revenue Corp',
      organization_type: 'corporation',
      contact_name: 'CFO',
      contact_email: 'cfo@corp.com',
    });

    // Create and activate two licenses
    const lic1 = service.createLicense({
      master_id: 'master-rev',
      client_id: clientId,
      license_type_code: 'commercial_local',
    });
    service.activateLicense(lic1);

    const lic2 = service.createLicense({
      master_id: 'master-rev',
      client_id: clientId,
      license_type_code: 'digital_display',
    });
    service.activateLicense(lic2);
  });

  it('should return revenue summary with totals', () => {
    const summary = service.getLicenseRevenueSummary();

    assert.ok(summary.total_licenses >= 2);
    assert.ok(summary.total_revenue_cents > 0);
    assert.ok(Array.isArray(summary.by_license_type));
    assert.ok(Array.isArray(summary.by_client_type));
  });

  it('should filter revenue summary by client_id', () => {
    const clients = service.listClients();
    assert.ok(clients.length > 0);

    const summary = service.getLicenseRevenueSummary({
      client_id: clients[0].client_id,
    });

    assert.ok(summary.total_licenses >= 1);
    assert.ok(summary.total_revenue_cents > 0);
  });
});
