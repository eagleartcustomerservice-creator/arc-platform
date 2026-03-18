/**
 * Tool Registry Enrichment — Enterprise metadata for the v1 allowlist.
 *
 * Maps tool_id → enriched fields (auth, idempotency, side_effects, verifications).
 * Applied to existing ToolRegistry definitions at construction time.
 *
 * Source of truth: Cortex Tool Registry YAML v1 spec (artifact A).
 */

import type { ToolDefinition } from './types.js';

export interface ToolEnrichment {
  auth?: { required_roles: string[]; break_glass?: boolean };
  idempotency?: { key_fields: string[]; window_seconds: number };
  side_effects?: { writes: string[]; emits_events: string[] };
  output_contract?: { returns: string[] };
  verifications?: string[];
}

/**
 * Enterprise enrichment map keyed by tool_id.
 * Only tools with non-trivial enterprise metadata are listed.
 */
export const TOOL_ENRICHMENTS: Record<string, ToolEnrichment> = {
  // ── Identity & Sessions ──
  'arccore.identity.session.create': {
    auth: { required_roles: ['operator', 'admin', 'artist', 'collector', 'fulfillment'] },
    idempotency: { key_fields: ['principal_id', 'client_fingerprint'], window_seconds: 3600 },
    side_effects: { writes: ['sessions'], emits_events: ['identity.session.created'] },
    output_contract: { returns: ['session_id', 'expires_at_utc'] },
  },
  'arccore.identity.session.validate': {
    auth: { required_roles: ['operator', 'admin', 'artist', 'collector', 'fulfillment'] },
    idempotency: { key_fields: ['session_id'], window_seconds: 60 },
    side_effects: { writes: [], emits_events: ['identity.session.validated'] },
    output_contract: { returns: ['principal', 'scopes', 'expires_at_utc'] },
  },
  'arccore.identity.user.read': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['user_id'], window_seconds: 60 },
    side_effects: { writes: [], emits_events: ['identity.user.read'] },
    output_contract: { returns: ['user'] },
  },
  'arccore.identity.user.update': {
    auth: { required_roles: ['admin'] },
    idempotency: { key_fields: ['user_id', 'patch_hash'], window_seconds: 600 },
    side_effects: { writes: ['users'], emits_events: ['identity.user.updated'] },
    verifications: ['verify.allowlist_fields', 'verify.no_privilege_escalation'],
  },

  // ── Asset Ingest & Records ──
  'arccore.asset.ingest.create': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['external_reference_id'], window_seconds: 86400 },
    side_effects: { writes: ['asset_ingests'], emits_events: ['asset.ingest.created'] },
    output_contract: { returns: ['ingest_id'] },
  },
  'arccore.asset.ingest.attach_file': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['ingest_id', 'object_key'], window_seconds: 86400 },
    side_effects: { writes: ['asset_ingest_files'], emits_events: ['asset.ingest.file_attached'] },
    verifications: ['verify.file_type', 'verify.object_storage_pointer'],
  },
  'arccore.asset.ingest.compute_hashes': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['ingest_id', 'file_id'], window_seconds: 86400 },
    side_effects: { writes: ['asset_hashes'], emits_events: ['asset.hashes.computed'] },
    output_contract: { returns: ['sha256', 'sha512'] },
  },
  'arccore.asset.metadata.extract.v1': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['ingest_id', 'file_id'], window_seconds: 86400 },
    side_effects: { writes: ['asset_metadata_raw'], emits_events: ['asset.metadata.extracted'] },
  },
  'arccore.asset.metadata.validate.v1': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['ingest_id', 'arc_meta_hash'], window_seconds: 86400 },
    verifications: ['verify.ajv_schema', 'verify.required_fields'],
  },
  'arccore.asset.record.create': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['ingest_id', 'sha256'], window_seconds: 86400 },
    side_effects: { writes: ['assets', 'asset_versions'], emits_events: ['asset.created'] },
    verifications: ['verify.hash_present', 'verify.metadata_validated'],
  },

  // ── Certification ──
  'arccore.asset.certification.issue': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['asset_id', 'version_id', 'capture_session_id'], window_seconds: 31536000 },
    side_effects: { writes: ['certificates'], emits_events: ['certification.issued'] },
    verifications: ['verify.capture_session', 'verify.hash_present', 'verify.provenance.chroma_only'],
  },

  // ── Derivatives ──
  'arccore.derivative.job.create': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['asset_id', 'version_id', 'preset_pack_id'], window_seconds: 86400 },
    side_effects: { writes: ['derivative_jobs'], emits_events: ['derivative.job.created'] },
    verifications: ['verify.preset_pack_exists'],
  },
  'arccore.derivative.job.run': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['job_id'], window_seconds: 3600 },
    side_effects: { writes: ['derivative_outputs', 'asset_hashes'], emits_events: ['derivative.job.started', 'derivative.job.completed'] },
  },
  'arccore.derivative.bundle.hash': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['bundle_id', 'manifest_hash'], window_seconds: 31536000 },
    side_effects: { writes: ['bundle_hashes'], emits_events: ['derivative.bundle.hashed'] },
  },
  'arccore.derivative.watermark.apply': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['output_id', 'watermark_profile_id'], window_seconds: 86400 },
    side_effects: { writes: ['derivative_outputs', 'asset_hashes'], emits_events: ['derivative.watermark.applied'] },
  },
  'arccore.derivative.downsample.apply': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['output_id', 'max_px'], window_seconds: 86400 },
    side_effects: { writes: ['derivative_outputs', 'asset_hashes'], emits_events: ['derivative.downsample.applied'] },
  },

  // ── Licensing ──
  'arccore.license.request.create': {
    auth: { required_roles: ['collector', 'operator', 'admin'] },
    idempotency: { key_fields: ['requestor_id', 'asset_id', 'scope_hash'], window_seconds: 86400 },
    side_effects: { writes: ['license_requests'], emits_events: ['license.request.created'] },
  },
  'arccore.license.contract.generate': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['license_request_id', 'template_id', 'terms_hash'], window_seconds: 86400 },
    side_effects: { writes: ['contracts'], emits_events: ['license.contract.generated'] },
  },
  'arccore.license.grant.issue': {
    auth: { required_roles: ['admin'] },
    idempotency: { key_fields: ['contract_id', 'grant_hash'], window_seconds: 31536000 },
    side_effects: { writes: ['license_grants'], emits_events: ['license.grant.issued'] },
  },
  'arccore.license.entitlement.check': {
    auth: { required_roles: ['operator', 'admin', 'artist', 'collector', 'fulfillment'] },
    idempotency: { key_fields: ['principal_id', 'object_id', 'action', 'context_hash'], window_seconds: 30 },
    side_effects: { writes: [], emits_events: ['license.entitlement.checked'] },
  },
  'arccore.license.delivery.package': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['license_grant_id', 'bundle_id', 'delivery_profile_id'], window_seconds: 86400 },
    side_effects: { writes: ['deliveries', 'delivery_manifests'], emits_events: ['license.delivery.packaged'] },
  },

  // ── Listings ──
  'arccore.listing.create': {
    auth: { required_roles: ['operator', 'admin', 'artist'] },
    idempotency: { key_fields: ['asset_id', 'edition_profile_id', 'listing_hash'], window_seconds: 86400 },
    side_effects: { writes: ['listings'], emits_events: ['listing.created'] },
  },
  'arccore.listing.publish': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['listing_id', 'publish_hash'], window_seconds: 86400 },
    verifications: ['verify.approval.ticket_if_required'],
  },

  // ── Mint ──
  'arccore.mint.request.create': {
    auth: { required_roles: ['operator', 'admin', 'artist'] },
    idempotency: { key_fields: ['asset_id', 'version_id', 'mint_profile_id'], window_seconds: 86400 },
    side_effects: { writes: ['mint_requests'], emits_events: ['mint.request.created'] },
  },
  'arccore.mint.preflight.rights_check': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['mint_request_id'], window_seconds: 3600 },
    side_effects: { writes: ['mint_preflights'], emits_events: ['mint.preflight.completed'] },
  },
  'arccore.mint.queue.enqueue': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['mint_request_id'], window_seconds: 31536000 },
    side_effects: { writes: ['mint_queue'], emits_events: ['mint.queued'] },
  },
  'arccore.mint.anchor.provenance': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['asset_id', 'version_id', 'bundle_sha256'], window_seconds: 31536000 },
    side_effects: { writes: ['provenance_anchors'], emits_events: ['provenance.anchored'] },
  },
  'arccore.mint.certificate.issue': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['token_id', 'anchor_id'], window_seconds: 31536000 },
    side_effects: { writes: ['certificates'], emits_events: ['mint.certificate.issued'] },
  },

  // ── Fulfillment ──
  'arccore.order.create': {
    auth: { required_roles: ['collector', 'operator', 'admin'] },
    idempotency: { key_fields: ['buyer_id', 'cart_hash'], window_seconds: 3600 },
    side_effects: { writes: ['orders', 'order_lines'], emits_events: ['order.created'] },
  },
  'arccore.print.preset.bundle.build': {
    auth: { required_roles: ['fulfillment', 'operator', 'admin'] },
    idempotency: { key_fields: ['preset_profile_id', 'bundle_hash'], window_seconds: 86400 },
    side_effects: { writes: ['print_preset_bundles'], emits_events: ['print.preset.bundle.built'] },
  },
  'arccore.print.preset.bundle.hash': {
    auth: { required_roles: ['fulfillment', 'operator', 'admin'] },
    idempotency: { key_fields: ['print_preset_bundle_id', 'manifest_hash'], window_seconds: 31536000 },
    side_effects: { writes: ['bundle_hashes'], emits_events: ['print.preset.bundle.hashed'] },
  },
  'arccore.print.job.create': {
    auth: { required_roles: ['fulfillment', 'operator', 'admin'] },
    idempotency: { key_fields: ['order_line_id', 'print_profile_id'], window_seconds: 86400 },
    side_effects: { writes: ['print_jobs'], emits_events: ['print.job.created'] },
  },
  'arccore.print.job.dispatch': {
    auth: { required_roles: ['fulfillment', 'operator', 'admin'] },
    idempotency: { key_fields: ['print_job_id'], window_seconds: 3600 },
    side_effects: { writes: ['print_jobs'], emits_events: ['print.job.dispatched'] },
  },

  // ── CMS ──
  'arccore.cms.page.create': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['site_id', 'page_slug'], window_seconds: 31536000 },
    side_effects: { writes: ['cms_pages'], emits_events: ['cms.page.created'] },
  },
  'arccore.cms.asset.attach': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['page_id', 'output_id'], window_seconds: 31536000 },
    verifications: ['verify.asset_is_derivative_not_master', 'verify.obligations_satisfied'],
  },
  'arccore.cms.publish': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['page_id', 'publish_hash'], window_seconds: 86400 },
    verifications: ['verify.approval.ticket_if_required'],
  },

  // ── Ops (break-glass) ──
  'ops.health.check': {
    auth: { required_roles: ['operator', 'admin'] },
    idempotency: { key_fields: ['probe_set'], window_seconds: 10 },
    side_effects: { writes: [], emits_events: ['ops.health.checked'] },
  },
  'ops.migrations.plan': {
    auth: { required_roles: ['admin'], break_glass: true },
    idempotency: { key_fields: ['code_version'], window_seconds: 300 },
    side_effects: { writes: [], emits_events: ['ops.migrations.planned'] },
  },
  'ops.migration.run': {
    auth: { required_roles: ['admin'], break_glass: true },
    idempotency: { key_fields: ['code_version', 'approval_ticket_id'], window_seconds: 86400 },
    side_effects: { writes: ['arc_migrations'], emits_events: ['ops.migrations.executed'] },
    verifications: ['verify.approval.ticket_required', 'verify.backup_attestation_present'],
  },
};

/**
 * Apply enrichments to an array of ToolDefinitions (mutates in place).
 */
export function applyEnrichments(tools: ToolDefinition[]): void {
  for (const tool of tools) {
    const enrichment = TOOL_ENRICHMENTS[tool.tool_id];
    if (!enrichment) continue;
    if (enrichment.auth) tool.auth = enrichment.auth;
    if (enrichment.idempotency) tool.idempotency = enrichment.idempotency;
    if (enrichment.side_effects) tool.side_effects = enrichment.side_effects;
    if (enrichment.output_contract) tool.output_contract = enrichment.output_contract;
    if (enrichment.verifications) tool.verifications = enrichment.verifications;
  }
}
