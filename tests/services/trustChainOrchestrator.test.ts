/**
 * Trust Chain Orchestrator — Tests
 *
 *  1.  Full chain: upload -> fingerprint -> scan -> approve -> certificate -> registry
 *  2.  Duplicate detection blocks upload
 *  3.  High risk score blocks upload
 *  4.  Blocked upload updates artist trust
 *  5.  Medium risk sends to review queue
 *  6.  Moderator approval completes chain (creates cert + registry)
 *  7.  Moderator rejection updates trust
 *  8.  Verify asset returns cross-system result
 *  9.  VGS risk score computed from AVMS + trust
 * 10.  Unregistered asset verification returns registered=false
 *
 * 10 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { TrustChainOrchestrator } from '../../dist-app/src/services/trustChainOrchestrator.js';

import { ScanGateway } from '../../dist-app/src/services/avms/scanGateway.js';
import { ModerationDecisionEngine } from '../../dist-app/src/services/avms/moderationDecisionEngine.js';
import { ModerationQueueService } from '../../dist-app/src/services/avms/moderationQueueService.js';
import { NSFWDetector } from '../../dist-app/src/services/avms/nsfwDetector.js';
import { LogoDetector } from '../../dist-app/src/services/avms/logoDetector.js';
import { CharacterDetector } from '../../dist-app/src/services/avms/characterDetector.js';
import { RiskScoringEngine } from '../../dist-app/src/services/vgs/riskScoringEngine.js';
import { PolicyEngine } from '../../dist-app/src/services/vgs/policyEngine.js';
import { ArtistTrustService } from '../../dist-app/src/services/vgs/artistTrustService.js';
import { AuthorshipService } from '../../dist-app/src/services/ave/authorshipService.js';
import { ProvenanceLedger } from '../../dist-app/src/services/ave/provenanceLedger.js';
import { ArtworkRegistry } from '../../dist-app/src/services/gar/artworkRegistry.js';

const silent: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let orchestrator: TrustChainOrchestrator;
let scanGateway: ScanGateway;
let moderationQueue: ModerationQueueService;
let deps: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  const nsfw = new NSFWDetector(silent);
  const logo = new LogoDetector(silent);
  const character = new CharacterDetector(silent);
  scanGateway = new ScanGateway(db, silent, nsfw, logo, character);
  const moderationDecision = new ModerationDecisionEngine(db);
  moderationQueue = new ModerationQueueService(db, silent);
  const riskScoring = new RiskScoringEngine();
  const policyEngine = new PolicyEngine();
  const artistTrust = new ArtistTrustService(db, silent);
  const authorshipService = new AuthorshipService(db, silent);
  const provenanceLedger = new ProvenanceLedger(db, silent);
  const artworkRegistry = new ArtworkRegistry(db, silent);

  deps = {
    scanGateway,
    moderationDecision,
    moderationQueue,
    riskScoring,
    policyEngine,
    artistTrust,
    authorshipService,
    provenanceLedger,
    artworkRegistry,
  };

  orchestrator = new TrustChainOrchestrator(db, silent, deps);
});

after(() => { db?.close(); });

describe('TrustChainOrchestrator', () => {
  it('1. full chain: upload -> approve -> certificate -> registry', async () => {
    const assetId = randomUUID();
    const artistId = randomUUID();
    const result = await orchestrator.processUpload(
      '/tmp/test-art.png', artistId, assetId, 'Test Art', 'photography',
    );

    assert.equal(result.status, 'approved');
    assert.ok(result.scanId, 'Should have scan ID');
    assert.ok(result.certificateId, 'Should have certificate ID');
    assert.ok(result.registryId, 'Should have registry ID');
    assert.ok(result.fingerprintHash, 'Should have fingerprint');
    assert.ok(result.riskScore >= 0);
  });

  it('2. duplicate detection blocks upload', async () => {
    const assetId = randomUUID();
    const artistId = randomUUID();

    // First upload succeeds
    const first = await orchestrator.processUpload(
      '/tmp/dup-test.png', artistId, assetId, 'Original',
    );
    assert.equal(first.status, 'approved');

    // Second upload with same filePath + assetId + artistId produces same fingerprint
    const second = await orchestrator.processUpload(
      '/tmp/dup-test.png', artistId, assetId, 'Duplicate',
    );
    assert.equal(second.status, 'duplicate');
    assert.ok(second.reason.includes('Duplicate'));
  });

  it('3. high risk score blocks upload', async () => {
    // Mock scanGateway returning high NSFW score
    const highRiskScanGateway = {
      scanUpload: async (_path: string, uploaderId: string, assetIdArg: string) => ({
        scan_id: randomUUID(),
        asset_id: assetIdArg,
        uploader_id: uploaderId,
        nsfw_score: 0.95,
        logo_score: 0.9,
        character_score: 0.9,
        perceptual_hash: null,
      }),
      getScanResult: () => null,
    };
    // Default policy: quarantineBelow=0.85, above that -> reject
    // Risk: 0.95*0.35 + 0.9*0.25 + 0.9*0.20 + 0 + 0 + 0 = 0.3325 + 0.225 + 0.18 = 0.7375
    // 0.7375 > 0.65 -> quarantine decision -> blocked
    const blockOrchestrator = new TrustChainOrchestrator(db, silent, {
      ...deps,
      scanGateway: highRiskScanGateway,
    });

    const result = await blockOrchestrator.processUpload(
      '/tmp/risky.png', randomUUID(), randomUUID(),
    );
    assert.equal(result.status, 'blocked');
    assert.ok(result.riskScore > 0.5, 'Risk score should be high');
  });

  it('4. blocked upload updates artist trust', async () => {
    const artistId = 'trust-penalty-artist-' + randomUUID();

    // Get initial trust (auto-created at 100)
    const trustService = new ArtistTrustService(db, silent);
    const trustBefore = trustService.getTrustScore(artistId);
    assert.equal(trustBefore, 100);

    // Mock scan gateway returning NSFW > 0.5 so penalty is applied
    const mockScanGateway = {
      scanUpload: async (_path: string, uploaderId: string, assetIdArg: string) => ({
        scan_id: randomUUID(),
        asset_id: assetIdArg,
        uploader_id: uploaderId,
        nsfw_score: 0.9,
        logo_score: 0,
        character_score: 0,
        perceptual_hash: null,
      }),
      getScanResult: () => null,
    };

    // Policy that rejects everything (all thresholds at 0)
    const blockPolicy = new PolicyEngine({ approveBelow: 0, reviewBelow: 0, quarantineBelow: 0 });

    const blockOrchestrator = new TrustChainOrchestrator(db, silent, {
      ...deps,
      policyEngine: blockPolicy,
      scanGateway: mockScanGateway,
    });

    const result = await blockOrchestrator.processUpload(
      '/tmp/nsfw.png', artistId, randomUUID(),
    );
    assert.equal(result.status, 'blocked');

    const trustAfter = trustService.getTrustScore(artistId);
    assert.ok(trustAfter < trustBefore, `Trust should decrease: ${trustAfter} < ${trustBefore}`);
  });

  it('5. medium risk sends to review queue', async () => {
    // Policy: approve below 0 (nothing auto-approved), review below 1.0 (everything goes to review)
    const reviewPolicy = new PolicyEngine({ approveBelow: 0, reviewBelow: 1.0, quarantineBelow: 1.0 });
    const reviewOrchestrator = new TrustChainOrchestrator(db, silent, {
      ...deps,
      policyEngine: reviewPolicy,
    });

    const result = await reviewOrchestrator.processUpload(
      '/tmp/review.png', randomUUID(), randomUUID(),
    );
    assert.equal(result.status, 'pending_review');
    assert.ok(result.scanId, 'Should have scanId');

    // Verify item appeared in the moderation queue
    const pending = moderationQueue.getPending();
    assert.ok(pending.length >= 1, 'Should have at least one pending item');
  });

  it('6. moderator approval completes chain', async () => {
    // Queue something for review
    const reviewPolicy = new PolicyEngine({ approveBelow: 0, reviewBelow: 1.0, quarantineBelow: 1.0 });
    const assetId = randomUUID();
    const artistId = randomUUID();
    const reviewOrchestrator = new TrustChainOrchestrator(db, silent, {
      ...deps,
      policyEngine: reviewPolicy,
    });

    const upload = await reviewOrchestrator.processUpload(
      '/tmp/mod-test.png', artistId, assetId, 'Mod Test',
    );
    assert.equal(upload.status, 'pending_review');
    assert.ok(upload.scanId);

    // Moderator approves using the main orchestrator (has default policy + real scanGateway)
    const modResult = orchestrator.processModeratorDecision(upload.scanId, 'approve', 'moderator-1');
    assert.equal(modResult.status, 'approved');
    assert.ok(modResult.certificateId, 'Should have certificate after approval');
    assert.ok(modResult.registryId, 'Should have registry entry after approval');
  });

  it('7. moderator rejection updates trust', async () => {
    const artistId = 'mod-reject-artist-' + randomUUID();

    // Create a scan result through the real scan gateway so it exists in DB
    const scanResult = await scanGateway.scanUpload('/tmp/reject.png', artistId, randomUUID());

    // Mark it as pending_review so the moderator flow makes sense
    const moderationDecision = new ModerationDecisionEngine(db);
    moderationDecision.applyDecision(scanResult.scan_id, 'pending_review', 'test');

    const trustService = new ArtistTrustService(db, silent);
    const trustBefore = trustService.getTrustScore(artistId);

    // Moderator rejects -> triggers IP penalty (40 points)
    orchestrator.processModeratorDecision(scanResult.scan_id, 'reject', 'moderator-2');

    const trustAfter = trustService.getTrustScore(artistId);
    assert.ok(trustAfter < trustBefore, `Trust should decrease on rejection: ${trustAfter} < ${trustBefore}`);
  });

  it('8. verify asset returns cross-system result', async () => {
    const assetId = randomUUID();
    const artistId = randomUUID();
    await orchestrator.processUpload(
      '/tmp/verify-test.png', artistId, assetId, 'Verify Art',
    );

    const verification = orchestrator.verifyAsset(assetId);
    assert.equal(verification.registered, true);
    assert.equal(verification.certificateValid, true);
    assert.ok(verification.provenanceChainLength >= 1, 'Should have provenance chain entries');
    assert.equal(verification.registrationStatus, 'registered');
    assert.equal(verification.fingerprintMatch, true);
  });

  it('9. VGS risk score computed from AVMS + trust', async () => {
    const result = await orchestrator.processUpload(
      '/tmp/risk-' + randomUUID() + '.png', randomUUID(), randomUUID(),
    );
    assert.ok(typeof result.riskScore === 'number', 'riskScore should be a number');
    assert.ok(result.riskScore >= 0, 'riskScore should be >= 0');
    assert.ok(result.riskScore <= 1, 'riskScore should be <= 1');
  });

  it('10. unregistered asset verification returns registered=false', () => {
    const verification = orchestrator.verifyAsset('nonexistent-asset-' + randomUUID());
    assert.equal(verification.registered, false);
    assert.equal(verification.certificateValid, false);
    assert.equal(verification.provenanceChainLength, 0);
  });
});
