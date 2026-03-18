/**
 * validate_recommendation_writer_v1
 *
 * Ajv validator compiled once at module load.
 * Import and call validateRecommendationWriterV1(body) in your route handler
 * or preValidation hook.
 *
 * Usage:
 *   const result = validateRecommendationWriterV1(req.body);
 *   if (!result.ok) { // send 422 with result.errors }
 */

import Ajv, { type ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';
import {
  RecommendationWriterV1Schema,
  RecommendationWriterV1SchemaId,
} from '../schemas/recommendation_writer_v1.schema.js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface AjvNormalizedError {
  /** JSON Pointer path to the failing field, e.g. "/evidence_refs/job_ids" */
  path: string;
  keyword: string;
  message: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
}

export type ValidateResult =
  | { ok: true }
  | { ok: false; errors: AjvNormalizedError[] };

// ── Compile once ─────────────────────────────────────────────────────────────

const ajv = new Ajv({
  allErrors: true,    // collect every error, not just first
  strict: false,      // allow unknown keywords (e.g. $defs)
  allowUnionTypes: true,
});
addFormats(ajv);

ajv.addSchema(RecommendationWriterV1Schema, RecommendationWriterV1SchemaId);

const _validateMaybe = ajv.getSchema(RecommendationWriterV1SchemaId);

if (!_validateMaybe) {
  throw new Error(
    '[validate_recommendation_writer_v1] Schema failed to compile — check ' +
      RecommendationWriterV1SchemaId,
  );
}

const _validate = _validateMaybe;

// ── Error normalizer ─────────────────────────────────────────────────────────

function normalizeErrors(
  errors: ErrorObject[] | null | undefined,
): AjvNormalizedError[] {
  if (!errors?.length) return [];
  return errors.map((e) => ({
    path: (e.instancePath as string) || '/',
    keyword: e.keyword,
    message: e.message ?? 'invalid',
    params: e.params ?? {},
  }));
}

// ── Field error map (for UI display) ─────────────────────────────────────────

export function toFieldErrors(
  errors: AjvNormalizedError[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const e of errors) {
    const key = e.path || '/';
    const msg =
      e.keyword === 'enum' && Array.isArray(e.params?.allowedValues)
        ? `${e.message} (${(e.params.allowedValues as string[]).join(', ')})`
        : e.message;
    if (!out[key]) out[key] = [];
    out[key].push(msg);
  }
  return out;
}

// ── Public validate function ─────────────────────────────────────────────────

export function validateRecommendationWriterV1(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
): ValidateResult {
  const ok = _validate(payload) as boolean;
  if (ok) return { ok: true };
  return { ok: false, errors: normalizeErrors(_validate.errors) };
}
