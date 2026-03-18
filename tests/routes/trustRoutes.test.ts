/**
 * Trust API Routes — Service Integration Tests
 *
 * Tests the service calls underlying each trust route:
 *  1.  AVE: create certificate
 *  2.  AVE: get certificate
 *  3.  AVE: verify certificate (public)
 *  4.  GAR: register artwork
 *  5.  GAR: lookup artwork
 *  6.  GAR: verify artwork (public — cross-system)
 *  7.  AVMS: moderation queue list
 *  8.  AVMS: moderator decision
 *  9.  AVMS: file DMCA complaint
 * 10.  AVMS: list DMCA complaints
 * 11.  VGS: get artist trust
 * 12.  VGS: apply penalty
 * 13.  VGS: rescan schedule
 * 14.  EPCV: print verification lookup
 * 15.  Full trust chain: upload → verify round-trip
 *
 * 15 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';

// AVE
import { AuthorshipService } from '../../dist-app/src/services/ave/authorshipService.js';
import { ProvenanceLedger } from '../../dist-app/src/services/ave/provenanceLedger.js';
// GAR
import { ArtworkRegistry } from '../../dist-app/src/services/gar/artworkRegistry.js';
import { RegistryVerification } from '../../dist-app/src/services/gar/registryVerification.js';
// AVMS
import { ModerationQueueService } from '../../dist-app/src/services/avms/moderationQueueService.js';
import { ModerationDecisionEngine } from '../../dist-app/src/services/avms/moderationDecisionEngine.js';
import { DMCAService } from '../../dist-app/src/services/avms/dmcaService.js';
import { ScanGateway } from '../../dist-app/src/services/avms/scanGateway.js';
import { NSFWDetector } from '../../dist-app/src/services/avms/nsfwDetector.js';
import { LogoDetector } from '../../dist-app/src/services/avms/logoDetector.js';
import { CharacterDetector } from '../../dist-app/src/services/avms/characterDetector.js';
// VGS
import { ArtistTrustService } from '../../dist-app/src/services/vgs/artistTrustService.js';
import { RescanScheduler } from '../../dist-app/src/services/vgs/rescanScheduler.js';
// Trust Chain
import { TrustChainOrchestrator } from '../../dist-app/src/services/trustChainOrchestrator.js';
import { RiskScoringEngine } from '../../dist-app/src/services/vgs/riskScoringEngine.js';
import { PolicyEngine } from '../../dist-app/src/services/vgs/policyEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});
after(() => { db?.close(); });

describe('Trust Routes — AVE', () => {
  it('1. create certificate', () => {
    const svc = new AuthorshipService(db, silent);
    const cert = svc.createCertificate(randomUUID(), randomUUID(), 'hash123', 'checksum456');
    assert.ok(cert.certificate_id);
    assert.ok(cert.signature);
    assert.equal(cert.status, 'active');
  });

  it('2. get certificate', () => {
    const svc = new AuthorshipService(db, silent);
    const cert = svc.createCertificate(randomUUID(), randomUUID(), 'hash789');
    const retrieved = svc.getCertificate(cert.certificate_id);
    assert.ok(retrieved);
    assert.equal(retrieved!.certificate_id, cert.certificate_id);
  });

  it('3. verify certificate (public)', () => {
    const svc = new AuthorshipService(db, silent);
    const cert = svc.createCertificate(randomUUID(), randomUUID(), 'hashABC');
    const result = svc.verifySignature(cert.certificate_id);
    assert.equal(result.valid, true);
    assert.equal(result.reason, 'Signature verified');
  });
});

describe('Trust Routes — GAR', () => {
  it('4. register artwork', () => {
    const svc = new ArtworkRegistry(db, silent);
    const entry = svc.registerArtwork(randomUUID(), randomUUID(), 'Test Art', 'photography');
    assert.ok(entry.registry_id);
    assert.equal(entry.registration_status, 'registered');
    assert.equal(entry.medium, 'photography');
  });

  it('5. lookup artwork', () => {
    const artworkId = randomUUID();
    const svc = new ArtworkRegistry(db, silent);
    svc.registerArtwork(artworkId, randomUUID(), 'Lookup Art');
    const found = svc.lookupByArtworkId(artworkId);
    assert.ok(found);
    assert.equal(found!.artwork_id, artworkId);
    assert.equal(found!.title, 'Lookup Art');
  });

  it('6. verify artwork (public — cross-system)', () => {
    const artworkId = randomUUID();
    const artistId = randomUUID();
    const authSvc = new AuthorshipService(db, silent);
    const ledger = new ProvenanceLedger(db, silent);
    const registry = new ArtworkRegistry(db, silent);

    const cert = authSvc.createCertificate(artworkId, artistId, 'fpHash');
    registry.registerArtwork(artworkId, artistId, 'Verified Art', undefined, 'fpHash', cert.certificate_id);
    ledger.logEvent(artworkId, 'creation', undefined, artistId);

    const verifier = new RegistryVerification(registry, authSvc, ledger, silent);
    const result = verifier.verifyArtwork(artworkId);
    assert.equal(result.status, 'verified');
    assert.equal(result.certificateValid, true);
    assert.ok(result.ownershipChainLength >= 1);
  });
});

describe('Trust Routes — AVMS', () => {
  it('7. moderation queue list', () => {
    const queue = new ModerationQueueService(db, silent);
    // Create a scan result directly so we can enqueue it
    const scanId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO avms_scan_results (scan_id, upload_path, decision, created_at, updated_at) VALUES (?, '/tmp/queue-test.png', 'pending_review', ?, ?)`).run(scanId, now, now);
    queue.enqueue(scanId, 'medium');

    const stats = queue.getStats();
    assert.ok(typeof stats.pending === 'number');
    assert.ok(stats.pending >= 1);
  });

  it('8. moderator decision', () => {
    const queue = new ModerationQueueService(db, silent);
    const scanId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO avms_scan_results (scan_id, upload_path, decision, created_at, updated_at) VALUES (?, '/tmp/mod-test.png', 'pending_review', ?, ?)`).run(scanId, now, now);
    const item = queue.enqueue(scanId, 'high');
    const resolved = queue.resolve(item.queue_id, 'approve', 'Looks good');
    assert.equal(resolved.moderator_decision, 'approve');
    assert.ok(resolved.resolved_at);
    assert.equal(resolved.status, 'resolved');
  });

  it('9. file DMCA complaint', () => {
    const svc = new DMCAService(db, silent);
    const complaint = svc.fileComplaint('Disney Legal', 'Mickey Mouse detected in upload', 'legal@disney.com');
    assert.ok(complaint.complaint_id);
    assert.equal(complaint.status, 'received');
    assert.equal(complaint.complainant_name, 'Disney Legal');
  });

  it('10. list DMCA complaints', () => {
    const svc = new DMCAService(db, silent);
    svc.fileComplaint('Nike Legal', 'Swoosh logo detected');
    const complaints = svc.getComplaints();
    assert.ok(complaints.length >= 1);
    const nikeComplaint = complaints.find((c: any) => c.complainant_name === 'Nike Legal');
    assert.ok(nikeComplaint);
  });
});

describe('Trust Routes — VGS', () => {
  it('11. get artist trust', () => {
    const svc = new ArtistTrustService(db, silent);
    const artistId = `trust-route-artist-${randomUUID()}`;
    const trust = svc.getOrCreateTrust(artistId);
    assert.ok(trust);
    assert.equal(trust.trust_score, 100);
    assert.equal(trust.status, 'active');
    assert.equal(trust.scan_aggressiveness, 'standard');
  });

  it('12. apply penalty', () => {
    const svc = new ArtistTrustService(db, silent);
    const artistId = `trust-route-artist-${randomUUID()}`;
    const result = svc.applyPenalty(artistId, 'nsfw');
    assert.equal(result.trust_score, 80);
    assert.equal(result.nsfw_violations, 1);
    assert.equal(result.total_violations, 1);
  });

  it('13. rescan schedule', () => {
    const svc = new RescanScheduler(db, silent);
    svc.scheduleRescan('nightly', 'recent_uploads');
    const pending = svc.getPendingRescans();
    assert.ok(pending.length >= 1);
    const history = svc.getRescanHistory();
    assert.ok(history.length >= 1);
  });
});

describe('Trust Routes — EPCV', () => {
  it('14. print verification lookup', () => {
    const jobId = randomUUID();
    const wmId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO efos_print_watermarks (watermark_id, sublimation_job_id, watermark_hash, artwork_id, edition_number, rip_version, embedded_at, status, created_at)
      VALUES (?, ?, 'wm_hash_test', 'art-123', 1, 'v1', ?, 'embedded', ?)
    `).run(wmId, jobId, now, now);

    const row = db.prepare('SELECT * FROM efos_print_watermarks WHERE sublimation_job_id = ?').get(jobId);
    assert.ok(row);
    assert.equal(row.watermark_hash, 'wm_hash_test');
    assert.equal(row.artwork_id, 'art-123');
    assert.equal(row.status, 'embedded');
    assert.equal(row.edition_number, 1);
  });
});

describe('Trust Routes — Full Chain', () => {
  it('15. upload → verify round-trip', async () => {
    const assetId = randomUUID();
    const artistId = randomUUID();

    const orchestrator = new TrustChainOrchestrator(db, silent, {
      scanGateway: new ScanGateway(db, silent, new NSFWDetector(silent), new LogoDetector(silent), new CharacterDetector(silent)),
      moderationDecision: new ModerationDecisionEngine(db),
      moderationQueue: new ModerationQueueService(db, silent),
      riskScoring: new RiskScoringEngine(),
      policyEngine: new PolicyEngine(),
      artistTrust: new ArtistTrustService(db, silent),
      authorshipService: new AuthorshipService(db, silent),
      provenanceLedger: new ProvenanceLedger(db, silent),
      artworkRegistry: new ArtworkRegistry(db, silent),
    });

    // Upload — stubs return low scores, so risk < 0.30 = approved
    const upload = await orchestrator.processUpload('/tmp/roundtrip.png', artistId, assetId, 'Round Trip Art');
    assert.equal(upload.status, 'approved');
    assert.ok(upload.certificateId);
    assert.ok(upload.registryId);
    assert.ok(upload.fingerprintHash);

    // Verify
    const verification = orchestrator.verifyAsset(assetId);
    assert.equal(verification.registered, true);
    assert.equal(verification.certificateValid, true);
    assert.ok(verification.provenanceChainLength >= 1);
    assert.equal(verification.fingerprintMatch, true);
  });
});
