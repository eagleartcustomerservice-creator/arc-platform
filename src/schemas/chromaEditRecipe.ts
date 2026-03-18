/**
 * Chroma Develop recipe schema.
 *
 * Deterministic by construction:
 * - canonical JSON serialization (RFC8785) is hash input
 * - data-only, no executable fields
 */

export const CHROMA_EDIT_RECIPE_VERSION = 'chroma.edit_recipe.v1' as const;

export type ChromaWorkingSpace = 'prophoto_rgb' | 'adobe_rgb_1998' | 'srgb';
export type ChromaRenderIntent =
  | 'relative_colorimetric'
  | 'perceptual'
  | 'absolute_colorimetric';
export type ChromaOutputFormat = 'tiff_16' | 'jpeg_preview';

export type ChromaEditRecipeV1 = {
  recipe_version: typeof CHROMA_EDIT_RECIPE_VERSION;
  raw_asset_id: string;
  source_profile: {
    mode: 'embedded' | 'assume_srgb' | 'assume_adobe_rgb' | 'assume_prophoto';
    embedded_profile_sha256?: string | null;
  };
  working_space: ChromaWorkingSpace;
  ops: {
    wb: {
      mode: 'as_shot' | 'temp_tint' | 'multipliers';
      temp_k?: number | null;
      tint?: number | null;
      multipliers?: number[] | null;
    };
    tone: {
      exposure_ev: number;
      contrast: number;
      highlights: number;
      shadows: number;
      whites: number;
      blacks: number;
      curve: {
        mode: 'linear' | 's_curve' | 'custom_points';
        points?: Array<[number, number]> | null;
      };
    };
    transform: {
      rotate_deg: number;
      flip_x: boolean;
      flip_y: boolean;
      crop: {
        mode: 'none' | 'rect_norm';
        rect_norm?: { x: number; y: number; w: number; h: number } | null;
      };
    };
    detail: {
      sharpen: { amount: number; radius: number };
      denoise: { luma: number; chroma: number };
    };
  };
  output: {
    render_intent: ChromaRenderIntent;
    bit_depth: 16;
    format: ChromaOutputFormat;
    embed_profile: boolean;
  };
};

export const chromaEditRecipeV1Schema = {
  $id: 'https://arc.example/schemas/chroma/edit_recipe.v1.json',
  type: 'object',
  additionalProperties: false,
  required: ['recipe_version', 'raw_asset_id', 'source_profile', 'working_space', 'ops', 'output'],
  properties: {
    recipe_version: { const: CHROMA_EDIT_RECIPE_VERSION },
    raw_asset_id: { type: 'string' },
    source_profile: {
      type: 'object',
      additionalProperties: false,
      required: ['mode'],
      properties: {
        mode: { enum: ['embedded', 'assume_srgb', 'assume_adobe_rgb', 'assume_prophoto'] },
        embedded_profile_sha256: { type: ['string', 'null'] },
      },
    },
    working_space: { enum: ['prophoto_rgb', 'adobe_rgb_1998', 'srgb'] },
    ops: {
      type: 'object',
      additionalProperties: false,
      required: ['wb', 'tone', 'transform', 'detail'],
      properties: {
        wb: {
          type: 'object',
          additionalProperties: false,
          required: ['mode'],
          properties: {
            mode: { enum: ['as_shot', 'temp_tint', 'multipliers'] },
            temp_k: { type: ['number', 'null'], minimum: 1000, maximum: 20000 },
            tint: { type: ['number', 'null'], minimum: -200, maximum: 200 },
            multipliers: {
              type: ['array', 'null'],
              items: { type: 'number' },
              minItems: 3,
              maxItems: 4,
            },
          },
        },
        tone: {
          type: 'object',
          additionalProperties: false,
          required: ['exposure_ev', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'curve'],
          properties: {
            exposure_ev: { type: 'number', minimum: -5, maximum: 5 },
            contrast: { type: 'number', minimum: -100, maximum: 100 },
            highlights: { type: 'number', minimum: -100, maximum: 100 },
            shadows: { type: 'number', minimum: -100, maximum: 100 },
            whites: { type: 'number', minimum: -100, maximum: 100 },
            blacks: { type: 'number', minimum: -100, maximum: 100 },
            curve: {
              type: 'object',
              additionalProperties: false,
              required: ['mode'],
              properties: {
                mode: { enum: ['linear', 's_curve', 'custom_points'] },
                points: {
                  type: ['array', 'null'],
                  items: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 2,
                    items: { type: 'number', minimum: 0, maximum: 1 },
                  },
                  minItems: 2,
                  maxItems: 16,
                },
              },
            },
          },
        },
        transform: {
          type: 'object',
          additionalProperties: false,
          required: ['rotate_deg', 'flip_x', 'flip_y', 'crop'],
          properties: {
            rotate_deg: { type: 'number', minimum: -180, maximum: 180 },
            flip_x: { type: 'boolean' },
            flip_y: { type: 'boolean' },
            crop: {
              type: 'object',
              additionalProperties: false,
              required: ['mode'],
              properties: {
                mode: { enum: ['none', 'rect_norm'] },
                rect_norm: {
                  type: ['object', 'null'],
                  additionalProperties: false,
                  required: ['x', 'y', 'w', 'h'],
                  properties: {
                    x: { type: 'number', minimum: 0, maximum: 1 },
                    y: { type: 'number', minimum: 0, maximum: 1 },
                    w: { type: 'number', minimum: 0, maximum: 1 },
                    h: { type: 'number', minimum: 0, maximum: 1 },
                  },
                },
              },
            },
          },
        },
        detail: {
          type: 'object',
          additionalProperties: false,
          required: ['sharpen', 'denoise'],
          properties: {
            sharpen: {
              type: 'object',
              additionalProperties: false,
              required: ['amount', 'radius'],
              properties: {
                amount: { type: 'number', minimum: 0, maximum: 300 },
                radius: { type: 'number', minimum: 0.2, maximum: 3.0 },
              },
            },
            denoise: {
              type: 'object',
              additionalProperties: false,
              required: ['luma', 'chroma'],
              properties: {
                luma: { type: 'number', minimum: 0, maximum: 100 },
                chroma: { type: 'number', minimum: 0, maximum: 100 },
              },
            },
          },
        },
      },
    },
    output: {
      type: 'object',
      additionalProperties: false,
      required: ['render_intent', 'bit_depth', 'format', 'embed_profile'],
      properties: {
        render_intent: {
          enum: ['relative_colorimetric', 'perceptual', 'absolute_colorimetric'],
        },
        bit_depth: { enum: [16] },
        format: { enum: ['tiff_16', 'jpeg_preview'] },
        embed_profile: { type: 'boolean' },
      },
    },
  },
} as const;

