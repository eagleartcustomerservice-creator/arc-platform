/**
 * Cortex Tool Registry — in-memory allowlist of registered tools.
 *
 * Every tool Cortex may invoke must be registered here.
 * Deny-by-default: unregistered tool_ids are rejected.
 */

import type { ToolSpec } from './types.js';

export interface ToolRegistry {
  getById(toolId: string): ToolSpec | undefined;
  getByVerb(verb: string): ToolSpec[];
  mustGet(toolId: string): ToolSpec;
  getAll(): ToolSpec[];
}

export class InMemoryToolRegistry implements ToolRegistry {
  private byId = new Map<string, ToolSpec>();
  private byVerb = new Map<string, ToolSpec[]>();

  constructor(tools: ToolSpec[]) {
    for (const t of tools) {
      this.byId.set(t.tool_id, t);
      const list = this.byVerb.get(t.verb) ?? [];
      list.push(t);
      this.byVerb.set(t.verb, list);
    }
  }

  getById(toolId: string): ToolSpec | undefined {
    return this.byId.get(toolId);
  }

  getByVerb(verb: string): ToolSpec[] {
    return this.byVerb.get(verb) ?? [];
  }

  mustGet(toolId: string): ToolSpec {
    const t = this.getById(toolId);
    if (!t) throw new Error(`CORTEX_TOOL_NOT_REGISTERED: ${toolId}`);
    return t;
  }

  getAll(): ToolSpec[] {
    return Array.from(this.byId.values());
  }
}

/**
 * Bootstrap the v1 tool allowlist.
 *
 * Every tool here is a governed entry point. The tool_id matches
 * the governance ToolRegistry enrichment keys.
 */
