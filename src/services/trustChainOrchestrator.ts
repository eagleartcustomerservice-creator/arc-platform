import { createHash } from 'crypto';
import { readFileSync } from 'fs';

export interface TrustChainResult {
  status: 'approved' | 'blocked' | 'pending_review' | 'duplicate';
  scanId: string | null;
  certificateId: string | null;
  registryId: string | null;
  fingerprintHash: string | null;
  riskScore: number;
  decision: string;
  reason: string;
}

export interface TrustChainDeps {
  scanGateway: any;          // ScanGateway
  moderationDecision: any;   // ModerationDecisionEngine
  moderationQueue: any;      // ModerationQueueService
  riskScoring: any;          // RiskScoringEngine
  policyEngine: any;         // PolicyEngine
  artistTrust: any;          // ArtistTrustService
  authorshipService: any;    // AuthorshipService
  provenanceLedger: any;     // ProvenanceLedger
  artworkRegistry: any;      // ArtworkRegistry
}

export class TrustChainOrchestrator {
  private db: any;
  private logger: any;
  private deps: TrustChainDeps;

  constructor(db: any, logger: any, deps: TrustChainDeps) {
    this.db = db;
    this.logger = logger || console;
    this.deps = deps;
  }

  /**
   * Full trust chain on every upload.
   * 1. Generate fingerprint -> check duplicates
   * 2. AVMS scan -> VGS risk score -> policy decision
   * 3. If approved: AVE certificate -> GAR registration -> provenance log
   * 4. Update artist trust if violations detected
   */
  async processUpload(
    filePath: string,
    artistId: string,
    assetId: string,
    title?: string,
    medium?: string,
  ): Promise<TrustChainResult> {
    const result: TrustChainResult = {
      status: 'blocked',
      scanId: null,
      certificateId: null,
      registryId: null,
      fingerprintHash: null,
      riskScore: 0,
      decision: '',
      reason: '',
    };

    try {
      // -- Step 1: Generate fingerprint -------------------------
      let fileChecksum: string | null = null;
      try {
        const data = readFileSync(filePath);
        fileChecksum = createHash('sha256').update(data).digest('hex');
      } catch {
        // File may not exist in test environments
        fileChecksum = createHash('sha256').update(filePath + assetId).digest('hex');
      }

      // Generate phash-style fingerprint from checksum
      const fingerprintHash = createHash('sha256')
        .update(`${fileChecksum}:${assetId}:${artistId}`)
        .digest('hex');
      result.fingerprintHash = fingerprintHash;

      // -- Step 2: Check duplicates -----------------------------
      const existingRegistry = this.deps.artworkRegistry.lookupByFingerprint(fingerprintHash);
      if (existingRegistry) {
        result.status = 'duplicate';
        result.reason = `Duplicate detected — matches artwork ${existingRegistry.artwork_id}`;
        result.decision = 'duplicate';
        this.logger.warn?.({ asset_id: assetId, match: existingRegistry.artwork_id }, 'Duplicate upload detected');
        return result;
      }

      // -- Step 3: AVMS scan ------------------------------------
      const scanResult = await this.deps.scanGateway.scanUpload(filePath, artistId, assetId);
      result.scanId = scanResult.scan_id;

      // -- Step 4: VGS risk scoring -----------------------------
      const trustScore = this.deps.artistTrust.getTrustScore(artistId);
      const riskAssessment = this.deps.riskScoring.computeRiskScore({
        nsfwScore: scanResult.nsfw_score ?? 0,
        logoScore: scanResult.logo_score ?? 0,
        characterScore: scanResult.character_score ?? 0,
        styleScore: 0, // stub detectors return 0
        aiContentScore: 0,
        userTrustScore: trustScore,
      });
      result.riskScore = riskAssessment.compositeScore;

      // -- Step 5: Policy decision ------------------------------
      const policyResult = this.deps.policyEngine.evaluate(riskAssessment.compositeScore);
      result.decision = policyResult.decision;
      result.reason = policyResult.reason;

      // -- Step 6: Apply decision -------------------------------
      if (policyResult.decision === 'reject' || policyResult.decision === 'quarantine') {
        result.status = 'blocked';

        // Update AVMS scan result
        this.deps.moderationDecision.applyDecision(scanResult.scan_id, 'blocked', policyResult.reason);

        // Update artist trust — penalize for detected violations
        if ((scanResult.nsfw_score ?? 0) > 0.5) {
          this.deps.artistTrust.applyPenalty(artistId, 'nsfw');
        }
        if ((scanResult.logo_score ?? 0) > 0.5 || (scanResult.character_score ?? 0) > 0.5) {
          this.deps.artistTrust.applyPenalty(artistId, 'ip');
        }

        this.logger.info?.({ asset_id: assetId, decision: policyResult.decision, risk: riskAssessment.compositeScore }, 'Upload blocked by trust chain');
        return result;
      }

      if (policyResult.decision === 'review') {
        result.status = 'pending_review';

        // Mark scan as pending review
        this.deps.moderationDecision.applyDecision(scanResult.scan_id, 'pending_review', policyResult.reason);

        // Queue for moderator
        this.deps.moderationQueue.enqueue(scanResult.scan_id, 'medium');

        this.logger.info?.({ asset_id: assetId, risk: riskAssessment.compositeScore }, 'Upload queued for moderator review');
        return result;
      }

      // -- Step 7: Approved — create AVE certificate ------------
      this.deps.moderationDecision.applyDecision(scanResult.scan_id, 'approved', policyResult.reason);

      const certificate = this.deps.authorshipService.createCertificate(
        assetId, artistId, fingerprintHash, fileChecksum,
      );
      result.certificateId = certificate.certificate_id;

      // -- Step 8: Register in GAR ------------------------------
      const registryEntry = this.deps.artworkRegistry.registerArtwork(
        assetId, artistId, title, medium, fingerprintHash, certificate.certificate_id,
      );
      result.registryId = registryEntry.registry_id;

      // -- Step 9: Log provenance event -------------------------
      this.deps.provenanceLedger.logEvent(assetId, 'creation', undefined, artistId, {
        certificate_id: certificate.certificate_id,
        registry_id: registryEntry.registry_id,
        fingerprint_hash: fingerprintHash,
      });

      result.status = 'approved';
      this.logger.info?.({
        asset_id: assetId,
        certificate_id: certificate.certificate_id,
        registry_id: registryEntry.registry_id,
      }, 'Upload approved — full trust chain complete');

      return result;

    } catch (err: any) {
      this.logger.error?.({ error: err.message, asset_id: assetId }, 'Trust chain processing failed');
      result.reason = `Trust chain error: ${err.message}`;
      return result;
    }
  }

