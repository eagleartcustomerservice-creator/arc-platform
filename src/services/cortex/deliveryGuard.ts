/**
 * Cortex Delivery Guard — post-obligation enforcement layer.
 *
 * Inspects policy decision obligations and rewrites the workflow plan
 * by injecting mandatory steps (watermark / downsample / expiry / audit)
 * and blocking execution if required evidence or approvals are missing.
 *
 * Process chain:
 *   Policy Obligations → Plan Rewrite → Mandatory Steps → Verification Gates → Delivery
 *
 * Operating principle: Cortex does not "hope" watermarking happens.
 * Cortex forces the path by rewriting the workflow plan to include
 * mandatory steps that satisfy obligations before delivery.
 */

import type { Obligation, PolicyDecision, PolicyTuple, WorkflowSpec, WorkflowStep } from './types.js';

type GuardMode = 'strict';

export interface GuardConfig {
  mode: GuardMode;
  /**
   * Canonical tool IDs used to satisfy obligations.
   * Each role accepts a single tool_id or an array of aliases
   * (to support both arccore.* and arc.*.v1 naming conventions).
   * When injecting steps, the first entry in the array is used.
   */
  tools: {
    watermarkApply: string | string[];
    downsampleApply: string | string[];
    deliveryPackage: string | string[];
  };
}

export interface GuardContextHints {
  /**
   * Where the derivative output id will be found in runtime ctx
   * after derivative job completes.
   * Example: "djob_run.primary_output_id"
   */
  derivativeOutputIdPath?: string;

  /** Where bundle_id is stored for packaging. Example: "djob_run.bundle_id" */
  bundleIdPath?: string;

  /** Watermark profile to apply */
  watermarkProfileId?: string;

  /** max_px override for downsample */
  maxPx?: number;

  /** Delivery profile id for packaging */
  deliveryProfileId?: string;
}

// ── Helpers ──

function isExternal(tuple: PolicyTuple): boolean {
  return tuple.context.destination === 'external_partner';
}

function isPublic(tuple: PolicyTuple): boolean {
  return tuple.context.destination === 'public_web';
}

function obligationsOfType(decision: PolicyDecision, type: Obligation['type']): Obligation[] {
  return decision.obligations.filter((o) => o.type === type);
}

/** Normalize tool config entry to an array of aliases */
function toAliases(v: string | string[]): string[] {
  return Array.isArray(v) ? v : [v];
}

/** Check if a step's tool_id matches any alias for a guard role */
function matchesAny(stepToolId: string, aliases: string[]): boolean {
  return aliases.includes(stepToolId);
}

/** Return the first alias (canonical) for injecting new steps */
function primary(v: string | string[]): string {
  return Array.isArray(v) ? v[0] : v;
}

// ── DeliveryGuard ──

/**
 * DeliveryGuard rewrites a workflow to guarantee obligations are satisfied.
 * It does NOT execute tools — it injects mandatory steps into the plan.
 *
 * Strict mode rules:
 *   - external_partner + derivative output → inject watermark + downsample before delivery
 *   - public_web + approval obligation → ensure approval_ticket_id on publish steps
 *   - Missing derivative chain for external delivery → throw CORTEX_WORKFLOW_MISSING_DELIVERY_CHAIN
 */
export class DeliveryGuard {
  constructor(private readonly cfg: GuardConfig) {}

  /**
   * Rewrite a workflow spec to enforce obligations.
   * Returns a new WorkflowSpec with injected steps; original is not mutated.
   */
  rewriteWorkflow(
    spec: WorkflowSpec,
    tuple: PolicyTuple,
    decision: PolicyDecision,
    hints: GuardContextHints,
  ): WorkflowSpec {
    if (decision.effect === 'deny') return spec;
    if (this.cfg.mode !== 'strict') return spec;

    const watermarkObs = obligationsOfType(decision, 'watermark');
    const downsampleObs = obligationsOfType(decision, 'downsample');
    const expiryObs = obligationsOfType(decision, 'expiry');
    const approvalObs = obligationsOfType(decision, 'approval');

    let result = spec;

    // Public web: require approval gate on publish steps
    if (isPublic(tuple) && approvalObs.length > 0) {
      result = this.ensureApprovalOnPublish(result);
    }

    // External partner: force watermark/downsample before delivery packaging
    if (isExternal(tuple)) {
      result = this.injectExternalDeliveryControls(
        result, watermarkObs, downsampleObs, expiryObs, hints,
      );
    }

    return result;
  }

  // ── Private: public_web approval ──

