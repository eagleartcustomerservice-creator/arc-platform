/**
 * EFOS Field Label Registry (i18n-ready)
 *
 * Maps JSON Pointer paths to structured label entries containing
 * both a stable i18n key and a display label for UI-grade
 * validation error messages.
 *
 * Example:
 *   "/color/source_profile" → { label_key: "efos.color.source_profile", label: "Source profile" }
 *   "Source profile must be one of: adobe1998rgb, srgb, prophoto."
 *
 * Governance:
 *   - `label_key` is the true contract — stable across locales, used for analytics/QA/UI mapping
 *   - `label` is the current display string (English); later swapped by locale via Accept-Language
 *   - Bump `EFOS_LABEL_VERSION` when adding/removing/renaming keys
 */

export type LabelEntry = { label_key: string; label: string };

export const EFOS_LABEL_VERSION = 'efos.labels.v1' as const;

const LABEL_ENTRIES: Record<string, LabelEntry> = {
  // Top-level
  '/transport_profile_id': { label_key: 'efos.transport.profile_id', label: 'Transport profile' },

  // Input
  '/input/uri': { label_key: 'efos.input.uri', label: 'Input URI' },
  '/input/content_type': { label_key: 'efos.input.content_type', label: 'Input content type' },
  '/input/sha256': { label_key: 'efos.input.sha256', label: 'Input SHA-256' },
  '/input/bytes': { label_key: 'efos.input.bytes', label: 'Input size (bytes)' },

  // Target
  '/target/width_in': { label_key: 'efos.target.width_in', label: 'Print width (in)' },
  '/target/height_in': { label_key: 'efos.target.height_in', label: 'Print height (in)' },
  '/target/dpi': { label_key: 'efos.target.dpi', label: 'Print DPI' },

  // Color
  '/color/source_profile': { label_key: 'efos.color.source_profile', label: 'Source profile' },
  '/color/stage_mode': { label_key: 'efos.color.stage_mode', label: 'Color stage mode' },
  '/color/rendering_intent': { label_key: 'efos.color.rendering_intent', label: 'Rendering intent' },
  '/color/source_profile_sha256': { label_key: 'efos.color.source_profile_sha256', label: 'Source ICC SHA-256' },
  '/color/calibration_lut_sha256': { label_key: 'efos.color.calibration_lut_sha256', label: 'Calibration LUT SHA-256' },

  // Screening (base)
  '/screening/dither_mode': { label_key: 'efos.screening.dither_mode', label: 'Dither mode' },
  '/screening/params': { label_key: 'efos.screening.params', label: 'Screening params' },
  '/screening/seed': { label_key: 'efos.screening.seed', label: 'Dither seed' },

  // Screening params (common keys)
  '/screening/params/matrix': { label_key: 'efos.screening.params.matrix', label: 'Screening matrix' },
  '/screening/params/strength': { label_key: 'efos.screening.params.strength', label: 'Dither strength' },
  '/screening/params/tile': { label_key: 'efos.screening.params.tile', label: 'Blue-noise tile' },
  '/screening/params/serpentine': { label_key: 'efos.screening.params.serpentine', label: 'Serpentine diffusion' },
  '/screening/params/clamp': { label_key: 'efos.screening.params.clamp', label: 'Diffusion clamp' },
  '/screening/params/threshold': { label_key: 'efos.screening.params.threshold', label: 'Threshold' },
  '/screening/params/gamma': { label_key: 'efos.screening.params.gamma', label: 'Screen gamma' },
};

function titleize(s: string): string {
  return s
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Resolve a LabelEntry for a JSON-pointer-ish path.
 *
 * Strategy:
 *  1. Exact match in LABEL_ENTRIES
 *  2. Special-case: /screening/params/<key> → { label_key: "efos.screening.params.<key>", label: "Screening param: <Titleized Key>" }
 *  3. Parent path fallback (walk up until a match is found)
 *  4. Last token title-cased (e.g. "/foo/bar_baz" → { label_key: "efos.field.bar_baz", label: "Bar Baz" })
 */
export function labelEntryForPath(path: string): LabelEntry {
  if (!path || path === '/') return { label_key: 'efos.request', label: 'Request' };

  if (LABEL_ENTRIES[path]) return LABEL_ENTRIES[path];

  // Special-case: /screening/params/<key>
  if (path.startsWith('/screening/params/')) {
    const key = path.split('/').filter(Boolean).pop() ?? 'param';
    return {
      label_key: `efos.screening.params.${key}`,
      label: `Screening param: ${titleize(key)}`,
    };
  }

  // Parent fallback
  const parts = path.split('/').filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const parent = '/' + parts.join('/');
    if (LABEL_ENTRIES[parent]) return LABEL_ENTRIES[parent];
  }

  // Generic fallback — last token
  const last = path.split('/').filter(Boolean).pop() ?? 'field';
  return { label_key: `efos.field.${last}`, label: titleize(last) };
}
