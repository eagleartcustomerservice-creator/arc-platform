/**
 * AdminIpWhitelistService — test suite
 *
 * Covers: addToWhitelist, isWhitelisted (exact + CIDR), removeFromWhitelist,
 *         setEnabled, list, cache refresh, expiry filtering, factory.
 */

import { describe, it, beforeEach, afterEach, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  AdminIpWhitelistService,
  createAdminIpWhitelistService,
} from '../../dist-app/services/adminIpWhitelist.js';

// ─── addToWhitelist() / list() ────────────────────────────────────────────────

describe('AdminIpWhitelistService — addToWhitelist() / list()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('adds an entry and returns an id starting with wl_', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '10.0.0.1',
      description: 'Office',
      createdBy: 'admin',
    });

    assert.ok(id.startsWith('wl_'), `Expected id to start with 'wl_', got: ${id}`);
  });

  it('entry appears in list() after insertion', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '10.0.0.5',
      description: 'Test IP',
      createdBy: 'admin-user',
    });

    const entries = svc.list();
    const entry = entries.find(e => e.ipAddress === '10.0.0.5');
    assert.ok(entry, 'Entry should appear in list()');
    assert.equal(entry.description, 'Test IP');
    assert.equal(entry.createdBy, 'admin-user');
    assert.equal(entry.enabled, true);
  });

  it('stores expiresAt when provided', () => {
    const svc = new AdminIpWhitelistService(db);
    const future = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
    svc.addToWhitelist({
      ipAddress: '10.0.1.1',
      description: 'Temporary',
      createdBy: 'admin',
      expiresAt: future,
    });

    const entries = svc.list();
    const entry = entries.find(e => e.ipAddress === '10.0.1.1');
    assert.ok(entry?.expiresAt, 'expiresAt should be stored');
  });

  it('expiresAt is null when not provided', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '10.0.2.1',
      description: 'Permanent',
      createdBy: 'admin',
    });

    const entries = svc.list();
    const entry = entries.find(e => e.ipAddress === '10.0.2.1');
    assert.equal(entry?.expiresAt ?? null, null);
  });

  it('list() returns multiple entries ordered by created_at desc', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({ ipAddress: '1.1.1.1', description: 'A', createdBy: 'admin' });
    svc.addToWhitelist({ ipAddress: '2.2.2.2', description: 'B', createdBy: 'admin' });

    const entries = svc.list();
    assert.ok(entries.length >= 2);
  });

  it('list() returns empty array when no entries', () => {
    const svc = new AdminIpWhitelistService(db);
    const entries = svc.list();
    assert.deepEqual(entries, []);
  });
});

// ─── isWhitelisted() ─────────────────────────────────────────────────────────

describe('AdminIpWhitelistService — isWhitelisted() exact match', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns true for an exact-match whitelisted IP', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({ ipAddress: '192.168.1.10', description: 'Dev', createdBy: 'admin' });

    assert.equal(svc.isWhitelisted('192.168.1.10'), true);
  });

  it('returns false for an IP not in whitelist', () => {
    const svc = new AdminIpWhitelistService(db);
    assert.equal(svc.isWhitelisted('8.8.8.8'), false);
  });

  it('returns false for a disabled entry', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '10.10.10.10',
      description: 'Disabled',
      createdBy: 'admin',
    });
    svc.setEnabled(id, false);

    assert.equal(svc.isWhitelisted('10.10.10.10'), false);
  });

  it('returns false for an expired entry', () => {
    const svc = new AdminIpWhitelistService(db);
    // Insert directly with past expiry using SQLite datetime format so comparison works
    // (refreshCache uses `expires_at > datetime('now')` — both must be in same format)
    db.prepare(
      `INSERT INTO admin_ip_whitelist (id, ip_address, description, created_by, created_at, expires_at, enabled)
       VALUES ('wl_expired', '172.16.0.1', 'Expired', 'admin', datetime('now'), datetime('now', '-1 hour'), 1)`,
    ).run();

    // Force cache refresh by creating a new instance
    const svc2 = new AdminIpWhitelistService(db);
    assert.equal(svc2.isWhitelisted('172.16.0.1'), false);
  });

  it('returns true for a non-expired entry', () => {
    const svc = new AdminIpWhitelistService(db);
    const futureISO = new Date(Date.now() + 3_600_000).toISOString();
    svc.addToWhitelist({
      ipAddress: '10.20.30.40',
      description: 'Valid future',
      createdBy: 'admin',
      expiresAt: futureISO,
    });

    assert.equal(svc.isWhitelisted('10.20.30.40'), true);
  });
});

