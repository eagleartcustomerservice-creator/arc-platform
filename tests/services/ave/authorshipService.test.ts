import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { AuthorshipService } from '../../../dist-app/src/services/ave/authorshipService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('AuthorshipService', () => {
  it('create certificate returns valid cert with signature', () => {
    const svc = new AuthorshipService(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();
    const fingerprint = 'abc123hash';

    const cert = svc.createCertificate(artworkId, artistId, fingerprint);

    assert.ok(cert.certificate_id, 'certificate_id should be set');
    assert.equal(cert.artwork_id, artworkId);
    assert.equal(cert.artist_id, artistId);
    assert.equal(cert.fingerprint_hash, fingerprint);
    assert.equal(cert.status, 'active');
    assert.ok(cert.signature, 'signature should be set');
    assert.ok(cert.signing_key_id, 'signing_key_id should be set');
    assert.ok(cert.created_at, 'created_at should be set');
  });

  it('verify signature returns valid for authentic cert', () => {
    const svc = new AuthorshipService(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();
    const cert = svc.createCertificate(artworkId, artistId, 'fp-hash-verify');

    const result = svc.verifySignature(cert.certificate_id);

    assert.equal(result.valid, true);
    assert.equal(result.reason, 'Signature verified');
  });

  it('revoke certificate changes status', () => {
    const svc = new AuthorshipService(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();
    const cert = svc.createCertificate(artworkId, artistId, 'fp-hash-revoke');

    assert.equal(cert.status, 'active');

    const revoked = svc.revokeCertificate(cert.certificate_id);

    assert.ok(revoked);
    assert.equal(revoked!.status, 'revoked');

    // verifySignature should now fail
    const result = svc.verifySignature(cert.certificate_id);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'Certificate revoked');
  });

  it('generateFingerprintHash is consistent', () => {
    const svc = new AuthorshipService(db, silent);
    const phash = 'perceptual-001';
    const dhash = 'diff-001';
    const checksum = 'checksum-001';

    const hash1 = svc.generateFingerprintHash(phash, dhash, checksum);
    const hash2 = svc.generateFingerprintHash(phash, dhash, checksum);

    assert.equal(hash1, hash2, 'same inputs should produce same hash');
    assert.ok(hash1.length === 64, 'SHA-256 hex should be 64 chars');

    // Different inputs should produce different hash
    const hash3 = svc.generateFingerprintHash('other', dhash, checksum);
    assert.notEqual(hash1, hash3);
  });

  it('getCertificateByArtwork returns active cert', () => {
    const svc = new AuthorshipService(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    // Create and then revoke a cert
    const cert1 = svc.createCertificate(artworkId, artistId, 'fp-first');
    svc.revokeCertificate(cert1.certificate_id);

    // Create a second active cert
    const cert2 = svc.createCertificate(artworkId, artistId, 'fp-second');

    const found = svc.getCertificateByArtwork(artworkId);

    assert.ok(found);
    assert.equal(found!.certificate_id, cert2.certificate_id);
    assert.equal(found!.status, 'active');
  });
});