export function buildV1ToolSpecs(): ToolSpec[] {
  return [
    // ── Identity & Sessions ──
    spec('arccore.identity.session.create', 'identity', 'identity.session.create',
      'Create authenticated session', ['operator', 'admin', 'artist', 'collector', 'fulfillment'],
      ['principal_id', 'client_fingerprint'], 3600,
      ['sessions'], ['identity.session.created'], ['session_id', 'expires_at_utc']),

    spec('arccore.identity.session.validate', 'identity', 'identity.session.validate',
      'Validate existing session', ['operator', 'admin', 'artist', 'collector', 'fulfillment'],
      ['session_id'], 60,
      [], ['identity.session.validated'], ['principal', 'scopes', 'expires_at_utc']),

    spec('arccore.identity.user.read', 'identity', 'identity.user.read',
      'Read user profile', ['operator', 'admin'],
      ['user_id'], 60,
      [], ['identity.user.read'], ['user']),

    spec('arccore.identity.user.update', 'identity', 'identity.user.update',
      'Update user profile', ['admin'],
      ['user_id', 'patch_hash'], 600,
      ['users'], ['identity.user.updated'], [],
      ['verify.allowlist_fields', 'verify.no_privilege_escalation']),

    // ── Asset Ingest & Records ──
    spec('arccore.asset.ingest.create', 'arc-core', 'asset.ingest.create',
      'Create new asset ingest', ['operator', 'admin'],
      ['external_reference_id'], 86400,
      ['asset_ingests'], ['asset.ingest.created'], ['ingest_id']),

    spec('arccore.asset.ingest.attach_file', 'arc-core', 'asset.ingest.attach_file',
      'Attach file to ingest', ['operator', 'admin'],
      ['ingest_id', 'object_key'], 86400,
      ['asset_ingest_files'], ['asset.ingest.file_attached'], [],
      ['verify.file_type', 'verify.object_storage_pointer']),

    spec('arccore.asset.ingest.compute_hashes', 'arc-core', 'asset.ingest.compute_hashes',
      'Compute SHA-256/512 hashes for ingest file', ['operator', 'admin'],
      ['ingest_id', 'file_id'], 86400,
      ['asset_hashes'], ['asset.hashes.computed'], ['sha256', 'sha512']),

    spec('arccore.asset.metadata.extract.v1', 'arc-core', 'asset.metadata.extract',
      'Extract raw metadata from asset file', ['operator', 'admin'],
      ['ingest_id', 'file_id'], 86400,
      ['asset_metadata_raw'], ['asset.metadata.extracted'], []),

    spec('arccore.asset.metadata.validate.v1', 'arc-core', 'asset.metadata.validate',
      'Validate extracted metadata against ARC schema', ['operator', 'admin'],
      ['ingest_id', 'arc_meta_hash'], 86400,
      [], [], [],
      ['verify.ajv_schema', 'verify.required_fields']),

    spec('arccore.asset.record.create', 'arc-core', 'asset.record.create',
      'Create certified asset record', ['operator', 'admin'],
      ['ingest_id', 'sha256'], 86400,
      ['assets', 'asset_versions'], ['asset.created'], [],
      ['verify.hash_present', 'verify.metadata_validated']),

    spec('arccore.asset.record.read', 'arc-core', 'asset.record.read',
      'Read asset record', ['operator', 'admin', 'artist'],
      ['asset_id'], 60,
      [], ['asset.record.read'], ['asset']),

    // ── Certification ──
    spec('arccore.asset.certification.issue', 'arc-core', 'asset.certification.issue',
      'Issue Chroma certification for asset', ['operator', 'admin'],
      ['asset_id', 'version_id', 'capture_session_id'], 31536000,
      ['certificates'], ['certification.issued'], [],
      ['verify.capture_session', 'verify.hash_present', 'verify.provenance.chroma_only']),

    // ── Derivatives ──
    spec('arccore.derivative.job.create', 'arc-core', 'derivative.job.create',
      'Create derivative rendering job', ['operator', 'admin'],
      ['asset_id', 'version_id', 'preset_pack_id'], 86400,
      ['derivative_jobs'], ['derivative.job.created'], [],
      ['verify.preset_pack_exists']),

    spec('arccore.derivative.job.run', 'arc-core', 'derivative.job.run',
      'Execute derivative rendering job', ['operator', 'admin'],
      ['job_id'], 3600,
      ['derivative_outputs', 'asset_hashes'], ['derivative.job.started', 'derivative.job.completed'], []),

    spec('arccore.derivative.job.status', 'arc-core', 'derivative.job.status',
      'Check derivative job status', ['operator', 'admin', 'artist', 'fulfillment'],
      ['job_id'], 30,
      [], [], ['job_id', 'status', 'progress']),

    spec('arccore.derivative.bundle.hash', 'arc-core', 'derivative.bundle.hash',
      'Hash derivative bundle manifest', ['operator', 'admin'],
      ['bundle_id', 'manifest_hash'], 31536000,
      ['bundle_hashes'], ['derivative.bundle.hashed'], []),

    spec('arccore.derivative.watermark.apply', 'arc-core', 'derivative.watermark.apply',
      'Apply watermark to derivative output', ['operator', 'admin'],
      ['output_id', 'watermark_profile_id'], 86400,
      ['derivative_outputs', 'asset_hashes'], ['derivative.watermark.applied'], []),

    spec('arccore.derivative.downsample.apply', 'arc-core', 'derivative.downsample.apply',
      'Downsample derivative to max resolution', ['operator', 'admin'],
      ['output_id', 'max_px'], 86400,
      ['derivative_outputs', 'asset_hashes'], ['derivative.downsample.applied'], []),

    // ── Licensing ──
    spec('arccore.license.request.create', 'arc-core', 'license.request.create',
      'Create license request', ['collector', 'operator', 'admin'],
      ['requestor_id', 'asset_id', 'scope_hash'], 86400,
      ['license_requests'], ['license.request.created'], []),

    spec('arccore.license.contract.generate', 'arc-core', 'license.contract.generate',
      'Generate license contract document', ['operator', 'admin'],
      ['license_request_id', 'template_id', 'terms_hash'], 86400,
      ['contracts'], ['license.contract.generated'], []),

    spec('arccore.license.grant.issue', 'arc-core', 'license.grant.issue',
      'Issue license grant', ['admin'],
      ['contract_id', 'grant_hash'], 31536000,
      ['license_grants'], ['license.grant.issued'], []),

    spec('arccore.license.entitlement.check', 'arc-core', 'license.entitlement.check',
      'Check license entitlement', ['operator', 'admin', 'artist', 'collector', 'fulfillment'],
      ['principal_id', 'object_id', 'action', 'context_hash'], 30,
      [], ['license.entitlement.checked'], []),

    spec('arccore.license.delivery.package', 'arc-core', 'license.delivery.package',
      'Package licensed delivery', ['operator', 'admin'],
      ['license_grant_id', 'bundle_id', 'delivery_profile_id'], 86400,
      ['deliveries', 'delivery_manifests'], ['license.delivery.packaged'], []),

    // ── Listings ──
    spec('arccore.listing.create', 'arc-core', 'listing.create',
      'Create marketplace listing', ['operator', 'admin', 'artist'],
      ['asset_id', 'edition_profile_id', 'listing_hash'], 86400,
      ['listings'], ['listing.created'], []),

    spec('arccore.listing.publish', 'arc-core', 'listing.publish',
      'Publish listing to marketplace', ['operator', 'admin'],
      ['listing_id', 'publish_hash'], 86400,
      [], [], [],
      ['verify.approval.ticket_if_required']),

    // ── Mint ──
    spec('arccore.mint.request.create', 'arc-core', 'mint.request.create',
      'Create mint request', ['operator', 'admin', 'artist'],
      ['asset_id', 'version_id', 'mint_profile_id'], 86400,
      ['mint_requests'], ['mint.request.created'], []),

    spec('arccore.mint.preflight.rights_check', 'arc-core', 'mint.preflight.rights_check',
      'Preflight rights check for minting', ['operator', 'admin'],
      ['mint_request_id'], 3600,
      ['mint_preflights'], ['mint.preflight.completed'], []),

    spec('arccore.mint.queue.enqueue', 'arc-core', 'mint.queue.enqueue',
      'Enqueue mint request', ['operator', 'admin'],
      ['mint_request_id'], 31536000,
      ['mint_queue'], ['mint.queued'], []),

    spec('arccore.mint.anchor.provenance', 'arc-core', 'mint.anchor.provenance',
      'Anchor provenance to chain', ['operator', 'admin'],
      ['asset_id', 'version_id', 'bundle_sha256'], 31536000,
      ['provenance_anchors'], ['provenance.anchored'], []),

    spec('arccore.mint.certificate.issue', 'arc-core', 'mint.certificate.issue',
      'Issue mint certificate', ['operator', 'admin'],
      ['token_id', 'anchor_id'], 31536000,
      ['certificates'], ['mint.certificate.issued'], []),

    // ── Fulfillment ──
    spec('arccore.order.create', 'arc-core', 'order.create',
      'Create purchase order', ['collector', 'operator', 'admin'],
      ['buyer_id', 'cart_hash'], 3600,
      ['orders', 'order_lines'], ['order.created'], []),

    spec('arccore.print.preset.bundle.build', 'arc-core', 'print.preset.bundle.build',
      'Build print preset bundle', ['fulfillment', 'operator', 'admin'],
      ['preset_profile_id', 'bundle_hash'], 86400,
      ['print_preset_bundles'], ['print.preset.bundle.built'], []),

    spec('arccore.print.preset.bundle.hash', 'arc-core', 'print.preset.bundle.hash',
      'Hash print preset bundle manifest', ['fulfillment', 'operator', 'admin'],
      ['print_preset_bundle_id', 'manifest_hash'], 31536000,
      ['bundle_hashes'], ['print.preset.bundle.hashed'], []),

    spec('arccore.print.job.create', 'arc-core', 'print.job.create',
      'Create print job', ['fulfillment', 'operator', 'admin'],
      ['order_line_id', 'print_profile_id'], 86400,
      ['print_jobs'], ['print.job.created'], []),

    spec('arccore.print.job.dispatch', 'arc-core', 'print.job.dispatch',
      'Dispatch print job to partner', ['fulfillment', 'operator', 'admin'],
      ['print_job_id'], 3600,
      ['print_jobs'], ['print.job.dispatched'], []),

    // ── CMS ──
    spec('arccore.cms.page.create', 'cms', 'cms.page.create',
      'Create CMS page', ['operator', 'admin'],
      ['site_id', 'page_slug'], 31536000,
      ['cms_pages'], ['cms.page.created'], []),

    spec('arccore.cms.asset.attach', 'cms', 'cms.asset.attach',
      'Attach asset to CMS page', ['operator', 'admin'],
      ['page_id', 'output_id'], 31536000,
      [], [], [],
      ['verify.asset_is_derivative_not_master', 'verify.obligations_satisfied']),

    spec('arccore.cms.publish', 'cms', 'cms.publish',
      'Publish CMS page', ['operator', 'admin'],
      ['page_id', 'publish_hash'], 86400,
      [], [], [],
      ['verify.approval.ticket_if_required']),

    // ── Ops (break-glass) ──
    spec('arccore.ops.health.check', 'ops', 'ops.health.check',
      'Run health probe set', ['operator', 'admin'],
      ['probe_set'], 10,
      [], ['ops.health.checked'], []),

    spec('arccore.ops.migrations.plan', 'ops', 'ops.migrations.plan',
      'Plan pending migrations', ['admin'],
      ['code_version'], 300,
      [], ['ops.migrations.planned'], [],
      [], true),

    spec('arccore.ops.migrations.run', 'ops', 'ops.migrations.run',
      'Execute planned migrations', ['admin'],
      ['code_version', 'approval_ticket_id'], 86400,
      ['arc_migrations'], ['ops.migrations.executed'], [],
      ['verify.approval.ticket_required', 'verify.backup_attestation_present'], true),

    // ── CMS Intelligence ──
    spec('cortex.chroma.suggest_correction', 'chroma', 'chroma.suggest_correction',
      'Suggest corrections from CIEDE2000 scorecards', ['operator', 'admin', 'artist'],
      ['session_id'], 60,
      [], ['chroma.correction.suggested'], ['session_id', 'issues', 'suggested_ops']),

    spec('cortex.chroma.batch_analyze', 'chroma', 'chroma.batch_analyze',
      'Batch analyze CMS sessions for quality issues', ['operator', 'admin'],
      [], 300,
      [], ['chroma.batch.analyzed'], ['total_sessions', 'failing_sessions', 'failures']),

    spec('cortex.chroma.parse_nl', 'chroma', 'chroma.parse_nl',
      'Parse natural language edit command into recipe ops', ['operator', 'admin', 'artist'],
      ['raw'], 10,
      [], [], ['ops', 'confidence', 'reasoning']),

    spec('cortex.chroma.top_presets', 'chroma', 'chroma.top_presets',
      'Get most successful edit patterns', ['operator', 'admin', 'artist'],
      [], 300,
      [], [], ['presets']),

    // ── Licensing Intelligence ──
    spec('cortex.licensing.score_deal', 'licensing', 'licensing.score_deal',
      'Score deal by pipeline analysis', ['operator', 'admin'],
      ['deal_id'], 60,
      [], ['licensing.deal.scored'], ['deal_id', 'score', 'factors', 'recommended_action']),

    spec('cortex.licensing.recommend_pricing', 'licensing', 'licensing.recommend_pricing',
      'Recommend licensing pricing', ['operator', 'admin'],
      ['license_type', 'territory'], 300,
      [], [], ['base_price_cents', 'recommended_price_cents', 'multiplier', 'reasoning']),

    spec('cortex.licensing.pipeline_health', 'licensing', 'licensing.pipeline_health',
      'Analyze pipeline health + stalled deals', ['operator', 'admin'],
      [], 300,
      [], ['licensing.pipeline.analyzed'], ['total_deals', 'by_stage', 'conversion_rate']),

    spec('cortex.licensing.predict_renewals', 'licensing', 'licensing.predict_renewals',
      'Predict license renewal likelihood', ['operator', 'admin'],
      [], 3600,
      [], ['licensing.renewals.predicted'], ['predictions']),

    spec('cortex.licensing.match_clients', 'licensing', 'licensing.match_clients',
      'Match enterprise clients to assets', ['operator', 'admin'],
      ['asset_id'], 300,
      [], [], ['matches']),

    // ── Revenue Intelligence ──
    spec('cortex.revenue.forecast', 'revenue', 'revenue.forecast',
      'Forecast artist revenue', ['operator', 'admin', 'artist'],
      ['artist_id'], 3600,
      [], ['revenue.forecast.generated'], ['monthly_totals', 'forecast', 'trend', 'confidence']),

    spec('cortex.revenue.portfolio', 'revenue', 'revenue.portfolio',
      'Analyze portfolio composition', ['operator', 'admin', 'artist'],
      ['artist_id'], 3600,
      [], ['revenue.portfolio.analyzed'], ['total_assets', 'recommendations']),

    spec('cortex.revenue.demand_signals', 'revenue', 'revenue.demand_signals',
      'Detect marketplace demand signals', ['operator', 'admin'],
      [], 3600,
      [], ['revenue.demand.detected'], ['signals']),

    spec('cortex.revenue.edition_lifecycle', 'revenue', 'revenue.edition_lifecycle',
      'Analyze edition lifecycle', ['operator', 'admin', 'artist'],
      ['master_id'], 3600,
      [], ['revenue.edition.analyzed'], ['sell_through', 'recommendation']),
  ];
}

// ── Factory helper ──

function spec(
  tool_id: string,
  domain: string,
  verb: string,
  description: string,
  required_roles: string[],
  idempotency_key_fields: string[],
  idempotency_window: number,
  writes: string[],
  emits_events: string[],
  returns: string[],
  verifications?: string[],
  break_glass?: boolean,
): ToolSpec {
  return {
    tool_id,
    domain,
    verb,
    description,
    auth: { required_roles, break_glass: break_glass ?? false },
    input_schema_ref: `schemas/${tool_id}.input.json`,
    idempotency: { key_fields: idempotency_key_fields, window_seconds: idempotency_window },
    side_effects: { writes, emits_events },
    output_contract: { returns },
    verifications,
  };
}
