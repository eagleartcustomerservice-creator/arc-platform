/**
 * MFA/TOTP Service Tests
 *
 * Validates RFC 6238 TOTP implementation, Base32 encoding, backup codes,
 * and MfaService class lifecycle (enable, verify setup, challenge, disable).
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  base32Encode,
  base32Decode,
  generateTOTP,
  verifyTOTP,
  generateSecret,
  generateQRUri,
  generateBackupCodes,
  hashBackupCode,
  verifyBackupCode,
  MfaService,
} from '../../dist-app/services/mfa.js';
import { randomUUID } from 'node:crypto';

// ── Standalone Function Tests (no DB) ──────────────────────────

describe('MFA — Base32 Encoding', () => {
  it('base32Encode roundtrips with base32Decode', () => {
    const original = Buffer.from('Hello, World!');
    const encoded = base32Encode(original);
    const decoded = base32Decode(encoded);
    assert.deepStrictEqual(decoded, original);
  });

  it('base32Decode handles uppercase and lowercase', () => {
    const buf = Buffer.from('test');
    const encoded = base32Encode(buf);
    const decoded = base32Decode(encoded.toLowerCase());
    assert.deepStrictEqual(decoded, buf);
  });
});

describe('MFA — TOTP Generation & Verification', () => {
  const testSecret = base32Encode(Buffer.from('12345678901234567890'));

  it('generateTOTP produces 6-digit numeric code', () => {
    const code = generateTOTP(testSecret);
    assert.strictEqual(code.length, 6);
    assert.ok(/^\d{6}$/.test(code), `Expected 6 digits, got: ${code}`);
  });

  it('generateTOTP is deterministic for same timestamp', () => {
    const ts = 1700000000;
    const code1 = generateTOTP(testSecret, 30, 6, 'sha1', ts);
    const code2 = generateTOTP(testSecret, 30, 6, 'sha1', ts);
    assert.strictEqual(code1, code2);
  });

  it('verifyTOTP accepts current-window code', () => {
    const ts = Math.floor(Date.now() / 1000);
    const code = generateTOTP(testSecret, 30, 6, 'sha1', ts);
    const valid = verifyTOTP(testSecret, code, { timestamp: ts });
    assert.strictEqual(valid, true);
  });

  it('verifyTOTP rejects out-of-window code', () => {
    const ts = Math.floor(Date.now() / 1000);
    const code = generateTOTP(testSecret, 30, 6, 'sha1', ts);
    // 90 seconds later — outside ±1 window (30s steps)
    const valid = verifyTOTP(testSecret, code, { timestamp: ts + 90 });
    assert.strictEqual(valid, false);
  });
});

describe('MFA — Secret & QR URI', () => {
  it('generateSecret returns valid base32 string', () => {
    const secret = generateSecret();
    assert.ok(secret.length >= 20, `Secret too short: ${secret.length}`);
    assert.ok(/^[A-Z2-7]+$/.test(secret), 'Should be valid base32');
  });

  it('generateQRUri produces valid otpauth URI', () => {
    const secret = generateSecret();
    const uri = generateQRUri(secret, 'user@example.com');
    assert.ok(uri.startsWith('otpauth://totp/'), `Should start with otpauth://totp/, got: ${uri}`);
    assert.ok(uri.includes(secret), 'URI should contain the secret');
    assert.ok(uri.includes('ARC%20Platform'), 'URI should contain issuer');
  });
});

describe('MFA — Backup Codes', () => {
  it('generateBackupCodes returns 8 codes of 8 digits', () => {
    const codes = generateBackupCodes(8);
    assert.strictEqual(codes.length, 8);
    for (const code of codes) {
      assert.strictEqual(code.length, 8);
      assert.ok(/^\d{8}$/.test(code), `Expected 8 digits, got: ${code}`);
    }
  });

  it('hashBackupCode is deterministic', () => {
    const code = '12345678';
    const hash1 = hashBackupCode(code);
    const hash2 = hashBackupCode(code);
    assert.strictEqual(hash1, hash2);
  });

  it('verifyBackupCode matches correct code', () => {
    const code = '87654321';
    const hash = hashBackupCode(code);
    assert.strictEqual(verifyBackupCode(code, hash), true);
  });

  it('verifyBackupCode rejects wrong code', () => {
    const hash = hashBackupCode('12345678');
    assert.strictEqual(verifyBackupCode('00000000', hash), false);
  });
});

// ── MfaService Class Tests (require DB) ────────────────────────

describe('MFA — MfaService Class', () => {
  let db: any;
  let mfa: InstanceType<typeof MfaService>;
  const personId = 'mfa-test-person-' + Date.now();

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    mfa = new MfaService(db);

    // Seed a test person
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, 'artist', 'MFA Test Artist', ?, ?)
    `).run(personId, now, now);
  });

  it('isMfaEnabled returns false for unknown person', () => {
    assert.strictEqual(mfa.isMfaEnabled('nonexistent'), false);
  });

  it('enableMFA returns secret, qr_uri, and backup_codes', () => {
    const result = mfa.enableMFA(personId, 'test@example.com');

    assert.ok(result.secret, 'Should return secret');
    assert.ok(result.qr_uri.startsWith('otpauth://'), 'Should return QR URI');
    assert.strictEqual(result.backup_codes.length, 8, 'Should return 8 backup codes');
  });

  it('verifySetup activates MFA with correct TOTP code', () => {
    const { secret } = mfa.enableMFA(personId, 'test@example.com');

    // Generate the current TOTP code from the secret
    const code = generateTOTP(secret);
    const verified = mfa.verifySetup(personId, code);
    assert.strictEqual(verified, true, 'Should verify with correct code');

    // Now MFA should be enabled
    assert.strictEqual(mfa.isMfaEnabled(personId), true);
  });

  it('verifySetup rejects wrong code', () => {
    mfa.enableMFA(personId, 'test@example.com');
    const verified = mfa.verifySetup(personId, '000000');
    assert.strictEqual(verified, false);
    assert.strictEqual(mfa.isMfaEnabled(personId), false);
  });

  it('createChallenge and verifyChallenge with TOTP', () => {
    const { secret } = mfa.enableMFA(personId, 'test@example.com');
    const code = generateTOTP(secret);
    mfa.verifySetup(personId, code);

    // Create challenge
    const sessionId = randomUUID();
    const challengeId = mfa.createChallenge(personId, sessionId);
    assert.ok(challengeId, 'Should return challenge ID');

    // Verify challenge with current TOTP
    const currentCode = generateTOTP(secret);
    const result = mfa.verifyChallenge(challengeId, currentCode);
    assert.ok(result, 'Should verify challenge');
    assert.strictEqual(result!.person_id, personId);
    assert.strictEqual(result!.session_id, sessionId);
  });

  it('disableMFA removes all MFA data', () => {
    const { secret } = mfa.enableMFA(personId, 'test@example.com');
    const code = generateTOTP(secret);
    mfa.verifySetup(personId, code);
    assert.strictEqual(mfa.isMfaEnabled(personId), true);

    const disabled = mfa.disableMFA(personId);
    assert.strictEqual(disabled, true);
    assert.strictEqual(mfa.isMfaEnabled(personId), false);
    assert.strictEqual(mfa.getRemainingBackupCodes(personId), 0);
  });
});
