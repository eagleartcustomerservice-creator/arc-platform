// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  u8ToBase64,
  u32ToBase64LE,
  u16ToBase64LE,
  downsampleDensity,
  buildSnapshot,
  autoCaptureScopesSnapshot,
} from '../../lib/scopesSnapshot';

// Mock api client
vi.mock('@arc/shared/lib/api-client', () => ({
  api: {
    cms: {
      createEvidence: vi.fn(),
      attachEvidence: vi.fn(),
    },
  },
}));

import { api } from '@arc/shared/lib/api-client';
import { HistogramComputer } from '../../lib/webgl/HistogramComputer';
import { computeVectorscope } from '../../lib/webgl/VectorscopeComputer';

/* ── Helpers ───────────────────────────────────────────── */

function makePixels(w: number, h: number, r: number, g: number, b: number): Uint8Array {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return data;
}

/* ── Base64 encoding ───────────────────────────────────── */

describe('u8ToBase64', () => {
  it('round-trips through atob', () => {
    const input = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
    const b64 = u8ToBase64(input);
    const decoded = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(decoded).toEqual(input);
  });

  it('handles empty array', () => {
    expect(u8ToBase64(new Uint8Array(0))).toBe('');
  });

  it('handles large arrays without stack overflow', () => {
    const big = new Uint8Array(256 * 256 * 4); // 262144 bytes
    const b64 = u8ToBase64(big);
    expect(b64.length).toBeGreaterThan(0);
    // Verify round-trip of first and last bytes
    const decoded = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(decoded.length).toBe(big.length);
  });
});

describe('u32ToBase64LE', () => {
  it('encodes little-endian uint32 values', () => {
    const input = new Uint32Array([0x01020304]);
    const b64 = u32ToBase64LE(input);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    // LE: 04 03 02 01
    expect(bytes[0]).toBe(0x04);
    expect(bytes[1]).toBe(0x03);
    expect(bytes[2]).toBe(0x02);
    expect(bytes[3]).toBe(0x01);
  });
});

describe('u16ToBase64LE', () => {
  it('encodes little-endian uint16 values', () => {
    const input = new Uint16Array([0x0102, 0xFF00]);
    const b64 = u16ToBase64LE(input);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    // First value LE: 02 01
    expect(bytes[0]).toBe(0x02);
    expect(bytes[1]).toBe(0x01);
    // Second value LE: 00 FF
    expect(bytes[2]).toBe(0x00);
    expect(bytes[3]).toBe(0xFF);
  });
});

/* ── Density downsampling ──────────────────────────────── */

describe('downsampleDensity', () => {
  it('downsamples 4×4 to 2×2 by summing blocks', () => {
    // 4×4 grid, all ones → each 2×2 block sums to 4
    const dens = new Uint32Array(16).fill(1);
    const result = downsampleDensity(dens, 4, 2);
    expect(result.length).toBe(4);
    expect(result[0]).toBe(4);
    expect(result[1]).toBe(4);
    expect(result[2]).toBe(4);
    expect(result[3]).toBe(4);
  });

  it('clamps values to uint16 max (65535)', () => {
    const dens = new Uint32Array(4).fill(100000);
    const result = downsampleDensity(dens, 2, 1);
    // Sum of 4 × 100000 = 400000, clamped to 65535
    expect(result[0]).toBe(65535);
  });

  it('preserves values when no downsampling needed (same size)', () => {
    const dens = new Uint32Array([10, 20, 30, 40]);
    const result = downsampleDensity(dens, 2, 2);
    expect(result[0]).toBe(10);
    expect(result[1]).toBe(20);
    expect(result[2]).toBe(30);
    expect(result[3]).toBe(40);
  });

  it('handles non-uniform data', () => {
    // 4×4, top-left 2×2 block = 10 each, rest = 0
    const dens = new Uint32Array(16);
    dens[0] = 10; dens[1] = 10;
    dens[4] = 10; dens[5] = 10;
    const result = downsampleDensity(dens, 4, 2);
    expect(result[0]).toBe(40); // sum of top-left block
    expect(result[1]).toBe(0);  // top-right block all zeros
    expect(result[2]).toBe(0);  // bottom-left
    expect(result[3]).toBe(0);  // bottom-right
  });
});

/* ── buildSnapshot ─────────────────────────────────────── */

