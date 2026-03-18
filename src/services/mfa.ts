/**
 * MFA/TOTP Service (P7)
 *
 * RFC 6238 TOTP implementation using Node.js crypto — zero external dependencies.
 *
 * Features:
 * - TOTP generation and verification with ±1 window tolerance
 * - Base32 encoding/decoding for authenticator app compatibility
 * - Backup code generation with SHA-256 hashing
 * - Challenge-based login flow with 5-minute expiry
 * - Constant-time comparison for security
 */

import { createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Base32 Encoding/Decoding (RFC 4648) ─────────────────────────

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(encoded: string): Buffer {
  const cleanInput = encoded.replace(/=+$/, '').toUpperCase();
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;

  for (const char of cleanInput) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

// ── TOTP Core (RFC 6238) ────────────────────────────────────────

export function generateTOTP(
  secret: string,
  timeStep: number = 30,
  digits: number = 6,
  algorithm: string = 'sha1',
  timestamp?: number,
): string {
  const time = timestamp ?? Math.floor(Date.now() / 1000);
  const counter = Math.max(0, Math.floor(time / timeStep));

  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeUInt32BE(Math.floor(counter / 0x100000000) >>> 0, 0);
  counterBuffer.writeUInt32BE((counter & 0xffffffff) >>> 0, 4);

  const key = base32Decode(secret);
  const hmac = createHmac(algorithm, key).update(counterBuffer).digest();

  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = code % Math.pow(10, digits);
  return otp.toString().padStart(digits, '0');
}

export function verifyTOTP(
  secret: string,
  code: string,
  opts?: {
    window?: number;
    timeStep?: number;
    digits?: number;
    algorithm?: string;
    timestamp?: number;
  },
): boolean {
  const window = opts?.window ?? 1;
  const timeStep = opts?.timeStep ?? 30;
  const digits = opts?.digits ?? 6;
  const algorithm = opts?.algorithm ?? 'sha1';
  const timestamp = opts?.timestamp ?? Math.floor(Date.now() / 1000);

  for (let i = -window; i <= window; i++) {
    const t = timestamp + i * timeStep;
    const expected = generateTOTP(secret, timeStep, digits, algorithm, t);
    if (constantTimeEqual(code, expected)) {
      return true;
    }
  }

  return false;
}

// ── Secret & QR URI Generation ──────────────────────────────────

export function generateSecret(length: number = 20): string {
  const buffer = randomBytes(length);
  return base32Encode(buffer);
}

export function generateQRUri(secret: string, email: string, issuer: string = 'ARC Platform'): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedEmail = encodeURIComponent(email);
  return `otpauth://totp/${encodedIssuer}:${encodedEmail}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

// ── Backup Codes ────────────────────────────────────────────────

export function generateBackupCodes(count: number = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    // 8-digit numeric codes
    const num = randomBytes(4).readUInt32BE() % 100000000;
    codes.push(num.toString().padStart(8, '0'));
  }
  return codes;
}

export function hashBackupCode(code: string): string {
  return createHash('sha256').update(code.trim()).digest('hex');
}

export function verifyBackupCode(code: string, hash: string): boolean {
  const codeHash = hashBackupCode(code);
  return constantTimeEqual(codeHash, hash);
}

// ── Utility ─────────────────────────────────────────────────────

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

function toSqliteDatetime(date: Date): string {
  return date
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, '');
}

// ── MFA Service Class ───────────────────────────────────────────

export class MfaService {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /** Check if a person has MFA enabled (verified + enabled_at set). */
  isMfaEnabled(personId: string): boolean {
    const row: any = this.db.prepare('SELECT enabled_at FROM mfa_secrets WHERE person_id = ?').get(personId);
    return !!row?.enabled_at;
  }

  /** Get MFA status for a person. */
  getStatus(personId: string): { enabled: boolean; setup_pending: boolean; created_at: string | null } {
    const row: any = this.db
      .prepare('SELECT enabled_at, verified_at, created_at FROM mfa_secrets WHERE person_id = ?')
      .get(personId);

    if (!row) {
      return { enabled: false, setup_pending: false, created_at: null };
    }

    return {
      enabled: !!row.enabled_at,
      setup_pending: !row.enabled_at && !row.verified_at,
      created_at: row.created_at,
    };
  }

  /**
   * Start MFA setup: generate secret, QR URI, and backup codes.
   * Returns the secret and codes (plaintext — only shown once).
   */
  enableMFA(
    personId: string,
    email: string,
  ): {
    secret: string;
    qr_uri: string;
    backup_codes: string[];
  } {
    // Remove any previous incomplete setup
    this.db.prepare('DELETE FROM mfa_secrets WHERE person_id = ? AND enabled_at IS NULL').run(personId);
    this.db.prepare('DELETE FROM mfa_backup_codes WHERE person_id = ?').run(personId);

    const secret = generateSecret();
    const qrUri = generateQRUri(secret, email);
    const backupCodes = generateBackupCodes(8);

    const mfaId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO mfa_secrets (mfa_id, person_id, secret_base32)
      VALUES (?, ?, ?)
    `,
      )
      .run(mfaId, personId, secret);

    // Store hashed backup codes
    const insertCode = this.db.prepare(`
      INSERT INTO mfa_backup_codes (code_id, person_id, code_hash)
      VALUES (?, ?, ?)
    `);

    for (const code of backupCodes) {
      insertCode.run(randomUUID(), personId, hashBackupCode(code));
    }

    return {
      secret,
      qr_uri: qrUri,
      backup_codes: backupCodes,
    };
  }

  /**
   * Verify the first TOTP code to complete MFA setup.
   * Returns true if the code is valid and MFA is now enabled.
   */
  verifySetup(personId: string, code: string): boolean {
    const row: any = this.db
      .prepare('SELECT secret_base32, enabled_at FROM mfa_secrets WHERE person_id = ?')
      .get(personId);

    if (!row) return false;
    if (row.enabled_at) return false; // Already enabled

    const valid = verifyTOTP(row.secret_base32, code);
    if (!valid) return false;

    const now = toSqliteDatetime(new Date());
    this.db
      .prepare(
        `
      UPDATE mfa_secrets SET verified_at = ?, enabled_at = ? WHERE person_id = ?
    `,
      )
      .run(now, now, personId);

    return true;
  }

  /**
   * Create an MFA challenge for login step 2.
   * Returns challenge_id (5 min TTL).
   */
  createChallenge(personId: string, sessionId: string): string {
    const challengeId = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 5 * 60_000);

    this.db
      .prepare(
        `
      INSERT INTO mfa_challenges (challenge_id, person_id, session_id, expires_at)
      VALUES (?, ?, ?, ?)
    `,
      )
      .run(challengeId, personId, sessionId, toSqliteDatetime(expiresAt));

    return challengeId;
  }

  /**
   * Verify an MFA challenge (step 2 of login).
   * Accepts TOTP code or backup code.
   * Returns person_id + session_id on success, null on failure.
   */
  verifyChallenge(challengeId: string, code: string): { person_id: string; session_id: string } | null {
    const challenge: any = this.db
      .prepare('SELECT * FROM mfa_challenges WHERE challenge_id = ? AND status = ?')
      .get(challengeId, 'pending');

    if (!challenge) return null;

    // Check expiry
    const expiresAt = new Date(challenge.expires_at.replace(' ', 'T') + 'Z');
    if (expiresAt.getTime() <= Date.now()) {
      this.db.prepare('UPDATE mfa_challenges SET status = ? WHERE challenge_id = ?').run('expired', challengeId);
      return null;
    }

    const secret: any = this.db
      .prepare('SELECT secret_base32 FROM mfa_secrets WHERE person_id = ? AND enabled_at IS NOT NULL')
      .get(challenge.person_id);

    if (!secret) return null;

    // Try TOTP first
    let valid = verifyTOTP(secret.secret_base32, code);

    // Try backup code if TOTP failed
    if (!valid) {
      const backupCodes: any[] = this.db
        .prepare('SELECT code_id, code_hash FROM mfa_backup_codes WHERE person_id = ? AND used_at IS NULL')
        .all(challenge.person_id);

      for (const bc of backupCodes) {
        if (verifyBackupCode(code, bc.code_hash)) {
          // Mark backup code as used
          this.db
            .prepare('UPDATE mfa_backup_codes SET used_at = ? WHERE code_id = ?')
            .run(toSqliteDatetime(new Date()), bc.code_id);
          valid = true;
          break;
        }
      }
    }

    if (!valid) return null;

    // Mark challenge as verified
    this.db
      .prepare('UPDATE mfa_challenges SET status = ?, verified_at = ? WHERE challenge_id = ?')
      .run('verified', toSqliteDatetime(new Date()), challengeId);

    return {
      person_id: challenge.person_id,
      session_id: challenge.session_id,
    };
  }

  /** Disable MFA for a person (removes all MFA data). */
  disableMFA(personId: string): boolean {
    const row: any = this.db.prepare('SELECT mfa_id FROM mfa_secrets WHERE person_id = ?').get(personId);

    if (!row) return false;

    this.db.prepare('DELETE FROM mfa_backup_codes WHERE person_id = ?').run(personId);
    this.db.prepare('DELETE FROM mfa_challenges WHERE person_id = ?').run(personId);
    this.db.prepare('DELETE FROM mfa_secrets WHERE person_id = ?').run(personId);

    return true;
  }

  /** Regenerate backup codes (invalidates existing ones). */
  regenerateBackupCodes(personId: string): string[] | null {
    if (!this.isMfaEnabled(personId)) return null;

    // Delete old codes
    this.db.prepare('DELETE FROM mfa_backup_codes WHERE person_id = ?').run(personId);

    // Generate new codes
    const codes = generateBackupCodes(8);
    const insertCode = this.db.prepare(`
      INSERT INTO mfa_backup_codes (code_id, person_id, code_hash)
      VALUES (?, ?, ?)
    `);

    for (const code of codes) {
      insertCode.run(randomUUID(), personId, hashBackupCode(code));
    }

    return codes;
  }

  /** Get remaining unused backup code count. */
  getRemainingBackupCodes(personId: string): number {
    const row: any = this.db
      .prepare('SELECT COUNT(*) as count FROM mfa_backup_codes WHERE person_id = ? AND used_at IS NULL')
      .get(personId);
    return row?.count ?? 0;
  }
}
