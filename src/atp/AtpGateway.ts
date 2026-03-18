import { randomUUID } from 'node:crypto';
import { FingerprintService } from '../services/fingerprintService.js';
import type { FingerprintMatchResult } from '../services/fingerprintService.js';
import { RightsLedgerService } from '../services/rightsLedger.js';
import { RightsEngine } from '../services/rightsEngine.js';
import { AtpVerificationCache } from './AtpVerificationCache.js';
import type { AtpRequestType } from './AtpVerificationCache.js';
import { AtpSigner } from './AtpSigner.js';
import type { SignedEnvelope } from './AtpSigner.js';
import { AtpTrustScore } from './AtpTrustScore.js';
import type { TrustScoreResult } from './AtpTrustScore.js';
import type { AtpPlatformRow } from './AtpPlatformService.js';

// ── Result Types ────────────────────────────────────────────────────────────

export interface AtpFingerprintResult {
  verification_id: string;
  request_type: 'fingerprint_match';
  matches: Array<FingerprintMatchResult & { trust_score?: number }>;
  match_count: number;
  latency_ms: number;
  cache_hit: boolean;
  signature: SignedEnvelope;
  timestamp: string;
}

export interface AtpRightsResult {
  verification_id: string;
  request_type: 'rights_check';
  artwork_id: string;
  granted: boolean;
  right_type: string;
  grant_id?: string;
  reason: string;
  trust_score?: number;
  latency_ms: number;
  cache_hit: boolean;
  signature: SignedEnvelope;
  timestamp: string;
}

export interface AtpOwnershipResult {
  verification_id: string;
  request_type: 'ownership_verify';
  artwork_id: string;
  owner?: { person_id: string; ownership_type: string };
  provenance_depth: number;
  certification_status: string | null;
  trust_score?: number;
  latency_ms: number;
  cache_hit: boolean;
  signature: SignedEnvelope;
  timestamp: string;
}

export interface AtpFullVerifyResult {
  verification_id: string;
  request_type: 'full_verify';
  status: 'verified' | 'partial' | 'unverified' | 'disputed';
  fingerprint?: AtpFingerprintResult;
  rights?: AtpRightsResult;
  ownership?: AtpOwnershipResult;
  trust_score?: number;
  latency_ms: number;
  cache_hit: boolean;
  signature: SignedEnvelope;
  timestamp: string;
}

// ── Gateway ─────────────────────────────────────────────────────────────────