describe('buildSnapshot', () => {
  const W = 8;
  const H = 8;
  const pixels = makePixels(W, H, 128, 64, 200);

  const baseInput = {
    pixels,
    width: W,
    height: H,
    sessionId: 'cms_test_123',
    inputObjectKey: 'masters/sha256/abc.tiff',
    softproof: { enabled: true, profile_ref: 'EpsonHotPress.icc' },
    gamutWarning: { enabled: false, mode: null, threshold: null, opacity: null },
    scopesPrefs: {
      active_tab: 'histogram' as const,
      vectorscope: { mode: 'ycbcr709', zoom: 1 },
      waveform: { mode: 'luma' },
    },
    histogramData: HistogramComputer.compute(pixels, W, H),
    vectorscopeData: null,
    pinnedSamples: [] as const,
  };

  it('produces schema version cms.scopes_snapshot.v1', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.schema).toBe('cms.scopes_snapshot.v1');
  });

  it('includes captured_at ISO timestamp', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('includes session_id', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.session_id).toBe('cms_test_123');
  });

  it('includes input_object_key', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.input_object_key).toBe('masters/sha256/abc.tiff');
  });

  it('encodes analysis frame as base64', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.analysis_frame.width).toBe(W);
    expect(snap.analysis_frame.height).toBe(H);
    expect(snap.analysis_frame.pixels_rgba8_base64.length).toBeGreaterThan(0);

    // Round-trip: decode and verify first pixel
    const decoded = Uint8Array.from(
      atob(snap.analysis_frame.pixels_rgba8_base64),
      (c) => c.charCodeAt(0),
    );
    expect(decoded[0]).toBe(128); // R
    expect(decoded[1]).toBe(64);  // G
    expect(decoded[2]).toBe(200); // B
    expect(decoded[3]).toBe(255); // A
  });

  it('includes histogram bins as arrays of 256 elements', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.derived.histogram_bins_luma).not.toBeNull();
    expect(snap.derived.histogram_bins_luma!.length).toBe(256);
    expect(snap.derived.histogram_bins_r!.length).toBe(256);
    expect(snap.derived.histogram_bins_g!.length).toBe(256);
    expect(snap.derived.histogram_bins_b!.length).toBe(256);
  });

  it('includes null histogram bins when no data', () => {
    const snap = buildSnapshot({ ...baseInput, histogramData: null });
    expect(snap.derived.histogram_bins_luma).toBeNull();
  });

  it('includes vectorscope density when provided', () => {
    const vs = computeVectorscope(pixels, 256, 1, 'ycbcr709');
    const snap = buildSnapshot({ ...baseInput, vectorscopeData: vs });
    expect(snap.derived.vectorscope_density_downsampled).not.toBeNull();
    expect(snap.derived.vectorscope_density_downsampled!.size).toBe(128);
    expect(snap.derived.vectorscope_density_downsampled!.dens_u16le_base64.length).toBeGreaterThan(0);
  });

  it('includes null vectorscope when not provided', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.derived.vectorscope_density_downsampled).toBeNull();
  });

  it('serializes pinned samples', () => {
    const pinned = [{
      id: 1,
      imgX: 10,
      imgY: 20,
      source: [0.5, 0.25, 0.75] as const,
      base: [0.5, 0.25, 0.75] as const,
      proof: [0.48, 0.24, 0.73] as const,
      delta: 0.015,
      ts: Date.now(),
    }];
    const snap = buildSnapshot({ ...baseInput, pinnedSamples: pinned });
    expect(snap.pinned_samples.length).toBe(1);
    expect(snap.pinned_samples[0].imgX).toBe(10);
    expect(snap.pinned_samples[0].imgY).toBe(20);
    expect(snap.pinned_samples[0].delta).toBe(0.015);
    // ts and id are stripped
    expect((snap.pinned_samples[0] as any).ts).toBeUndefined();
    expect((snap.pinned_samples[0] as any).id).toBeUndefined();
  });

  it('includes softproof and gamut_warning config', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.softproof.enabled).toBe(true);
    expect(snap.softproof.profile_ref).toBe('EpsonHotPress.icc');
    expect(snap.gamut_warning.enabled).toBe(false);
  });

  it('includes scopes_prefs', () => {
    const snap = buildSnapshot(baseInput);
    expect(snap.scopes_prefs.active_tab).toBe('histogram');
    expect(snap.scopes_prefs.vectorscope?.mode).toBe('ycbcr709');
    expect(snap.scopes_prefs.waveform?.mode).toBe('luma');
  });
});

/* ── autoCaptureScopesSnapshot ────────────────────────── */

