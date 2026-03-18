/**
 * Screening Parameters v1 — Per-mode JSON Schemas
 *
 * Defines the exact parameter shape required for each screening mode:
 *   • ordered        — Bayer / clustered-dot matrix control
 *   • error_diffusion — Floyd-Steinberg family with serpentine + noise
 *   • stochastic     — Blue-noise style threshold jitter + grain
 *
 * ScreeningBlockV1 uses JSON Schema `allOf` + `if/then` to enforce that
 * `params` matches the schema for the declared `mode`. This makes every
 * dither pipeline run deterministic and forensically reproducible when
 * combined with the explicit `seed`.
 */

// ── Ordered Params v1 ──────────────────────────────────────────────

export const ScreeningParamsOrderedV1 = {
  $id: 'https://efos/schemas/screening_params_ordered_v1.json',
  type: 'object',
  additionalProperties: false,
  required: ['schema_version', 'matrix', 'matrix_size', 'strength'],
  properties: {
    schema_version: { type: 'integer', const: 1 },

    // Matrix family (implementation-defined but explicit)
    matrix: { type: 'string', enum: ['bayer', 'clustered_dot'] },

    // Most common: 4/8/16/32. Bounded.
    matrix_size: { type: 'integer', enum: [4, 8, 16, 32] },

    // 1.0 = baseline, <1 softer, >1 stronger
    strength: { type: 'number', minimum: 0.1, maximum: 3.0 },

    // Optional: rotate pattern in degrees
    rotate_degrees: { type: 'number', minimum: 0, maximum: 360 },

    // Optional: clamp highlights/shadows to reduce peppering
    highlight_clip: { type: 'number', minimum: 0, maximum: 0.1 },
    shadow_clip: { type: 'number', minimum: 0, maximum: 0.1 },
  },
} as const;

// ── Error Diffusion Params v1 ──────────────────────────────────────

export const ScreeningParamsErrorDiffusionV1 = {
  $id: 'https://efos/schemas/screening_params_error_diffusion_v1.json',
  type: 'object',
  additionalProperties: false,
  required: ['schema_version', 'kernel', 'serpentine', 'strength', 'noise', 'quantization'],
  properties: {
    schema_version: { type: 'integer', const: 1 },

    // Diffusion kernel family
    kernel: {
      type: 'string',
      enum: ['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson'],
    },

    // Serpentine scanning reduces directional artifacts
    serpentine: { type: 'boolean' },

    // Strength affects the amount of error propagated
    strength: { type: 'number', minimum: 0.1, maximum: 2.0 },

    // Add controlled noise to reduce worming; must be deterministic with seed
    noise: {
      type: 'object',
      additionalProperties: false,
      required: ['enabled', 'amount'],
      properties: {
        enabled: { type: 'boolean' },
        amount: { type: 'number', minimum: 0, maximum: 0.2 },
      },
    },

    // Optional: limit error carryover at edges
    edge_handling: { type: 'string', enum: ['clamp', 'wrap', 'mirror'] },

    // N-level quantization — controls tonal output levels (2=binary, 4/8/16 for tonal)
    quantization: {
      type: 'object',
      additionalProperties: false,
      required: ['schema_version', 'levels', 'curve'],
      properties: {
        schema_version: { type: 'integer', const: 1 },
        levels: { type: 'integer', enum: [2, 4, 8, 16, 32, 64, 256] },
        curve: { type: 'string', enum: ['linear'] },
      },
    },
  },
} as const;

// ── Stochastic Params v1 ───────────────────────────────────────────

export const ScreeningParamsStochasticV1 = {
  $id: 'https://efos/schemas/screening_params_stochastic_v1.json',
  type: 'object',
  additionalProperties: false,
  required: ['schema_version', 'grain', 'threshold_jitter'],
  properties: {
    schema_version: { type: 'integer', const: 1 },

    // Grain size in pixels (implementation-defined)
    grain: { type: 'integer', minimum: 1, maximum: 16 },

    // Jitter applied to threshold function; deterministic with seed
    threshold_jitter: { type: 'number', minimum: 0, maximum: 0.3 },

    // Optional: spatial shaping
    blue_noise: { type: 'boolean' },

    // Optional: avoid pepper in highlights
    highlight_protect: { type: 'number', minimum: 0, maximum: 0.2 },
  },
} as const;

// ── ScreeningBlockV1 ───────────────────────────────────────────────
//
// Top-level screening object for a TransformSpec. Uses JSON Schema
// `allOf` with `if/then` to enforce that `params` matches the exact
// schema for the selected `mode`.

