import type { ToolDefinition, GovernanceVerb, GovernanceDomain, ObligationType } from './types.js';
import { applyEnrichments } from './toolRegistryEnrichment.js';

/**
 * Cortex Tool Registry — every ArcCore/AOS/CMS action exposed as a typed tool
 * with input schema, risk tier, and default obligations.
 *
 * Tool IDs follow: <provider>.<resource>.<operation>
 * Maps 1:1 to GovernanceVerb capability catalog.
 */

const TOOL_DEFINITIONS: ToolDefinition[] = [
  // ── Asset Lifecycle ──
  tool('arccore.asset.ingest', 'asset.ingest', 'asset', 'arccore', 'Ingest a new master asset into the platform', 1, true, false,
    { required: ['file_path', 'title', 'creator_id'], optional: ['era_id', 'metadata'] },
    { fields: ['master_id', 'fingerprint_hash', 'state'] },
    ['cap:ops.master_assets.create'], ['log', 'hash_output', 'audit_trail']),

  tool('arccore.asset.certify', 'asset.certify', 'asset', 'arccore', 'Certify an asset with Chroma color science validation', 1, false, true,
    { required: ['master_id', 'certification_type'] },
    { fields: ['certification_id', 'score', 'status'] },
    ['cap:ops.master_assets.update'], ['log', 'hash_output', 'rights_proof']),

  tool('arccore.asset.transform', 'asset.transform', 'asset', 'arccore', 'Apply transformation to a master asset (resize, profile convert)', 1, true, false,
    { required: ['master_id', 'transform_type', 'params'] },
    { fields: ['derivative_id', 'output_hash'] },
    ['cap:ops.master_assets.update'], ['log', 'hash_output']),

  tool('arccore.asset.export', 'asset.export', 'asset', 'arccore', 'Export asset for external delivery (rights-gated)', 2, false, false,
    { required: ['master_id', 'format', 'destination'] },
    { fields: ['export_id', 'output_path', 'rights_proof_id'] },
    ['cap:ops.master_assets.admin'], ['log', 'hash_output', 'rights_proof', 'watermark']),

  tool('arccore.asset.archive', 'asset.archive', 'asset', 'arccore', 'Archive a master asset (soft delete)', 1, true, true,
    { required: ['master_id', 'reason'] },
    { fields: ['archived_at'] },
    ['cap:ops.master_assets.admin'], ['log', 'audit_trail']),

  tool('arccore.asset.restore', 'asset.restore', 'asset', 'arccore', 'Restore an archived master asset', 1, true, true,
    { required: ['master_id'] },
    { fields: ['restored_at', 'state'] },
    ['cap:ops.master_assets.admin'], ['log', 'audit_trail']),

  tool('arccore.asset.view', 'asset.view', 'asset', 'arccore', 'Read asset metadata and state', 0, true, true,
    { required: ['master_id'] },
    { fields: ['master_id', 'title', 'state', 'certification_status'] },
    ['cap:ops.master_assets.read'], ['log']),

  tool('arccore.asset.metadata.read', 'asset.metadata.read', 'asset', 'arccore', 'Read AI-extracted metadata for an asset', 0, true, true,
    { required: ['master_id'] },
    { fields: ['metadata_json', 'extraction_date'] },
    ['cap:ops.master_assets.read'], []),

  tool('arccore.asset.metadata.write', 'asset.metadata.write', 'asset', 'arccore', 'Update asset metadata fields', 1, true, true,
    { required: ['master_id', 'fields'] },
    { fields: ['updated_fields', 'updated_at'] },
    ['cap:ops.master_assets.update'], ['log', 'audit_trail']),

  tool('arccore.asset.provenance.read', 'asset.provenance.read', 'asset', 'arccore', 'Read provenance chain for an asset', 0, true, true,
    { required: ['master_id'] },
    { fields: ['chain', 'attestations', 'anchors'] },
    ['cap:ops.master_assets.read'], []),

  // ── Derivative Pipeline ──
  tool('arccore.derivative.create', 'derivative.create', 'derivative', 'arccore', 'Create a derivative work from a master', 1, false, false,
    { required: ['master_id', 'derivative_type', 'params'] },
    { fields: ['derivative_id', 'output_hash', 'rights_inherited'] },
    ['cap:ops.master_assets.create'], ['log', 'hash_output', 'rights_proof']),

  tool('arccore.derivative.publish', 'derivative.publish', 'derivative', 'arccore', 'Publish a derivative to marketplace', 2, false, false,
    { required: ['derivative_id', 'listing_params'] },
    { fields: ['listing_id', 'published_at'] },
    ['cap:ops.master_assets.admin'], ['log', 'audit_trail', 'rights_proof']),

  tool('arccore.derivative.revoke', 'derivative.revoke', 'derivative', 'arccore', 'Revoke a published derivative', 2, false, true,
    { required: ['derivative_id', 'reason'] },
    { fields: ['revoked_at'] },
    ['cap:ops.master_assets.admin'], ['log', 'audit_trail']),

  tool('arccore.derivative.list', 'derivative.list', 'derivative', 'arccore', 'List derivatives for an asset', 0, true, true,
    { required: ['master_id'] },
    { fields: ['derivatives'] },
    ['cap:ops.master_assets.read'], []),

  // ── Licensing ──
  tool('arccore.license.issue', 'license.issue', 'license', 'arccore', 'Issue a license for asset usage', 2, false, false,
    { required: ['master_id', 'licensee_id', 'terms'] },
    { fields: ['license_id', 'contract_hash', 'issued_at'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'rights_proof', 'audit_trail']),

  tool('arccore.license.revoke', 'license.revoke', 'license', 'arccore', 'Revoke an existing license', 2, false, true,
    { required: ['license_id', 'reason'] },
    { fields: ['revoked_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.license.query', 'license.query', 'license', 'arccore', 'Query license status and terms', 0, true, true,
    { required: ['license_id'] },
    { fields: ['license', 'status', 'terms'] },
    ['cap:ops.admin_api.read'], []),

  tool('arccore.license.validate', 'license.validate', 'license', 'arccore', 'Validate if a use case is covered by active licenses', 0, true, true,
    { required: ['master_id', 'use_case'] },
    { fields: ['valid', 'matching_licenses', 'restrictions'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('arccore.license.bundle', 'license.bundle', 'license', 'arccore', 'Create a governed asset bundle for licensee delivery', 2, false, false,
    { required: ['license_id', 'asset_ids', 'format'] },
    { fields: ['bundle_id', 'bundle_hash', 'delivery_url'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'watermark', 'rights_proof', 'audit_trail']),

  // ── Minting + Anchoring ──
  tool('arccore.mint.queue', 'mint.queue', 'mint', 'arccore', 'Queue an asset for NFT minting', 1, true, true,
    { required: ['master_id', 'chain', 'network'] },
    { fields: ['queue_id', 'position'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.mint.anchor', 'mint.anchor', 'mint', 'arccore', 'Submit on-chain anchor for provenance', 2, false, false,
    { required: ['master_id', 'attestation_data'] },
    { fields: ['anchor_id', 'tx_hash', 'block_number'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'audit_trail']),

  tool('arccore.mint.certificate', 'mint.certificate', 'mint', 'arccore', 'Generate provenance certificate PDF', 1, false, true,
    { required: ['master_id'] },
    { fields: ['certificate_id', 'pdf_url', 'certificate_hash'] },
    ['cap:ops.master_assets.read'], ['log', 'hash_output']),

  tool('arccore.mint.verify', 'mint.verify', 'mint', 'arccore', 'Verify on-chain anchor integrity', 0, true, true,
    { required: ['master_id'] },
    { fields: ['verified', 'chain_status', 'attestation'] },
    ['cap:ops.master_assets.read'], []),

  // ── Fulfillment ──
  tool('arccore.fulfillment.create', 'fulfillment.create', 'fulfillment', 'arccore', 'Create a print fulfillment order', 1, false, false,
    { required: ['master_id', 'sku', 'destination'] },
    { fields: ['order_id', 'estimated_delivery'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.fulfillment.dispatch', 'fulfillment.dispatch', 'fulfillment', 'arccore', 'Dispatch a fulfillment order to print partner', 2, false, false,
    { required: ['order_id'] },
    { fields: ['dispatch_id', 'partner_id', 'tracking'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.fulfillment.cancel', 'fulfillment.cancel', 'fulfillment', 'arccore', 'Cancel a pending fulfillment order', 1, true, true,
    { required: ['order_id', 'reason'] },
    { fields: ['cancelled_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.fulfillment.status', 'fulfillment.status', 'fulfillment', 'arccore', 'Check fulfillment order status', 0, true, true,
    { required: ['order_id'] },
    { fields: ['status', 'tracking', 'eta'] },
    ['cap:ops.admin_api.read'], []),

  // ── CMS ──
  tool('arccore.cms.publish', 'cms.publish', 'cms', 'arccore', 'Publish content to marketplace storefront', 2, false, false,
    { required: ['content_id', 'channel'] },
    { fields: ['published_at', 'url'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.cms.draft', 'cms.draft', 'cms', 'arccore', 'Create or update a content draft', 0, true, true,
    { required: ['content_type', 'body'] },
    { fields: ['draft_id', 'updated_at'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.cms.unpublish', 'cms.unpublish', 'cms', 'arccore', 'Remove published content', 1, true, true,
    { required: ['content_id', 'reason'] },
    { fields: ['unpublished_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.cms.approve', 'cms.approve', 'cms', 'arccore', 'Approve content for publication', 1, false, true,
    { required: ['content_id', 'approver_notes'] },
    { fields: ['approval_id', 'approved_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  // ── Chroma ──
  tool('chroma.session.create', 'chroma.session.create', 'chroma', 'chroma', 'Create a Chroma Master Studio session', 1, false, false,
    { required: ['master_id', 'profile'] },
    { fields: ['session_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('chroma.session.render', 'chroma.session.render', 'chroma', 'chroma', 'Render a Chroma session output', 1, false, false,
    { required: ['session_id', 'render_params'] },
    { fields: ['render_id', 'output_hash', 'duration_ms'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output']),

  tool('chroma.calibrate', 'chroma.calibrate', 'chroma', 'chroma', 'Run printer calibration cycle', 1, false, false,
    { required: ['printer_id', 'calibration_type'] },
    { fields: ['calibration_id', 'status', 'drift_score'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('chroma.profile.bind', 'chroma.profile.bind', 'chroma', 'chroma', 'Bind ICC/CPC profile to printer', 2, false, true,
    { required: ['printer_id', 'profile_id'] },
    { fields: ['binding_id', 'binding_sha256'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'audit_trail']),

  // ── Ops ──
  tool('ops.scope.change', 'ops.scope.change', 'ops', 'ops', 'Change operational scope state (enable/disable/archive)', 2, true, true,
    { required: ['scope_table', 'scope_id', 'to_state', 'ticket_id', 'reason'] },
    { fields: ['from_state', 'to_state', 'incident_id', 'rollback_bundle_sha256'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('ops.incident.create', 'ops.incident.create', 'ops', 'ops', 'Create an operational incident', 1, false, true,
    { required: ['subject_type', 'subject_id', 'severity', 'title'] },
    { fields: ['incident_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('ops.incident.resolve', 'ops.incident.resolve', 'ops', 'ops', 'Resolve an operational incident', 1, false, true,
    { required: ['incident_id', 'resolution_notes'] },
    { fields: ['resolved_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('ops.migration.run', 'ops.migration.run', 'ops', 'ops', 'Execute a database migration', 2, false, false,
    { required: ['migration_id'] },
    { fields: ['applied_at', 'status'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('ops.config.write', 'ops.config.write', 'ops', 'ops', 'Update system configuration parameter', 1, true, true,
    { required: ['key', 'value'] },
    { fields: ['previous_value', 'updated_at'] },
    ['cap:ops.admin.settings.write'], ['log', 'audit_trail']),

  // ── Compliance ──
  tool('compliance.rights.check', 'compliance.rights.check', 'compliance', 'compliance', 'Check if use case is covered by active rights', 0, true, true,
    { required: ['asset_id', 'use_case', 'requestor_id'] },
    { fields: ['allowed', 'licenses', 'restrictions', 'obligations'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('compliance.watermark.apply', 'compliance.watermark.apply', 'compliance', 'compliance', 'Apply invisible/visible watermark to asset output', 0, false, false,
    { required: ['asset_id', 'watermark_type', 'metadata'] },
    { fields: ['watermarked_hash', 'canary_token'] },
    ['cap:ops.master_assets.update'], ['log', 'hash_output']),

  tool('compliance.output.scan', 'compliance.output.scan', 'compliance', 'compliance', 'Scan outbound payload for policy compliance', 0, true, true,
    { required: ['payload_hash', 'destination'] },
    { fields: ['scan_result', 'violations', 'allowed'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('compliance.hash.verify', 'compliance.hash.verify', 'compliance', 'compliance', 'Verify content hash against provenance record', 0, true, true,
    { required: ['content_hash', 'expected_hash'] },
    { fields: ['match', 'provenance_chain'] },
    ['cap:ops.admin_api.read'], []),

  // ── System ──
  tool('system.query.read', 'system.query.read', 'system', 'system', 'Execute a read-only system query', 0, true, true,
    { required: ['query_type', 'params'] },
    { fields: ['result'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('system.query.write', 'system.query.write', 'system', 'system', 'Execute a write system query', 2, false, false,
    { required: ['query_type', 'params'] },
    { fields: ['result', 'rows_affected'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('system.notify', 'system.notify', 'system', 'system', 'Send system notification', 0, true, true,
    { required: ['channel', 'message'] },
    { fields: ['sent'] },
    [], []),

  tool('system.health', 'system.health', 'system', 'system', 'Check system health status', 0, true, true,
    { required: [] },
    { fields: ['status', 'components'] },
    [], []),

  // ══════════════════════════════════════════════════════════════════
  //  v2 — Enterprise Tools
  // ══════════════════════════════════════════════════════════════════

  // ── Identity ──
  tool('arccore.identity.session.create', 'identity.session.create', 'identity', 'arccore',
    'Create an authenticated session', 1, false, false,
    { required: ['user_id', 'auth_method'] },
    { fields: ['session_id', 'expires_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.identity.session.validate', 'identity.session.validate', 'identity', 'arccore',
    'Validate an existing session token', 0, true, true,
    { required: ['session_id'] },
    { fields: ['valid', 'user_id', 'roles'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('arccore.identity.user.read', 'identity.user.read', 'identity', 'arccore',
    'Read user profile and role assignments', 0, true, true,
    { required: ['user_id'] },
    { fields: ['user_id', 'roles', 'capabilities', 'org_id'] },
    ['cap:ops.admin_api.read'], []),

  tool('arccore.identity.user.update', 'identity.user.update', 'identity', 'arccore',
    'Update user profile fields', 1, true, true,
    { required: ['user_id', 'fields'] },
    { fields: ['updated_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.identity.role.assign', 'identity.role.assign', 'identity', 'arccore',
    'Assign role to a user', 2, true, true,
    { required: ['user_id', 'role'] },
    { fields: ['assigned_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail'],
    { auth: { required_roles: ['super_admin'], break_glass: true } }),

  // ── Asset — granular splits ──
  tool('arccore.asset.ingest.create', 'asset.ingest.create', 'asset', 'arccore',
    'Create a new ingest job for master asset intake', 1, true, false,
    { required: ['title', 'creator_id'] },
    { fields: ['ingest_id', 'master_id'] },
    ['cap:ops.master_assets.create'], ['log', 'audit_trail']),

  tool('arccore.asset.ingest.attach_file', 'asset.ingest.attach_file', 'asset', 'arccore',
    'Attach source file to an active ingest job', 1, true, false,
    { required: ['ingest_id', 'file_path', 'mime_type'] },
    { fields: ['file_id', 'size_bytes'] },
    ['cap:ops.master_assets.create'], ['log', 'hash_output']),

  tool('arccore.asset.ingest.compute_hashes', 'asset.ingest.compute_hashes', 'asset', 'arccore',
    'Compute fingerprint hashes for ingested files', 0, true, true,
    { required: ['ingest_id'] },
    { fields: ['fingerprint_hash', 'perceptual_hash'] },
    ['cap:ops.master_assets.create'], ['hash_output']),

  tool('arccore.asset.metadata.extract', 'asset.metadata.extract', 'asset', 'arccore',
    'Run AI metadata extraction on an asset', 1, true, true,
    { required: ['master_id'] },
    { fields: ['extraction_id', 'fields_extracted'] },
    ['cap:ops.master_assets.update'], ['log']),

  tool('arccore.asset.metadata.validate', 'asset.metadata.validate', 'asset', 'arccore',
    'Validate extracted metadata against schema rules', 0, true, true,
    { required: ['master_id'] },
    { fields: ['valid', 'errors'] },
    ['cap:ops.master_assets.read'], ['log']),

  tool('arccore.asset.record.create', 'asset.record.create', 'asset', 'arccore',
    'Finalize master asset record in catalog', 1, false, false,
    { required: ['master_id', 'title', 'era_id'] },
    { fields: ['master_id', 'state', 'created_at'] },
    ['cap:ops.master_assets.create'], ['log', 'audit_trail', 'hash_output']),

  tool('arccore.asset.record.read', 'asset.record.read', 'asset', 'arccore',
    'Read a master asset record', 0, true, true,
    { required: ['master_id'] },
    { fields: ['master_id', 'title', 'state', 'era_id'] },
    ['cap:ops.master_assets.read'], []),

  tool('arccore.asset.record.update', 'asset.record.update', 'asset', 'arccore',
    'Update master asset record fields', 1, true, true,
    { required: ['master_id', 'fields'] },
    { fields: ['updated_at'] },
    ['cap:ops.master_assets.update'], ['log', 'audit_trail']),

  tool('arccore.asset.certification.issue', 'asset.certification.issue', 'asset', 'arccore',
    'Issue Chroma certification for a master asset', 1, false, false,
    { required: ['master_id', 'certification_type', 'score'] },
    { fields: ['certification_id', 'certified_at'] },
    ['cap:ops.master_assets.update'], ['log', 'hash_output', 'rights_proof']),

  // ── Derivative expansion ──
  tool('arccore.derivative.job.create', 'derivative.job.create', 'derivative', 'arccore',
    'Create a derivative generation job', 1, false, false,
    { required: ['master_id', 'derivative_type', 'params'] },
    { fields: ['job_id'] },
    ['cap:ops.master_assets.create'], ['log']),

  tool('arccore.derivative.job.run', 'derivative.job.run', 'derivative', 'arccore',
    'Execute a derivative generation job', 1, false, false,
    { required: ['job_id'] },
    { fields: ['derivative_id', 'output_hash', 'duration_ms'] },
    ['cap:ops.master_assets.create'], ['log', 'hash_output']),

  tool('arccore.derivative.job.status', 'derivative.job.status', 'derivative', 'arccore',
    'Check derivative job status', 0, true, true,
    { required: ['job_id'] },
    { fields: ['status', 'progress_pct'] },
    ['cap:ops.master_assets.read'], []),

  tool('arccore.derivative.bundle.publish', 'derivative.bundle.publish', 'derivative', 'arccore',
    'Publish a derivative bundle to marketplace', 2, false, false,
    { required: ['bundle_id'] },
    { fields: ['listing_id', 'published_at'] },
    ['cap:ops.master_assets.admin'], ['log', 'audit_trail', 'rights_proof']),

  tool('arccore.derivative.bundle.hash', 'derivative.bundle.hash', 'derivative', 'arccore',
    'Compute integrity hash for derivative bundle', 0, true, true,
    { required: ['bundle_id'] },
    { fields: ['bundle_hash'] },
    ['cap:ops.master_assets.read'], ['hash_output']),

  tool('arccore.derivative.preview.generate', 'derivative.preview.generate', 'derivative', 'arccore',
    'Generate a low-res preview for a derivative', 0, true, true,
    { required: ['derivative_id', 'max_px'] },
    { fields: ['preview_url', 'preview_hash'] },
    ['cap:ops.master_assets.read'], ['downsample']),

  tool('arccore.derivative.watermark.apply', 'derivative.watermark.apply', 'derivative', 'arccore',
    'Apply watermark to derivative output', 0, false, false,
    { required: ['derivative_id', 'watermark_type'] },
    { fields: ['watermarked_hash'] },
    ['cap:ops.master_assets.update'], ['watermark', 'hash_output']),

  tool('arccore.derivative.downsample.apply', 'derivative.downsample.apply', 'derivative', 'arccore',
    'Downsample derivative to target resolution', 0, true, true,
    { required: ['derivative_id', 'max_px'] },
    { fields: ['output_hash', 'actual_px'] },
    ['cap:ops.master_assets.update'], ['downsample']),

  // ── License expansion ──
  tool('arccore.license.request.create', 'license.request.create', 'license', 'arccore',
    'Create a license request', 1, false, false,
    { required: ['master_id', 'requestor_id', 'use_case'] },
    { fields: ['request_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.license.request.review', 'license.request.review', 'license', 'arccore',
    'Review and approve/reject a license request', 1, false, true,
    { required: ['request_id', 'decision', 'reviewer_notes'] },
    { fields: ['reviewed_at', 'status'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.license.contract.generate', 'license.contract.generate', 'license', 'arccore',
    'Generate a license contract document', 1, false, true,
    { required: ['master_id', 'licensee_id', 'terms_template'] },
    { fields: ['contract_id', 'contract_hash'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'audit_trail'],
    { idempotency: { key_fields: ['master_id', 'licensee_id'], window_seconds: 300 },
      side_effects: { writes: ['license_contracts'], emits_events: ['license.contract.generated'] },
      verifications: ['rights_proof'] }),

  tool('arccore.license.contract.sign_capture', 'license.contract.sign_capture', 'license', 'arccore',
    'Capture digital signature on license contract', 2, false, false,
    { required: ['contract_id', 'signer_id', 'signature_data'] },
    { fields: ['signed_at', 'signature_hash'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'audit_trail']),

  tool('arccore.license.grant.issue', 'license.grant.issue', 'license', 'arccore',
    'Issue a license grant after contract signing', 2, false, false,
    { required: ['contract_id', 'grant_params'] },
    { fields: ['grant_id', 'license_id', 'effective_at'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'rights_proof', 'audit_trail']),

  tool('arccore.license.grant.revoke', 'license.grant.revoke', 'license', 'arccore',
    'Revoke an issued license grant', 2, false, true,
    { required: ['grant_id', 'reason'] },
    { fields: ['revoked_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.license.entitlement.check', 'license.entitlement.check', 'license', 'arccore',
    'Check if a subject has entitlement for a specific use', 0, true, true,
    { required: ['subject_id', 'master_id', 'use_case'] },
    { fields: ['entitled', 'grant_ids', 'restrictions'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('arccore.license.delivery.package', 'license.delivery.package', 'license', 'arccore',
    'Package licensed assets for governed delivery', 2, false, false,
    { required: ['grant_id', 'format', 'destination'] },
    { fields: ['package_id', 'package_hash', 'delivery_url'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'watermark', 'rights_proof', 'audit_trail']),

  // ── CMS + Listing ──
  tool('arccore.listing.create', 'listing.create', 'cms', 'arccore',
    'Create a new marketplace listing', 1, false, false,
    { required: ['master_id', 'title', 'listing_type'] },
    { fields: ['listing_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.listing.update', 'listing.update', 'cms', 'arccore',
    'Update marketplace listing details', 1, true, true,
    { required: ['listing_id', 'fields'] },
    { fields: ['updated_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.listing.publish', 'listing.publish', 'cms', 'arccore',
    'Publish a listing to live marketplace', 2, false, false,
    { required: ['listing_id'] },
    { fields: ['published_at', 'url'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail', 'rights_proof']),

  tool('arccore.cms.page.create', 'cms.page.create', 'cms', 'arccore',
    'Create a new CMS content page', 0, true, false,
    { required: ['title', 'content_type'] },
    { fields: ['page_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.cms.page.update', 'cms.page.update', 'cms', 'arccore',
    'Update CMS page content', 0, true, true,
    { required: ['page_id', 'body'] },
    { fields: ['updated_at', 'version'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.cms.asset.attach', 'cms.asset.attach', 'cms', 'arccore',
    'Attach a licensed asset to a CMS page', 1, true, true,
    { required: ['page_id', 'master_id'] },
    { fields: ['attachment_id'] },
    ['cap:ops.admin_api.write'], ['log', 'rights_proof']),

  // ── Mint expansion ──
  tool('arccore.mint.request.create', 'mint.request.create', 'mint', 'arccore',
    'Create a mint request for provenance anchoring', 1, false, false,
    { required: ['master_id', 'chain', 'requestor_id'] },
    { fields: ['request_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.mint.preflight.rights_check', 'mint.preflight.rights_check', 'mint', 'arccore',
    'Run preflight rights check before minting', 0, true, true,
    { required: ['master_id'] },
    { fields: ['cleared', 'issues'] },
    ['cap:ops.admin_api.read'], ['log', 'rights_proof']),

  tool('arccore.mint.queue.enqueue', 'mint.queue.enqueue', 'mint', 'arccore',
    'Enqueue an approved mint request', 1, true, true,
    { required: ['request_id'] },
    { fields: ['queue_position', 'estimated_at'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.mint.queue.status', 'mint.queue.status', 'mint', 'arccore',
    'Check mint queue position and status', 0, true, true,
    { required: ['request_id'] },
    { fields: ['position', 'status', 'estimated_at'] },
    ['cap:ops.admin_api.read'], []),

  tool('arccore.mint.anchor.provenance', 'mint.anchor.provenance', 'mint', 'arccore',
    'Submit on-chain provenance anchor', 2, false, false,
    { required: ['request_id', 'attestation_data'] },
    { fields: ['anchor_id', 'tx_hash', 'block_number'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output', 'audit_trail']),

  tool('arccore.mint.certificate.issue', 'mint.certificate.issue', 'mint', 'arccore',
    'Issue provenance certificate after anchoring', 1, false, true,
    { required: ['anchor_id'] },
    { fields: ['certificate_id', 'certificate_hash', 'pdf_url'] },
    ['cap:ops.master_assets.read'], ['log', 'hash_output']),

  // ── Fulfillment expansion ──
  tool('arccore.order.create', 'order.create', 'fulfillment', 'arccore',
    'Create a new print order', 1, false, false,
    { required: ['master_id', 'sku', 'quantity'] },
    { fields: ['order_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.order.quote', 'order.quote', 'fulfillment', 'arccore',
    'Generate a price quote for an order', 0, true, true,
    { required: ['master_id', 'sku', 'quantity'] },
    { fields: ['quote_id', 'total_usd', 'line_items'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('arccore.order.route', 'order.route', 'fulfillment', 'arccore',
    'Route an order to optimal print partner', 1, false, true,
    { required: ['order_id'] },
    { fields: ['partner_id', 'routing_score'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.print.preset.bundle.build', 'print.preset.bundle.build', 'fulfillment', 'arccore',
    'Build a RIP preset bundle for print job', 1, false, false,
    { required: ['master_id', 'preset_id', 'media_profile'] },
    { fields: ['bundle_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'hash_output']),

  tool('arccore.print.preset.bundle.hash', 'print.preset.bundle.hash', 'fulfillment', 'arccore',
    'Compute integrity hash for RIP preset bundle', 0, true, true,
    { required: ['bundle_id'] },
    { fields: ['bundle_hash'] },
    ['cap:ops.admin_api.read'], ['hash_output']),

  tool('arccore.print.job.create', 'print.job.create', 'fulfillment', 'arccore',
    'Create a print job with RIP bundle', 1, false, false,
    { required: ['order_id', 'bundle_id'] },
    { fields: ['job_id', 'created_at'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.print.job.dispatch', 'print.job.dispatch', 'fulfillment', 'arccore',
    'Dispatch print job to partner', 2, false, false,
    { required: ['job_id'] },
    { fields: ['dispatch_id', 'partner_id', 'tracking'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('arccore.print.job.status', 'print.job.status', 'fulfillment', 'arccore',
    'Check print job status', 0, true, true,
    { required: ['job_id'] },
    { fields: ['status', 'tracking', 'eta'] },
    ['cap:ops.admin_api.read'], []),

  // ── Ops expansion ──
  tool('ops.migrations.plan', 'ops.migrations.plan', 'ops', 'ops',
    'Generate a migration plan', 0, true, true,
    { required: ['target_version'] },
    { fields: ['plan', 'migrations_pending'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('ops.migrations.run', 'ops.migrations.run', 'ops', 'ops',
    'Execute pending database migrations', 2, false, false,
    { required: ['target_version'] },
    { fields: ['applied', 'status'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail'],
    { auth: { required_roles: ['super_admin'], break_glass: true } }),

  tool('ops.health.check', 'ops.health.check', 'ops', 'ops',
    'Run comprehensive health check', 0, true, true,
    { required: [] },
    { fields: ['status', 'components', 'degraded'] },
    [], []),

  tool('ops.config.read', 'ops.config.read', 'ops', 'ops',
    'Read system configuration value', 0, true, true,
    { required: ['key'] },
    { fields: ['key', 'value', 'source'] },
    ['cap:ops.admin_api.read'], []),

  tool('ops.config.update', 'ops.config.update', 'ops', 'ops',
    'Update system configuration value', 1, true, true,
    { required: ['key', 'value'] },
    { fields: ['previous_value', 'updated_at'] },
    ['cap:ops.admin.settings.write'], ['log', 'audit_trail']),

  tool('ops.webhook.manage', 'ops.webhook.manage', 'ops', 'ops',
    'Manage webhook subscriptions', 1, true, true,
    { required: ['action', 'webhook_url'] },
    { fields: ['webhook_id', 'status'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  // ── Analytics ──
  tool('arccore.audit.event.write', 'audit.event.write', 'analytics', 'arccore',
    'Write a custom audit event', 0, false, false,
    { required: ['kind', 'subject_id', 'object_id', 'action'] },
    { fields: ['event_id'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.audit.evidence.attach', 'audit.evidence.attach', 'analytics', 'arccore',
    'Attach evidence to an audit event', 0, false, false,
    { required: ['event_id', 'evidence_hash', 'evidence_type'] },
    { fields: ['attachment_id'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('arccore.audit.report.generate', 'audit.report.generate', 'analytics', 'arccore',
    'Generate an audit report', 0, true, true,
    { required: ['report_type', 'date_range'] },
    { fields: ['report_id', 'report_url'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('arccore.analytics.query.run', 'analytics.query.run', 'analytics', 'arccore',
    'Run an analytics query', 0, true, true,
    { required: ['query_type', 'params'] },
    { fields: ['result', 'row_count'] },
    ['cap:ops.admin_api.read'], ['log']),

  // ── Phase II — Operational Intelligence ──

  tool('cortex.identity.graph.read', 'identity.graph.read', 'identity', 'cortex',
    'Query identity graph relationships and neighbors', 0, true, true,
    { required: ['entity_id'], optional: ['direction', 'relation', 'depth'] },
    { fields: ['edges', 'nodes'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.identity.graph.write', 'identity.graph.write', 'identity', 'cortex',
    'Add or expire identity graph relationships', 1, true, false,
    { required: ['subject_id', 'subject_type', 'relation', 'object_id', 'object_type'] },
    { fields: ['edge_id'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.memory.read', 'system.memory.read', 'system', 'cortex',
    'Recall short-term, long-term, or pattern memories', 0, true, true,
    { required: ['context_key'], optional: ['type', 'category'] },
    { fields: ['memories'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.memory.write', 'system.memory.write', 'system', 'cortex',
    'Store short-term or long-term memories', 1, true, false,
    { required: ['context_key', 'payload'], optional: ['category', 'ttl_seconds'] },
    { fields: ['memory_id'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('cortex.authenticity.compute', 'analytics.authenticity.compute', 'analytics', 'cortex',
    'Compute AIx authenticity score for a master asset', 1, true, true,
    { required: ['master_id'] },
    { fields: ['score_id', 'aix_score', 'components'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.authenticity.read', 'analytics.authenticity.read', 'analytics', 'cortex',
    'Read AIx authenticity scores and history', 0, true, true,
    { required: ['master_id'], optional: ['limit'] },
    { fields: ['score', 'history'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.market.compute', 'analytics.market.compute', 'analytics', 'cortex',
    'Compute market intelligence scores', 1, true, true,
    { required: ['entity_id', 'score_type'] },
    { fields: ['score_id', 'score', 'factors'] },
    ['cap:ops.admin_api.write'], ['log']),

  tool('cortex.market.read', 'analytics.market.read', 'analytics', 'cortex',
    'Read market intelligence scores and trends', 0, true, true,
    { required: ['entity_id', 'score_type'], optional: ['limit', 'days'] },
    { fields: ['score', 'trends'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.perception.compute', 'analytics.perception.compute', 'analytics', 'cortex',
    'Run unified perception pipeline on artwork', 1, false, false,
    { required: ['master_id', 'image_path'] },
    { fields: ['perception_id', 'features', 'similar_assets'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.perception.read', 'analytics.perception.read', 'analytics', 'cortex',
    'Read perception results and find similar artworks', 0, true, true,
    { required: ['master_id'], optional: ['limit'] },
    { fields: ['features', 'similar_assets'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.communication.compose', 'system.communication.compose', 'system', 'cortex',
    'Compose a response using persona system', 0, true, true,
    { required: ['intent'], optional: ['persona', 'format', 'context'] },
    { fields: ['message', 'persona', 'context_used'] },
    ['cap:ops.admin_api.read'], ['log']),

  tool('cortex.intake.run', 'asset.intake.run', 'asset', 'cortex',
    'Run autonomous artwork intake pipeline', 1, false, false,
    { required: ['master_id', 'creator_person_id', 'image_path'], optional: ['creator_name'] },
    { fields: ['intake_id', 'status', 'confidence'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.intake.review', 'asset.intake.review', 'asset', 'cortex',
    'Approve or reject intake requiring human review', 1, false, false,
    { required: ['intake_id', 'action'], optional: ['reason'] },
    { fields: ['intake_id', 'status'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail', 'approval']),

  // ── Agent dispatch (kernel-routed) ──

  tool('cortex.agent.fraud', 'analytics.fraud.assess', 'analytics', 'cortex',
    'Dispatch fraud assessment via governed agent pipeline', 1, true, true,
    { required: ['entities'], optional: ['parameters', 'confidence'] },
    { fields: ['agent', 'success', 'actions', 'summary'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.agent.verification', 'analytics.verification.assess', 'analytics', 'cortex',
    'Dispatch verification assessment via governed agent pipeline', 1, true, true,
    { required: ['entities'], optional: ['parameters', 'confidence'] },
    { fields: ['agent', 'success', 'actions', 'summary'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),

  tool('cortex.agent.licensing', 'analytics.licensing.assess', 'analytics', 'cortex',
    'Dispatch licensing assessment via governed agent pipeline', 1, true, true,
    { required: ['entities'], optional: ['parameters', 'confidence'] },
    { fields: ['agent', 'success', 'actions', 'summary'] },
    ['cap:ops.admin_api.write'], ['log', 'audit_trail']),
];

// ── Registry ──

// Apply enterprise enrichments (auth, idempotency, side_effects, verifications)
applyEnrichments(TOOL_DEFINITIONS);

const REGISTRY = new Map<string, ToolDefinition>();
for (const t of TOOL_DEFINITIONS) REGISTRY.set(t.tool_id, t);

export class ToolRegistry {
  getAll(): ToolDefinition[] {
    return [...TOOL_DEFINITIONS];
  }

  get(toolId: string): ToolDefinition | undefined {
    return REGISTRY.get(toolId);
  }

  getByVerb(verb: GovernanceVerb): ToolDefinition | undefined {
    return TOOL_DEFINITIONS.find((t) => t.verb === verb);
  }

  getByProvider(provider: string): ToolDefinition[] {
    return TOOL_DEFINITIONS.filter((t) => t.provider === provider);
  }

  getByRiskTier(tier: 0 | 1 | 2): ToolDefinition[] {
    return TOOL_DEFINITIONS.filter((t) => t.risk_tier === tier);
  }

  getByDomain(domain: GovernanceDomain): ToolDefinition[] {
    return TOOL_DEFINITIONS.filter((t) => t.domain === domain);
  }

  has(toolId: string): boolean {
    return REGISTRY.has(toolId);
  }

  count(): number {
    return TOOL_DEFINITIONS.length;
  }
}

// ── Factory Helper ──

function tool(
  tool_id: string,
  verb: GovernanceVerb,
  domain: GovernanceDomain,
  provider: string,
  description: string,
  risk_tier: 0 | 1 | 2,
  reversible: boolean,
  idempotent: boolean,
  inputShape: { required?: string[]; optional?: string[] },
  outputShape: { fields: string[] },
  required_capabilities: string[],
  default_obligations: ObligationType[],
  extra?: {
    auth?: { required_roles: string[]; break_glass?: boolean };
    idempotency?: { key_fields: string[]; window_seconds: number };
    side_effects?: { writes: string[]; emits_events: string[] };
    output_contract?: { returns: string[] };
    verifications?: string[];
  },
): ToolDefinition {
  const properties: Record<string, unknown> = {};
  for (const f of inputShape.required ?? []) properties[f] = { type: 'string' };
  for (const f of inputShape.optional ?? []) properties[f] = { type: 'string' };

  const outProps: Record<string, unknown> = {};
  for (const f of outputShape.fields) outProps[f] = {};

  return {
    tool_id,
    verb,
    provider,
    description,
    risk_tier,
    reversible,
    idempotent,
    input_schema: {
      type: 'object',
      required: inputShape.required ?? [],
      properties,
      additionalProperties: false,
    },
    output_schema: {
      type: 'object',
      properties: outProps,
    },
    required_capabilities,
    default_obligations,
    domain,
    ...(extra?.auth && { auth: extra.auth }),
    ...(extra?.idempotency && { idempotency: extra.idempotency }),
    ...(extra?.side_effects && { side_effects: extra.side_effects }),
    ...(extra?.output_contract && { output_contract: extra.output_contract }),
    ...(extra?.verifications && { verifications: extra.verifications }),
  };
}
