/**
 * Arc Data Trust Layer — Module Index
 *
 * The Data Trust Layer is the core strategic infrastructure that transforms
 * Arc from an asset management system into a trusted provenance network.
 *
 * 7-Stage Trust Pipeline:
 *   1. Creator Identity Trust     → identityRegistry.ts
 *   2. Asset Forensic Analysis    → forensicAnalysis.ts
 *   3. Digital Asset Fingerprint  → assetFingerprint.ts
 *   4. Ownership Certificate      → certificateGenerator.ts
 *   5. Immutable Anchor           → (Cortex chainAnchorer.ts)
 *   6. Arc Trust Vault            → trustVault.ts
 *   7. Licensing Control          → (Cortex policyEngine.ts + trustGate.ts)
 *
 * Pipeline Orchestrator:
 *   DataTrustPipeline composes all stages into a single governed flow.
 *   Cortex invokes this pipeline as part of the asset intake workflow.
 *
 * Usage:
 *   const trust = buildDataTrustLayer(db);
 *   const result = trust.pipeline.execute({ ... });
 */

import type { Database } from 'better-sqlite3';
import { IdentityRegistry } from './identityRegistry.js';
import { AssetFingerprintService } from './assetFingerprint.js';
import { ForensicAnalysisEngine } from './forensicAnalysis.js';
import { CertificateGenerator } from './certificateGenerator.js';
import { TrustVault } from './trustVault.js';
import type { CompositeFingerprint } from './assetFingerprint.js';
import type { ForensicReport, ForensicVerdict } from './forensicAnalysis.js';
import type { TrustCertificate } from './certificateGenerator.js';
import type { VaultEntry } from './trustVault.js';
import type { CreatorTrustProfile, TrustLevel } from './identityRegistry.js';

// ── Data Trust Layer Shape ──

export interface DataTrustLayer {
  readonly identity: IdentityRegistry;
  readonly fingerprints: AssetFingerprintService;
  readonly forensics: ForensicAnalysisEngine;
  readonly certificates: CertificateGenerator;
  readonly vault: TrustVault;
  readonly pipeline: DataTrustPipeline;
}

// ── Pipeline Types ──

export interface PipelineInput {
  /** Creator's person_id */
  creator_person_id: string;
  creator_name: string;
  /** Asset identification */
  master_asset_id: string;
  /** Raw file data */
  file_buffer: Buffer;
  original_filename: string;
  declared_mime_type?: string;
  /** Pre-computed hashes (from external services) */
  phash?: string;
  phash_bits?: number;
  dhash?: string;
  feature_vector?: number[];
  feature_model?: string;
  /** Image metadata (from external EXIF parser) */
  metadata?: {
    color_space?: string;
    bit_depth?: number;
    width?: number;
    height?: number;
    dpi?: number;
    has_exif?: boolean;
    has_icc_profile?: boolean;
    exif_camera?: string;
    exif_lens?: string;
    exif_datetime?: string;
    exif_software?: string;
  };
  /** Storage key where the file is/will be archived */
  storage_key: string;
  /** License policy to bind */
  license_policy_id?: string;
  /** Minimum trust level required for this operation */
  required_trust_level?: TrustLevel;
}

export type PipelineStage =
  | 'identity_check'
  | 'forensic_analysis'
  | 'fingerprinting'
  | 'certificate_generation'
  | 'vault_ingestion';

export interface PipelineResult {
  ok: boolean;
  /** Which stage failed (null if all passed) */
  failed_stage: PipelineStage | null;
  /** Human-readable summary */
  summary: string;
  /** Stage results */
  identity: CreatorTrustProfile | null;
  forensic_report: ForensicReport | null;
  fingerprint: CompositeFingerprint | null;
  certificate: TrustCertificate | null;
  vault_entry: VaultEntry | null;
  /** Error details */
  error?: string;
  /** Timing */
  duration_ms: number;
}

// ── Pipeline Orchestrator ──

