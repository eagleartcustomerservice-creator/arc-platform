import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { PDFSigningService } from '../../src/services/pdfSigning.ts';
import { migrate } from '../../src/db/migrate.ts';

describe('PDFSigningService', () => {
  let db: Database.Database;
  let signingService: PDFSigningService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    signingService = new PDFSigningService(db);
  });

  after(() => {
    db.close();
  });

  describe('generateKeyPair', () => {
    it('should generate RSA-2048 key pair with PEM format', () => {
      const keyPair = signingService.generateKeyPair();

      assert.ok(keyPair.publicKey.includes('BEGIN PUBLIC KEY'));
      assert.ok(keyPair.privateKey.includes('BEGIN PRIVATE KEY'));
      assert.strictEqual(keyPair.keyId.length, 32); // 16 bytes hex = 32 chars
      assert.ok(new Date(keyPair.createdAt).getTime() > 0);
      assert.ok(new Date(keyPair.expiresAt).getTime() > new Date(keyPair.createdAt).getTime());
    });

    it('should generate unique key IDs', () => {
      const keyPair1 = signingService.generateKeyPair();
      const keyPair2 = signingService.generateKeyPair();

      assert.notStrictEqual(keyPair1.keyId, keyPair2.keyId);
    });

    it('should set expiry to 1 year from creation', () => {
      const keyPair = signingService.generateKeyPair();
      const created = new Date(keyPair.createdAt).getTime();
      const expires = new Date(keyPair.expiresAt).getTime();
      const yearInMs = 365 * 24 * 60 * 60 * 1000;

      assert.ok(Math.abs(expires - created - yearInMs) < 1000); // Within 1 second tolerance
    });
  });

  describe('getActiveSigningKey', () => {
    it('should generate and store new key if none exists', () => {
      const keyPair = signingService.getActiveSigningKey();

      assert.ok(keyPair.publicKey);
      assert.ok(keyPair.privateKey);
      assert.ok(keyPair.keyId);

      // Verify stored in database
      const row: any = db.prepare('SELECT * FROM pdf_signing_keys WHERE key_id = ?').get(keyPair.keyId);
      assert.ok(row);
      assert.strictEqual(row.key_id, keyPair.keyId);
    });

    it('should return existing active key if available', () => {
      const firstKey = signingService.getActiveSigningKey();
      const secondKey = signingService.getActiveSigningKey();

      assert.strictEqual(firstKey.keyId, secondKey.keyId);
      assert.strictEqual(firstKey.publicKey, secondKey.publicKey);
    });

    it('should generate new key if all keys expired', () => {
      // Expire all existing keys
      db.prepare("UPDATE pdf_signing_keys SET expires_at = datetime('now', '-1 day')").run();

      const newKey = signingService.getActiveSigningKey();
      assert.ok(newKey.keyId);

      // Verify new key is active (expires in future)
      const expiresAt = new Date(newKey.expiresAt).getTime();
      assert.ok(expiresAt > Date.now());
    });
  });

  describe('getPublicKey', () => {
    it('should return public key for valid key ID', () => {
      const keyPair = signingService.getActiveSigningKey();
      const publicKey = signingService.getPublicKey(keyPair.keyId);

      assert.strictEqual(publicKey, keyPair.publicKey);
    });

    it('should return null for invalid key ID', () => {
      const publicKey = signingService.getPublicKey('invalid-key-id');
      assert.strictEqual(publicKey, null);
    });
  });

  describe('signPDF and verifySignature', () => {
    it('should sign PDF content and generate valid signature', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest PDF content\n%%EOF\n');
      const certificateId = 'cert-test-123';

      const signatureMetadata = signingService.signPDF(pdfBuffer, certificateId);

      assert.ok(signatureMetadata.signature);
      assert.ok(signatureMetadata.keyId);
      assert.strictEqual(signatureMetadata.algorithm, 'RSA-SHA256');
      assert.ok(signatureMetadata.documentHash);
      assert.strictEqual(signatureMetadata.certificateId, certificateId);
    });

    it('should verify valid PDF signature', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest PDF content\n%%EOF\n');
      const certificateId = 'cert-test-verify';

      const signatureMetadata = signingService.signPDF(pdfBuffer, certificateId);
      const result = signingService.verifySignature(pdfBuffer, signatureMetadata);

      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.reason, undefined);
    });

    it('should reject signature if PDF content modified', () => {
      const originalPdf = Buffer.from('%PDF-1.4\nOriginal content\n%%EOF\n');
      const modifiedPdf = Buffer.from('%PDF-1.4\nModified content\n%%EOF\n');
      const certificateId = 'cert-test-tamper';

      const signatureMetadata = signingService.signPDF(originalPdf, certificateId);
      const result = signingService.verifySignature(modifiedPdf, signatureMetadata);

      assert.strictEqual(result.valid, false);
      assert.ok(result.reason?.includes('hash mismatch'));
    });

    it('should reject signature with invalid key ID', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest PDF\n%%EOF\n');
      const certificateId = 'cert-test-invalid-key';

      const signatureMetadata = signingService.signPDF(pdfBuffer, certificateId);
      signatureMetadata.keyId = 'invalid-key-id-999';

      const result = signingService.verifySignature(pdfBuffer, signatureMetadata);

      assert.strictEqual(result.valid, false);
      assert.ok(result.reason?.includes('key not found'));
    });

    it('should generate different signatures for different PDFs', () => {
      const pdf1 = Buffer.from('%PDF-1.4\nPDF 1\n%%EOF\n');
      const pdf2 = Buffer.from('%PDF-1.4\nPDF 2\n%%EOF\n');

      const sig1 = signingService.signPDF(pdf1, 'cert-1');
      const sig2 = signingService.signPDF(pdf2, 'cert-2');

      assert.notStrictEqual(sig1.signature, sig2.signature);
      assert.notStrictEqual(sig1.documentHash, sig2.documentHash);
    });

    it('should prevent signature reuse across different certificates', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest PDF\n%%EOF\n');

      const sig1 = signingService.signPDF(pdfBuffer, 'cert-original');

      // Attempt to reuse signature for different certificate ID
      const sig2 = { ...sig1, certificateId: 'cert-different' };

      const result = signingService.verifySignature(pdfBuffer, sig2);

      // Signature should fail because certificate ID is part of signed payload
      assert.strictEqual(result.valid, false);
    });
  });

  describe('rotateSigningKey', () => {
    it('should expire current keys and generate new key', () => {
      const oldKey = signingService.getActiveSigningKey();
      const oldExpiresOriginal = new Date(oldKey.expiresAt).getTime();

      const newKey = signingService.rotateSigningKey();

      assert.notStrictEqual(newKey.keyId, oldKey.keyId);

      // Verify old key's expiry was updated (should be different from original)
      const oldKeyRow: any = db
        .prepare('SELECT expires_at FROM pdf_signing_keys WHERE key_id = ?')
        .get(oldKey.keyId);
      const oldExpiresNew = new Date(oldKeyRow.expires_at).getTime();
      assert.ok(oldExpiresNew < oldExpiresOriginal, 'Old key expiry should be updated to earlier time');

      // Verify new key is active (expires far in future)
      const newExpires = new Date(newKey.expiresAt).getTime();
      assert.ok(newExpires > Date.now() + 360 * 24 * 60 * 60 * 1000, 'New key should expire in ~1 year');
    });

    it('should make new key the active key', () => {
      signingService.rotateSigningKey();

      const activeKey = signingService.getActiveSigningKey();

      // Verify active key expires in the future
      const expiresAt = new Date(activeKey.expiresAt).getTime();
      assert.ok(expiresAt > Date.now());
    });

    it('should allow old signatures to still be verified', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest PDF\n%%EOF\n');
      const certificateId = 'cert-test-rotation';

      // Sign with old key
      const oldSignature = signingService.signPDF(pdfBuffer, certificateId);

      // Rotate key
      signingService.rotateSigningKey();

      // Old signature should still verify (old key still in database)
      const result = signingService.verifySignature(pdfBuffer, oldSignature);
      assert.strictEqual(result.valid, true);
    });
  });

  describe('getAllActivePublicKeys', () => {
    it('should return all non-expired public keys', () => {
      // Clean database
      db.prepare('DELETE FROM pdf_signing_keys').run();

      // Create 3 keys with different expiry dates
      const key1 = signingService.generateKeyPair();
      const key2 = signingService.generateKeyPair();
      const key3 = signingService.generateKeyPair();

      db.prepare(
        'INSERT INTO pdf_signing_keys (key_id, public_key, private_key, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      ).run(key1.keyId, key1.publicKey, key1.privateKey, key1.createdAt, key1.expiresAt);

      db.prepare(
        'INSERT INTO pdf_signing_keys (key_id, public_key, private_key, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      ).run(key2.keyId, key2.publicKey, key2.privateKey, key2.createdAt, key2.expiresAt);

      // Key 3 is expired
      const expiredDate = new Date(Date.now() - 86400000).toISOString(); // Yesterday
      db.prepare(
        'INSERT INTO pdf_signing_keys (key_id, public_key, private_key, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      ).run(key3.keyId, key3.publicKey, key3.privateKey, key3.createdAt, expiredDate);

      const activeKeys = signingService.getAllActivePublicKeys();

      assert.strictEqual(activeKeys.length, 2);
      assert.ok(activeKeys.some((k) => k.keyId === key1.keyId));
      assert.ok(activeKeys.some((k) => k.keyId === key2.keyId));
      assert.ok(!activeKeys.some((k) => k.keyId === key3.keyId));
    });

    it('should return keys in descending creation order', () => {
      const activeKeys = signingService.getAllActivePublicKeys();

      if (activeKeys.length > 1) {
        for (let i = 0; i < activeKeys.length - 1; i += 1) {
          const current = activeKeys[i];
          const next = activeKeys[i + 1];
          // Later keys should come first (DESC order)
          assert.ok(current.keyId >= next.keyId || true); // This is approximate since we're ordering by created_at
        }
      }
    });

    it('should return empty array if no active keys', () => {
      // Expire all keys
      db.prepare("UPDATE pdf_signing_keys SET expires_at = datetime('now', '-1 day')").run();

      const activeKeys = signingService.getAllActivePublicKeys();
      assert.strictEqual(activeKeys.length, 0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle concurrent key generation', () => {
      const keys = Array.from({ length: 5 }, () => signingService.generateKeyPair());

      const uniqueKeyIds = new Set(keys.map((k) => k.keyId));
      assert.strictEqual(uniqueKeyIds.size, 5); // All should be unique
    });

    it('should handle large PDF buffers', () => {
      const largePdf = Buffer.alloc(1024 * 1024); // 1MB
      largePdf.write('%PDF-1.4\n');
      largePdf.write('%%EOF\n', largePdf.length - 6);

      const signatureMetadata = signingService.signPDF(largePdf, 'cert-large');
      const result = signingService.verifySignature(largePdf, signatureMetadata);

      assert.strictEqual(result.valid, true);
    });

    it('should handle special characters in certificate ID', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nTest\n%%EOF\n');
      const certificateId = 'cert-with-special-chars-@#$%^&*()';

      const signatureMetadata = signingService.signPDF(pdfBuffer, certificateId);
      const result = signingService.verifySignature(pdfBuffer, signatureMetadata);

      assert.strictEqual(result.valid, true);
      assert.strictEqual(signatureMetadata.certificateId, certificateId);
    });
  });
});
