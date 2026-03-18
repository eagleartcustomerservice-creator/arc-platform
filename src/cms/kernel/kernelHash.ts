/**
 * Kernel Hash v1 — deterministic hash of the engine configuration
 * that produced a proof render.
 *
 * Process chain:
 *   Freeze inputs → Canonicalize → SHA-256
 *
 * Two renders with identical kernel_hash + recipe_hash + input_fingerprint
 * MUST produce byte-identical output. Any output divergence under the same
 * lineage is a true drift → critical incident.
 */

import crypto from 'node:crypto';

export const PROOF_ENCODER_SPEC = 'tiff:lzw:predictor_horizontal:16bit';

export function sha256(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function sha256buf(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export interface KernelHashInput {
  pipelineVersion: string;
  colorSpecId: string | null;
  metricsPackId: string | null;
  outputProfileRef: string;
  renderKind: 'proof' | 'final';
  encoderSpec: string;
}

export function kernelHashV1(input: KernelHashInput): string {
  const parts = [
    'kernel=v1',
    `pipeline_version=${input.pipelineVersion}`,
    `color_spec_id=${input.colorSpecId ?? ''}`,
    `metrics_pack_id=${input.metricsPackId ?? ''}`,
    `output_profile_ref=${input.outputProfileRef}`,
    `render_kind=${input.renderKind}`,
    `encoder=${input.encoderSpec}`,
  ];
  return sha256(parts.join('|'));
}