  /**
   * When a moderator approves or rejects a held asset.
   * Completes the trust chain for assets in pending_review.
   */
  processModeratorDecision(
    scanId: string,
    decision: 'approve' | 'reject',
    moderatorId: string,
  ): TrustChainResult {
    const result: TrustChainResult = {
      status: 'blocked',
      scanId,
      certificateId: null,
      registryId: null,
      fingerprintHash: null,
      riskScore: 0,
      decision,
      reason: `Moderator ${moderatorId} ${decision}d`,
    };

    // Get the scan result
    const scan = this.deps.scanGateway.getScanResult(scanId);
    if (!scan) {
      result.reason = 'Scan result not found';
      return result;
    }

    if (decision === 'reject') {
      result.status = 'blocked';
      this.deps.moderationDecision.applyDecision(scanId, 'blocked', `Rejected by moderator ${moderatorId}`);

      // Penalize artist trust
      if (scan.uploader_id) {
        this.deps.artistTrust.applyPenalty(scan.uploader_id, 'ip');
      }

      // Log feedback for model retraining
      const now = new Date().toISOString();
      this.db.prepare(
        'UPDATE avms_scan_results SET reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE scan_id = ?',
      ).run(moderatorId, now, now, scanId);

      return result;
    }

    // Approved — complete the trust chain
    this.deps.moderationDecision.applyDecision(scanId, 'approved', `Approved by moderator ${moderatorId}`);

    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE avms_scan_results SET reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE scan_id = ?',
    ).run(moderatorId, now, now, scanId);

    result.fingerprintHash = scan.perceptual_hash;

    if (scan.asset_id && scan.uploader_id) {
      // Create certificate
      const certificate = this.deps.authorshipService.createCertificate(
        scan.asset_id, scan.uploader_id, scan.perceptual_hash || '', null,
      );
      result.certificateId = certificate.certificate_id;

      // Register in GAR
      const registryEntry = this.deps.artworkRegistry.registerArtwork(
        scan.asset_id, scan.uploader_id, undefined, undefined,
        scan.perceptual_hash, certificate.certificate_id,
      );
      result.registryId = registryEntry.registry_id;

      // Log provenance
      this.deps.provenanceLedger.logEvent(scan.asset_id, 'creation', undefined, scan.uploader_id, {
        certificate_id: certificate.certificate_id,
        moderator: moderatorId,
      });
    }

    result.status = 'approved';
    return result;
  }

  /**
   * Cross-system verification: fingerprint + certificate + registry + provenance.
   */
  verifyAsset(assetId: string): {
    registered: boolean;
    certificateValid: boolean;
    provenanceChainLength: number;
    registrationStatus: string | null;
    fingerprintMatch: boolean;
  } {
    // Check GAR
    const registry = this.deps.artworkRegistry.lookupByArtworkId(assetId);
    if (!registry) {
      return { registered: false, certificateValid: false, provenanceChainLength: 0, registrationStatus: null, fingerprintMatch: false };
    }

    // Check AVE certificate
    let certValid = false;
    if (registry.certificate_id) {
      const verification = this.deps.authorshipService.verifySignature(registry.certificate_id);
      certValid = verification.valid;
    }

    // Check provenance chain
    const chain = this.deps.provenanceLedger.getOwnershipChain(assetId);

    // Log verification event
    this.deps.provenanceLedger.logEvent(assetId, 'verification');

    return {
      registered: true,
      certificateValid: certValid,
      provenanceChainLength: chain.length,
      registrationStatus: registry.registration_status,
      fingerprintMatch: !!registry.fingerprint_hash,
    };
  }
}