export const ScreeningBlockV1 = {
  $id: 'https://efos/schemas/screening_block_v1.json',
  type: 'object',
  additionalProperties: false,
  required: ['mode', 'params', 'seed'],
  properties: {
    mode: { type: 'string', enum: ['ordered', 'error_diffusion', 'stochastic'] },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    params: { type: 'object' },
  },
  allOf: [
    {
      if: { properties: { mode: { const: 'ordered' } } },
      then: {
        properties: {
          params: {
            type: 'object',
            additionalProperties: false,
            required: ['schema_version', 'matrix', 'matrix_size', 'strength'],
            properties: ScreeningParamsOrderedV1.properties,
          },
        },
      },
    },
    {
      if: { properties: { mode: { const: 'error_diffusion' } } },
      then: {
        properties: {
          params: {
            type: 'object',
            additionalProperties: false,
            required: ['schema_version', 'kernel', 'serpentine', 'strength', 'noise', 'quantization'],
            properties: ScreeningParamsErrorDiffusionV1.properties,
          },
        },
      },
    },
    {
      if: { properties: { mode: { const: 'stochastic' } } },
      then: {
        properties: {
          params: {
            type: 'object',
            additionalProperties: false,
            required: ['schema_version', 'grain', 'threshold_jitter'],
            properties: ScreeningParamsStochasticV1.properties,
          },
        },
      },
    },
  ],
} as const;

// ── Create TransformSpec Body Schema ───────────────────────────────
//
// Full body schema for POST /efos/color/transform-specs.
// Includes the ScreeningBlockV1 as its `screening` field.

export const createTransformSpecSchema = {
  $id: 'CreateTransformSpec',
  type: 'object',
  additionalProperties: false,
  required: [
    'label',
    'source_profile_id',
    'dest_profile_id',
    'intent',
    'bpc',
    'cmm_engine_version',
    'screening',
    'render_resolution_dpi',
    'dot_pattern',
  ],
  properties: {
    label: { type: 'string', minLength: 2, maxLength: 200 },

    // Profile references (resolved to SHA-256 server-side)
    source_profile_id: { type: 'string', minLength: 1 },
    dest_profile_id: { type: 'string', minLength: 1 },

    // Transform parameters
    intent: {
      type: 'string',
      enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric', 'saturation'],
    },
    bpc: { type: 'boolean' },
    adaptation: { type: 'string', maxLength: 50 },
    cmm_engine: { type: 'string', maxLength: 50 },
    cmm_engine_version: { type: 'string', minLength: 1, maxLength: 50 },

    // Screening (mode-discriminated via allOf)
    screening: {
      type: 'object',
      additionalProperties: false,
      required: ['mode', 'params', 'seed'],
      properties: {
        mode: { type: 'string', enum: ['ordered', 'error_diffusion', 'stochastic'] },
        seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
        params: { type: 'object' },
      },
      allOf: [
        {
          if: { properties: { mode: { const: 'ordered' } } },
          then: {
            properties: {
              params: {
                type: 'object',
                additionalProperties: false,
                required: ['schema_version', 'matrix', 'matrix_size', 'strength'],
                properties: ScreeningParamsOrderedV1.properties,
              },
            },
          },
        },
        {
          if: { properties: { mode: { const: 'error_diffusion' } } },
          then: {
            properties: {
              params: {
                type: 'object',
                additionalProperties: false,
                required: ['schema_version', 'kernel', 'serpentine', 'strength', 'noise', 'quantization'],
                properties: ScreeningParamsErrorDiffusionV1.properties,
              },
            },
          },
        },
        {
          if: { properties: { mode: { const: 'stochastic' } } },
          then: {
            properties: {
              params: {
                type: 'object',
                additionalProperties: false,
                required: ['schema_version', 'grain', 'threshold_jitter'],
                properties: ScreeningParamsStochasticV1.properties,
              },
            },
          },
        },
      ],
    },

    // Ink limiting
    ink_limit_mode: {
      type: 'string',
      enum: ['none', 'standard', 'aggressive', 'custom'],
    },
    ink_limit_params: { type: 'object' },

    // Output
    render_resolution_dpi: { type: 'integer', minimum: 72, maximum: 2400 },
    dot_pattern: { type: 'string', minLength: 1, maxLength: 50 },

    // Governance binding (optional)
    policy_id: { type: 'string' },
  },
} as const;

// ── List TransformSpecs Query Schema ───────────────────────────────

export const listTransformSpecsQuerySchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['active', 'archived', 'superseded'] },
    policy_id: { type: 'string' },
    limit: { type: 'string' },
  },
} as const;
