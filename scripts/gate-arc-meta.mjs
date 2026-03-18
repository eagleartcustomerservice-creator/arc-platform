import { buildServer } from '../dist-app/server.js';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';
import { generateToken } from '../dist-app/auth/token.js';
import { randomUUID, createHash } from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import ARCMetaService from '../dist-app/services/arcMeta.js';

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

function resolveSchemaPath() {
  const candidates = [
    path.resolve(process.cwd(), 'arc-trust/schemas/arc-meta-v1.json'),
    path.resolve(process.cwd(), 'schemas/arc-meta-v1.json')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  fail(`Schema not found. Tried:\n- ${candidates.join('\n- ')}`);
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

function commandExists(cmd, args = ['--version']) {
  const r = spawnSync(cmd, args, { stdio: 'ignore' });
  return !r.error;
}

function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { stdio: 'pipe', ...options });
  const stdout = r.stdout ? r.stdout.toString('utf-8') : '';
  const stderr = r.stderr ? r.stderr.toString('utf-8') : '';
  if (r.status !== 0) {
    fail(
      `Command failed: ${cmd} ${args.join(' ')}\n` +
        (stdout ? `stdout:\n${stdout}\n` : '') +
        (stderr ? `stderr:\n${stderr}\n` : '')
    );
  }
  return r;
}

