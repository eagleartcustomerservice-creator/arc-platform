import type { AsShotWbMultipliers, RawDecodeMetadata, RawLinear16Image } from './types.js';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

type LibRawDecodeResult = {
  width: number;
  height: number;
  rgb16: Buffer;
  metadata?: Record<string, unknown>;
};

type LibRawNative = {
  decode: (
    buffer: Buffer,
    options?: {
      output_color?: number;
      use_camera_wb?: boolean;
      no_auto_bright?: boolean;
    },
  ) => LibRawDecodeResult;
};

let librawNativeCache: LibRawNative | null = null;

function finiteNumberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeWb(wb: { r: number; g: number; b: number; g2?: number }): AsShotWbMultipliers {
  const gRef = wb.g2 && wb.g2 > 0 ? 0.5 * (wb.g + wb.g2) : wb.g;
  const safeG = gRef > 0 ? gRef : 1.0;
  return {
    mR: wb.r / safeG,
    mG: 1.0,
    mB: wb.b / safeG,
  };
}

async function getLibRawNative(): Promise<LibRawNative> {
  if (librawNativeCache) return librawNativeCache;

  const repoRoots = [
    process.cwd(),
    path.resolve(moduleDir, '../../../'),
    path.resolve(moduleDir, '../../../../'),
  ];
  const localNodePaths = repoRoots.flatMap((root) => ([
    path.join(root, 'packages', 'chroma-libraw-native', 'build', 'Release', 'libraw_native.node'),
    path.join(root, 'packages', 'chroma-libraw-native', 'build', 'Release', 'raw_native.node'),
  ]));

  for (const localNodePath of localNodePaths) {
    try {
      const local = require(localNodePath) as LibRawNative;
      if (local && typeof local.decode === 'function') {
        librawNativeCache = local;
        return local;
      }
    } catch {
      // try next local candidate
    }
  }

  const moduleId = '@chroma/libraw-native';
  try {
    const mod = (await import(moduleId)) as Record<string, unknown>;
    const candidate = (mod.default ?? mod) as LibRawNative;
    if (!candidate || typeof candidate.decode !== 'function') {
      throw new Error('decode function missing');
    }
    librawNativeCache = candidate;
    return candidate;
  } catch (error: unknown) {
    throw Object.assign(new Error('LibRaw native addon is unavailable'), {
      code: 'rawDecode.native_unavailable',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function decodeRawToLinear16(rawBytes: Buffer): Promise<RawLinear16Image> {
  const libraw = await getLibRawNative();
  const out = libraw.decode(rawBytes, {
    output_color: 0,
    use_camera_wb: true,
    no_auto_bright: true,
  });

  if (!Number.isFinite(out.width) || out.width <= 0 || !Number.isFinite(out.height) || out.height <= 0) {
    throw Object.assign(new Error('LibRaw returned invalid geometry'), { code: 'rawDecode.bad_geometry' });
  }
  if (!Buffer.isBuffer(out.rgb16)) {
    throw Object.assign(new Error('LibRaw returned non-buffer rgb16 payload'), { code: 'rawDecode.bad_payload' });
  }

  const expectedBytes = out.width * out.height * 3 * 2;
  if (out.rgb16.length !== expectedBytes) {
    throw Object.assign(new Error('LibRaw rgb16 payload length mismatch'), {
      code: 'rawDecode.length_mismatch',
      detail: { expected_bytes: expectedBytes, actual_bytes: out.rgb16.length },
    });
  }

  const pixelsView = new Uint16Array(
    out.rgb16.buffer,
    out.rgb16.byteOffset,
    out.rgb16.byteLength / Uint16Array.BYTES_PER_ELEMENT,
  );

  const metadataObj: Record<string, unknown> =
    out.metadata && typeof out.metadata === 'object' ? out.metadata : {};
  const asShotWb = normalizeWb({
    r: finiteNumberOr(metadataObj.cam_mul_r, 1),
    g: finiteNumberOr(metadataObj.cam_mul_g, 1),
    b: finiteNumberOr(metadataObj.cam_mul_b, 1),
    g2: finiteNumberOr(metadataObj.cam_mul_g2, 0),
  });
  const metadata: RawDecodeMetadata = {
    ...metadataObj,
    as_shot_wb: asShotWb,
  };

  return {
    width: out.width,
    height: out.height,
    channels: 3,
    // Copy out of Node Buffer-backed memory so downstream cannot mutate source buffer by aliasing.
    pixels: new Uint16Array(pixelsView),
    metadata,
  };
}
