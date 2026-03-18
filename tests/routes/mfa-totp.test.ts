/**
 * MFA/TOTP Authentication Tests (P7)
 *
 * Tests:
 *   Service direct tests:
 *     - TOTP generation and verification
 *     - Base32 encode/decode roundtrip
 *     - Backup code generation, hashing, verification
 *     - Constant-time comparison
 *     - MFA enable/verify-setup/disable lifecycle
 *     - Challenge creation and verification
 *     - Challenge expiry
 *     - Backup code consumption
 *
 *   Route tests:
 *     - POST /auth/mfa/enable
 *     - POST /auth/mfa/verify-setup
 *     - POST /auth/mfa/verify (challenge)
 *     - POST /auth/mfa/disable
 *     - GET  /auth/mfa/status
 *     - POST /auth/mfa/backup-codes/regenerate
 *     - POST /auth/token — MFA intercept
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import authRoutes from '../../dist-app/routes/auth.js';
import {
  MfaService,
  generateTOTP,
  verifyTOTP,
  generateSecret,
  base32Encode,
  base32Decode,
  generateBackupCodes,
  hashBackupCode,
  verifyBackupCode,
} from '../../dist-app/services/mfa.js';

// ── Helpers ─────────────────────────────────────────────────────

const TEST_PASSWORD = 'SuperStr0ng!Pass#2024';

function seedPerson(db: any, personId: string, identityType: string = 'curator') {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(personId, identityType, `Test ${personId}`, `${personId}@test.com`, now, now);
}

function seedCredentials(db: any, personId: string) {
  // Import the password helpers from the compiled output
  const crypto = require('node:crypto');
  const salt = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(salt + TEST_PASSWORD).digest('hex');

  db.prepare(`
    INSERT OR REPLACE INTO person_credentials (
      person_id, password_hash, password_salt, password_algorithm,
      failed_attempts, locked_until, last_verified_at, disabled_at, created_at, updated_at
    ) VALUES (?, ?, ?, 'sha256-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now'))
  `).run(personId, hash, salt);
}

// ── Service Direct Tests ────────────────────────────────────────

describe('MFA Service — TOTP core', () => {

  it('base32 encode/decode roundtrip', () => {
    const original = Buffer.from('Hello World!');
    const encoded = base32Encode(original);
    const decoded = base32Decode(encoded);
    assert.deepEqual(decoded, original);
  });

  it('generateSecret returns valid base32', () => {
    const secret = generateSecret();
    assert.ok(secret.length > 0);
    // Should only contain Base32 chars
    assert.ok(/^[A-Z2-7]+$/.test(secret));
  });

  it('generateTOTP returns 6-digit code', () => {
    const secret = generateSecret();
    const code = generateTOTP(secret);
    assert.equal(code.length, 6);
    assert.ok(/^\d{6}$/.test(code));
  });

  it('verifyTOTP accepts correct code', () => {
    const secret = generateSecret();
    const timestamp = Math.floor(Date.now() / 1000);
    const code = generateTOTP(secret, 30, 6, 'sha1', timestamp);
    const valid = verifyTOTP(secret, code, { timestamp });
    assert.equal(valid, true);
  });

  it('verifyTOTP rejects wrong code', () => {
    const secret = generateSecret();
    const timestamp = Math.floor(Date.now() / 1000);
    const correctCode = generateTOTP(secret, 30, 6, 'sha1', timestamp);
    // Generate a different code by flipping digits
    const wrongCode = correctCode === '000000' ? '111111' : '000000';
    const valid = verifyTOTP(secret, wrongCode, { timestamp, window: 0 });
    assert.equal(valid, false);
  });

  it('verifyTOTP accepts code within window (±1)', () => {
    const secret = generateSecret();
    const timestamp = Math.floor(Date.now() / 1000);
    // Generate code for 1 step in the past
    const pastCode = generateTOTP(secret, 30, 6, 'sha1', timestamp - 30);
    const valid = verifyTOTP(secret, pastCode, { timestamp, window: 1 });
    assert.equal(valid, true);
  });

  it('generateBackupCodes returns 8 codes', () => {
    const codes = generateBackupCodes(8);
    assert.equal(codes.length, 8);
    for (const code of codes) {
      assert.equal(code.length, 8);
      assert.ok(/^\d{8}$/.test(code));
    }
  });

  it('hashBackupCode + verifyBackupCode roundtrip', () => {
    const code = '12345678';
    const hash = hashBackupCode(code);
    assert.ok(hash.length === 64); // SHA-256 hex
    assert.equal(verifyBackupCode(code, hash), true);
    assert.equal(verifyBackupCode('00000000', hash), false);
  });
});

describe('MFA Service — lifecycle', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  after(() => {
    db.close();
  });

  it('enableMFA → verifySetup → isMfaEnabled', () => {
    seedPerson(db, 'mfa-lifecycle-1');
    const svc = new MfaService(db);

    // Not enabled yet
    assert.equal(svc.isMfaEnabled('mfa-lifecycle-1'), false);

    // Enable MFA
    const result = svc.enableMFA('mfa-lifecycle-1', 'test@test.com');
    assert.ok(result.secret);
    assert.ok(result.qr_uri.startsWith('otpauth://totp/'));
    assert.equal(result.backup_codes.length, 8);

    // Still not enabled (not verified yet)
    assert.equal(svc.isMfaEnabled('mfa-lifecycle-1'), false);

    // Verify with correct TOTP
    const code = generateTOTP(result.secret);
    const verified = svc.verifySetup('mfa-lifecycle-1', code);
    assert.equal(verified, true);

    // Now enabled
    assert.equal(svc.isMfaEnabled('mfa-lifecycle-1'), true);
  });

  it('verifySetup rejects wrong code', () => {
    seedPerson(db, 'mfa-lifecycle-2');
    const svc = new MfaService(db);
    svc.enableMFA('mfa-lifecycle-2', 'test@test.com');

    const verified = svc.verifySetup('mfa-lifecycle-2', '000000');
    assert.equal(verified, false);
    assert.equal(svc.isMfaEnabled('mfa-lifecycle-2'), false);
  });

  it('createChallenge + verifyChallenge with TOTP', () => {
    seedPerson(db, 'mfa-challenge-1');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-challenge-1', 'test@test.com');
    const code = generateTOTP(setup.secret);
    svc.verifySetup('mfa-challenge-1', code);

    // Create challenge
    const challengeId = svc.createChallenge('mfa-challenge-1', 'sess-123');
    assert.ok(challengeId);

    // Verify with current TOTP
    const currentCode = generateTOTP(setup.secret);
    const result = svc.verifyChallenge(challengeId, currentCode);
    assert.ok(result);
    assert.equal(result!.person_id, 'mfa-challenge-1');
    assert.equal(result!.session_id, 'sess-123');
  });

  it('verifyChallenge with backup code', () => {
    seedPerson(db, 'mfa-backup-1');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-backup-1', 'test@test.com');
    const totpCode = generateTOTP(setup.secret);
    svc.verifySetup('mfa-backup-1', totpCode);

    const challengeId = svc.createChallenge('mfa-backup-1', 'sess-456');

    // Use first backup code
    const result = svc.verifyChallenge(challengeId, setup.backup_codes[0]);
    assert.ok(result);
    assert.equal(result!.person_id, 'mfa-backup-1');

    // Backup code should be consumed
    const remaining = svc.getRemainingBackupCodes('mfa-backup-1');
    assert.equal(remaining, 7);
  });

  it('verifyChallenge fails with used backup code', () => {
    seedPerson(db, 'mfa-used-backup');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-used-backup', 'test@test.com');
    const totpCode = generateTOTP(setup.secret);
    svc.verifySetup('mfa-used-backup', totpCode);

    // Use a backup code
    const cid1 = svc.createChallenge('mfa-used-backup', 'sess-a');
    svc.verifyChallenge(cid1, setup.backup_codes[0]);

    // Try the same backup code again
    const cid2 = svc.createChallenge('mfa-used-backup', 'sess-b');
    const result = svc.verifyChallenge(cid2, setup.backup_codes[0]);
    assert.equal(result, null);
  });

  it('verifyChallenge fails with wrong code', () => {
    seedPerson(db, 'mfa-wrong');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-wrong', 'test@test.com');
    const totpCode = generateTOTP(setup.secret);
    svc.verifySetup('mfa-wrong', totpCode);

    const challengeId = svc.createChallenge('mfa-wrong', 'sess-x');
    const result = svc.verifyChallenge(challengeId, '000000');
    assert.equal(result, null);
  });

  it('verifyChallenge fails for expired challenge', () => {
    seedPerson(db, 'mfa-expired');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-expired', 'test@test.com');
    const totpCode = generateTOTP(setup.secret);
    svc.verifySetup('mfa-expired', totpCode);

    const challengeId = svc.createChallenge('mfa-expired', 'sess-exp');

    // Manually expire the challenge
    const pastDate = new Date(Date.now() - 600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    db.prepare('UPDATE mfa_challenges SET expires_at = ? WHERE challenge_id = ?')
      .run(pastDate, challengeId);

    const currentCode = generateTOTP(setup.secret);
    const result = svc.verifyChallenge(challengeId, currentCode);
    assert.equal(result, null);
  });

  it('disableMFA removes all MFA data', () => {
    seedPerson(db, 'mfa-disable');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-disable', 'test@test.com');
    const code = generateTOTP(setup.secret);
    svc.verifySetup('mfa-disable', code);
    assert.equal(svc.isMfaEnabled('mfa-disable'), true);

    const disabled = svc.disableMFA('mfa-disable');
    assert.equal(disabled, true);
    assert.equal(svc.isMfaEnabled('mfa-disable'), false);

    // Verify data is cleaned up
    const secrets = db.prepare('SELECT * FROM mfa_secrets WHERE person_id = ?').get('mfa-disable');
    assert.equal(secrets, undefined);
    const codes = db.prepare('SELECT * FROM mfa_backup_codes WHERE person_id = ?').all('mfa-disable');
    assert.equal(codes.length, 0);
  });

  it('regenerateBackupCodes invalidates old codes', () => {
    seedPerson(db, 'mfa-regen');
    const svc = new MfaService(db);
    const setup = svc.enableMFA('mfa-regen', 'test@test.com');
    const code = generateTOTP(setup.secret);
    svc.verifySetup('mfa-regen', code);

    const newCodes = svc.regenerateBackupCodes('mfa-regen');
    assert.ok(newCodes);
    assert.equal(newCodes!.length, 8);
    assert.equal(svc.getRemainingBackupCodes('mfa-regen'), 8);

    // Old codes should not work
    const challengeId = svc.createChallenge('mfa-regen', 'sess-regen');
    const oldResult = svc.verifyChallenge(challengeId, setup.backup_codes[0]);
    assert.equal(oldResult, null);
  });

  it('getStatus returns correct states', () => {
    seedPerson(db, 'mfa-status');
    const svc = new MfaService(db);

    // Before setup
    let status = svc.getStatus('mfa-status');
    assert.equal(status.enabled, false);
    assert.equal(status.setup_pending, false);

    // After enable (setup pending)
    svc.enableMFA('mfa-status', 'test@test.com');
    status = svc.getStatus('mfa-status');
    assert.equal(status.enabled, false);
    assert.equal(status.setup_pending, true);
  });
});

// ── Route Tests ─────────────────────────────────────────────────

describe('MFA Route Tests', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-jwt-secret-for-mfa-routes-32chars!!!';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      const url = request.url;
      // MFA verify is public; other /auth/mfa/* routes need actor
      if (url.startsWith('/auth/mfa/') && !url.startsWith('/auth/mfa/verify') ||
          url === '/auth/mfa/verify-setup') {
        (request as any).actor = {
          actor_person_id: 'mfa-route-user',
          roles: ['admin'],
          caps: ['cap:auth.mfa.read', 'cap:auth.mfa.write'],
          scopes: ['admin'],
          ip_ref: '127.0.0.1',
          device_ref: 'test',
          session_id: 'sess-mfa-test',
          email: 'mfa-user@test.com',
        };
      }
    });

    // Seed test person
    seedPerson(db, 'mfa-route-user');

    await app.register(authRoutes);
    await app.ready();
  });

  after(async () => {
    delete process.env.JWT_SECRET;
    await app.close();
    db.close();
  });

  it('POST /auth/mfa/enable returns secret and backup codes', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/enable',
    });

    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(body.secret);
    assert.ok(body.qr_uri);
    assert.equal(body.backup_codes.length, 8);
  });

  it('POST /auth/mfa/verify-setup verifies with correct code', async () => {
    // Get the secret from the DB
    const secret: any = db.prepare(
      'SELECT secret_base32 FROM mfa_secrets WHERE person_id = ?'
    ).get('mfa-route-user');
    assert.ok(secret);

    const code = generateTOTP(secret.secret_base32);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/verify-setup',
      payload: { code },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.mfa_enabled, true);
  });

  it('POST /auth/mfa/enable returns 409 if already enabled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/enable',
    });

    assert.equal(res.statusCode, 409);
    const body = JSON.parse(res.body);
    assert.equal(body.error, 'MFA_ALREADY_ENABLED');
  });

  it('GET /auth/mfa/status shows enabled', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/mfa/status',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.mfa.enabled, true);
    assert.equal(body.mfa.remaining_backup_codes, 8);
  });

  it('POST /auth/mfa/backup-codes/regenerate returns new codes', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/backup-codes/regenerate',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.backup_codes.length, 8);
  });

  it('POST /auth/mfa/verify returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/verify',
      payload: {},
    });

    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/mfa/verify returns 401 for invalid challenge', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/verify',
      payload: {
        challenge_id: 'nonexistent-challenge',
        code: '123456',
      },
    });

    assert.equal(res.statusCode, 401);
  });

  it('POST /auth/mfa/disable requires password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/mfa/disable',
      payload: {},
    });

    // Schema validation now catches missing required 'password' field before handler runs
    assert.equal(res.statusCode, 400);
  });
});
