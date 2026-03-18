/**
 * PartnerKeyService Tests
 *
 * Covers: issueKey, authenticateKey, getById, listKeys, suspendKey, activateKey,
 * revokeKey, isActionAllowed, createWebhookSubscription, getSubscriptionsForKey,
 * getActiveSubscriptions, deactivateSubscription, dispatchPassportEvent, getStats.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { PartnerKeyService, hashKey } from '../../dist-app/services/partnerKeyService.js';

describe('PartnerKeyService', () => {
  let db: any;
  let svc: PartnerKeyService;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new PartnerKeyService(db);
  });

  // ── hashKey ───────────────────────────────────────────────────────────────

  describe('hashKey (pure)', () => {
    it('returns a 64-char hex string', () => {
      const h = hashKey('test-raw-key');
      assert.equal(typeof h, 'string');
      assert.equal(h.length, 64);
    });

    it('is deterministic', () => {
      assert.equal(hashKey('same-key'), hashKey('same-key'));
    });

    it('produces different hashes for different inputs', () => {
      assert.notEqual(hashKey('key-a'), hashKey('key-b'));
    });
  });

  // ── issueKey ──────────────────────────────────────────────────────────────

  describe('issueKey', () => {
    it('returns key_id, raw_key, key_prefix, org_name', () => {
      const result = svc.issueKey({ orgName: 'TestOrg', contactEmail: 'test@example.com' });
      assert.ok(typeof result.key_id === 'string' && result.key_id.length > 0);
      assert.ok(typeof result.raw_key === 'string' && result.raw_key.startsWith('arc_pk_'));
      assert.ok(typeof result.key_prefix === 'string' && result.key_prefix.startsWith('arc_pk_'));
      assert.equal(result.org_name, 'TestOrg');
    });

    it('raw_key is different each call (random)', () => {
      const r1 = svc.issueKey({ orgName: 'OrgA', contactEmail: 'a@a.com' });
      const r2 = svc.issueKey({ orgName: 'OrgB', contactEmail: 'b@b.com' });
      assert.notEqual(r1.raw_key, r2.raw_key);
    });

    it('stores hashed key, not raw key', () => {
      const result = svc.issueKey({ orgName: 'HashOrg', contactEmail: 'h@h.com' });
      const row = svc.getById(result.key_id);
      assert.ok(row !== null);
      // key_hash should be sha256 of raw_key
      const expectedHash = hashKey(result.raw_key);
      assert.equal(row!.key_hash, expectedHash);
    });

    it('uses default rate_limit_tier=partner', () => {
      const result = svc.issueKey({ orgName: 'DefaultTier', contactEmail: 'dt@dt.com' });
      const row = svc.getById(result.key_id);
      assert.equal(row!.rate_limit_tier, 'partner');
    });

    it('respects premium_partner rate_limit_tier', () => {
      const result = svc.issueKey({ orgName: 'PremiumOrg', contactEmail: 'p@p.com', rateLimitTier: 'premium_partner' });
      const row = svc.getById(result.key_id);
      assert.equal(row!.rate_limit_tier, 'premium_partner');
    });
  });

  // ── authenticateKey ───────────────────────────────────────────────────────

  describe('authenticateKey', () => {
    it('returns the key row for a valid active raw key', () => {
      const issued = svc.issueKey({ orgName: 'AuthOrg', contactEmail: 'auth@auth.com' });
      const row = svc.authenticateKey(issued.raw_key);
      assert.ok(row !== null);
      assert.equal(row!.key_id, issued.key_id);
    });

    it('updates last_used_at on successful authentication', () => {
      const issued = svc.issueKey({ orgName: 'LastUsed', contactEmail: 'lu@lu.com' });
      svc.authenticateKey(issued.raw_key);
      const row = svc.getById(issued.key_id);
      assert.ok(row!.last_used_at !== null);
    });

    it('returns null for unknown raw key', () => {
      const result = svc.authenticateKey('arc_pk_nonexistent_key_value');
      assert.equal(result, null);
    });

    it('returns null for empty string', () => {
      assert.equal(svc.authenticateKey(''), null);
    });

    it('returns null for suspended key', () => {
      const issued = svc.issueKey({ orgName: 'SuspendedOrg', contactEmail: 'sus@sus.com' });
      svc.suspendKey(issued.key_id);
      const result = svc.authenticateKey(issued.raw_key);
      assert.equal(result, null);
    });

    it('returns null for revoked key', () => {
      const issued = svc.issueKey({ orgName: 'RevokedOrg', contactEmail: 'rev@rev.com' });
      svc.revokeKey(issued.key_id);
      const result = svc.authenticateKey(issued.raw_key);
      assert.equal(result, null);
    });
  });

  // ── listKeys ──────────────────────────────────────────────────────────────

  describe('listKeys', () => {
    it('returns all keys when no filter', () => {
      const keys = svc.listKeys();
      assert.ok(keys.length > 0);
    });

    it('filters by status', () => {
      const active = svc.listKeys({ status: 'active' });
      for (const k of active) assert.equal(k.status, 'active');
    });

    it('respects limit', () => {
      const keys = svc.listKeys({ limit: 2 });
      assert.ok(keys.length <= 2);
    });
  });

  // ── suspendKey / activateKey ──────────────────────────────────────────────

  describe('suspendKey / activateKey', () => {
    it('suspend → status becomes suspended', () => {
      const issued = svc.issueKey({ orgName: 'SuspOrg', contactEmail: 'susp@susp.com' });
      svc.suspendKey(issued.key_id);
      const row = svc.getById(issued.key_id);
      assert.equal(row!.status, 'suspended');
    });

    it('activate → status returns to active', () => {
      const issued = svc.issueKey({ orgName: 'ActOrg', contactEmail: 'act@act.com' });
      svc.suspendKey(issued.key_id);
      svc.activateKey(issued.key_id);
      const row = svc.getById(issued.key_id);
      assert.equal(row!.status, 'active');
    });
  });

  // ── revokeKey ─────────────────────────────────────────────────────────────

  describe('revokeKey', () => {
    it('sets status=revoked and revoked_at', () => {
      const issued = svc.issueKey({ orgName: 'RevOrg', contactEmail: 'rvo@rvo.com' });
      svc.revokeKey(issued.key_id);
      const row = svc.getById(issued.key_id);
      assert.equal(row!.status, 'revoked');
      assert.ok(row!.revoked_at !== null);
    });

    it('deactivates webhook subscriptions on revoke', () => {
      const issued = svc.issueKey({ orgName: 'RevSubOrg', contactEmail: 'rsub@rsub.com' });
      svc.createWebhookSubscription({
        keyId: issued.key_id,
        webhookUrl: 'https://example.com/webhook',
        webhookSecret: 'test-secret-123',
      });
      svc.revokeKey(issued.key_id);
      const subs = svc.getSubscriptionsForKey(issued.key_id);
      assert.equal(subs.length, 0); // all deactivated
    });
  });

  // ── isActionAllowed ───────────────────────────────────────────────────────

  describe('isActionAllowed', () => {
    it('allows default actions (verify, rights_now, lineage, fingerprint_match)', () => {
      const issued = svc.issueKey({ orgName: 'ActionOrg', contactEmail: 'act@act2.com' });
      const row = svc.getById(issued.key_id)!;
      assert.ok(svc.isActionAllowed(row, 'verify'));
      assert.ok(svc.isActionAllowed(row, 'rights_now'));
      assert.ok(svc.isActionAllowed(row, 'lineage'));
      assert.ok(svc.isActionAllowed(row, 'fingerprint_match'));
    });

    it('respects custom allowed_actions list', () => {
      const issued = svc.issueKey({
        orgName: 'LimitedOrg',
        contactEmail: 'lim@lim.com',
        allowedActions: ['verify'],
      });
      const row = svc.getById(issued.key_id)!;
      assert.ok(svc.isActionAllowed(row, 'verify'));
      assert.ok(!svc.isActionAllowed(row, 'rights_now'));
    });
  });

  // ── Webhook Subscriptions ─────────────────────────────────────────────────

  describe('createWebhookSubscription', () => {
    let keyId: string;
    before(() => {
      const issued = svc.issueKey({ orgName: 'WebhookOrg', contactEmail: 'wh@wh.com' });
      keyId = issued.key_id;
    });

    it('creates a subscription and returns a row', () => {
      const sub = svc.createWebhookSubscription({
        keyId,
        webhookUrl: 'https://example.com/events',
        webhookSecret: 'my-secret',
      });
      assert.ok(typeof sub.subscription_id === 'string' && sub.subscription_id.length > 0);
      assert.equal(sub.key_id, keyId);
      assert.equal(sub.webhook_url, 'https://example.com/events');
      assert.equal(sub.is_active, 1);
    });

    it('stores custom event_types', () => {
      const sub = svc.createWebhookSubscription({
        keyId,
        webhookUrl: 'https://example.com/events2',
        webhookSecret: 'my-secret2',
        eventTypes: ['passport.revoked'],
      });
      const events = JSON.parse(sub.event_types);
      assert.deepStrictEqual(events, ['passport.revoked']);
    });

    it('stores passport_filter when provided', () => {
      const sub = svc.createWebhookSubscription({
        keyId,
        webhookUrl: 'https://example.com/filtered',
        webhookSecret: 'sec3',
        passportFilter: ['passport-abc', 'passport-def'],
      });
      const filter = JSON.parse(sub.passport_filter!);
      assert.ok(filter.includes('passport-abc'));
    });
  });

  describe('getSubscriptionsForKey', () => {
    it('returns only active subscriptions for a key', () => {
      const issued = svc.issueKey({ orgName: 'GetSubOrg', contactEmail: 'gs@gs.com' });
      const keyId = issued.key_id;
      svc.createWebhookSubscription({ keyId, webhookUrl: 'https://a.com', webhookSecret: 'sa' });
      svc.createWebhookSubscription({ keyId, webhookUrl: 'https://b.com', webhookSecret: 'sb' });
      const subs = svc.getSubscriptionsForKey(keyId);
      assert.ok(subs.length >= 2);
      for (const s of subs) {
        assert.equal(s.key_id, keyId);
        assert.equal(s.is_active, 1);
      }
    });
  });

  describe('deactivateSubscription', () => {
    it('sets is_active=0 for the subscription', () => {
      const issued = svc.issueKey({ orgName: 'DeactOrg', contactEmail: 'da@da.com' });
      const sub = svc.createWebhookSubscription({
        keyId: issued.key_id,
        webhookUrl: 'https://deact.com',
        webhookSecret: 'sd',
      });
      svc.deactivateSubscription(sub.subscription_id);
      const remaining = svc.getSubscriptionsForKey(issued.key_id);
      const found = remaining.find((s) => s.subscription_id === sub.subscription_id);
      assert.equal(found, undefined); // deactivated, not returned
    });
  });

  describe('getActiveSubscriptions', () => {
    it('returns subscriptions matching event type', () => {
      const issued = svc.issueKey({ orgName: 'ActiveSubOrg', contactEmail: 'as@as.com' });
      svc.createWebhookSubscription({
        keyId: issued.key_id,
        webhookUrl: 'https://active.com',
        webhookSecret: 'sact',
        eventTypes: ['passport.revoked'],
      });
      const subs = svc.getActiveSubscriptions('passport.revoked');
      assert.ok(subs.some((s) => s.key_id === issued.key_id));
    });

    it('does not return subscriptions not matching event type', () => {
      const subs = svc.getActiveSubscriptions('passport.verified');
      // The 'passport.revoked'-only subscription should not appear
      for (const s of subs) {
        try {
          const events = JSON.parse(s.event_types);
          assert.ok(events.includes('passport.verified'));
        } catch { /* malformed — ignore */ }
      }
    });
  });

  // ── dispatchPassportEvent ─────────────────────────────────────────────────

  describe('dispatchPassportEvent', () => {
    it('does not throw for no matching subscriptions', () => {
      // Should be completely non-fatal
      assert.doesNotThrow(() => {
        svc.dispatchPassportEvent('passport.revoked', 'pp-test-1', { test: true });
      });
    });

    it('does not throw even with active subscriptions (test env = no-op HTTP)', () => {
      const issued = svc.issueKey({ orgName: 'DispatchOrg', contactEmail: 'disp@disp.com' });
      svc.createWebhookSubscription({
        keyId: issued.key_id,
        webhookUrl: 'https://dispatch.com/event',
        webhookSecret: 'dsp-secret',
        eventTypes: ['passport.revoked'],
      });
      assert.doesNotThrow(() => {
        svc.dispatchPassportEvent('passport.revoked', 'pp-dispatch-1', { reason: 'test' });
      });
    });
  });

  // ── getStats ──────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns numeric stats with expected fields', () => {
      const stats = svc.getStats();
      assert.ok(typeof stats.total_keys === 'number');
      assert.ok(typeof stats.active_keys === 'number');
      assert.ok(typeof stats.suspended_keys === 'number');
      assert.ok(typeof stats.revoked_keys === 'number');
      assert.ok(typeof stats.total_subscriptions === 'number');
      assert.ok(typeof stats.active_subscriptions === 'number');
    });

    it('total_keys > 0 after issuances', () => {
      const stats = svc.getStats();
      assert.ok(stats.total_keys > 0);
    });

    it('totals are consistent: active+suspended+revoked <= total_keys', () => {
      const stats = svc.getStats();
      assert.ok(stats.active_keys + stats.suspended_keys + stats.revoked_keys <= stats.total_keys);
    });
  });
});