export class AtpGateway {
  private fingerprint: FingerprintService;
  private rightsLedger: RightsLedgerService;
  private rightsEngine: RightsEngine;
  private cache: AtpVerificationCache;
  private signer: AtpSigner;
  private trustScore: AtpTrustScore;
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger;
    this.fingerprint = new FingerprintService(db, logger);
    this.rightsLedger = new RightsLedgerService(db, logger);
    this.rightsEngine = new RightsEngine(db);
    this.cache = new AtpVerificationCache();
    this.signer = new AtpSigner(db, logger);
    this.trustScore = new AtpTrustScore(db, logger);
  }

  // ── Fingerprint Match ───────────────────────────────────────────────────

  async fingerprintMatch(
    platform: AtpPlatformRow,
    phash: string,
    opts?: { threshold?: number; limit?: number },
  ): Promise<AtpFingerprintResult> {
    const start = performance.now();
    const verificationId = randomUUID();
    const timestamp = new Date().toISOString();
    const queryHash = AtpVerificationCache.computeQueryHash('fingerprint_match', { phash, ...opts });

    // Cache check
    const cached = this.cache.get<AtpFingerprintResult>(queryHash);
    if (cached) {
      const latency = Math.round(performance.now() - start);
      const signed = this.signer.signResponse({ verification_id: verificationId, request_type: 'fingerprint_match', timestamp });
      this.logVerification(verificationId, platform.platform_id, 'fingerprint_match', queryHash, null, cached.matches[0]?.similarity_score ?? null, null, signed.signature, latency, true);
      return { ...cached, verification_id: verificationId, latency_ms: latency, cache_hit: true, signature: signed, timestamp };
    }

    // Execute query
    const matches = this.fingerprint.matchByPhash(phash, {
      threshold: opts?.threshold ?? 0.85,
      limit: opts?.limit ?? 20,
    });

    // Enrich with trust scores
    const enriched = matches.map((m) => {
      try {
        const ts = this.trustScore.getStored(m.master_asset_id) ?? this.trustScore.compute(m.master_asset_id);
        return { ...m, trust_score: ts.trust_score };
      } catch {
        return { ...m, trust_score: undefined };
      }
    });

    const latency = Math.round(performance.now() - start);
    const artworkId = enriched[0]?.master_asset_id ?? null;
    const signature = this.signer.signResponse({ verification_id: verificationId, request_type: 'fingerprint_match', artwork_id: artworkId ?? undefined, timestamp });

    const result: AtpFingerprintResult = {
      verification_id: verificationId,
      request_type: 'fingerprint_match',
      matches: enriched,
      match_count: enriched.length,
      latency_ms: latency,
      cache_hit: false,
      signature,
      timestamp,
    };

    this.cache.set(queryHash, result, 'fingerprint_match', artworkId ?? undefined);
    this.logVerification(verificationId, platform.platform_id, 'fingerprint_match', queryHash, artworkId, enriched[0]?.similarity_score ?? null, null, signature.signature, latency, false);

    return result;
  }

  // ── Rights Check ────────────────────────────────────────────────────────

  async rightsCheck(
    platform: AtpPlatformRow,
    artworkId: string,
    rightType = 'display',
  ): Promise<AtpRightsResult> {
    const start = performance.now();
    const verificationId = randomUUID();
    const timestamp = new Date().toISOString();
    const queryHash = AtpVerificationCache.computeQueryHash('rights_check', { artworkId, rightType });

    const cached = this.cache.get<AtpRightsResult>(queryHash);
    if (cached) {
      const latency = Math.round(performance.now() - start);
      const signed = this.signer.signResponse({ verification_id: verificationId, request_type: 'rights_check', artwork_id: artworkId, timestamp });
      this.logVerification(verificationId, platform.platform_id, 'rights_check', queryHash, artworkId, null, cached.granted ? 'granted' : 'denied', signed.signature, latency, true);
      return { ...cached, verification_id: verificationId, latency_ms: latency, cache_hit: true, signature: signed, timestamp };
    }

    const check = this.rightsLedger.checkRight(artworkId, rightType as any);

    let trustScoreVal: number | undefined;
    try {
      const ts = this.trustScore.getStored(artworkId) ?? this.trustScore.compute(artworkId);
      trustScoreVal = ts.trust_score;
    } catch { /* ignore */ }

    const latency = Math.round(performance.now() - start);
    const signature = this.signer.signResponse({ verification_id: verificationId, request_type: 'rights_check', artwork_id: artworkId, timestamp });

    const result: AtpRightsResult = {
      verification_id: verificationId,
      request_type: 'rights_check',
      artwork_id: artworkId,
      granted: check.granted,
      right_type: rightType,
      grant_id: check.grant_id,
      reason: check.reason,
      trust_score: trustScoreVal,
      latency_ms: latency,
      cache_hit: false,
      signature,
      timestamp,
    };

    this.cache.set(queryHash, result, 'rights_check', artworkId);
    this.logVerification(verificationId, platform.platform_id, 'rights_check', queryHash, artworkId, null, check.granted ? 'granted' : 'denied', signature.signature, latency, false);

    return result;
  }

  // ── Ownership Verify ────────────────────────────────────────────────────

  async ownershipVerify(
    platform: AtpPlatformRow,
    artworkId: string,
  ): Promise<AtpOwnershipResult> {
    const start = performance.now();
    const verificationId = randomUUID();
    const timestamp = new Date().toISOString();
    const queryHash = AtpVerificationCache.computeQueryHash('ownership_verify', { artworkId });

    const cached = this.cache.get<AtpOwnershipResult>(queryHash);
    if (cached) {
      const latency = Math.round(performance.now() - start);
      const signed = this.signer.signResponse({ verification_id: verificationId, request_type: 'ownership_verify', artwork_id: artworkId, timestamp });
      this.logVerification(verificationId, platform.platform_id, 'ownership_verify', queryHash, artworkId, null, null, signed.signature, latency, true);
      return { ...cached, verification_id: verificationId, latency_ms: latency, cache_hit: true, signature: signed, timestamp };
    }

    // Current owner
    let owner: { person_id: string; ownership_type: string } | undefined;
    try {
      const ownerRow = this.db.prepare(`
        SELECT person_id, ownership_type FROM asset_ownership
        WHERE master_id = ? AND is_current = 1
        ORDER BY acquired_at DESC LIMIT 1
      `).get(artworkId) as { person_id: string; ownership_type: string } | undefined;
      if (ownerRow) owner = ownerRow;
    } catch { /* table may not exist */ }

    // Provenance depth
    let provenanceDepth = 0;
    try {
      const row = this.db.prepare(
        `SELECT COUNT(*) as cnt FROM provenance_edges WHERE master_asset_id = ?`,
      ).get(artworkId) as { cnt: number };
      provenanceDepth = row.cnt;
    } catch { /* ignore */ }

    // Certification
    let certStatus: string | null = null;
    try {
      const passport = this.db.prepare(`
        SELECT status FROM passports WHERE master_asset_id = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(artworkId) as { status: string } | undefined;
      certStatus = passport?.status ?? null;
    } catch { /* ignore */ }

    let trustScoreVal: number | undefined;
    try {
      const ts = this.trustScore.getStored(artworkId) ?? this.trustScore.compute(artworkId);
      trustScoreVal = ts.trust_score;
    } catch { /* ignore */ }

    const latency = Math.round(performance.now() - start);
    const signature = this.signer.signResponse({ verification_id: verificationId, request_type: 'ownership_verify', artwork_id: artworkId, timestamp });

    const result: AtpOwnershipResult = {
      verification_id: verificationId,
      request_type: 'ownership_verify',
      artwork_id: artworkId,
      owner,
      provenance_depth: provenanceDepth,
      certification_status: certStatus,
      trust_score: trustScoreVal,
      latency_ms: latency,
      cache_hit: false,
      signature,
      timestamp,
    };

    this.cache.set(queryHash, result, 'ownership_verify', artworkId);
    this.logVerification(verificationId, platform.platform_id, 'ownership_verify', queryHash, artworkId, null, null, signature.signature, latency, false);

    return result;
  }

  // ── Full Verify ─────────────────────────────────────────────────────────

  async fullVerify(
    platform: AtpPlatformRow,
    phash: string,
    opts?: { threshold?: number; limit?: number; right_type?: string },
  ): Promise<AtpFullVerifyResult> {
    const start = performance.now();
    const verificationId = randomUUID();
    const timestamp = new Date().toISOString();
    const queryHash = AtpVerificationCache.computeQueryHash('full_verify', { phash, ...opts });

    const cached = this.cache.get<AtpFullVerifyResult>(queryHash);
    if (cached) {
      const latency = Math.round(performance.now() - start);
      const signed = this.signer.signResponse({ verification_id: verificationId, request_type: 'full_verify', timestamp });
      this.logVerification(verificationId, platform.platform_id, 'full_verify', queryHash, null, null, cached.status, signed.signature, latency, true);
      return { ...cached, verification_id: verificationId, latency_ms: latency, cache_hit: true, signature: signed, timestamp };
    }

    // Step 1: Fingerprint match
    const fpResult = await this.fingerprintMatch(platform, phash, {
      threshold: opts?.threshold,
      limit: opts?.limit,
    });

    let status: 'verified' | 'partial' | 'unverified' | 'disputed' = 'unverified';
    let rightsResult: AtpRightsResult | undefined;
    let ownershipResult: AtpOwnershipResult | undefined;
    let trustScoreVal: number | undefined;

    if (fpResult.match_count > 0) {
      const bestMatch = fpResult.matches[0];
      const artworkId = bestMatch.master_asset_id;

      // Step 2: Rights check
      try {
        rightsResult = await this.rightsCheck(platform, artworkId, opts?.right_type ?? 'display');
      } catch { /* ignore */ }

      // Step 3: Ownership verify
      try {
        ownershipResult = await this.ownershipVerify(platform, artworkId);
      } catch { /* ignore */ }

      // Determine status
      try {
        const ts = this.trustScore.getStored(artworkId) ?? this.trustScore.compute(artworkId);
        trustScoreVal = ts.trust_score;
      } catch { /* ignore */ }

      if (bestMatch.confidence_tier === 'exact' && ownershipResult?.owner && rightsResult?.granted) {
        status = 'verified';
      } else if (bestMatch.confidence_tier === 'exact' || bestMatch.confidence_tier === 'high') {
        status = rightsResult?.granted === false ? 'disputed' : 'partial';
      } else {
        status = 'partial';
      }
    }

    const latency = Math.round(performance.now() - start);
    const signature = this.signer.signResponse({ verification_id: verificationId, request_type: 'full_verify', timestamp });

    const result: AtpFullVerifyResult = {
      verification_id: verificationId,
      request_type: 'full_verify',
      status,
      fingerprint: fpResult,
      rights: rightsResult,
      ownership: ownershipResult,
      trust_score: trustScoreVal,
      latency_ms: latency,
      cache_hit: false,
      signature,
      timestamp,
    };

    this.cache.set(queryHash, result, 'full_verify', fpResult.matches[0]?.master_asset_id);
    this.logVerification(verificationId, platform.platform_id, 'full_verify', queryHash, fpResult.matches[0]?.master_asset_id ?? null, fpResult.matches[0]?.similarity_score ?? null, status, signature.signature, latency, false);

    return result;
  }

  // ── Cache Management ────────────────────────────────────────────────────

  getCacheStats() {
    return this.cache.stats();
  }

  invalidateArtwork(artworkId: string): number {
    return this.cache.invalidateByArtwork(artworkId);
  }

  clearCache(): void {
    this.cache.clear();
  }

  // ── Trust Score Access ──────────────────────────────────────────────────

  getTrustScore(masterId: string): TrustScoreResult {
    return this.trustScore.getStored(masterId) ?? this.trustScore.compute(masterId);
  }

  recomputeTrustScores(limit?: number): number {
    return this.trustScore.batchRecompute(limit);
  }

  // ── Signer Access ──────────────────────────────────────────────────────

  getPublicKey(): string {
    return this.signer.getPublicKey();
  }

  // ── Private: Audit Log ──────────────────────────────────────────────────

  private logVerification(
    verificationId: string,
    platformId: string,
    requestType: AtpRequestType,
    queryHash: string,
    artworkId: string | null,
    matchConfidence: number | null,
    licenseStatus: string | null,
    responseSignature: string,
    latencyMs: number,
    cacheHit: boolean,
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO atp_verification_log
          (verification_id, platform_id, request_type, query_hash, artwork_id,
           match_confidence, license_status, response_signature, latency_ms,
           cache_hit, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(
        verificationId,
        platformId,
        requestType,
        queryHash,
        artworkId,
        matchConfidence,
        licenseStatus,
        responseSignature,
        latencyMs,
        cacheHit ? 1 : 0,
      );
    } catch (err) {
      this.logger?.warn?.({ err }, 'ATP: failed to log verification');
    }
  }
}
