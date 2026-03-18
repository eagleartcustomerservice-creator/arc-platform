/**
 * Scopes Snapshot Evidence — deterministic, audit-friendly artifact.
 *
 * Schema: cms.scopes_snapshot.v1
 *
 * Captures the analysis frame (256×256 RGBA8), scope preferences,
 * derived histogram/vectorscope data, soft proof + gamut warning state,
 * and pinned pixel samples. Bounded to ~400KB worst case.
 */

import { HistogramComputer, type HistogramData } from './webgl/HistogramComputer';
import { computeVectorscope, type VectorscopeData } from './webgl/VectorscopeComputer';
import type { PinnedSample } from './color/PixelInspector';
import { api } from '@arc/shared/lib/api-client';

/* ── Base64 encoding helpers ───────────────────────────── */

/** Encode a Uint8Array to base64 (browser-safe, chunked to avoid call stack overflow) */
export function u8ToBase64(u8: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    s += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(s);
}

/** Encode a Uint32Array to base64 (little-endian byte order) */
export function u32ToBase64LE(u32: Uint32Array): string {
  return u8ToBase64(new Uint8Array(u32.buffer, u32.byteOffset, u32.byteLength));
}

/** Encode a Uint16Array to base64 (little-endian byte order) */
export function u16ToBase64LE(u16: Uint16Array): string {
  return u8ToBase64(new Uint8Array(u16.buffer, u16.byteOffset, u16.byteLength));
}

/* ── Density downsampling ──────────────────────────────── */

/**
 * Box-downsample a square density grid to a smaller size.
 * Accumulates blocks and clamps to uint16 range.
 */
export function downsampleDensity(
  dens: Uint32Array,
  size: number,
  outSize: number,
): Uint16Array {
  const out = new Uint32Array(outSize * outSize);
  const scale = size / outSize;

  for (let oy = 0; oy < outSize; oy++) {
    const y0 = Math.floor(oy * scale);
    const y1 = Math.floor((oy + 1) * scale);
    for (let ox = 0; ox < outSize; ox++) {
      const x0 = Math.floor(ox * scale);
      const x1 = Math.floor((ox + 1) * scale);

      let sum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += dens[y * size + x];
        }
      }
      out[oy * outSize + ox] = sum;
    }
  }

  const out16 = new Uint16Array(outSize * outSize);
  for (let i = 0; i < out.length; i++) {
    out16[i] = Math.min(65535, out[i]);
  }
  return out16;
}

/* ── Snapshot payload types ────────────────────────────── */

export interface SoftProofSnapshot {
  enabled: boolean;
  profile_ref: string | null;
}

export interface GamutWarningSnapshot {
  enabled: boolean;
  mode: string | null;
  threshold: number | null;
  opacity: number | null;
}

export interface ScopesPrefsSnapshot {
  active_tab: string;
  vectorscope?: {
    mode: string;
    zoom: number;
  };
  waveform?: {
    mode: string;
  };
}

export interface ScopesSnapshotPayload {
  schema: 'cms.scopes_snapshot.v1';
  captured_at: string;
  session_id: string;
  input_object_key: string | null;
  adjust_lut_registry_sha256: string | null;
  softproof: SoftProofSnapshot;
  gamut_warning: GamutWarningSnapshot;
  scopes_prefs: ScopesPrefsSnapshot;
  analysis_frame: {
    width: number;
    height: number;
    pixels_rgba8_base64: string;
  };
  derived: {
    histogram_bins_luma: number[] | null;
    histogram_bins_r: number[] | null;
    histogram_bins_g: number[] | null;
    histogram_bins_b: number[] | null;
    vectorscope_density_downsampled: {
      size: number;
      dens_u16le_base64: string;
    } | null;
  };
  pinned_samples: Array<{
    imgX: number;
    imgY: number;
    base: readonly [number, number, number];
    proof: readonly [number, number, number];
    delta: number;
  }>;
}

/* ── Snapshot builder ──────────────────────────────────── */

export interface BuildSnapshotInput {
  pixels: Uint8Array;
  width: number;
  height: number;
  sessionId: string;
  inputObjectKey?: string | null;
  adjustLutRegistrySha256?: string | null;
  softproof: SoftProofSnapshot;
  gamutWarning: GamutWarningSnapshot;
  scopesPrefs: ScopesPrefsSnapshot;
  histogramData: HistogramData | null;
  vectorscopeData: VectorscopeData | null;
  pinnedSamples: readonly PinnedSample[];
}

/* ── Auto-capture on critical drift ───────────────────── */

export interface AutoCaptureInput {
  /** Latest analysis frame — null if no frame available (e.g. admin context) */
  pixels: Uint8Array | null;
  width: number;
  height: number;
  sessionId: string;
  incidentId: string;
  inputObjectKey?: string | null;
  adjustLutRegistrySha256?: string | null;
  softproof: SoftProofSnapshot;
  gamutWarning: GamutWarningSnapshot;
  scopesPrefs: ScopesPrefsSnapshot;
  pinnedSamples: readonly PinnedSample[];
  /** Optional verify context metadata attached to evidence_json */
  verifyContext?: {
    render_id?: string;
    stored_fp?: string;
    computed_fp?: string;
    action_id?: string;
    approval_request_id?: string;
    mismatch_reason_code?: string;
  };
}

