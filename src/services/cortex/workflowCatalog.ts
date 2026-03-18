/**
 * Cortex Workflow Catalog — pre-built WorkflowSpec registry.
 *
 * Maps system-recognized intents to deterministic WorkflowSpec objects.
 * This is the operational playbook: every named workflow the system knows
 * how to execute is defined here with full step sequences and template payloads.
 *
 * These specs integrate directly with WorkflowRunner for execution.
 * Template syntax: {{stepId.field}} references prior step outputs.
 *
 * Process chain:
 *   Intent Name → Catalog Lookup → WorkflowSpec → WorkflowRunner.run()
 */

import type { WorkflowSpec } from './types.js';
import type { ArcIntent } from './intentEngine.js';

// ── Catalog ──

export const WORKFLOW_CATALOG: Record<string, WorkflowSpec> = {

  // ── Artwork Certification Pipeline ──
  // Full ingest → hash → metadata → record → certificate
  ARC_ASSET_CERTIFY: {
    workflow_id: 'arc_asset_certification',
    version: '1.0',
    description: 'Register artwork and issue Chroma certification',
    steps: [
      {
        id: 'ingest',
        tool_id: 'arccore.asset.ingest.create',
        payload: {
          external_reference_id: '{{tuple.object.object_id}}',
        },
      },
      {
        id: 'file',
        tool_id: 'arccore.asset.ingest.attach_file',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          object_key: '{{tuple.context.object_key}}',
          file_name: '{{tuple.context.file_name}}',
          mime_type: '{{tuple.context.mime_type}}',
        },
      },
      {
        id: 'hash',
        tool_id: 'arccore.asset.ingest.compute_hashes',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          file_id: '{{file.file_id}}',
        },
      },
      {
        id: 'meta_norm',
        tool_id: 'arccore.asset.metadata.validate.v1',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          arc_meta: '{{tuple.context.arc_meta}}',
          arc_meta_hash: '{{tuple.context.arc_meta_hash}}',
        },
      },
      {
        id: 'asset',
        tool_id: 'arccore.asset.record.create',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          sha256: '{{hash.sha256}}',
          arc_meta_norm_id: '{{meta_norm.arc_meta_norm_id}}',
        },
      },
      {
        id: 'cert',
        tool_id: 'arccore.asset.certification.issue',
        payload: {
          asset_id: '{{asset.asset_id}}',
          version_id: '{{asset.version_id}}',
          capture_session_id: '{{tuple.context.capture_session_id}}',
        },
      },
    ],
  },

  // ── Simple Asset Ingest (no certification) ──
  ARC_ASSET_INGEST: {
    workflow_id: 'arc_asset_ingest',
    version: '1.0',
    description: 'Ingest asset with hashing and metadata validation',
    steps: [
      {
        id: 'ingest',
        tool_id: 'arccore.asset.ingest.create',
        payload: {
          external_reference_id: '{{tuple.object.object_id}}',
        },
      },
      {
        id: 'file',
        tool_id: 'arccore.asset.ingest.attach_file',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          object_key: '{{tuple.context.object_key}}',
          file_name: '{{tuple.context.file_name}}',
          mime_type: '{{tuple.context.mime_type}}',
        },
      },
      {
        id: 'hash',
        tool_id: 'arccore.asset.ingest.compute_hashes',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          file_id: '{{file.file_id}}',
        },
      },
      {
        id: 'meta_norm',
        tool_id: 'arccore.asset.metadata.validate.v1',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          arc_meta: '{{tuple.context.arc_meta}}',
          arc_meta_hash: '{{tuple.context.arc_meta_hash}}',
        },
      },
      {
        id: 'asset',
        tool_id: 'arccore.asset.record.create',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          sha256: '{{hash.sha256}}',
          arc_meta_norm_id: '{{meta_norm.arc_meta_norm_id}}',
        },
      },
    ],
  },

  // ── Derivative Generation Pipeline ──
  ARC_DERIVATIVE_GENERATE: {
    workflow_id: 'arc_derivative_pipeline',
    version: '1.0',
    description: 'Generate derivative outputs from a certified asset',
    steps: [
      {
        id: 'djob',
        tool_id: 'arccore.derivative.job.create',
        payload: {
          asset_id: '{{tuple.object.object_id}}',
          version_id: '{{tuple.context.version_id}}',
          preset_pack_id: '{{tuple.context.preset_pack_id}}',
        },
      },
      {
        id: 'djob_run',
        tool_id: 'arccore.derivative.job.run',
        payload: {
          job_id: '{{djob.job_id}}',
        },
      },
      {
        id: 'bundle',
        tool_id: 'arccore.derivative.bundle.hash',
        payload: {
          bundle_id: '{{djob_run.bundle_id}}',
          manifest_hash: '{{djob_run.manifest_hash}}',
        },
      },
    ],
  },

  // ── License Delivery Pipeline ──
  ARC_LICENSE_DELIVERY: {
    workflow_id: 'arc_license_delivery',
    version: '1.0',
    description: 'Create license request, generate contract, issue grant, package delivery',
    steps: [
      {
        id: 'license_request',
        tool_id: 'arccore.license.request.create',
        payload: {
          requestor_id: '{{tuple.subject.principal_id}}',
          asset_id: '{{tuple.object.object_id}}',
          scope_hash: '{{tuple.context.scope_hash}}',
        },
      },
      {
        id: 'contract',
        tool_id: 'arccore.license.contract.generate',
        payload: {
          license_request_id: '{{license_request.license_request_id}}',
          template_id: '{{tuple.context.template_id}}',
          terms_hash: '{{tuple.context.terms_hash}}',
        },
      },
      {
        id: 'grant',
        tool_id: 'arccore.license.grant.issue',
        payload: {
          contract_id: '{{contract.contract_id}}',
          grant_hash: '{{tuple.context.grant_hash}}',
        },
      },
      {
        id: 'delivery',
        tool_id: 'arccore.license.delivery.package',
        payload: {
          license_grant_id: '{{grant.license_grant_id}}',
          bundle_id: '{{tuple.context.bundle_id}}',
          delivery_profile_id: '{{tuple.context.delivery_profile_id}}',
        },
      },
    ],
  },

  // ── Mint Provenance Pipeline ──
  ARC_MINT_PROVENANCE: {
    workflow_id: 'arc_mint_provenance',
    version: '1.0',
    description: 'Mint request → preflight → enqueue → anchor → certificate',
    steps: [
      {
        id: 'mint_request',
        tool_id: 'arccore.mint.request.create',
        payload: {
          asset_id: '{{tuple.object.object_id}}',
          version_id: '{{tuple.context.version_id}}',
          mint_profile_id: '{{tuple.context.mint_profile_id}}',
        },
      },
      {
        id: 'preflight',
        tool_id: 'arccore.mint.preflight.rights_check',
        payload: {
          mint_request_id: '{{mint_request.mint_request_id}}',
        },
      },
      {
        id: 'mint_queue',
        tool_id: 'arccore.mint.queue.enqueue',
        payload: {
          mint_request_id: '{{mint_request.mint_request_id}}',
        },
      },
      {
        id: 'anchor',
        tool_id: 'arccore.mint.anchor.provenance',
        payload: {
          asset_id: '{{tuple.object.object_id}}',
          version_id: '{{tuple.context.version_id}}',
          bundle_sha256: '{{tuple.context.bundle_sha256}}',
        },
      },
      {
        id: 'mint_cert',
        tool_id: 'arccore.mint.certificate.issue',
        payload: {
          token_id: '{{mint_queue.queue_id}}',
          anchor_id: '{{anchor.anchor_id}}',
        },
      },
    ],
  },

  // ── Print Deploy Pipeline ──
  ARC_PRINT_DEPLOY: {
    workflow_id: 'arc_print_deploy',
    version: '1.0',
    description: 'Build preset bundle → hash → create job → dispatch',
    steps: [
      {
        id: 'preset_bundle',
        tool_id: 'arccore.print.preset.bundle.build',
        payload: {
          preset_profile_id: '{{tuple.context.preset_profile_id}}',
          bundle_hash: '{{tuple.context.bundle_hash}}',
        },
      },
      {
        id: 'preset_hash',
        tool_id: 'arccore.print.preset.bundle.hash',
        payload: {
          print_preset_bundle_id: '{{preset_bundle.print_preset_bundle_id}}',
          manifest_hash: '{{tuple.context.manifest_hash}}',
        },
      },
      {
        id: 'print_job',
        tool_id: 'arccore.print.job.create',
        payload: {
          order_line_id: '{{tuple.context.order_line_id}}',
          print_profile_id: '{{tuple.context.print_profile_id}}',
        },
      },
      {
        id: 'print_dispatch',
        tool_id: 'arccore.print.job.dispatch',
        payload: {
          print_job_id: '{{print_job.print_job_id}}',
        },
      },
    ],
  },

  // ── CMS Publish Pipeline ──
  ARC_CMS_PUBLISH: {
    workflow_id: 'arc_cms_publish',
    version: '1.0',
    description: 'Create CMS page → attach asset → publish',
    steps: [
      {
        id: 'page',
        tool_id: 'arccore.cms.page.create',
        payload: {
          site_id: '{{tuple.context.site_id}}',
          page_slug: '{{tuple.context.page_slug}}',
        },
      },
      {
        id: 'attach',
        tool_id: 'arccore.cms.asset.attach',
        payload: {
          page_id: '{{page.page_id}}',
          output_id: '{{tuple.context.output_id}}',
        },
      },
      {
        id: 'published',
        tool_id: 'arccore.cms.publish',
        payload: {
          page_id: '{{page.page_id}}',
          publish_hash: '{{tuple.context.publish_hash}}',
        },
      },
    ],
  },

  // ── Full Intake + Publish (compound) ──
  ARC_FULL_INTAKE_PUBLISH: {
    workflow_id: 'arc_full_intake_publish',
    version: '1.0',
    description: 'Full pipeline: ingest → certify → derivatives → listing',
    steps: [
      {
        id: 'ingest',
        tool_id: 'arccore.asset.ingest.create',
        payload: { external_reference_id: '{{tuple.object.object_id}}' },
      },
      {
        id: 'file',
        tool_id: 'arccore.asset.ingest.attach_file',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          object_key: '{{tuple.context.object_key}}',
          file_name: '{{tuple.context.file_name}}',
          mime_type: '{{tuple.context.mime_type}}',
        },
      },
      {
        id: 'hash',
        tool_id: 'arccore.asset.ingest.compute_hashes',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          file_id: '{{file.file_id}}',
        },
      },
      {
        id: 'meta_norm',
        tool_id: 'arccore.asset.metadata.validate.v1',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          arc_meta: '{{tuple.context.arc_meta}}',
          arc_meta_hash: '{{tuple.context.arc_meta_hash}}',
        },
      },
      {
        id: 'asset',
        tool_id: 'arccore.asset.record.create',
        payload: {
          ingest_id: '{{ingest.ingest_id}}',
          sha256: '{{hash.sha256}}',
          arc_meta_norm_id: '{{meta_norm.arc_meta_norm_id}}',
        },
      },
      {
        id: 'cert',
        tool_id: 'arccore.asset.certification.issue',
        payload: {
          asset_id: '{{asset.asset_id}}',
          version_id: '{{asset.version_id}}',
          capture_session_id: '{{tuple.context.capture_session_id}}',
        },
      },
      {
        id: 'djob',
        tool_id: 'arccore.derivative.job.create',
        payload: {
          asset_id: '{{asset.asset_id}}',
          version_id: '{{asset.version_id}}',
          preset_pack_id: '{{tuple.context.preset_pack_id}}',
        },
      },
      {
        id: 'djob_run',
        tool_id: 'arccore.derivative.job.run',
        payload: { job_id: '{{djob.job_id}}' },
      },
      {
        id: 'bundle',
        tool_id: 'arccore.derivative.bundle.hash',
        payload: {
          bundle_id: '{{djob_run.bundle_id}}',
          manifest_hash: '{{djob_run.manifest_hash}}',
        },
      },
      {
        id: 'listing',
        tool_id: 'arccore.listing.create',
        payload: {
          asset_id: '{{asset.asset_id}}',
          edition_profile_id: '{{tuple.context.edition_profile_id}}',
          listing_hash: '{{tuple.context.listing_hash}}',
        },
      },
      {
        id: 'published',
        tool_id: 'arccore.listing.publish',
        payload: {
          listing_id: '{{listing.listing_id}}',
          publish_hash: '{{tuple.context.publish_hash}}',
          approval_ticket_id: '{{tuple.context.approval_ticket_id}}',
        },
      },
    ],
  },

  // ── Health Check ──
  ARC_HEALTH_CHECK: {
    workflow_id: 'arc_health_check',
    version: '1.0',
    description: 'Run system health probes',
    steps: [
      {
        id: 'health',
        tool_id: 'arccore.ops.health.check',
        payload: {
          probe_set: '{{tuple.context.probe_set}}',
        },
      },
    ],
  },
};

// ── Catalog API ──

/**
 * Look up a pre-built WorkflowSpec by intent name.
 */
export function getWorkflowForIntent(intent: ArcIntent): WorkflowSpec | null {
  return WORKFLOW_CATALOG[intent] ?? null;
}

/**
 * List all available catalog entries.
 */
export function listCatalogEntries(): Array<{
  intent: string;
  workflow_id: string;
  description: string;
  step_count: number;
}> {
  return Object.entries(WORKFLOW_CATALOG).map(([intent, spec]) => ({
    intent,
    workflow_id: spec.workflow_id,
    description: spec.description,
    step_count: spec.steps.length,
  }));
}

/**
 * Check if an intent has a catalog entry.
 */
export function hasCatalogEntry(intent: ArcIntent): boolean {
  return intent in WORKFLOW_CATALOG;
}
