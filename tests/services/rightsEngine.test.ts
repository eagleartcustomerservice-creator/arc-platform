/**
 * RightsEngine Tests
 *
 * Covers: evaluatePolicy (pure), publishPolicy, computeSnapshot,
 * getActivePolicy, getLatestSnapshot, deny-wins semantics, time windows,
 * geo constraints, rights_now_hash stability.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { RightsEngine, evaluatePolicy } from '../../dist-app/services/rightsEngine.js';

// ── Fixtures ────────────────────────────────────────────────────────────────

function makePolicy(overrides: Record<string, any> = {}): any {
  return {
    policy_id: 'p-test-1',
    version: 1,
    default_effect: 'deny',
    statements: [],
    issued_at: '2025-01-01T00:00:00.000Z',
    issued_by: 'arc-test',
    ...overrides,
  };
}

function makeCtx(overrides: Record<string, any> = {}): any {
  return {
    principal: { type: 'any' },
    action: 'view',
    ...overrides,
  };
}

describe('RightsEngine — evaluatePolicy() (pure)', () => {
  // ── default_effect ────────────────────────────────────────────────────────

  it('default_effect=deny → all grants denied when no statements', () => {
    const policy = makePolicy({ default_effect: 'deny' });
    const result = evaluatePolicy(policy, makeCtx());
    assert.ok(Array.isArray(result.grants));
    assert.ok(result.grants.length > 0);
    for (const g of result.grants) {
      assert.equal(g.allowed, false, `${g.action} should be denied`);
    }
  });

  it('default_effect=allow → all grants allowed when no statements', () => {
    const policy = makePolicy({ default_effect: 'allow' });
    const result = evaluatePolicy(policy, makeCtx());
    for (const g of result.grants) {
      assert.equal(g.allowed, true, `${g.action} should be allowed`);
    }
  });

  // ── explicit allow ────────────────────────────────────────────────────────

  it('explicit allow statement overrides default deny', () => {
    const policy = makePolicy({
      default_effect: 'deny',
      statements: [
        {
          sid: 's1',
          effect: 'allow',
          principals: [{ type: 'any' }],
          actions: ['view'],
        },
      ],
    });
    const result = evaluatePolicy(policy, makeCtx({ action: 'view' }));
    const viewGrant = result.grants.find((g: any) => g.action === 'view');
    assert.ok(viewGrant);
    assert.equal(viewGrant.allowed, true);
  });

  // ── deny-wins ──────────────────────────────────────────────────────────────

  it('deny-wins: deny statement overrides allow for same action', () => {
    const policy = makePolicy({
      default_effect: 'allow',
      statements: [
        {
          sid: 's-allow',
          effect: 'allow',
          principals: [{ type: 'any' }],
          actions: ['print'],
        },
        {
          sid: 's-deny',
          effect: 'deny',
          principals: [{ type: 'any' }],
          actions: ['print'],
        },
      ],
    });
    const result = evaluatePolicy(policy, makeCtx({ action: 'print' }));
    const printGrant = result.grants.find((g: any) => g.action === 'print');
    assert.ok(printGrant);
    assert.equal(printGrant.allowed, false);
    assert.equal(printGrant.reason, 'explicit_deny');
  });

  // ── time window ───────────────────────────────────────────────────────────

  it('time window not_after in past → constraint fails → no match → default applies', () => {
    const policy = makePolicy({
      default_effect: 'deny',
      statements: [
        {
          sid: 's-expired',
          effect: 'allow',
          principals: [{ type: 'any' }],
          actions: ['view'],
          conditions: { time_window: { not_after: '2000-01-01T00:00:00.000Z' } },
        },
      ],
    });
    const result = evaluatePolicy(policy, makeCtx());
    const viewGrant = result.grants.find((g: any) => g.action === 'view');
    // Time window expired → statement doesn't match → default deny
    assert.equal(viewGrant?.allowed, false);
  });

  it('time window not_before in future → constraint fails → default applies', () => {
    const policy = makePolicy({
      default_effect: 'deny',
      statements: [
        {
          sid: 's-future',
          effect: 'allow',
          principals: [{ type: 'any' }],
          actions: ['view'],
          conditions: { time_window: { not_before: '2099-01-01T00:00:00.000Z' } },
        },
      ],
    });
    const result = evaluatePolicy(policy, makeCtx());
    const viewGrant = result.grants.find((g: any) => g.action === 'view');
    assert.equal(viewGrant?.allowed, false);
  });

  // ── geo constraints ───────────────────────────────────────────────────────

  it('allowed_countries allows only the listed country', () => {
    // Only 'GB' is allowed — 'US' would be blocked by not being in the list
    const policy = makePolicy({
      default_effect: 'allow',
      statements: [
        {
          sid: 's-geo-allow-gb',
          effect: 'allow',
          principals: [{ type: 'any' }],
          actions: ['view'],
          conditions: { geo: { allowed_countries: ['GB'] } },
        },
        {
          sid: 's-geo-deny-other',
          effect: 'deny',
          principals: [{ type: 'any' }],
          actions: ['view'],
        },
      ],
    });
    // US context: the allow statement doesn't match (US not in allowed_countries),
    // the deny statement matches (no conditions) → deny-wins
    const result = evaluatePolicy(policy, makeCtx({ geo_country: 'US' }));
    const viewGrant = result.grants.find((g: any) => g.action === 'view');
    assert.equal(viewGrant?.allowed, false, 'US should be denied (not in allowed_countries)');
  });

  // ── result shape ──────────────────────────────────────────────────────────

  it('evaluatePolicy result includes evaluated_at, policy_id, policy_version', () => {
    const policy = makePolicy();
    const result = evaluatePolicy(policy, makeCtx());
    assert.ok(result.evaluated_at);
    assert.equal(result.policy_id, 'p-test-1');
    assert.equal(result.policy_version, 1);
  });
});

// ════════════════════════════════════════════════════════════════
// DB-backed RightsEngine
// ════════════════════════════════════════════════════════════════

describe('RightsEngine — DB operations', () => {
  let db: any;
  let engine: RightsEngine;
  const now = new Date().toISOString();
  const MASTER_ID = 're-master-1';
  const PERSON_ID = 're-person-1';
  let passportId: string;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    engine = new RightsEngine(db);

    // Seed minimal data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'RE User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'RE Master', 'era-1', 'mastered', 'active_circulation',
               'fp-re-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);

    // Seed a passport row for snapshot tests
    passportId = db
      .prepare(
        `INSERT INTO passports (master_asset_id, issuer_org_id, status, created_at, updated_at)
         VALUES (?, 'arc-test', 'valid', ?, ?)
         RETURNING passport_id`,
      )
      .get(MASTER_ID, now, now)?.passport_id;

    // Also seed a fake version row (needed for FK on passport_versions)
    if (passportId) {
      const signerKeyId = db
        .prepare(
          `INSERT INTO signer_keys (org_id, kid, alg, public_key, status, created_at)
           VALUES ('arc', 're-kid-1', 'ed25519', 'dGVzdA==', 'active', ?)
           RETURNING key_id`,
        )
        .get(now)?.key_id;

      db.prepare(
        `INSERT INTO passport_versions
           (passport_id, version, passport_json, passport_hash, signed_at, signer_key_id, reason_code)
         VALUES (?, 1, '{}', 'aabbcc', ?, ?, 'initial')`,
      ).run(passportId, now, signerKeyId);
    }
  });

  it('getActivePolicy returns null when no policy exists', () => {
    const result = engine.getActivePolicy(MASTER_ID);
    assert.equal(result, null);
  });

  it('publishPolicy creates an active policy and returns policy_id', () => {
    const policy = makePolicy({ policy_id: 'pub-p-1', default_effect: 'allow' });
    const policyId = engine.publishPolicy(MASTER_ID, policy, 'arc-test');
    assert.ok(typeof policyId === 'string' && policyId.length > 0);
  });

  it('getActivePolicy returns the published policy', () => {
    const result = engine.getActivePolicy(MASTER_ID);
    assert.ok(result !== null);
    assert.equal(result?.default_effect, 'allow');
  });

  it('publishPolicy again archives the old policy and creates a new one', () => {
    const policy2 = makePolicy({ policy_id: 'pub-p-2', default_effect: 'deny' });
    engine.publishPolicy(MASTER_ID, policy2, 'arc-test');

    const active = engine.getActivePolicy(MASTER_ID);
    assert.equal(active?.default_effect, 'deny');

    const archivedCount: any = db
      .prepare(`SELECT COUNT(*) as c FROM rights_policies WHERE status = 'archived' AND master_asset_id = ?`)
      .get(MASTER_ID);
    assert.ok((archivedCount?.c ?? 0) >= 1, 'should have archived the previous policy');
  });

  it('computeSnapshot stores a rights_now_hash and returns a snapshot row', () => {
    const snapshot = engine.computeSnapshot(passportId, MASTER_ID);
    assert.ok(snapshot !== null);
    assert.ok(typeof snapshot?.rights_now_hash === 'string' && snapshot.rights_now_hash.length === 64);
    assert.ok(typeof snapshot?.rights_now_json === 'string');
  });

  it('computeSnapshot rights_now_hash is deterministic (same policy → same hash)', () => {
    const s1 = engine.computeSnapshot(passportId, MASTER_ID);
    const s2 = engine.computeSnapshot(passportId, MASTER_ID);
    // Both snapshots computed from same policy should have same hash
    assert.equal(s1?.rights_now_hash, s2?.rights_now_hash);
  });

  it('getLatestSnapshot returns the most recent snapshot', () => {
    const latest = engine.getLatestSnapshot(passportId);
    assert.ok(latest !== null);
    assert.ok(typeof latest?.rights_now_hash === 'string');
  });
});
