/**
 * Chroma Master Studio (CMS) schemas and domain types.
 *
 * v1 focus: deterministic edit graphs + export contract surface.
 */

export const CMS_WORKING_SPACES = ['AdobeRGB1998', 'sRGB', 'ProPhotoRGB'] as const;

export type CmsWorkingSpace = (typeof CMS_WORKING_SPACES)[number];

export const CMS_SESSION_STATUSES = [
  'draft',
  'rendering',
  'ready',
  'exporting',
  'exported',
  'failed',
] as const;

export type CmsSessionStatus = (typeof CMS_SESSION_STATUSES)[number];

export const CMS_RENDER_KINDS = ['preview', 'master', 'proof'] as const;
export type CmsRenderKind = (typeof CMS_RENDER_KINDS)[number];

export const CMS_RENDER_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;
export type CmsRenderStatus = (typeof CMS_RENDER_STATUSES)[number];

export const CMS_EDIT_OPS = [
  'white_balance',
  'exposure',
  'curves',
  'curves_v1',
  'curves_v2',
  'levels',
  'hsl',
  'saturation',
  'contrast',
  'clarity',
  'crop',
  'rotate',
  'sharpen',
  'noise_reduction',
  'reproduction',
  'vibrance',
  'color_grading',
  'hsl_lut_v1',
] as const;

export type CmsEditOpName = (typeof CMS_EDIT_OPS)[number];

export interface CmsEditGraphOp {
  op: CmsEditOpName;
  params: Record<string, unknown>;
}

export interface CmsEditGraph {
  schema?: 'cms.edit_graph.v1';
  seed?: number;
  working_space?: CmsWorkingSpace;
  ops: CmsEditGraphOp[];
  global?: {
    transform?: { rotate_deg?: number; flip_x?: boolean; flip_y?: boolean };
    crop?: { enabled?: boolean; rect?: { x?: number; y?: number; w?: number; h?: number } };
  };
}

export interface CmsExportSpec {
  schema: 'cms.export_spec.v1';
  format: 'tiff';
  bit_depth: 16;
  color_space: CmsWorkingSpace;
  embed_icc_profile_sha256: string;
  dpi: { x: number; y: number };
  resample: { enabled: boolean };
  no_stretch: true;
}

export interface CmsMasterManifest {
  schema: 'cms.master_manifest.v1.1';
  engine: {
    cms_engine_build_id: string;
    cms_worker_version: string;
    runtime: {
      node: string;
      sharp: string | null;
      lcms: string | null;
    };
  };
  session_id: string;
  asset_id: string;
  input: {
    object_key: string;
    sha256: string;
    mime: string;
  };
  policy: {
    policy_id: string;
    working_space: CmsWorkingSpace;
    profiles: {
      source_profile_sha256: string | null;
      device_link_sha256: string | null;
    };
  };
  edit_graph_sha256: string;
  export: {
    object_key: string;
    sha256: string;
    bytes: number;
    w: number;
    h: number;
    dpi_x: number;
    dpi_y: number;
    icc_profile_sha256: string;
  };
  created_at: string;
}

// ── Color Spec Governance ───────────────────────────────────────────────

export const CMS_COLOR_SPEC_STATUSES = ['draft', 'active', 'retired'] as const;
export type CmsColorSpecStatus = (typeof CMS_COLOR_SPEC_STATUSES)[number];

export const CMS_COLOR_SPEC_INTENTS = ['print', 'proof', 'display', 'archive'] as const;
export type CmsColorSpecIntent = (typeof CMS_COLOR_SPEC_INTENTS)[number];

