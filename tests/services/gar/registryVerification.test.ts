import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtworkRegistry } from '../../../dist-app/src/services/gar/artworkRegistry.js';
import { AuthorshipService } from '../../../dist-app/src/services/ave/authorshipService.js';
import { ProvenanceLedger } from '../../../dist-app/src/services/ave/provenanceLedger.js';
import { RegistryVerification } from '../../../dist-app/src/services/gar/registryVerification.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('RegistryVerification', () => {
  it('verify registered + certified artwork returns verified', () => {
    const authorship = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);
    const verifier = new RegistryVerification(registry, authorship, ledger, silent);

    const artworkId = randomUUID();
    const artistId = randomUUID();

    // Create certificate first
    const cert = authorship.createCertificate(artworkId, artistId, 'fp-verified');

    // Register with certificate_id
    registry.registerArtwork(artworkId, artistId, 'Verified Art', 'digital', 'fp-verified', cert.certificate_id);

    // Log a creation event
    ledger.logEvent(artworkId, 'creation', undefined, artistId);

    const result = verifier.verifyArtwork(artworkId);

    assert.equal(result.status, 'verified');
    assert.equal(result.certificateValid, true);
    assert.equal(result.artworkId, artworkId);
    assert.ok(result.ownershipChainLength >= 1, 'should have at least creation event');
    assert.equal(result.registrationStatus, 'registered');
  });

  it('verify unregistered artwork returns unregistered', () => {
    const authorship = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);
    const verifier = new RegistryVerification(registry, authorship, ledger, silent);

    const result = verifier.verifyArtwork(randomUUID());

    assert.equal(result.status, 'unregistered');
    assert.equal(result.certificateValid, false);
    assert.equal(result.ownershipChainLength, 0);
    assert.equal(result.registrationStatus, null);
  });

  it('verify revoked cert returns certificate_invalid', () => {
    const authorship = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);
    const verifier = new RegistryVerification(registry, authorship, ledger, silent);

    const artworkId = randomUUID();
    const artistId = randomUUID();

    // Create and revoke certificate
    const cert = authorship.createCertificate(artworkId, artistId, 'fp-revoked-cert');
    authorship.revokeCertificate(cert.certificate_id);

    // Register with the revoked cert
    registry.registerArtwork(artworkId, artistId, 'Revoked Cert Art', 'print', 'fp-revoked-cert', cert.certificate_id);

    const result = verifier.verifyArtwork(artworkId);

    assert.equal(result.status, 'certificate_invalid');
    assert.equal(result.certificateValid, false);
    assert.equal(result.registrationStatus, 'registered');
  });

  it('verify by fingerprint hash', () => {
    const authorship = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);
    const verifier = new RegistryVerification(registry, authorship, ledger, silent);

    const artworkId = randomUUID();
    const artistId = randomUUID();
    const fpHash = `fp-${randomUUID()}`;

    const cert = authorship.createCertificate(artworkId, artistId, fpHash);
    registry.registerArtwork(artworkId, artistId, 'Fingerprint Lookup', 'photo', fpHash, cert.certificate_id);

    const result = verifier.verifyByFingerprint(fpHash);

    assert.equal(result.artworkId, artworkId);
    assert.equal(result.status, 'verified');
    assert.equal(result.certificateValid, true);

    // Non-existent fingerprint
    const missing = verifier.verifyByFingerprint('nonexistent-fp');
    assert.equal(missing.status, 'unregistered');
  });

  it('verification event logged in provenance ledger', () => {
    const authorship = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);
    const verifier = new RegistryVerification(registry, authorship, ledger, silent);

    const artworkId = randomUUID();
    const artistId = randomUUID();

    const cert = authorship.createCertificate(artworkId, artistId, 'fp-event-log');
    registry.registerArtwork(artworkId, artistId, 'Event Log Art', 'sculpture', 'fp-event-log', cert.certificate_id);

    // Before verification, no events
    const chainBefore = ledger.getOwnershipChain(artworkId);
    const beforeCount = chainBefore.length;

    verifier.verifyArtwork(artworkId);

    // After verification, should have a verification event
    const chainAfter = ledger.getOwnershipChain(artworkId);
    assert.equal(chainAfter.length, beforeCount + 1, 'verification should add one event');

    const verificationEvent = chainAfter[chainAfter.length - 1];
    assert.equal(verificationEvent.event_type, 'verification');
    assert.ok(verificationEvent.metadata_json);
    const meta = JSON.parse(verificationEvent.metadata_json!);
    assert.equal(meta.verified_by, 'system');
  });
});
