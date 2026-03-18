/**
 * Cortex Policy Engine v1 — deny-by-default evaluator.
 *
 * Pure TypeScript implementation of the Rego-style policy rules.
 * No external tooling required — can swap to OPA later.
 *
 * Evaluation order:
 *   1. Verb allowlist (deny-by-default)
 *   2. Global hard stops (training, user-upload-public, master-external)
 *   3. Role gates (artist, fulfillment, collector)
 *   4. Obligation assembly (watermark, downsample, approval, evidence, etc.)
 */

import type { Obligation, PolicyDecision, PolicyTuple } from './types.js';

export interface PolicyEngine {
  evaluate(tuple: PolicyTuple): PolicyDecision;
}

// ── Helpers ──

function hasRole(tuple: PolicyTuple, role: string): boolean {
  return tuple.subject.roles.includes(role);
}
function isExternal(tuple: PolicyTuple): boolean {
  return tuple.context.destination === 'external_partner';
}
function isPublic(tuple: PolicyTuple): boolean {
  return tuple.context.destination === 'public_web';
}
function isInternal(tuple: PolicyTuple): boolean {
  return tuple.context.destination === 'internal';
}
function isMaster(tuple: PolicyTuple): boolean {
  return tuple.object.classification === 'master';
}
function isDerivative(tuple: PolicyTuple): boolean {
  return tuple.object.classification === 'derivative';
}
function isUserUpload(tuple: PolicyTuple): boolean {
  return tuple.object.provenance === 'user_uploaded';
}

// ── Verb Allowlist ──

const ALLOWED_VERBS = new Set<string>([
  'identity.session.create',
  'identity.session.validate',
  'identity.user.read',
  'identity.user.update',

  'asset.ingest.create',
  'asset.ingest.attach_file',
  'asset.ingest.compute_hashes',
  'asset.metadata.extract',
  'asset.metadata.validate',
  'asset.record.create',
  'asset.record.read',
  'asset.certification.issue',

  'derivative.job.create',
  'derivative.job.run',
  'derivative.job.status',
  'derivative.bundle.hash',
  'derivative.watermark.apply',
  'derivative.downsample.apply',

  'license.request.create',
  'license.contract.generate',
  'license.grant.issue',
  'license.entitlement.check',
  'license.delivery.package',

  'listing.create',
  'listing.publish',

  'mint.request.create',
  'mint.preflight.rights_check',
  'mint.queue.enqueue',
  'mint.anchor.provenance',
  'mint.certificate.issue',

  'order.create',
  'print.preset.bundle.build',
  'print.preset.bundle.hash',
  'print.job.create',
  'print.job.dispatch',

  'cms.page.create',
  'cms.asset.attach',
  'cms.publish',

  'ops.health.check',
  'ops.migrations.plan',
  'ops.migrations.run',
]);

// ── Role → allowed verbs ──

const ARTIST_VERBS = new Set([
  'asset.record.read',
  'derivative.job.status',
  'listing.create',
  'mint.request.create',
]);

const FULFILLMENT_VERBS = new Set([
  'order.create',
  'print.job.create',
  'print.job.dispatch',
  'print.preset.bundle.build',
  'print.preset.bundle.hash',
]);

const COLLECTOR_VERBS = new Set([
  'license.request.create',
  'order.create',
]);

// ── Engine ──

export class CortexPolicyEngineV1 implements PolicyEngine {
  evaluate(tuple: PolicyTuple): PolicyDecision {
    const reason_codes: string[] = [];
    const obligations: Obligation[] = [];

    // 1. Deny-by-default verb allowlist
    if (!ALLOWED_VERBS.has(tuple.action.verb)) {
      return deny(['VERB_NOT_ALLOWED']);
    }

    // 2. Global hard stops
    if (tuple.context.purpose === 'training' && !tuple.context.license_id) {
      reason_codes.push('TRAINING_REQUIRES_LICENSE');
    }
    if (isUserUpload(tuple) && isPublic(tuple)) {
      reason_codes.push('USER_UPLOAD_PUBLIC_BLOCKED');
    }
    if (isMaster(tuple) && !isInternal(tuple)) {
      reason_codes.push('MASTER_EXTERNAL_BLOCKED');
    }
    if (reason_codes.length > 0) {
      return deny(reason_codes);
    }

    // 3. Role gates
    const isAdmin = hasRole(tuple, 'admin');
    const isOperator = hasRole(tuple, 'operator');
    const verb = tuple.action.verb;

    if (hasRole(tuple, 'artist') && !isAdmin && !isOperator) {
      if (!ARTIST_VERBS.has(verb)) return deny(['ROLE_FORBIDDEN']);
    }
    if (hasRole(tuple, 'fulfillment') && !isAdmin && !isOperator) {
      if (!FULFILLMENT_VERBS.has(verb)) return deny(['ROLE_FORBIDDEN']);
    }
    if (hasRole(tuple, 'collector') && !isAdmin && !isOperator) {
      if (!COLLECTOR_VERBS.has(verb)) return deny(['ROLE_FORBIDDEN']);
    }

    // 4. Obligation assembly
    if (isExternal(tuple) && isDerivative(tuple)) {
      obligations.push({ type: 'watermark', params: { mode: 'visible', strength: 'standard' } });
      obligations.push({ type: 'downsample', params: { max_px: 4096 } });
      obligations.push({ type: 'expiry', params: { ttl_seconds: 86400 } });
      obligations.push({ type: 'audit', params: { level: 'full' } });
    }

    if (isPublic(tuple)) {
      obligations.push({ type: 'approval', params: { required: true, ticket_type: 'publish' } });
    }

    if (verb.startsWith('mint.')) {
      obligations.push({
        type: 'evidence',
        params: { required: ['certification', 'provenance_anchor', 'hash.sha256'] },
      });
    }

    if (verb === 'ops.migrations.run') {
      obligations.push({ type: 'approval', params: { required: true, ticket_type: 'break_glass_ops' } });
      obligations.push({ type: 'backup_attestation', params: { required: true } });
    }

    return {
      policy_version: 'v1',
      effect: obligations.length > 0 ? 'allow_with_obligations' : 'allow',
      reason_codes: ['OK'],
      obligations,
    };
  }
}

function deny(reason_codes: string[]): PolicyDecision {
  return { policy_version: 'v1', effect: 'deny', reason_codes, obligations: [] };
}
