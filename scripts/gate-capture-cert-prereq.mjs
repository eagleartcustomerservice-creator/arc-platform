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

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    fail(`${message} (expected ${expected}, got ${actual})`);
  }
}

function assert(condition, message) {
  if (!condition) fail(message);
}

const TOKEN = generateToken(
  'tester',
  [CAPABILITIES.OPS_MASTER_ASSETS_CREATE, CAPABILITIES.OPS_MASTER_ASSETS_UPDATE, CAPABILITIES.OPS_MASTER_ASSETS_READ],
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
  const create = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      master_id: masterId,
      title: 'Gate Asset',
      creator_person_id: 'tester',
      era_id: 'era-gate',
      asset_kind: 'digital_born'
    }
  });
  assertEqual(create.statusCode, 200, 'Master asset create should succeed');

  const certifyWithoutPrereq = await app.inject({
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
  assertEqual(certifyWithoutPrereq.statusCode, 400, 'Certification must fail without capture prerequisites');
  const failBody = JSON.parse(certifyWithoutPrereq.body);
  assertEqual(failBody.error, 'CAPTURE_PREREQS_REQUIRED', 'Expected CAPTURE_PREREQS_REQUIRED error');

  const before = db.prepare('SELECT is_certified FROM master_assets WHERE master_id = ?').get(masterId);
  assert(before?.is_certified === 0, 'Master asset must not be certified when prerequisites fail');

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
  ).run(fileId, null, masterId, sessionId, 'raw_source', `/tmp/${fileId}.bin`, 1, '1x1', 'sRGB', 'b'.repeat(64), 'c'.repeat(128), now);

  const certifyWithPrereq = await app.inject({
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
  assertEqual(certifyWithPrereq.statusCode, 200, 'Certification should succeed with capture prerequisites');
} finally {
  await app.close();
}

console.log('GATE PASS: capture-cert-prereq');

