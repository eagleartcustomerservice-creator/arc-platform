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
    CAPABILITIES.OPS_LISTINGS_CREATE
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
      VALUES ('tester', 'artist', 'Test Actor', datetime('now'), datetime('now'))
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
      title: 'Gate Listing Browse Asset',
      creator_person_id: 'tester',
      era_id: 'era-gate',
      asset_kind: 'digital_born'
    }
  });
  assertEqual(masterCreate.statusCode, 200, 'Master asset create should succeed');

  // Seed CAPTURE-01 prerequisites: approved session + QC passed + at least one file
  const sessionId = `session-${randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type,
        status, started_at, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(sessionId, masterId, 'tester', 'museum_grade', 'approved', now, now, now);

  db.prepare(
    `
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type,
        passed, score, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(randomUUID(), sessionId, 'tester', 'color_accuracy', 1, 99, null, now);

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
    now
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
      price_usd: 250.0
    }
  });
  assertEqual(mint.statusCode, 200, 'Token mint should succeed');

  const listing = await app.inject({
    method: 'POST',
    url: '/v1/ops/listings',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      token_id: tokenId,
      price_usd: 250.0
    }
  });
  assertEqual(listing.statusCode, 201, 'Listing create should succeed');

  // Public browse surfaces (no auth required)
  const discover = await app.inject({
    method: 'GET',
    url: '/v1/marketplace/discover'
  });
  assertEqual(discover.statusCode, 200, 'Discover should succeed');
  const discoverBody = JSON.parse(discover.body);
  assert(Array.isArray(discoverBody?.data), 'Discover response should include data array');
  assert(discoverBody.data.some((t) => t.token_id === tokenId), 'Discover should include listed token');

  const searchNoQuery = await app.inject({
    method: 'GET',
    url: '/v1/marketplace/search'
  });
  assertEqual(searchNoQuery.statusCode, 200, 'Search (no query) should succeed');
  const searchNoQueryBody = JSON.parse(searchNoQuery.body);
  assert(Array.isArray(searchNoQueryBody?.data), 'Search response should include data array');
  assert(searchNoQueryBody.data.some((t) => t.token_id === tokenId), 'Search (no query) should include listed token');

  const searchWithQuery = await app.inject({
    method: 'GET',
    url: '/v1/marketplace/search?q=Gate'
  });
  assertEqual(searchWithQuery.statusCode, 200, 'Search (with query) should succeed');
  const searchWithQueryBody = JSON.parse(searchWithQuery.body);
  assert(searchWithQueryBody.data.some((t) => t.token_id === tokenId), 'Search (with query) should include listed token');

  const artist = await app.inject({
    method: 'GET',
    url: '/v1/marketplace/artists/tester'
  });
  assertEqual(artist.statusCode, 200, 'Artist profile should succeed');
  const artistBody = JSON.parse(artist.body);
  assert(Array.isArray(artistBody?.data?.tokens), 'Artist profile should include tokens array');
  assert(artistBody.data.tokens.some((t) => t.token_id === tokenId), 'Artist profile should include listed token');

  const tierBrowse = await app.inject({
    method: 'GET',
    url: '/v1/marketplace/tokens/tier/LE-D'
  });
  assertEqual(tierBrowse.statusCode, 200, 'Tier browse should succeed');
  const tierBody = JSON.parse(tierBrowse.body);
  assert(Array.isArray(tierBody?.data), 'Tier browse response should include data array');
  assert(tierBody.data.some((t) => t.token_id === tokenId), 'Tier browse should include listed token');
} finally {
  await app.close();
}

console.log('GATE PASS: listings-public-browse');