  private ensureApprovalOnPublish(spec: WorkflowSpec): WorkflowSpec {
    const PUBLISH_TOOLS = new Set([
      'arccore.listing.publish',
      'arccore.cms.publish',
      'arc.listing.publish.v1',
      'arc.cms.publish.v1',
    ]);

    const steps = spec.steps.map((s) => {
      if (!PUBLISH_TOOLS.has(s.tool_id)) return s;

      const payload = { ...s.payload };
      if (!('approval_ticket_id' in payload)) {
        payload['approval_ticket_id'] = '{{tuple.context.approval_ticket_id}}';
      }
      return { ...s, payload };
    });

    return { ...spec, steps };
  }

  // ── Private: external delivery controls ──

  private injectExternalDeliveryControls(
    spec: WorkflowSpec,
    watermarkObs: Obligation[],
    downsampleObs: Obligation[],
    expiryObs: Obligation[],
    hints: GuardContextHints,
  ): WorkflowSpec {
    const deliveryAliases = toAliases(this.cfg.tools.deliveryPackage);
    const hasDeliveryStep = spec.steps.some((s) => matchesAny(s.tool_id, deliveryAliases));

    // Hard gating: if external delivery is in scope but no delivery step exists, fail fast
    if (!hasDeliveryStep && (watermarkObs.length > 0 || downsampleObs.length > 0)) {
      throw new Error(
        'CORTEX_WORKFLOW_MISSING_DELIVERY_CHAIN: external delivery requires a delivery packaging step',
      );
    }

    if (!hasDeliveryStep) return spec;

    const outIdPath = hints.derivativeOutputIdPath ?? 'djob_run.primary_output_id';
    const bundleIdPath = hints.bundleIdPath ?? 'djob_run.bundle_id';
    const watermarkProfileId = hints.watermarkProfileId ?? 'wm_standard_visible';
    const maxPx = hints.maxPx
      ?? (downsampleObs[0]?.params?.['max_px'] as number | undefined)
      ?? 4096;
    const ttl = (expiryObs[0]?.params?.['ttl_seconds'] as number | undefined) ?? 86400;
    const deliveryProfileId = hints.deliveryProfileId ?? 'deliv_external_standard';

    // Detect which naming convention the workflow uses by inspecting the delivery step's tool_id
    const deliveryStep = spec.steps.find((s) => matchesAny(s.tool_id, deliveryAliases))!;
    const usesV1Naming = deliveryStep.tool_id.startsWith('arc.') && deliveryStep.tool_id.endsWith('.v1');

    // Injected steps use the same naming convention as the workflow
    const watermarkToolId = usesV1Naming
      ? toAliases(this.cfg.tools.watermarkApply).find((a) => a.endsWith('.v1')) ?? primary(this.cfg.tools.watermarkApply)
      : primary(this.cfg.tools.watermarkApply);
    const downsampleToolId = usesV1Naming
      ? toAliases(this.cfg.tools.downsampleApply).find((a) => a.endsWith('.v1')) ?? primary(this.cfg.tools.downsampleApply)
      : primary(this.cfg.tools.downsampleApply);

    const newSteps: WorkflowStep[] = [];

    for (const step of spec.steps) {
      // Before packaging, inject watermark + downsample controls
      if (matchesAny(step.tool_id, deliveryAliases)) {
        // 1. Inject watermark step
        if (watermarkObs.length > 0) {
          newSteps.push({
            id: 'guard_watermark_apply',
            tool_id: watermarkToolId,
            payload: {
              output_id: `{{${outIdPath}}}`,
              watermark_profile_id: watermarkProfileId,
            },
            save_as: 'guard_watermark',
          });
        }

        // 2. Inject downsample step (chains from watermark output if present)
        if (downsampleObs.length > 0) {
          const inputOutputId = watermarkObs.length > 0
            ? '{{guard_watermark.output_id}}'
            : `{{${outIdPath}}}`;
          newSteps.push({
            id: 'guard_downsample_apply',
            tool_id: downsampleToolId,
            payload: {
              output_id: inputOutputId,
              max_px: maxPx,
            },
            save_as: 'guard_downsample',
          });
        }

        // 3. Rewrite delivery payload to package the controlled output + TTL
        const payload = { ...step.payload };

        if (!('bundle_id' in payload)) {
          payload['bundle_id'] = `{{${bundleIdPath}}}`;
        }

        payload['delivery_profile_id'] = deliveryProfileId;
        payload['ttl_seconds'] = ttl;

        // Force which output is packaged: prefer downsampled > watermarked > raw
        const packagedOutputId =
          downsampleObs.length > 0 ? '{{guard_downsample.output_id}}' :
          watermarkObs.length > 0 ? '{{guard_watermark.output_id}}' :
          `{{${outIdPath}}}`;

        payload['primary_output_id'] = packagedOutputId;

        newSteps.push({ ...step, payload });
        continue;
      }

      newSteps.push(step);
    }

    return { ...spec, steps: newSteps };
  }
}
