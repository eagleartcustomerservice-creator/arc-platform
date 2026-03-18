/**
 * Adjustment LUT Registry — builds and pins immutable LUT artifact references.
 *
 * Process chain:
 *   Normalize ops → filter enabled LUT ops → canonicalize params → compute params_hash
 *   → ensure LUT exists in object storage → build registry → SHA-256 seal
 *
 * The registry becomes the authoritative source for which LUT artifacts the
 * proof pipeline must use. Once locked on a session, it is never overwritten.
 */

import crypto from 'node:crypto';
import { bakeHslLutRGBA8, canonicalJsonStringify, type HslLutParams } from './lutFactoryHsl.js';
import {
  bakeCurvesLut4096,
  curvesLutObjectKey,
  isCurvesIdentity,
  type CurvePoint,
} from '../../color/curves/bakeCurvesLut4096.js';

// ── Helpers ─────────────────────────────────────────────────────────────────

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

// ── Types ───────────────────────────────────────────────────────────────────

export interface LutRegistryEntry {
  kind: string;
  params_hash: string;
  size: number;
  format: 'RGBA8_3DLUT_2D' | 'u16le_rgb_4096';
  object_key: string;
}

export interface AdjustLutRegistry {
  schema: 'cms.adjust_lut_registry.v1';
  pipeline_version: string;
  session_id: string;
  locked_at: string;
  luts: LutRegistryEntry[];
}

export interface StorageAdapter {
  getObjectBytes: (key: string) => Promise<Buffer>;
  putObjectBytes: (key: string, data: Buffer, mime?: string) => Promise<void>;
}

export interface BuildRegistryInput {
  session_id: string;
  pipeline_version: string;
  recipe_ops: any[];
  /** Optional layer ops arrays — flattened alongside recipe_ops */
  layer_ops?: any[][];
  storage: StorageAdapter;
}

export interface BuildRegistryResult {
  registry: AdjustLutRegistry;
  registryCanonical: string;
  registrySha256: string;
}

// ── Registry builder ────────────────────────────────────────────────────────

/**
 * Extract LUT operators from normalized recipe ops, resolve each to a concrete
 * artifact in object storage, and produce an immutable registry.
 */
export async function buildAdjustLutRegistry(
  input: BuildRegistryInput,
): Promise<BuildRegistryResult> {
  const luts: LutRegistryEntry[] = [];

  // Flatten all ops sources: base recipe ops + layer ops
  const allOps: any[] = [
    ...(input.recipe_ops ?? []),
    ...(input.layer_ops ?? []).flat(),
  ];

  for (const op of allOps) {
    if (!op || op.enabled === false) continue;

    const t = String(op.type ?? op.op ?? '');
    const p = op.params ?? op;

    if (t === 'hsl_lut_v1') {
      // Strip any UI-injected fields that shouldn't affect the hash
      const params: HslLutParams = { ...p };
      delete (params as any).lut_object_key;
      delete (params as any).lut_params_hash;

      const baked = bakeHslLutRGBA8(params);
      const objectKey = `luts/adjust/hsl_v1/${baked.paramsHash}_${baked.size}.rgba8`;

      // Ensure LUT artifact exists in object storage
      try {
        await input.storage.getObjectBytes(objectKey);
      } catch {
        await input.storage.putObjectBytes(objectKey, baked.rgba, 'application/octet-stream');
      }

      luts.push({
        kind: 'hsl_lut_v1',
        params_hash: baked.paramsHash,
        size: baked.size,
        format: 'RGBA8_3DLUT_2D',
        object_key: objectKey,
      });
    }

    if (t === 'curves_v2' || t === 'curves' || t === 'curves_v1') {
      // Parse control points from op params
      const toPoints = (raw: unknown): CurvePoint[] | undefined => {
        if (!Array.isArray(raw)) return undefined;
        return (raw as any[]).map((pt: any) => {
          if (Array.isArray(pt)) return { x: Number(pt[0]), y: Number(pt[1]) };
          return { x: Number(pt.x), y: Number(pt.y) };
        });
      };

      const curvesInput = {
        rgb: toPoints(p.points),
        r: toPoints(p.r_points),
        g: toPoints(p.g_points),
        b: toPoints(p.b_points),
      };

      // Skip identity curves (no-op)
      if (!isCurvesIdentity(curvesInput)) {
        const baked = bakeCurvesLut4096(curvesInput);
        const objectKey = curvesLutObjectKey(baked.sha256);

        try {
          await input.storage.getObjectBytes(objectKey);
        } catch {
          await input.storage.putObjectBytes(objectKey, baked.bytes, 'application/octet-stream');
        }

        luts.push({
          kind: 'curves_v1',
          params_hash: baked.sha256,
          size: baked.size,
          format: 'u16le_rgb_4096',
          object_key: objectKey,
        });
      }
    }

    // Future: vibrance_lut_v1, color_grade_lut_v1, etc.
  }

  // Deterministic ordering for registry stability
  luts.sort((a, b) => (a.kind + a.params_hash).localeCompare(b.kind + b.params_hash));

  const registry: AdjustLutRegistry = {
    schema: 'cms.adjust_lut_registry.v1',
    pipeline_version: input.pipeline_version,
    session_id: input.session_id,
    locked_at: new Date().toISOString(),
    luts,
  };

  const registryCanonical = canonicalJsonStringify(registry);
  const registrySha256 = sha256Hex(registryCanonical);

  return { registry, registryCanonical, registrySha256 };
}

/**
 * Parse a stored registry JSON string and verify its SHA-256 integrity.
 * Returns null if the JSON is falsy. Throws if the hash doesn't match.
 */
export function parseAndVerifyRegistry(
  registryJson: string | null | undefined,
  expectedSha256: string | null | undefined,
): AdjustLutRegistry | null {
  if (!registryJson) return null;

  const registry = JSON.parse(registryJson) as AdjustLutRegistry;

  if (expectedSha256) {
    const canonical = canonicalJsonStringify(registry);
    const computed = sha256Hex(canonical);
    if (computed !== expectedSha256) {
      throw Object.assign(
        new Error(`Adjust LUT registry integrity check failed: expected ${expectedSha256}, got ${computed}`),
        { code: 'cms.registry.integrity_failed' },
      );
    }
  }

  return registry;
}

/**
 * Find a specific LUT entry in a registry by kind (first match).
 */
export function findRegistryEntry(
  registry: AdjustLutRegistry | null,
  kind: string,
): LutRegistryEntry | null {
  if (!registry) return null;
  return registry.luts.find(e => e.kind === kind) ?? null;
}
