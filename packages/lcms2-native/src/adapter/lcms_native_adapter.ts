/**
 * @efos/lcms2-native — LCMS2 CMM Adapter
 *
 * Implements the CmmAdapter session lifecycle using the native LCMS2
 * binding. This adapter is the production-grade replacement for
 * MockCmmAdapter in arc-core/src/efos/cmm/.
 *
 * Session lifecycle:
 *   1. openSession()    — create session ID + engine metadata
 *   2. buildTransform() — load ICC profiles, compile LCMS2 transform
 *   3. convertStrip()   — stream RGB strips → device-plane output
 *   4. closeSession()   — free native resources
 */

import { native } from "../native.js";
import crypto from "crypto";

// ── Types matching EFOS CMM contract ────────────────────────────────────────

export type IccTransformSpecV1 = {
  schema_version: 1;
  source: { profile_sha256: string };
  device: { profile_sha256: string };
  intent: "perceptual" | "relative_colorimetric" | "absolute_colorimetric" | "saturation";
  black_point_compensation: boolean;
  white_point_adaptation?: "bradford" | "cat02" | "none";
  device_link_profile_sha256?: string | null;
  channel_keys: string[]; // must match ChannelSet ordered_channels
};

export type CmmSession = {
  session_id: string;
  engine: { name: string; version: string };
};

export type TransformHandle = {
  transform_id: string;
  transform_sha256: string;
  channel_keys: string[];
  _native: { _id: number };
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function sha256Hex(buf: Uint8Array | string): string {
  const h = crypto.createHash("sha256");
  h.update(buf);
  return h.digest("hex");
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

// ── Interleaved buffer pool ─────────────────────────────────────────────────
// Reuses a single Float32Array per (w, h, N) key to avoid allocating a new
// interleaved buffer on every convertStrip() call. The native addon writes
// directly into this buffer (zero-copy fast-path).

const interleavedPool = new Map<string, Float32Array>();

function getInterleaved(w: number, h: number, n: number): Float32Array {
  const key = `${w}x${h}x${n}`;
  const need = w * h * n;
  const hit = interleavedPool.get(key);
  if (hit && hit.length === need) return hit;
  const buf = new Float32Array(need);
  interleavedPool.set(key, buf);
  return buf;
}

// ── Adapter ─────────────────────────────────────────────────────────────────

export class LcmsNativeCmmAdapter {
  /**
   * Open a new CMM session — lightweight, just generates session metadata.
   * Native LCMS2 resources are allocated per-transform, not per-session.
   */
  async openSession(): Promise<CmmSession> {
    return {
      session_id: id("cmm_sess"),
      engine: { name: "lcms2-native", version: "0.1.0" },
    };
  }

  /**
   * Close a CMM session.
   * Individual transforms should be freed via freeTransform() before closing.
   */
  async closeSession(_session: CmmSession): Promise<void> {
    // No session-level native resources to free.
    // Transform handles must be freed individually.
  }

  /**
   * Build an ICC transform from a spec.
   *
   * Loads source and device ICC profiles via the provided callback,
   * compiles the LCMS2 transform pipeline, and returns a reusable handle.
   *
   * @param args.session    — the open session
   * @param args.spec       — the ICC transform spec
   * @param args.loadProfileBytes — callback to load ICC profile bytes by sha256
   */
  async buildTransform(args: {
    session: CmmSession;
    spec: IccTransformSpecV1;
    loadProfileBytes: (sha256: string) => Promise<Uint8Array>;
  }): Promise<TransformHandle> {
    const { spec, loadProfileBytes } = args;

    const src = await loadProfileBytes(spec.source.profile_sha256);
    const dst = await loadProfileBytes(spec.device.profile_sha256);
    const link = spec.device_link_profile_sha256
      ? await loadProfileBytes(spec.device_link_profile_sha256)
      : undefined;

    const outChannels = spec.channel_keys.length;

    const h = native.createTransform({
      srcProfileBytes: src,
      dstProfileBytes: dst,
      deviceLinkBytes: link,
      intent: spec.intent,
      blackPointCompensation: spec.black_point_compensation,
      adaptation: spec.white_point_adaptation ?? "bradford",
      outChannels,
    });

    const transform_sha256 = sha256Hex(JSON.stringify({
      spec,
      srcProfileSha: sha256Hex(src),
      dstProfileSha: sha256Hex(dst),
      linkProfileSha: link ? sha256Hex(link) : null,
      outChannels,
    }));

    return {
      transform_id: id("cmm_xform"),
      transform_sha256,
      channel_keys: spec.channel_keys,
      _native: h,
    };
  }

  /**
   * Convert a single RGB float strip to device-space channel planes.
   *
   * Uses the interleaved fast-path: LCMS writes directly into a pooled
   * Float32Array (zero native allocation), then we scatter to per-channel
   * planes in JS (V8 optimizes tight loops well).
   *
   * Input: interleaved RGB float32 [R0,G0,B0, R1,G1,B1, ...]
   * Output: one Float32Array per channel in channel_keys order
   *
   * @param args.session    — the open session
   * @param args.transform  — the compiled transform handle
   * @param args.strip      — the RGB strip to convert
   */
  async convertStrip(args: {
    session: CmmSession;
    transform: TransformHandle;
    strip: { w: number; h: number; rgb_f32: Float32Array };
  }): Promise<{ planes_f32: Record<string, Float32Array> }> {
    const { transform, strip } = args;
    const N = transform.channel_keys.length;
    const pixels = strip.w * strip.h;

    // Get pooled interleaved buffer — zero-copy fast-path
    const outInter = getInterleaved(strip.w, strip.h, N);

    // Execute native LCMS2 transform directly into pooled buffer
    native.convertStripRGBF32ToPlanesF32({
      h: transform._native,
      w: strip.w,
      hPx: strip.h,
      rgbF32: strip.rgb_f32,
      outInterleavedF32: outInter,
    });

    // Scatter interleaved → planar in JS
    const planes = Array.from({ length: N }, () => new Float32Array(pixels));
    for (let c = 0; c < N; c++) {
      const dst = planes[c];
      for (let i = 0; i < pixels; i++) {
        dst[i] = outInter[i * N + c];
      }
    }

    // Build keyed result
    const planes_f32: Record<string, Float32Array> = {};
    for (let i = 0; i < N; i++) {
      planes_f32[transform.channel_keys[i]] = planes[i];
    }
    return { planes_f32 };
  }

  /**
   * Free a native transform handle.
   * Must be called when the transform is no longer needed to avoid
   * leaking LCMS2 profiles and transform objects.
   */
  freeTransform(transform: TransformHandle): void {
    native.freeTransform(transform._native);
  }
}
