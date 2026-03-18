/**
 * Cortex Workflow Sanity Checker — fail-fast validation for workflow steps.
 *
 * Process chain: Plan → Validate Inputs/Paths → Execute Step → Validate Outputs → Continue
 *
 * Two validation phases per step:
 *   1. Preflight: all {{path}} placeholders in payload must resolve in ctx
 *   2. Post-step: declared required output paths must exist after execution
 */

import { getByPath } from './template.js';
import type { WorkflowStep } from './types.js';

// ── Path extraction ──

/**
 * Extract all {{path}} expressions found anywhere inside an object tree.
 * Returns unique paths.
 */
export function extractTemplatePaths(obj: unknown): string[] {
  const paths: string[] = [];

  const visit = (x: unknown): void => {
    if (x === null || x === undefined) return;

    if (typeof x === 'string') {
      const re = /\{\{([^}]+)\}\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(x)) !== null) {
        paths.push(String(m[1]).trim());
      }
      return;
    }

    if (Array.isArray(x)) {
      for (const item of x) visit(item);
      return;
    }

    if (typeof x === 'object') {
      for (const v of Object.values(x as Record<string, unknown>)) visit(v);
    }
  };

  visit(obj);
  return Array.from(new Set(paths));
}

// ── Report types ──

export interface SanityError {
  kind: 'missing_path' | 'invalid_path';
  step_id: string;
  tool_id: string;
  path: string;
  message: string;
}

export interface SanityReport {
  ok: boolean;
  errors: SanityError[];
}

// ── Checker ──

export class WorkflowSanityChecker {
  /**
   * Preflight: validate that all template paths in a step's payload
   * can resolve against the current execution context.
   *
   * Call this right before each step execution (not upfront for the
   * whole workflow) to avoid false positives from future-step outputs.
   */
  validateStepPayload(step: WorkflowStep, ctx: Record<string, unknown>): SanityReport {
    const errors: SanityError[] = [];
    const paths = extractTemplatePaths(step.payload);

    for (const p of paths) {
      try {
        const v = getByPath(ctx, p);
        if (v === undefined || v === null) {
          errors.push({
            kind: 'missing_path',
            step_id: step.id,
            tool_id: step.tool_id,
            path: p,
            message: `Template path not found in ctx: ${p}`,
          });
        }
      } catch (e: unknown) {
        errors.push({
          kind: 'invalid_path',
          step_id: step.id,
          tool_id: step.tool_id,
          path: p,
          message: `Template path parse error: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    return { ok: errors.length === 0, errors };
  }

  /**
   * Post-step: assert certain ctx paths exist after a step completes.
   * The required paths are tool-specific (see REQUIRED_OUTPUT_PATHS_BY_TOOL).
   */
  validatePostStep(
    step: WorkflowStep,
    ctx: Record<string, unknown>,
    requiredPaths: string[],
  ): SanityReport {
    const errors: SanityError[] = [];

    for (const p of requiredPaths) {
      try {
        const v = getByPath(ctx, p);
        if (v === undefined || v === null) {
          errors.push({
            kind: 'missing_path',
            step_id: step.id,
            tool_id: step.tool_id,
            path: p,
            message: `Required post-step path missing: ${p}`,
          });
        }
      } catch (e: unknown) {
        errors.push({
          kind: 'invalid_path',
          step_id: step.id,
          tool_id: step.tool_id,
          path: p,
          message: `Post-step path parse error: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    return { ok: errors.length === 0, errors };
  }
}

// ── Required output paths by tool_id ──

/**
 * Declares which ctx paths must exist after each tool completes.
 * Keys are tool_ids (both arccore.* and arc.*.v1 conventions).
 * Paths are relative to the step's save_as slot.
 */
export const REQUIRED_OUTPUT_PATHS_BY_TOOL: Record<string, string[]> = {
  // arc.*.v1 convention
  'arc.asset.ingest.create.v1': ['ingest.ingest_id'],
  'arc.asset.ingest.attach_file.v1': ['file.file_id'],
  'arc.asset.ingest.compute_hashes.v1': ['hash.sha256'],
  'arc.asset.metadata.validate.v1': ['meta_norm.arc_meta_norm_id'],
  'arc.asset.record.create.v1': ['asset.asset_id', 'asset.version_id'],
  'arc.asset.certification.issue.v1': ['cert.certificate_id'],
  'arc.derivative.job.create.v1': ['djob.job_id'],
  'arc.derivative.job.run.v1': ['djob_run.bundle_id', 'djob_run.manifest_hash', 'djob_run.primary_output_id'],
  'arc.derivative.bundle.hash.v1': ['bundle.bundle_sha256'],
  'arc.license.delivery.package.v1': ['delivery.delivery_manifest_hash'],

  // arccore.* convention
  'arccore.asset.ingest.create': ['ingest.ingest_id'],
  'arccore.asset.ingest.attach_file': ['file.file_id'],
  'arccore.asset.ingest.compute_hashes': ['hash.sha256'],
  'arccore.asset.metadata.validate.v1': ['meta_norm.arc_meta_norm_id'],
  'arccore.asset.record.create': ['asset.asset_id', 'asset.version_id'],
  'arccore.asset.certification.issue': ['cert.certificate_id'],
  'arccore.derivative.job.create': ['djob.job_id'],
  'arccore.derivative.job.run': ['djob_run.bundle_id', 'djob_run.manifest_hash', 'djob_run.primary_output_id'],
  'arccore.derivative.bundle.hash': ['bundle.bundle_sha256'],
  'arccore.license.delivery.package': ['delivery.delivery_manifest_hash'],
};
