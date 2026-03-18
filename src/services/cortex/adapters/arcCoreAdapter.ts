/**
 * ArcCore Tool Adapter — maps tool_id → internal service handler.
 *
 * Enterprise-safe: Cortex cannot discover new capabilities.
 * Only tool_ids with explicit handlers can execute.
 */

import { createHash } from 'node:crypto';
import type { ToolInvocationEnvelope, ToolInvocationResult, ToolSpec } from '../types.js';

export interface ToolAdapter {
  invoke<TPayload, TOut>(
    spec: ToolSpec,
    envelope: ToolInvocationEnvelope<TPayload>,
  ): ToolInvocationResult<TOut>;
}

/**
 * Narrow service interfaces — only expose what Cortex needs.
 * Replace `any` with your actual service method signatures.
 */
export interface ArcCoreServices {
  assetIngestService: {
    createIngest(input: Record<string, unknown>): { ingest_id: string };
    attachFile(input: Record<string, unknown>): { ingest_id: string; file_id: string };
    computeHashes(input: Record<string, unknown>): { sha256: string; sha512: string };
  };
  assetMetadataService: {
    extract(input: Record<string, unknown>): { metadata_raw_id: string };
    validate(input: Record<string, unknown>): { arc_meta_norm_id: string };
  };
  assetService: {
    createRecord(input: Record<string, unknown>): { asset_id: string; version_id: string };
    readRecord(input: Record<string, unknown>): { asset: unknown; versions: unknown[] };
  };
  certificationService: {
    issue(input: Record<string, unknown>): { certificate_id: string };
  };
  derivativeService: {
    createJob(input: Record<string, unknown>): { job_id: string };
    runJob(input: Record<string, unknown>): { job_id: string; status: string; bundle_id?: string; manifest_hash?: string };
    hashBundle(input: Record<string, unknown>): { bundle_id: string; bundle_sha256: string };
    watermarkApply(input: Record<string, unknown>): { output_id: string; new_output_hash: string };
    downsampleApply(input: Record<string, unknown>): { output_id: string; new_output_hash: string };
  };
  listingService: {
    create(input: Record<string, unknown>): { listing_id: string };
    publish(input: Record<string, unknown>): { listing_id: string; status: string };
  };
  licenseService: {
    createRequest(input: Record<string, unknown>): { license_request_id: string };
    generateContract(input: Record<string, unknown>): { contract_id: string; contract_object_key: string };
    issueGrant(input: Record<string, unknown>): { license_grant_id: string };
    entitlementCheck(input: Record<string, unknown>): { entitled: boolean; obligations: unknown[] };
    packageDelivery(input: Record<string, unknown>): { delivery_id: string; delivery_object_key: string; delivery_manifest_hash: string };
  };
  mintService: {
    createRequest(input: Record<string, unknown>): { mint_request_id: string };
    preflight(input: Record<string, unknown>): { mint_request_id: string; eligible: boolean; reason_codes: string[] };
    enqueue(input: Record<string, unknown>): { queue_id: string; status: string };
    anchor(input: Record<string, unknown>): { anchor_id: string; anchor_ref: string };
    issueCertificate(input: Record<string, unknown>): { certificate_id: string };
  };
  orderService: {
    create(input: Record<string, unknown>): { order_id: string };
  };
  printService: {
    buildPresetBundle(input: Record<string, unknown>): { print_preset_bundle_id: string; bundle_object_key: string };
    hashPresetBundle(input: Record<string, unknown>): { print_preset_bundle_id: string; bundle_sha256: string };
    createJob(input: Record<string, unknown>): { print_job_id: string };
    dispatchJob(input: Record<string, unknown>): { print_job_id: string; status: string };
  };
  opsService: {
    healthCheck(input: Record<string, unknown>): { status: string; probes: unknown[] };
    migrationsPlan(input: Record<string, unknown>): { pending_migrations: unknown[] };
    migrationsRun(input: Record<string, unknown>): { applied_migrations: unknown[] };
  };
}

type Handler = (payload: Record<string, unknown>) => { output: unknown; output_hash_sha256?: string };

export class ArcCoreToolAdapter implements ToolAdapter {
  private handlers = new Map<string, Handler>();