/**
 * Auto-capture a scopes snapshot on critical drift / quarantine trigger.
 *
 * Best-effort: failures are swallowed and logged to console.
 * Returns the evidence ID on success, null on failure.
 */
export async function autoCaptureScopesSnapshot(
  input: AutoCaptureInput,
): Promise<string | null> {
  try {
    let histogramData: HistogramData | null = null;
    let vectorscopeData: VectorscopeData | null = null;

    if (input.pixels) {
      histogramData = HistogramComputer.compute(input.pixels, input.width, input.height);
      vectorscopeData = computeVectorscope(input.pixels, 256, 1, 'ycbcr709');
    }

    const snapshot = input.pixels
      ? buildSnapshot({
          pixels: input.pixels,
          width: input.width,
          height: input.height,
          sessionId: input.sessionId,
          inputObjectKey: input.inputObjectKey,
          adjustLutRegistrySha256: input.adjustLutRegistrySha256,
          softproof: input.softproof,
          gamutWarning: input.gamutWarning,
          scopesPrefs: input.scopesPrefs,
          histogramData,
          vectorscopeData,
          pinnedSamples: input.pinnedSamples,
        })
      : {
          schema: 'cms.scopes_snapshot.v1' as const,
          captured_at: new Date().toISOString(),
          session_id: input.sessionId,
          input_object_key: input.inputObjectKey ?? null,
          adjust_lut_registry_sha256: input.adjustLutRegistrySha256 ?? null,
          softproof: input.softproof,
          gamut_warning: input.gamutWarning,
          scopes_prefs: input.scopesPrefs,
          analysis_frame: null,
          derived: {
            histogram_bins_luma: null,
            histogram_bins_r: null,
            histogram_bins_g: null,
            histogram_bins_b: null,
            vectorscope_density_downsampled: null,
          },
          pinned_samples: [],
        };

    // Enrich with verify context if provided
    const evidencePayload = input.verifyContext
      ? { ...snapshot, verify_context: input.verifyContext }
      : snapshot;

    const evidence = await api.cms.createEvidence({
      kind: 'cms_scopes_snapshot',
      subject_type: 'incident',
      subject_id: input.incidentId,
      evidence_json: evidencePayload,
      attest: true,
    });

    // Attach evidence to incident for governance trail
    if (evidence.evidence_id) {
      try {
        await api.cms.attachEvidence(evidence.evidence_id, {
          link_type: 'incident',
          link_id: input.incidentId,
        });
      } catch {
        // Attach failure is non-critical — evidence is already stored
      }
    }

    return evidence.evidence_id ?? null;
  } catch (err) {
    console.error('[autoCaptureScopesSnapshot] best-effort capture failed:', err);
    return null;
  }
}

/* ── Snapshot builder ──────────────────────────────────── */

export function buildSnapshot(input: BuildSnapshotInput): ScopesSnapshotPayload {
  const pixelsB64 = u8ToBase64(input.pixels);

  // Downsample vectorscope density to 128×128 for bounded payload
  let vectorscopePacked: ScopesSnapshotPayload['derived']['vectorscope_density_downsampled'] = null;
  if (input.vectorscopeData) {
    const vs = input.vectorscopeData;
    const outSize = Math.min(128, vs.size);
    const down16 = vs.size > outSize
      ? downsampleDensity(vs.density, vs.size, outSize)
      : new Uint16Array(vs.density.length).map((_, i) => Math.min(65535, vs.density[i]));
    vectorscopePacked = {
      size: outSize,
      dens_u16le_base64: u16ToBase64LE(down16),
    };
  }

  return {
    schema: 'cms.scopes_snapshot.v1',
    captured_at: new Date().toISOString(),
    session_id: input.sessionId,
    input_object_key: input.inputObjectKey ?? null,
    adjust_lut_registry_sha256: input.adjustLutRegistrySha256 ?? null,
    softproof: input.softproof,
    gamut_warning: input.gamutWarning,
    scopes_prefs: input.scopesPrefs,
    analysis_frame: {
      width: input.width,
      height: input.height,
      pixels_rgba8_base64: pixelsB64,
    },
    derived: {
      histogram_bins_luma: input.histogramData ? Array.from(input.histogramData.l) : null,
      histogram_bins_r: input.histogramData ? Array.from(input.histogramData.r) : null,
      histogram_bins_g: input.histogramData ? Array.from(input.histogramData.g) : null,
      histogram_bins_b: input.histogramData ? Array.from(input.histogramData.b) : null,
      vectorscope_density_downsampled: vectorscopePacked,
    },
    pinned_samples: input.pinnedSamples.map((p) => ({
      imgX: p.imgX,
      imgY: p.imgY,
      base: p.base,
      proof: p.proof,
      delta: p.delta,
    })),
  };
}