export class DataTrustPipeline {
  constructor(
    private readonly identity: IdentityRegistry,
    private readonly fingerprints: AssetFingerprintService,
    private readonly forensics: ForensicAnalysisEngine,
    private readonly certificates: CertificateGenerator,
    private readonly vault: TrustVault,
  ) {}

  /**
   * Execute the full 7-stage trust pipeline for an asset.
   *
   * Each stage must pass before the next begins.
   * A failure at any stage aborts the pipeline with a clear error.
   */
  execute(input: PipelineInput): PipelineResult {
    const startMs = Date.now();
    let identity: CreatorTrustProfile | null = null;
    let forensicReport: ForensicReport | null = null;
    let fingerprint: CompositeFingerprint | null = null;
    let certificate: TrustCertificate | null = null;
    let vaultEntry: VaultEntry | null = null;

    // ── Stage 1: Creator Identity Check ──
    try {
      identity = this.identity.getByPersonId(input.creator_person_id);
      if (!identity) {
        identity = this.identity.register({
          person_id: input.creator_person_id,
          full_name: input.creator_name,
        });
      }

      // Check trust level if required
      if (input.required_trust_level) {
        const check = this.identity.assertTrustLevel(
          input.creator_person_id, input.required_trust_level,
        );
        if (!check.allowed) {
          return this.fail('identity_check', check.reason, startMs, { identity });
        }
      }
    } catch (err: unknown) {
      return this.fail('identity_check', errMsg(err), startMs);
    }

    // ── Stage 2: Forensic Analysis ──
    try {
      forensicReport = this.forensics.analyze({
        master_asset_id: input.master_asset_id,
        file_buffer: input.file_buffer,
        original_filename: input.original_filename,
        declared_mime_type: input.declared_mime_type,
        phash: input.phash,
        phash_bits: input.phash_bits,
        metadata: input.metadata,
      });

      // Block fraudulent assets
      if (forensicReport.verdict === 'fraudulent') {
        return this.fail(
          'forensic_analysis',
          `Asset failed forensic analysis: ${forensicReport.verdict} (risk score: ${forensicReport.risk_score})`,
          startMs,
          { identity, forensic_report: forensicReport },
        );
      }
    } catch (err: unknown) {
      return this.fail('forensic_analysis', errMsg(err), startMs, { identity });
    }

    // ── Stage 3: Digital Fingerprinting ──
    try {
      fingerprint = this.fingerprints.fingerprint({
        master_asset_id: input.master_asset_id,
        file_buffer: input.file_buffer,
        mime_type: input.declared_mime_type ?? 'application/octet-stream',
        phash: input.phash ?? '0'.repeat(16),
        phash_bits: input.phash_bits,
        dhash: input.dhash,
        feature_vector: input.feature_vector,
        feature_model: input.feature_model,
        color_space: input.metadata?.color_space,
        width: input.metadata?.width,
        height: input.metadata?.height,
      });
    } catch (err: unknown) {
      return this.fail('fingerprinting', errMsg(err), startMs,
        { identity, forensic_report: forensicReport });
    }

    // ── Stage 4: Certificate Generation ──
    try {
      certificate = this.certificates.issue({
        master_asset_id: input.master_asset_id,
        fingerprint,
        creator_profile: identity,
        forensic_verdict: forensicReport.verdict,
        forensic_risk_score: forensicReport.risk_score,
        license_policy_id: input.license_policy_id,
        provenance_entries: [{
          event_type: 'created',
          timestamp: new Date().toISOString(),
          actor_id: input.creator_person_id,
          description: `Asset submitted by creator ${input.creator_name}`,
          evidence_hash: fingerprint.composite_hash,
        }],
      });
    } catch (err: unknown) {
      return this.fail('certificate_generation', errMsg(err), startMs,
        { identity, forensic_report: forensicReport, fingerprint });
    }

    // ── Stage 5 (Immutable Anchor): Handled by Cortex chainAnchorer after pipeline ──
    // The anchor step is orchestrated by Cortex as a separate tool invocation
    // to maintain separation between the trust layer and the governance layer.

    // ── Stage 6: Trust Vault Ingestion ──
    try {
      vaultEntry = this.vault.ingest({
        master_asset_id: input.master_asset_id,
        certificate_id: certificate.certificate_id,
        archive_hash: fingerprint.binary_hash,
        fingerprint_hash: fingerprint.composite_hash,
        file_size_bytes: input.file_buffer.length,
        storage_key: input.storage_key,
      });
    } catch (err: unknown) {
      // If already archived, that's ok — just retrieve
      if (errMsg(err).includes('ALREADY_ARCHIVED')) {
        vaultEntry = this.vault.getByAssetId(input.master_asset_id);
      } else {
        return this.fail('vault_ingestion', errMsg(err), startMs,
          { identity, forensic_report: forensicReport, fingerprint, certificate });
      }
    }

    // ── Stage 7 (Licensing Control): Handled by Cortex policy engine ──
    // Assets in the vault are now eligible for licensing via the trust gate.

    const durationMs = Date.now() - startMs;
    const summary = `Trust pipeline complete for asset ${input.master_asset_id}. ` +
      `Creator: ${input.creator_name} (${identity.trust_level}). ` +
      `Forensic: ${forensicReport.verdict} (risk ${forensicReport.risk_score}). ` +
      `Certificate: ${certificate.certificate_id}. ` +
      `Vault: ${vaultEntry?.vault_entry_id ?? 'pending'}.`;

    return {
      ok: true,
      failed_stage: null,
      summary,
      identity,
      forensic_report: forensicReport,
      fingerprint,
      certificate,
      vault_entry: vaultEntry,
      duration_ms: durationMs,
    };
  }

