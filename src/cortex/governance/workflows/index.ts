import type { WorkflowDefinition } from '../types.js';

/**
 * Cortex Governance v2 — 5 deterministic workflow playbooks.
 * Each workflow defines a sequence of tool calls with policy gates.
 */

// ── WF1: Chroma Intake → Certified Master → Derivatives → Publish ──

export const chromaIntakeWorkflow: WorkflowDefinition = {
  id: 'wf.chroma.intake.v1',
  name: 'Chroma Intake Pipeline',
  version: 1,
  description: 'End-to-end chroma intake: ingest → certify → derive → publish with governed gates',
  gates: [
    { gate_id: 'gate.intake.policy', kind: 'policy_check', description: 'Pre-flight policy check on asset ingest', config: { verb: 'asset.ingest.create' } },
    { gate_id: 'gate.publish.approval', kind: 'approval', description: 'Human approval required before listing publish', config: {} },
  ],
  steps: [
    { step_id: 'ingest.create', tool_id: 'arccore.asset.ingest.create', verb: 'asset.ingest.create', description: 'Create ingest job', input_map: { title: 'title', creator_id: 'creator_id' }, gates_before: ['gate.intake.policy'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'ingest.attach', tool_id: 'arccore.asset.ingest.attach_file', verb: 'asset.ingest.attach_file', description: 'Attach source file', input_map: { ingest_id: 'ingest_id', file_path: 'file_path', mime_type: 'mime_type' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'ingest.hash', tool_id: 'arccore.asset.ingest.compute_hashes', verb: 'asset.ingest.compute_hashes', description: 'Compute fingerprint hashes', input_map: { ingest_id: 'ingest_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'metadata.extract', tool_id: 'arccore.asset.metadata.extract', verb: 'asset.metadata.extract', description: 'AI metadata extraction', input_map: { master_id: 'master_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'metadata.validate', tool_id: 'arccore.asset.metadata.validate', verb: 'asset.metadata.validate', description: 'Validate extracted metadata', input_map: { master_id: 'master_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'record.create', tool_id: 'arccore.asset.record.create', verb: 'asset.record.create', description: 'Finalize master record', input_map: { master_id: 'master_id', title: 'title', era_id: 'era_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'certification.issue', tool_id: 'arccore.asset.certification.issue', verb: 'asset.certification.issue', description: 'Issue Chroma certification', input_map: { master_id: 'master_id', certification_type: 'certification_type', score: 'score' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'derivative.create', tool_id: 'arccore.derivative.job.create', verb: 'derivative.job.create', description: 'Create derivative job', input_map: { master_id: 'master_id', derivative_type: 'derivative_type', params: 'derivative_params' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'derivative.run', tool_id: 'arccore.derivative.job.run', verb: 'derivative.job.run', description: 'Execute derivative generation', input_map: { job_id: 'job_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'bundle.hash', tool_id: 'arccore.derivative.bundle.hash', verb: 'derivative.bundle.hash', description: 'Hash derivative bundle', input_map: { bundle_id: 'bundle_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'listing.create', tool_id: 'arccore.listing.create', verb: 'listing.create', description: 'Create marketplace listing', input_map: { master_id: 'master_id', title: 'title', listing_type: 'listing_type' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'listing.publish', tool_id: 'arccore.listing.publish', verb: 'listing.publish', description: 'Publish listing (requires approval)', input_map: { listing_id: 'listing_id' }, gates_before: ['gate.publish.approval'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'evidence.attach', tool_id: 'arccore.audit.evidence.attach', verb: 'audit.evidence.attach', description: 'Attach provenance evidence', input_map: { event_id: 'audit_event_id', evidence_hash: 'evidence_hash', evidence_type: 'evidence_type' }, gates_before: [], on_success: 'complete', on_failure: 'skip' },
  ],
};

// ── WF2: License Request → Contract → Governed Delivery ──

export const licenseGrantWorkflow: WorkflowDefinition = {
  id: 'wf.license.grant.v1',
  name: 'License Grant Pipeline',
  version: 1,
  description: 'License lifecycle: request → review → contract → sign → grant → entitlement → delivery',
  gates: [
    { gate_id: 'gate.license.policy', kind: 'policy_check', description: 'Policy check on license request', config: { verb: 'license.request.create' } },
  ],
  steps: [
    { step_id: 'request.create', tool_id: 'arccore.license.request.create', verb: 'license.request.create', description: 'Create license request', input_map: { master_id: 'master_id', requestor_id: 'requestor_id', use_case: 'use_case' }, gates_before: ['gate.license.policy'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'request.review', tool_id: 'arccore.license.request.review', verb: 'license.request.review', description: 'Review license request', input_map: { request_id: 'request_id', decision: 'review_decision', reviewer_notes: 'reviewer_notes' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'contract.generate', tool_id: 'arccore.license.contract.generate', verb: 'license.contract.generate', description: 'Generate license contract', input_map: { master_id: 'master_id', licensee_id: 'licensee_id', terms_template: 'terms_template' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'contract.sign', tool_id: 'arccore.license.contract.sign_capture', verb: 'license.contract.sign_capture', description: 'Capture signature', input_map: { contract_id: 'contract_id', signer_id: 'signer_id', signature_data: 'signature_data' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'grant.issue', tool_id: 'arccore.license.grant.issue', verb: 'license.grant.issue', description: 'Issue license grant', input_map: { contract_id: 'contract_id', grant_params: 'grant_params' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'entitlement.check', tool_id: 'arccore.license.entitlement.check', verb: 'license.entitlement.check', description: 'Verify entitlement', input_map: { subject_id: 'licensee_id', master_id: 'master_id', use_case: 'use_case' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'delivery.package', tool_id: 'arccore.license.delivery.package', verb: 'license.delivery.package', description: 'Package for delivery', input_map: { grant_id: 'grant_id', format: 'delivery_format', destination: 'destination' }, gates_before: [], on_success: 'complete', on_failure: 'abort' },
  ],
};

// ── WF3: Mint → Preflight → Queue → Anchor → Certificate ──

export const mintProvenanceWorkflow: WorkflowDefinition = {
  id: 'wf.mint.provenance.v1',
  name: 'Mint Provenance Pipeline',
  version: 1,
  description: 'Mint lifecycle: preflight → request → queue → anchor → certificate',
  gates: [
    { gate_id: 'gate.mint.policy', kind: 'policy_check', description: 'Policy check on mint request', config: { verb: 'mint.request.create' } },
  ],
  steps: [
    { step_id: 'preflight', tool_id: 'arccore.mint.preflight.rights_check', verb: 'mint.preflight.rights_check', description: 'Preflight rights check', input_map: { master_id: 'master_id' }, gates_before: ['gate.mint.policy'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'request.create', tool_id: 'arccore.mint.request.create', verb: 'mint.request.create', description: 'Create mint request', input_map: { master_id: 'master_id', chain: 'chain', requestor_id: 'requestor_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'queue.enqueue', tool_id: 'arccore.mint.queue.enqueue', verb: 'mint.queue.enqueue', description: 'Enqueue for minting', input_map: { request_id: 'request_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'queue.status', tool_id: 'arccore.mint.queue.status', verb: 'mint.queue.status', description: 'Check queue status', input_map: { request_id: 'request_id' }, gates_before: [], on_success: 'next', on_failure: 'skip' },
    { step_id: 'anchor', tool_id: 'arccore.mint.anchor.provenance', verb: 'mint.anchor.provenance', description: 'Submit on-chain anchor', input_map: { request_id: 'request_id', attestation_data: 'attestation_data' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'certificate', tool_id: 'arccore.mint.certificate.issue', verb: 'mint.certificate.issue', description: 'Issue certificate', input_map: { anchor_id: 'anchor_id' }, gates_before: [], on_success: 'complete', on_failure: 'abort' },
  ],
};

// ── WF4: RIP Preset Bundle → Hash → Deploy ──

export const printPresetDeployWorkflow: WorkflowDefinition = {
  id: 'wf.print.preset.deploy.v1',
  name: 'Print Preset Deploy Pipeline',
  version: 1,
  description: 'RIP preset: build bundle → hash → create job → dispatch',
  gates: [
    { gate_id: 'gate.print.policy', kind: 'policy_check', description: 'Policy check on preset build', config: { verb: 'print.preset.bundle.build' } },
  ],
  steps: [
    { step_id: 'bundle.build', tool_id: 'arccore.print.preset.bundle.build', verb: 'print.preset.bundle.build', description: 'Build RIP preset bundle', input_map: { master_id: 'master_id', preset_id: 'preset_id', media_profile: 'media_profile' }, gates_before: ['gate.print.policy'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'bundle.hash', tool_id: 'arccore.print.preset.bundle.hash', verb: 'print.preset.bundle.hash', description: 'Hash bundle', input_map: { bundle_id: 'bundle_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'job.create', tool_id: 'arccore.print.job.create', verb: 'print.job.create', description: 'Create print job', input_map: { order_id: 'order_id', bundle_id: 'bundle_id' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'job.dispatch', tool_id: 'arccore.print.job.dispatch', verb: 'print.job.dispatch', description: 'Dispatch to partner', input_map: { job_id: 'job_id' }, gates_before: [], on_success: 'complete', on_failure: 'abort' },
  ],
};

// ── WF5: CMS Publish with Licensed Assets ──

export const cmsPublishWorkflow: WorkflowDefinition = {
  id: 'wf.cms.publish.v1',
  name: 'CMS Publish Pipeline',
  version: 1,
  description: 'CMS publish: create page → update → attach licensed asset → publish',
  gates: [
    { gate_id: 'gate.cms.policy', kind: 'policy_check', description: 'Policy check on CMS page create', config: { verb: 'cms.page.create' } },
    { gate_id: 'gate.cms.evidence', kind: 'evidence_required', description: 'Evidence required for asset attachment', config: { evidence_type: 'rights_proof' } },
    { gate_id: 'gate.cms.approval', kind: 'approval', description: 'Human approval for publish', config: {} },
  ],
  steps: [
    { step_id: 'page.create', tool_id: 'arccore.cms.page.create', verb: 'cms.page.create', description: 'Create CMS page', input_map: { title: 'title', content_type: 'content_type' }, gates_before: ['gate.cms.policy'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'page.update', tool_id: 'arccore.cms.page.update', verb: 'cms.page.update', description: 'Update page content', input_map: { page_id: 'page_id', body: 'body' }, gates_before: [], on_success: 'next', on_failure: 'abort' },
    { step_id: 'asset.attach', tool_id: 'arccore.cms.asset.attach', verb: 'cms.asset.attach', description: 'Attach licensed asset', input_map: { page_id: 'page_id', master_id: 'master_id' }, gates_before: ['gate.cms.evidence'], on_success: 'next', on_failure: 'abort' },
    { step_id: 'publish', tool_id: 'arccore.cms.publish', verb: 'cms.publish', description: 'Publish page', input_map: { content_id: 'page_id', channel: 'channel' }, gates_before: ['gate.cms.approval'], on_success: 'complete', on_failure: 'abort' },
  ],
};

export function getAllWorkflowDefinitions(): WorkflowDefinition[] {
  return [
    chromaIntakeWorkflow,
    licenseGrantWorkflow,
    mintProvenanceWorkflow,
    printPresetDeployWorkflow,
    cmsPublishWorkflow,
  ];
}
