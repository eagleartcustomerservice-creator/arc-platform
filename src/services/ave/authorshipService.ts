import { randomUUID, createHash, createHmac } from 'crypto';

export interface AuthorshipCertificate {
  certificate_id: string;
  artwork_id: string;
  artist_id: string;
  fingerprint_hash: string;
  file_checksum: string | null;
  signature: string;
  signing_key_id: string;
  status: 'active' | 'revoked' | 'superseded';
  created_at: string;
}

export class AuthorshipService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  createCertificate(
    artworkId: string,
    artistId: string,
    fingerprintHash: string,
    fileChecksum?: string,
    signingKeyId?: string,
  ): AuthorshipCertificate {
    const certId = randomUUID();
    const keyId = signingKeyId || `key-${artistId}`;
    const now = new Date().toISOString();

    // Create signature: HMAC-SHA256 of authorship record
    const recordData = `${artworkId}:${artistId}:${fingerprintHash}:${now}`;
    const signature = createHmac('sha256', keyId).update(recordData).digest('hex');

    this.db.prepare(`
      INSERT INTO ave_authorship_certificates (
        certificate_id, artwork_id, artist_id, fingerprint_hash,
        file_checksum, signature, signing_key_id, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(certId, artworkId, artistId, fingerprintHash, fileChecksum ?? null, signature, keyId, now);

    this.logger.info?.({ certificate_id: certId, artwork_id: artworkId, artist_id: artistId }, 'Authorship certificate created');

    return this.db.prepare('SELECT * FROM ave_authorship_certificates WHERE certificate_id = ?').get(certId) as AuthorshipCertificate;
  }

  verifySignature(certificateId: string): { valid: boolean; reason: string } {
    const cert = this.db.prepare(
      'SELECT * FROM ave_authorship_certificates WHERE certificate_id = ?',
    ).get(certificateId) as AuthorshipCertificate | undefined;

    if (!cert) return { valid: false, reason: 'Certificate not found' };
    if (cert.status === 'revoked') return { valid: false, reason: 'Certificate revoked' };

    // Re-compute signature
    const recordData = `${cert.artwork_id}:${cert.artist_id}:${cert.fingerprint_hash}:${cert.created_at}`;
    const expectedSig = createHmac('sha256', cert.signing_key_id).update(recordData).digest('hex');

    if (expectedSig !== cert.signature) {
      return { valid: false, reason: 'Signature mismatch — record may be tampered' };
    }

    return { valid: true, reason: 'Signature verified' };
  }

  revokeCertificate(certificateId: string): AuthorshipCertificate | null {
    this.db.prepare(
      'UPDATE ave_authorship_certificates SET status = ? WHERE certificate_id = ?',
    ).run('revoked', certificateId);
    return this.db.prepare('SELECT * FROM ave_authorship_certificates WHERE certificate_id = ?').get(certificateId) as AuthorshipCertificate ?? null;
  }

  getCertificate(certificateId: string): AuthorshipCertificate | null {
    return this.db.prepare('SELECT * FROM ave_authorship_certificates WHERE certificate_id = ?').get(certificateId) as AuthorshipCertificate ?? null;
  }

  getCertificateByArtwork(artworkId: string): AuthorshipCertificate | null {
    return this.db.prepare(
      `SELECT * FROM ave_authorship_certificates WHERE artwork_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
    ).get(artworkId) as AuthorshipCertificate ?? null;
  }

  generateFingerprintHash(phash: string, dhash: string, checksum: string): string {
    return createHash('sha256').update(`${phash}:${dhash}:${checksum}`).digest('hex');
  }
}