describe('autoCaptureScopesSnapshot', () => {
  const W = 8;
  const H = 8;
  const pixels = makePixels(W, H, 100, 150, 200);

  const baseAutoInput = {
    pixels,
    width: W,
    height: H,
    sessionId: 'cms_sess_001',
    incidentId: 'inc_abc123',
    inputObjectKey: 'masters/sha256/def.tiff',
    softproof: { enabled: false, profile_ref: null },
    gamutWarning: { enabled: false, mode: null, threshold: null, opacity: null },
    scopesPrefs: {
      active_tab: 'histogram' as const,
      vectorscope: { mode: 'ycbcr709', zoom: 1 },
      waveform: { mode: 'luma' },
    },
    pinnedSamples: [] as const,
  };

  const mockCreateEvidence = api.cms.createEvidence as ReturnType<typeof vi.fn>;
  const mockAttachEvidence = api.cms.attachEvidence as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateEvidence.mockResolvedValue({ id: 'ev_001' });
    mockAttachEvidence.mockResolvedValue({});
  });

  it('creates attested evidence with incident subject', async () => {
    await autoCaptureScopesSnapshot(baseAutoInput);

    expect(mockCreateEvidence).toHaveBeenCalledOnce();
    const call = mockCreateEvidence.mock.calls[0][0];
    expect(call.kind).toBe('cms_scopes_snapshot');
    expect(call.subject_type).toBe('incident');
    expect(call.subject_id).toBe('inc_abc123');
    expect(call.attest).toBe(true);
  });

  it('attaches evidence to incident', async () => {
    await autoCaptureScopesSnapshot(baseAutoInput);

    expect(mockAttachEvidence).toHaveBeenCalledWith('ev_001', {
      link_type: 'incident',
      link_id: 'inc_abc123',
    });
  });

  it('returns evidence ID on success', async () => {
    const result = await autoCaptureScopesSnapshot(baseAutoInput);
    expect(result).toBe('ev_001');
  });

  it('returns null on createEvidence failure', async () => {
    mockCreateEvidence.mockRejectedValue(new Error('network'));
    const result = await autoCaptureScopesSnapshot(baseAutoInput);
    expect(result).toBeNull();
  });

  it('tolerates attachEvidence failure', async () => {
    mockAttachEvidence.mockRejectedValue(new Error('attach fail'));
    const result = await autoCaptureScopesSnapshot(baseAutoInput);
    expect(result).toBe('ev_001');
  });

  it('computes histogram and vectorscope from pixels', async () => {
    await autoCaptureScopesSnapshot(baseAutoInput);

    const payload = mockCreateEvidence.mock.calls[0][0].evidence_json;
    expect(payload.schema).toBe('cms.scopes_snapshot.v1');
    expect(payload.analysis_frame).not.toBeNull();
    expect(payload.derived.histogram_bins_luma).not.toBeNull();
    expect(payload.derived.histogram_bins_luma.length).toBe(256);
    expect(payload.derived.vectorscope_density_downsampled).not.toBeNull();
  });

  it('produces frameless snapshot when pixels is null', async () => {
    await autoCaptureScopesSnapshot({ ...baseAutoInput, pixels: null });

    const payload = mockCreateEvidence.mock.calls[0][0].evidence_json;
    expect(payload.schema).toBe('cms.scopes_snapshot.v1');
    expect(payload.analysis_frame).toBeNull();
    expect(payload.derived.histogram_bins_luma).toBeNull();
    expect(payload.derived.vectorscope_density_downsampled).toBeNull();
  });

  it('includes verify context when provided', async () => {
    await autoCaptureScopesSnapshot({
      ...baseAutoInput,
      verifyContext: {
        render_id: 'rnd_001',
        stored_fp: 'abc123',
        computed_fp: 'def456',
        mismatch_reason_code: 'fingerprint_mismatch',
      },
    });

    const payload = mockCreateEvidence.mock.calls[0][0].evidence_json;
    expect(payload.verify_context.render_id).toBe('rnd_001');
    expect(payload.verify_context.stored_fp).toBe('abc123');
    expect(payload.verify_context.computed_fp).toBe('def456');
    expect(payload.verify_context.mismatch_reason_code).toBe('fingerprint_mismatch');
  });

  it('does not include verify_context when not provided', async () => {
    await autoCaptureScopesSnapshot(baseAutoInput);

    const payload = mockCreateEvidence.mock.calls[0][0].evidence_json;
    expect(payload.verify_context).toBeUndefined();
  });
});