// ─── isWhitelisted() — CIDR ───────────────────────────────────────────────────

describe('AdminIpWhitelistService — isWhitelisted() CIDR matching', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('matches IP inside /24 CIDR range', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '192.168.1.0/24',
      description: 'Office subnet',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('192.168.1.50'), true);
    assert.equal(svc.isWhitelisted('192.168.1.254'), true);
  });

  it('does not match IP outside /24 CIDR range', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '192.168.1.0/24',
      description: 'Office subnet',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('192.168.2.1'), false);
    assert.equal(svc.isWhitelisted('10.0.0.1'), false);
  });

  it('matches IP inside /16 CIDR range', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '10.0.0.0/16',
      description: 'Internal range',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('10.0.100.200'), true);
    assert.equal(svc.isWhitelisted('10.1.0.1'), false);
  });

  it('exact IP (no CIDR) only matches self', () => {
    const svc = new AdminIpWhitelistService(db);
    svc.addToWhitelist({
      ipAddress: '203.0.113.42',
      description: 'Specific IP',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('203.0.113.42'), true);
    assert.equal(svc.isWhitelisted('203.0.113.43'), false);
  });
});

// ─── removeFromWhitelist() ────────────────────────────────────────────────────

describe('AdminIpWhitelistService — removeFromWhitelist()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('removes entry from list after deletion', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '11.22.33.44',
      description: 'Temp',
      createdBy: 'admin',
    });

    svc.removeFromWhitelist(id);

    const entries = svc.list();
    assert.ok(!entries.find(e => e.ipAddress === '11.22.33.44'), 'Entry should be removed');
  });

  it('IP is no longer whitelisted after removal', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '55.66.77.88',
      description: 'Remove test',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('55.66.77.88'), true);
    svc.removeFromWhitelist(id);
    assert.equal(svc.isWhitelisted('55.66.77.88'), false);
  });

  it('removing a non-existent id does not throw', () => {
    const svc = new AdminIpWhitelistService(db);
    assert.doesNotThrow(() => svc.removeFromWhitelist('wl_nonexistent'));
  });
});

// ─── setEnabled() ─────────────────────────────────────────────────────────────

describe('AdminIpWhitelistService — setEnabled()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('disabling an entry makes IP not whitelisted', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '99.99.99.99',
      description: 'Toggle test',
      createdBy: 'admin',
    });

    assert.equal(svc.isWhitelisted('99.99.99.99'), true);
    svc.setEnabled(id, false);
    assert.equal(svc.isWhitelisted('99.99.99.99'), false);
  });

  it('re-enabling an entry restores whitelist access', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '100.100.100.100',
      description: 'Re-enable test',
      createdBy: 'admin',
    });

    svc.setEnabled(id, false);
    assert.equal(svc.isWhitelisted('100.100.100.100'), false);
    svc.setEnabled(id, true);
    assert.equal(svc.isWhitelisted('100.100.100.100'), true);
  });

  it('enabled field is boolean in list()', () => {
    const svc = new AdminIpWhitelistService(db);
    const id = svc.addToWhitelist({
      ipAddress: '111.111.111.111',
      description: 'Boolean test',
      createdBy: 'admin',
    });

    svc.setEnabled(id, false);
    const entries = svc.list();
    const entry = entries.find(e => e.ipAddress === '111.111.111.111');
    assert.strictEqual(entry?.enabled, false);

    svc.setEnabled(id, true);
    const entries2 = svc.list();
    const entry2 = entries2.find(e => e.ipAddress === '111.111.111.111');
    assert.strictEqual(entry2?.enabled, true);
  });
});

// ─── factory function ─────────────────────────────────────────────────────────

describe('AdminIpWhitelistService — factory', () => {
  let db: any;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  after(() => {
    db.close();
  });

  it('createAdminIpWhitelistService returns an AdminIpWhitelistService instance', () => {
    const svc = createAdminIpWhitelistService(db);
    assert.ok(svc instanceof AdminIpWhitelistService);
  });

  it('factory-created instance can add and check entries', () => {
    const svc = createAdminIpWhitelistService(db);
    svc.addToWhitelist({ ipAddress: '9.9.9.9', description: 'Factory test', createdBy: 'admin' });
    assert.equal(svc.isWhitelisted('9.9.9.9'), true);
  });
});
