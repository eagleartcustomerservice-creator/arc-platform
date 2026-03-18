import { buildServer } from '../dist-app/server.js';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';
import { generateToken } from '../dist-app/auth/token.js';
import { randomUUID } from 'crypto';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) fail(`${message} (expected ${expected}, got ${actual})`);
}

const TOKEN = generateToken(
  'tester',
  [
    CAPABILITIES.OPS_MASTER_ASSETS_CREATE,
    CAPABILITIES.OPS_MASTER_ASSETS_UPDATE,
    CAPABILITIES.OPS_TOKENS_CREATE,
    CAPABILITIES.OPS_TOKENS_UPDATE
  ],
  ['operator']
);

const app = await buildServer();
await app.ready();

try {
  const db = app.db;

  db.prepare(
    `
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES
        ('tester', 'artist', 'Test Actor', datetime('now'), datetime('now')),
        ('owner-a', 'collector', 'Owner A', datetime('now'), datetime('now')),
        ('owner-b', 'collector', 'Owner B', datetime('now'), datetime('now'))
    `
  ).run();
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-gate', 'active')`).run();

  const masterId = `master-${randomUUID()}`;
  const masterCreate = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      master_id: masterId,
      title: 'Gate Holder Rewards Asset',
      creator_person_id: 'tester',
      era_id: 'era-gate',
      asset_kind: 'digital_born'
    }
  });
  assertEqual(masterCreate.statusCode, 200, 'Master asset create should succeed');

  // Seed CAPTURE-01 prerequisites: approved session + QC passed + at least one file
  const sessionId = `session-${randomUUID()}`;
  const nowIso = new Date().toISOString();
  db.prepare(
    `
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type,
        status, started_at, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(sessionId, masterId, 'tester', 'museum_grade', 'approved', nowIso, nowIso, nowIso);

  db.prepare(
    `
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type,
        passed, score, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(randomUUID(), sessionId, 'tester', 'color_accuracy', 1, 99, null, nowIso);

  const fileId = randomUUID();
  db.prepare(
    `
      INSERT INTO asset_files (
        file_id, parent_file_id, master_id, session_id, file_role,
        file_path, file_size_bytes, resolution, color_profile,
        content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `
  ).run(
    fileId,
    null,
    masterId,
    sessionId,
    'raw_source',
    `/tmp/${fileId}.bin`,
    1,
    '1x1',
    'sRGB',
    'b'.repeat(64),
    'c'.repeat(128),
    nowIso
  );

  const certify = await app.inject({
    method: 'PATCH',
    url: `/v1/ops/master-assets/${masterId}/certify`,
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      certification_id: `cert-${randomUUID()}`,
      asset_digest: 'a'.repeat(64),
      color_managed: true,
      optical_precision_level: 4
    }
  });
  assertEqual(certify.statusCode, 200, 'Master asset certify should succeed');

  const tokenId = `token-${randomUUID()}`;
  const mint = await app.inject({
    method: 'POST',
    url: '/v1/ops/tokens',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      token_id: tokenId,
      master_id: masterId,
      edition_type: 'limited',
      edition_size: 100,
      edition_number: 1,
      rights_tier: 'personal',
      price_usd: 250.0,
      owner_person_id: 'owner-a'
    }
  });
  assertEqual(mint.statusCode, 200, 'Token mint should succeed');

  // Simulate holding long enough to unlock LE-D time-based grants (30d + 60d)
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`UPDATE tokens SET holder_since = ?, time_held_days = 0 WHERE token_id = ?`).run(ninetyDaysAgo, tokenId);

  const unlockA1 = await app.inject({
    method: 'POST',
    url: `/v1/ops/tokens/${tokenId}/check-rewards`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(unlockA1.statusCode, 200, 'First unlock (owner-a) should succeed');
  const unlockA1Body = JSON.parse(unlockA1.body);
  assertEqual(unlockA1Body?.data?.count, 2, 'First unlock (owner-a) should unlock 2 rewards');

  const unlockA2 = await app.inject({
    method: 'POST',
    url: `/v1/ops/tokens/${tokenId}/check-rewards`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(unlockA2.statusCode, 200, 'Second unlock (owner-a) should succeed');
  const unlockA2Body = JSON.parse(unlockA2.body);
  assertEqual(unlockA2Body?.data?.count, 0, 'Second unlock (owner-a) should unlock 0 rewards (idempotent)');

  // Transfer to a new owner and ensure rewards are idempotent per (token_id, person_id, reward_type)
  db.prepare(`UPDATE tokens SET owner_person_id = ?, holder_since = ?, time_held_days = 0 WHERE token_id = ?`).run('owner-b', ninetyDaysAgo, tokenId);

  const unlockB1 = await app.inject({
    method: 'POST',
    url: `/v1/ops/tokens/${tokenId}/check-rewards`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(unlockB1.statusCode, 200, 'First unlock (owner-b) should succeed');
  const unlockB1Body = JSON.parse(unlockB1.body);
  assertEqual(unlockB1Body?.data?.count, 2, 'First unlock (owner-b) should unlock 2 rewards');

  const unlockB2 = await app.inject({
    method: 'POST',
    url: `/v1/ops/tokens/${tokenId}/check-rewards`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(unlockB2.statusCode, 200, 'Second unlock (owner-b) should succeed');
  const unlockB2Body = JSON.parse(unlockB2.body);
  assertEqual(unlockB2Body?.data?.count, 0, 'Second unlock (owner-b) should unlock 0 rewards (idempotent)');

  const rows = db.prepare(`SELECT person_id, reward_type FROM holder_rewards WHERE token_id = ? ORDER BY person_id, reward_type`).all(tokenId);
  assertEqual(rows.length, 4, 'Rewards ledger should contain 4 rows (2 grants x 2 owners)');
  const ownerARewards = rows.filter((r) => r.person_id === 'owner-a').map((r) => r.reward_type);
  const ownerBRewards = rows.filter((r) => r.person_id === 'owner-b').map((r) => r.reward_type);
  assertEqual(ownerARewards.length, 2, 'Owner A should have 2 rewards');
  assertEqual(ownerBRewards.length, 2, 'Owner B should have 2 rewards');
  assert(ownerARewards.includes('editorial') && ownerARewards.includes('governance_vote'), 'Owner A rewards should include editorial + governance_vote');
  assert(ownerBRewards.includes('editorial') && ownerBRewards.includes('governance_vote'), 'Owner B rewards should include editorial + governance_vote');
} finally {
  await app.close();
}

console.log('GATE PASS: holder-rewards-idempotency');