export type CmsColorSpecRow = {
  id: string;
  name: string;
  version: number;
  status: CmsColorSpecStatus;
  working_space: string;
  illuminant: string;
  observer: string;
  intent: CmsColorSpecIntent;
  target_profile_ref: string | null;
  spec_hash: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

// ── Color Metrics Governance ────────────────────────────────────────────

export const CMS_CHART_TYPES = ['IT8', 'ColorChecker24', 'ColorChecker_SG', 'custom'] as const;
export type CmsChartType = (typeof CMS_CHART_TYPES)[number];

export const CMS_METRICS_PACK_STATUSES = ['draft', 'active', 'retired'] as const;
export type CmsMetricsPackStatus = (typeof CMS_METRICS_PACK_STATUSES)[number];

export interface CmsMeasurementPatch {
  ref_L: number;
  ref_a: number;
  ref_b: number;
  meas_L: number;
  meas_a: number;
  meas_b: number;
  is_neutral?: boolean;
  is_trc?: boolean;
}

export type CmsMetricsPackRow = {
  id: string;
  name: string;
  description: string | null;
  status: CmsMetricsPackStatus;
  de00_mean_max: number;
  de00_p95_max: number;
  de00_max_max: number;
  neutral_mean_max: number;
  neutral_max_max: number;
  trc_rmse_max: number;
  trc_max_deviation: number;
  pack_hash: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type CmsMeasurementRow = {
  id: string;
  session_id: string;
  render_id: string | null;
  chart_type: CmsChartType;
  patches_json: string;
  patches_sha256: string;
  patch_count: number;
  evidence_id: string | null;
  created_by: string;
  created_at: string;
};

export type CmsScorecardRow = {
  id: string;
  measurement_id: string;
  metrics_pack_id: string;
  session_id: string;
  de00_mean: number;
  de00_p95: number;
  de00_p99: number;
  de00_max: number;
  neutral_mean: number;
  neutral_max: number;
  trc_rmse: number;
  trc_max_deviation: number;
  passed: number;
  pass_details_json: string;
  scorecard_hash: string;
  color_spec_id: string | null;
  evidence_id: string | null;
  created_by: string;
  created_at: string;
};

// ── JSON Schemas ────────────────────────────────────────────────────────

export const cmsEditGraphSchema = {
  $id: 'cms.edit_graph.v1',
  type: 'object',
  required: ['ops'],
  properties: {
    schema: { const: 'cms.edit_graph.v1' },
    seed: { type: 'integer', minimum: 0 },
    working_space: { type: 'string', enum: [...CMS_WORKING_SPACES] },
    global: {
      type: 'object',
      properties: {
        transform: {
          type: 'object',
          properties: {
            rotate_deg: { type: 'number' },
            flip_x: { type: 'boolean' },
            flip_y: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        crop: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            rect: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                w: { type: 'number' },
                h: { type: 'number' },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    ops: {
      type: 'array',
      minItems: 0,
      items: {
        type: 'object',
        required: ['op', 'params'],
        properties: {
          op: { type: 'string', enum: [...CMS_EDIT_OPS] },
          params: { type: 'object', additionalProperties: true },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
} as const;

// ── Edit Graph v2 (Layer Model) ──────────────────────────────────────

export const CMS_BLEND_MODES_V1 = ['normal', 'multiply', 'screen', 'overlay'] as const;
export type CmsBlendModeV1 = (typeof CMS_BLEND_MODES_V1)[number];

export const cmsMaskStrokeSchema = {
  type: 'object',
  required: ['tool', 'color', 'hardness', 'size', 'opacity', 'points'],
  properties: {
    tool: { type: 'string', enum: ['brush', 'eraser'] },
    color: { type: 'number', minimum: 0, maximum: 1 },
    hardness: { type: 'number', minimum: 0, maximum: 1 },
    size: { type: 'number', minimum: 1 },
    opacity: { type: 'number', minimum: 0, maximum: 1 },
    flow: { type: 'number', minimum: 0, maximum: 1 },
    radius_n: { type: 'number', minimum: 0, maximum: 1 },
    spacing_n: { type: 'number', minimum: 0, maximum: 1 },
    points: {
      type: 'array',
      items: {
        type: 'object',
        required: ['x', 'y', 'pressure'],
        properties: {
          x: { type: 'number' },
          y: { type: 'number' },
          pressure: { type: 'number', minimum: 0, maximum: 1 },
          t: { type: 'number' },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
} as const;

export const cmsMaskSchema = {
  type: 'object',
  required: ['mask_id', 'type', 'params'],
  properties: {
    mask_id: { type: 'string', minLength: 1 },
    type: { const: 'brush_v1' },
    params: {
      type: 'object',
      required: ['strokes'],
      properties: {
        seed: { type: 'integer', minimum: 0 },
        strokes: { type: 'array', items: cmsMaskStrokeSchema },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
} as const;

export const cmsLayerV2Schema = {
  type: 'object',
  required: ['layer_id', 'name', 'enabled', 'opacity', 'blend_mode', 'ops'],
  properties: {
    layer_id: { type: 'string', minLength: 1 },
    name: { type: 'string', minLength: 1 },
    enabled: { type: 'boolean' },
    opacity: { type: 'number', minimum: 0, maximum: 1 },
    blend_mode: { type: 'string', enum: [...CMS_BLEND_MODES_V1] },
    mask: cmsMaskSchema,
    ops: {
      type: 'array',
      items: {
        type: 'object',
        required: ['op', 'params'],
        properties: {
          op: { type: 'string', enum: [...CMS_EDIT_OPS] },
          params: { type: 'object', additionalProperties: true },
        },
        additionalProperties: false,
      },
    },
    solo: { type: 'boolean' },
    muted: { type: 'boolean' },
  },
  additionalProperties: false,
} as const;

export const cmsEditGraphV2Schema = {
  $id: 'cms.edit_graph.v2',
  type: 'object',
  required: ['schema', 'base_ops', 'layers'],
  properties: {
    schema: { const: 'cms.edit_graph.v2' },
    seed: { type: 'integer', minimum: 0 },
    working_space: { type: 'string', enum: [...CMS_WORKING_SPACES] },
    global: cmsEditGraphSchema.properties.global,
    base_ops: {
      type: 'array',
      minItems: 0,
      items: {
        type: 'object',
        required: ['op', 'params'],
        properties: {
          op: { type: 'string', enum: [...CMS_EDIT_OPS] },
          params: { type: 'object', additionalProperties: true },
        },
        additionalProperties: false,
      },
    },
    layers: {
      type: 'array',
      items: cmsLayerV2Schema,
    },
    meta: {
      type: 'object',
      properties: {
        schema: { type: 'string' },
        luts: { type: 'object', additionalProperties: true },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: false,
} as const;

export interface CmsEditGraphV2 {
  schema: 'cms.edit_graph.v2';
  seed?: number;
  working_space?: CmsWorkingSpace;
  global?: CmsEditGraph['global'];
  base_ops: CmsEditGraphOp[];
  layers: Array<{
    layer_id: string;
    name: string;
    enabled: boolean;
    opacity: number;
    blend_mode: CmsBlendModeV1;
    mask?: {
      mask_id: string;
      type: 'brush_v1';
      params: { seed?: number; strokes: Array<{
        tool: 'brush' | 'eraser';
        color: number;
        hardness: number;
        size: number;
        opacity: number;
        points: Array<{ x: number; y: number; pressure: number }>;
      }> };
    };
    ops: CmsEditGraphOp[];
  }>;
  meta?: {
    schema: string;
    luts: Record<string, Record<string, {
      object_key: string;
      sha256?: string;
      params_hash?: string;
      baked_at: string;
      size: number;
      format: string;
      source_hash: string;
    }>>;
  };
}

export type CmsAnyGraph = CmsEditGraph | CmsEditGraphV2;

export function isCmsEditGraphV2(g: CmsAnyGraph): g is CmsEditGraphV2 {
  return (g as CmsEditGraphV2).schema === 'cms.edit_graph.v2';
}

export const cmsExportSpecSchema = {
  $id: 'cms.export_spec.v1',
  type: 'object',
  required: [
    'schema',
    'format',
    'bit_depth',
    'color_space',
    'embed_icc_profile_sha256',
    'dpi',
    'resample',
    'no_stretch',
  ],
  properties: {
    schema: { const: 'cms.export_spec.v1' },
    format: { const: 'tiff' },
    bit_depth: { const: 16 },
    color_space: { type: 'string', enum: [...CMS_WORKING_SPACES] },
    embed_icc_profile_sha256: {
      type: 'string',
      pattern: '^[a-fA-F0-9]{64}$',
    },
    dpi: {
      type: 'object',
      required: ['x', 'y'],
      properties: {
        x: { type: 'number', minimum: 1 },
        y: { type: 'number', minimum: 1 },
      },
      additionalProperties: false,
    },
    resample: {
      type: 'object',
      required: ['enabled'],
      properties: {
        enabled: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    no_stretch: { const: true },
  },
  additionalProperties: false,
} as const;

export const cmsMasterManifestSchema = {
  $id: 'cms.master_manifest.v1.1',
  type: 'object',
  required: [
    'schema',
    'engine',
    'session_id',
    'asset_id',
    'input',
    'policy',
    'edit_graph_sha256',
    'export',
    'created_at',
  ],
  properties: {
    schema: { const: 'cms.master_manifest.v1.1' },
    engine: {
      type: 'object',
      required: ['cms_engine_build_id', 'cms_worker_version', 'runtime'],
      properties: {
        cms_engine_build_id: { type: 'string', minLength: 1 },
        cms_worker_version: { type: 'string', minLength: 1 },
        runtime: {
          type: 'object',
          required: ['node', 'sharp', 'lcms'],
          properties: {
            node: { type: 'string', minLength: 1 },
            sharp: { type: ['string', 'null'] },
            lcms: { type: ['string', 'null'] },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    session_id: { type: 'string', minLength: 1 },
    asset_id: { type: 'string', minLength: 1 },
    input: {
      type: 'object',
      required: ['object_key', 'sha256', 'mime'],
      properties: {
        object_key: { type: 'string', minLength: 1 },
        sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
        mime: { type: 'string', minLength: 1 },
      },
      additionalProperties: false,
    },
    policy: {
      type: 'object',
      required: ['policy_id', 'working_space', 'profiles'],
      properties: {
        policy_id: { type: 'string', minLength: 1 },
        working_space: { type: 'string', enum: [...CMS_WORKING_SPACES] },
        profiles: {
          type: 'object',
          required: ['source_profile_sha256', 'device_link_sha256'],
          properties: {
            source_profile_sha256: { type: ['string', 'null'], pattern: '^[a-fA-F0-9]{64}$' },
            device_link_sha256: { type: ['string', 'null'], pattern: '^[a-fA-F0-9]{64}$' },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    edit_graph_sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
    export: {
      type: 'object',
      required: ['object_key', 'sha256', 'bytes', 'w', 'h', 'dpi_x', 'dpi_y', 'icc_profile_sha256'],
      properties: {
        object_key: { type: 'string', minLength: 1 },
        sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
        bytes: { type: 'integer', minimum: 0 },
        w: { type: 'integer', minimum: 1 },
        h: { type: 'integer', minimum: 1 },
        dpi_x: { type: 'number', minimum: 1 },
        dpi_y: { type: 'number', minimum: 1 },
        icc_profile_sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
      },
      additionalProperties: false,
    },
    created_at: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
} as const;