  // ── Helpers ──

  private fail(
    stage: PipelineStage,
    error: string,
    startMs: number,
    partial?: Partial<Pick<PipelineResult, 'identity' | 'forensic_report' | 'fingerprint' | 'certificate' | 'vault_entry'>>,
  ): PipelineResult {
    return {
      ok: false,
      failed_stage: stage,
      summary: `Trust pipeline failed at ${stage}: ${error}`,
      identity: partial?.identity ?? null,
      forensic_report: partial?.forensic_report ?? null,
      fingerprint: partial?.fingerprint ?? null,
      certificate: partial?.certificate ?? null,
      vault_entry: partial?.vault_entry ?? null,
      error,
      duration_ms: Date.now() - startMs,
    };
  }
}

// ── Builder ──

/**
 * Build the complete Data Trust Layer from a database connection.
 * One-call factory for server.ts decoration.
 */
export function buildDataTrustLayer(db: Database): DataTrustLayer {
  const identity = new IdentityRegistry(db);
  const fingerprints = new AssetFingerprintService(db);
  const forensics = new ForensicAnalysisEngine(db, fingerprints);
  const certificates = new CertificateGenerator(db);
  const vault = new TrustVault(db);
  const pipeline = new DataTrustPipeline(identity, fingerprints, forensics, certificates, vault);

  return { identity, fingerprints, forensics, certificates, vault, pipeline };
}

// ── Re-exports ──

export { IdentityRegistry } from './identityRegistry.js';
export type { CreatorTrustProfile, TrustLevel, VerificationMethod, IdentityRegistrationInput } from './identityRegistry.js';
export { AssetFingerprintService } from './assetFingerprint.js';
export type { CompositeFingerprint, FingerprintInput, SimilarityMatch } from './assetFingerprint.js';
export { ForensicAnalysisEngine } from './forensicAnalysis.js';
export type { ForensicReport, ForensicVerdict, ForensicCheck, ExtractedMetadata } from './forensicAnalysis.js';
export { CertificateGenerator } from './certificateGenerator.js';
export type { TrustCertificate, CertificateStatus, ProvenanceEntry } from './certificateGenerator.js';
export { TrustVault } from './trustVault.js';
export type { VaultEntry, VaultReplica, VaultAccessRecord, IntegrityCheckResult } from './trustVault.js';

// ── Utility ──

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