const TOKEN = generateToken(
  'tester',
  [
    CAPABILITIES.OPS_MASTER_ASSETS_CREATE,
    CAPABILITIES.OPS_MASTER_ASSETS_READ,
    CAPABILITIES.OPS_ARC_META_CREATE,
    CAPABILITIES.OPS_ARC_META_READ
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
  const create = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: {
      master_id: masterId,
      title: 'Gate ARC-META Asset',
      creator_person_id: 'tester',
      era_id: 'era-gate',
      asset_kind: 'digital_born',
      asset_id: `urn:arc:master:${masterId}`
    }
  });
  assertEqual(create.statusCode, 200, 'Master asset create should succeed');

  // Seed approved capture session + QC + file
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
  ).run(fileId, null, masterId, sessionId, 'tiff_master', `/tmp/${fileId}.tiff`, 1, '1x1', 'sRGB', 'b'.repeat(64), 'c'.repeat(128), now);

  // Seed at least one provenance event so chain_of_custody is populated
  db.prepare(
    `
      INSERT INTO provenance_events (
        event_id, master_id, event_type, event_date, location,
        parties_involved, documentation, recorded_at, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(
    randomUUID(),
    masterId,
    'creation',
    now,
    'studio',
    JSON.stringify(['tester']),
    'initial capture',
    now,
    'tester'
  );

  const gen = await app.inject({
    method: 'POST',
    url: `/v1/ops/arc-meta/${masterId}/generate`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(gen.statusCode, 200, 'ARC-META generate should succeed');
  const genBody = JSON.parse(gen.body);
  assert(genBody.ok === true, 'ARC-META generate response should be ok');

  const doc = genBody.data;
  assert(doc?.integrity?.content_digest?.startsWith('sha256:'), 'content_digest should be sha256:<hex>');
  assert(doc?.payload?.payload_digest?.startsWith('sha256:'), 'payload_digest should be sha256:<hex>');
  assert(doc?.payload?.schema_digest?.startsWith('sha256:'), 'schema_digest should be sha256:<hex>');

  const schemaPath = resolveSchemaPath();
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8'));
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true, allowUnionTypes: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  const schemaOk = validate(doc);
  if (!schemaOk) {
    const errors = (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`.trim());
    fail(`ARC-META schema validation failed:\n- ${errors.join('\n- ')}`);
  }

  // Verifier alignment: ensure canonical digests match tools/verify-meta.sh semantics (jq c14n + sha256)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-meta-gate-'));
  const metaFile = path.join(tmpDir, 'gate.meta.json');
  fs.writeFileSync(metaFile, JSON.stringify(doc, null, 2), 'utf-8');

  const payloadFile = path.join(tmpDir, 'payload.json');
  fs.writeFileSync(payloadFile, JSON.stringify(doc.payload, null, 2), 'utf-8');

  const hasJq = commandExists('jq', ['--version']);
  const hasMinisign = commandExists('minisign', ['-v']);

  let contentDigestHex = null;

  if (hasJq) {
    const schemaCanonical = run('jq', ['-c', '-S', '.', schemaPath]).stdout;
    const schemaDigestHex = sha256Hex(schemaCanonical);
    assertEqual(doc.payload.schema_digest, `sha256:${schemaDigestHex}`, 'schema_digest should match canonical schema sha256');

    const payloadCanonical = run('jq', ['-c', '-S', 'del(.payload_digest, .schema_digest)', payloadFile]).stdout;
    const payloadDigestHex = sha256Hex(payloadCanonical);
    assertEqual(doc.payload.payload_digest, `sha256:${payloadDigestHex}`, 'payload_digest should match canonical payload sha256');

    const c14nFilter = path.resolve(process.cwd(), 'tools/c14n-meta.jq');
    const metaCanonical = run('jq', ['-c', '-S', '-f', c14nFilter, metaFile]).stdout;
    contentDigestHex = sha256Hex(metaCanonical);
    assertEqual(doc.integrity.content_digest, `sha256:${contentDigestHex}`, 'content_digest should match canonical meta sha256');

    // Optional signature flow: generate an ephemeral minisign keypair, sign the digest file, and verify.
    if (hasMinisign) {
      const pubKey = path.join(tmpDir, 'gate.pub');
      const secKey = path.join(tmpDir, 'gate.key');

      run('minisign', ['-G', '-W', '-p', pubKey, '-s', secKey]);

      const shaFile = metaFile.replace(/\.json$/, '.sha256');
      const sigFile = metaFile.replace(/\.json$/, '.sig');
      fs.writeFileSync(shaFile, `${contentDigestHex}\n`, 'utf-8');

      run('minisign', ['-S', '-s', secKey, '-m', shaFile, '-x', sigFile]);

      const verifyScript = path.resolve(process.cwd(), 'tools/verify-meta.sh');
      run('bash', [verifyScript, metaFile, pubKey]);
    }
  }

  const get = await app.inject({
    method: 'GET',
    url: `/v1/ops/arc-meta/${masterId}`,
    headers: { authorization: `Bearer ${TOKEN}` }
  });
  assertEqual(get.statusCode, 200, 'ARC-META get should succeed');
  const getBody = JSON.parse(get.body);
  assert(getBody?.verification?.valid === true, `Expected verification.valid=true, got ${JSON.stringify(getBody?.verification)}`);

  const row = db
    .prepare(
      `
        SELECT content_digest, payload_digest, schema_digest, key_id
        FROM arc_meta_documents
        WHERE master_id = ?
        ORDER BY published_at DESC
        LIMIT 1
      `
    )
    .get(masterId);
  assert(row?.content_digest === doc.integrity.content_digest, 'DB content_digest should match document');
  assert(row?.payload_digest === doc.payload.payload_digest, 'DB payload_digest should match document');
  assert(row?.schema_digest === doc.payload.schema_digest, 'DB schema_digest should match document');
  assert(typeof row?.key_id === 'string' && row.key_id.length > 0, 'DB key_id should be populated');

  // Tamper check: recompute verification must fail
  const arcMetaService = new ARCMetaService(db);
  const tampered = JSON.parse(JSON.stringify(doc));
  tampered.payload.facts.title = 'tampered';
  const verifyTampered = arcMetaService.verifyARCMeta(tampered);
  assert(verifyTampered.valid === false, 'Tampered ARC-META must not verify');
  assert(
    verifyTampered.errors.some((e) => e.toLowerCase().includes('digest')),
    `Tampered verification should include digest mismatch, got: ${JSON.stringify(verifyTampered)}`
  );
} finally {
  await app.close();
}

console.log('GATE PASS: arc-meta');