  constructor(private readonly s: ArcCoreServices) {
    // ── Asset Ingest ──
    this.on('arccore.asset.ingest.create', (p) => ({ output: this.s.assetIngestService.createIngest(p) }));
    this.on('arccore.asset.ingest.attach_file', (p) => ({ output: this.s.assetIngestService.attachFile(p) }));
    this.on('arccore.asset.ingest.compute_hashes', (p) => ({ output: this.s.assetIngestService.computeHashes(p) }));

    // ── Metadata ──
    this.on('arccore.asset.metadata.extract.v1', (p) => ({ output: this.s.assetMetadataService.extract(p) }));
    this.on('arccore.asset.metadata.validate.v1', (p) => ({ output: this.s.assetMetadataService.validate(p) }));

    // ── Asset Record ──
    this.on('arccore.asset.record.create', (p) => ({ output: this.s.assetService.createRecord(p) }));
    this.on('arccore.asset.record.read', (p) => ({ output: this.s.assetService.readRecord(p) }));

    // ── Certification ──
    this.on('arccore.asset.certification.issue', (p) => ({ output: this.s.certificationService.issue(p) }));

    // ── Derivatives ──
    this.on('arccore.derivative.job.create', (p) => ({ output: this.s.derivativeService.createJob(p) }));
    this.on('arccore.derivative.job.run', (p) => ({ output: this.s.derivativeService.runJob(p) }));
    this.on('arccore.derivative.bundle.hash', (p) => ({ output: this.s.derivativeService.hashBundle(p) }));
    this.on('arccore.derivative.watermark.apply', (p) => {
      const out = this.s.derivativeService.watermarkApply(p);
      return { output: out, output_hash_sha256: out.new_output_hash };
    });
    this.on('arccore.derivative.downsample.apply', (p) => {
      const out = this.s.derivativeService.downsampleApply(p);
      return { output: out, output_hash_sha256: out.new_output_hash };
    });

    // ── Listing ──
    this.on('arccore.listing.create', (p) => ({ output: this.s.listingService.create(p) }));
    this.on('arccore.listing.publish', (p) => ({ output: this.s.listingService.publish(p) }));

    // ── Licensing ──
    this.on('arccore.license.request.create', (p) => ({ output: this.s.licenseService.createRequest(p) }));
    this.on('arccore.license.contract.generate', (p) => ({ output: this.s.licenseService.generateContract(p) }));
    this.on('arccore.license.grant.issue', (p) => ({ output: this.s.licenseService.issueGrant(p) }));
    this.on('arccore.license.entitlement.check', (p) => ({ output: this.s.licenseService.entitlementCheck(p) }));
    this.on('arccore.license.delivery.package', (p) => ({ output: this.s.licenseService.packageDelivery(p) }));

    // ── Minting ──
    this.on('arccore.mint.request.create', (p) => ({ output: this.s.mintService.createRequest(p) }));
    this.on('arccore.mint.preflight.rights_check', (p) => ({ output: this.s.mintService.preflight(p) }));
    this.on('arccore.mint.queue.enqueue', (p) => ({ output: this.s.mintService.enqueue(p) }));
    this.on('arccore.mint.anchor.provenance', (p) => ({ output: this.s.mintService.anchor(p) }));
    this.on('arccore.mint.certificate.issue', (p) => ({ output: this.s.mintService.issueCertificate(p) }));

    // ── Orders / Print ──
    this.on('arccore.order.create', (p) => ({ output: this.s.orderService.create(p) }));
    this.on('arccore.print.preset.bundle.build', (p) => ({ output: this.s.printService.buildPresetBundle(p) }));
    this.on('arccore.print.preset.bundle.hash', (p) => ({ output: this.s.printService.hashPresetBundle(p) }));
    this.on('arccore.print.job.create', (p) => ({ output: this.s.printService.createJob(p) }));
    this.on('arccore.print.job.dispatch', (p) => ({ output: this.s.printService.dispatchJob(p) }));

    // ── Identity (uses same ArcCore services) ──
    this.on('arccore.identity.session.create', (p) => ({ output: { session_id: `sess_stub`, ...p } }));
    this.on('arccore.identity.session.validate', (p) => ({ output: { valid: true, ...p } }));
    this.on('arccore.identity.user.read', (p) => ({ output: { user: null, ...p } }));
    this.on('arccore.identity.user.update', (p) => ({ output: { updated: true, ...p } }));

    // ── Ops ──
    this.on('arccore.ops.health.check', (p) => ({ output: this.s.opsService.healthCheck(p) }));
    this.on('arccore.ops.migrations.plan', (p) => ({ output: this.s.opsService.migrationsPlan(p) }));
    this.on('arccore.ops.migrations.run', (p) => ({ output: this.s.opsService.migrationsRun(p) }));
  }

  invoke<TPayload, TOut>(
    spec: ToolSpec,
    envelope: ToolInvocationEnvelope<TPayload>,
  ): ToolInvocationResult<TOut> {
    const h = this.handlers.get(spec.tool_id);
    if (!h) {
      return {
        invocation_id: 'inv_unset',
        status: 'error',
        error_code: 'CORTEX_TOOL_HANDLER_MISSING',
        error_message: `No handler for tool_id=${spec.tool_id}`,
      };
    }

    const { output, output_hash_sha256 } = h(envelope.payload as Record<string, unknown>);
    return {
      invocation_id: 'inv_unset',
      status: 'success',
      output: output as TOut,
      output_hash_sha256: output_hash_sha256 ?? createHash('sha256').update(JSON.stringify(output)).digest('hex'),
    };
  }

  private on(toolId: string, handler: Handler): void {
    this.handlers.set(toolId, handler);
  }
}
