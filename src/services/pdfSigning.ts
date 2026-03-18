/**
 * PDF Digital Signature Service
 *
 * Provides RSA-2048 digital signatures for certificate PDFs to ensure authenticity
 * and tamper-evidence. Signatures are embedded in PDF metadata and verifiable
 * via public key endpoint.
 *
 * Features:
 * - RSA-2048 key pair generation and management
 * - PDF signing with embedded signature metadata
 * - Public key verification endpoint integration
 * - Key rotation support with versioning
 */

import { createHash, randomBytes, generateKeyPairSync, sign, verify } from 'crypto';
import type { Database } from 'better-sqlite3';

export interface SigningKeyPair {
  publicKey: string; // PEM format
  privateKey: string; // PEM format
  keyId: string; // Unique identifier for key rotation
  createdAt: string;
  expiresAt: string;
}

export interface PDFSignatureMetadata {
  signature: string; // Base64-encoded RSA signature
  keyId: string; // Key identifier for verification
  algorithm: 'RSA-SHA256';
  signedAt: string;
  documentHash: string; // SHA-256 hash of PDF content
  certificateId: string;
}

export class PDFSigningService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Generate new RSA-2048 key pair for PDF signing
   * Keys are stored in database with rotation support
   */
  generateKeyPair(): SigningKeyPair {
    this.logger.info('Generating new RSA-2048 key pair for PDF signing');

    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    });

    const keyId = randomBytes(16).toString('hex');
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(); // 1 year

    return {
      publicKey,
      privateKey,
      keyId,
      createdAt,
      expiresAt,
    };
  }

  /**
   * Get active signing key pair
   * Returns the most recent non-expired key from database
   * If no key exists or all expired, generates new key
   */
  getActiveSigningKey(): SigningKeyPair {
    // Check for active key in database
    const row: any = this.db
      .prepare(
        `SELECT key_id, public_key, private_key, created_at, expires_at
         FROM pdf_signing_keys
         WHERE expires_at > datetime('now')
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get();

    if (row) {
      return {
        publicKey: row.public_key,
        privateKey: row.private_key,
        keyId: row.key_id,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      };
    }

    // No active key found, generate new one
    this.logger.warn('No active PDF signing key found, generating new key pair');
    const keyPair = this.generateKeyPair();

    // Store in database
    this.db
      .prepare(
        `INSERT INTO pdf_signing_keys (key_id, public_key, private_key, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(keyPair.keyId, keyPair.publicKey, keyPair.privateKey, keyPair.createdAt, keyPair.expiresAt);

    this.logger.info({ key_id: keyPair.keyId }, 'New PDF signing key generated and stored');

    return keyPair;
  }

  /**
   * Get public key by key ID
   * Used for signature verification
   */
  getPublicKey(keyId: string): string | null {
    const row: any = this.db
      .prepare(`SELECT public_key FROM pdf_signing_keys WHERE key_id = ?`)
      .get(keyId);

    return row ? row.public_key : null;
  }

  /**
   * Sign PDF content with active private key
   * Returns signature metadata to embed in PDF
   */
  signPDF(pdfBuffer: Buffer, certificateId: string): PDFSignatureMetadata {
    const keyPair = this.getActiveSigningKey();

    // Generate document hash
    const documentHash = createHash('sha256').update(pdfBuffer).digest('hex');

    const signedAt = new Date().toISOString();

    // Create signature payload (includes metadata to prevent signature reuse)
    // Use explicit key order for deterministic serialization
    const payloadObject = {
      certificateId,
      documentHash,
      keyId: keyPair.keyId,
      signedAt,
    };
    const signaturePayload = JSON.stringify(payloadObject);

    // Generate RSA-SHA256 signature
    const signature = sign('sha256', Buffer.from(signaturePayload), {
      key: keyPair.privateKey,
      padding: 1, // RSA_PKCS1_PADDING
    });

    const metadata: PDFSignatureMetadata = {
      signature: signature.toString('base64'),
      keyId: keyPair.keyId,
      algorithm: 'RSA-SHA256',
      signedAt,
      documentHash,
      certificateId,
    };

    this.logger.info(
      { certificate_id: certificateId, key_id: keyPair.keyId },
      'PDF signed with digital signature',
    );

    return metadata;
  }

  /**
   * Verify PDF signature
   * Returns true if signature is valid, false otherwise
   */
  verifySignature(
    pdfBuffer: Buffer,
    signatureMetadata: PDFSignatureMetadata,
  ): { valid: boolean; reason?: string } {
    // Get public key for verification
    const publicKey = this.getPublicKey(signatureMetadata.keyId);
    if (!publicKey) {
      return { valid: false, reason: 'Signing key not found' };
    }

    // Verify document hash matches
    const documentHash = createHash('sha256').update(pdfBuffer).digest('hex');
    if (documentHash !== signatureMetadata.documentHash) {
      return { valid: false, reason: 'Document hash mismatch (PDF may have been modified)' };
    }

    // Reconstruct signature payload with same key order as signing
    const payloadObject = {
      certificateId: signatureMetadata.certificateId,
      documentHash: signatureMetadata.documentHash,
      keyId: signatureMetadata.keyId,
      signedAt: signatureMetadata.signedAt,
    };
    const signaturePayload = JSON.stringify(payloadObject);

    // Verify RSA signature
    try {
      const isValid = verify(
        'sha256',
        Buffer.from(signaturePayload),
        {
          key: publicKey,
          padding: 1, // RSA_PKCS1_PADDING
        },
        Buffer.from(signatureMetadata.signature, 'base64'),
      );

      if (!isValid) {
        return { valid: false, reason: 'Signature verification failed' };
      }

      return { valid: true };
    } catch (error: any) {
      this.logger.error(
        { error: error.message, key_id: signatureMetadata.keyId },
        'Signature verification error',
      );
      return { valid: false, reason: `Verification error: ${error.message}` };
    }
  }

  /**
   * Rotate signing keys
   * Marks current key as expired and generates new key
   */
  rotateSigningKey(): SigningKeyPair {
    this.logger.info('Rotating PDF signing key');

    // Mark current keys as expired (set expires_at to now)
    this.db
      .prepare(
        `UPDATE pdf_signing_keys
         SET expires_at = datetime('now')
         WHERE expires_at > datetime('now')`,
      )
      .run();

    // Generate new key
    const newKeyPair = this.generateKeyPair();

    // Store in database
    this.db
      .prepare(
        `INSERT INTO pdf_signing_keys (key_id, public_key, private_key, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(newKeyPair.keyId, newKeyPair.publicKey, newKeyPair.privateKey, newKeyPair.createdAt, newKeyPair.expiresAt);

    this.logger.info({ key_id: newKeyPair.keyId }, 'PDF signing key rotated successfully');

    return newKeyPair;
  }

  /**
   * Get all active public keys
   * Used for public verification endpoint
   */
  getAllActivePublicKeys(): Array<{ keyId: string; publicKey: string; expiresAt: string }> {
    return this.db
      .prepare(
        `SELECT key_id AS keyId, public_key AS publicKey, expires_at AS expiresAt
         FROM pdf_signing_keys
         WHERE expires_at > datetime('now')
         ORDER BY created_at DESC`,
      )
      .all() as any[];
  }
}

export default PDFSigningService;
