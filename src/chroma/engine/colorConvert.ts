import type { OutputImage, Working16Image } from './types.js';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

type LcmsConvertArgs = {
  rgb16: Buffer;
  width: number;
  height: number;
  srcIccBytes: Buffer;
  dstIccBytes: Buffer;
  intent?: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric' | 'saturation';
  blackPointComp?: boolean;
};

type LcmsNative = {
  convertRgb16: (args: LcmsConvertArgs) => Buffer | Uint8Array;
};

type ProfileRegistry = {
  get: (id: string) => Promise<Buffer | Uint8Array | null> | Buffer | Uint8Array | null;
  getOutputProfile: (recipeObj: unknown) => Promise<Buffer | Uint8Array | null> | Buffer | Uint8Array | null;
};

let lcmsNativeCache: LcmsNative | null = null;

async function getLcmsNative(): Promise<LcmsNative> {
  if (lcmsNativeCache) return lcmsNativeCache;

  const repoRoots = [
    process.cwd(),
    path.resolve(moduleDir, '../../../'),
    path.resolve(moduleDir, '../../../../'),
  ];
  const localNodePaths = repoRoots.map((root) =>
    path.join(root, 'packages', 'lcms2-native', 'build', 'Release', 'lcms2_native.node'),
  );

  for (const localNodePath of localNodePaths) {
    try {
      const local = require(localNodePath) as LcmsNative;
      if (local && typeof local.convertRgb16 === 'function') {
        lcmsNativeCache = local;
        return local;
      }
    } catch {
      // try next local candidate
    }
  }

  const moduleId = '@efos/lcms2-native';
  try {
    const mod = (await import(moduleId)) as Record<string, unknown>;
    const candidate = (mod.default ?? mod) as LcmsNative;
    if (!candidate || typeof candidate.convertRgb16 !== 'function') {
      throw new Error('convertRgb16 function missing');
    }
    lcmsNativeCache = candidate;
    return candidate;
  } catch (error: unknown) {
    throw Object.assign(new Error('LCMS2 native addon is unavailable'), {
      code: 'colorConvert.native_unavailable',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function asBuffer(value: Buffer | Uint8Array | null | undefined, label: string): Buffer {
  if (!value) {
    throw Object.assign(new Error(`${label} is missing`), { code: 'colorConvert.profile_missing', detail: { label } });
  }

  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);

  throw Object.assign(new Error(`${label} is not bytes`), { code: 'colorConvert.profile_invalid', detail: { label } });
}

function getProfileRegistry(): ProfileRegistry {
  const registry = (globalThis as any).EFOS_PROFILE_REGISTRY as ProfileRegistry | undefined;
  if (!registry || typeof registry.get !== 'function' || typeof registry.getOutputProfile !== 'function') {
    throw Object.assign(new Error('EFOS_PROFILE_REGISTRY is not configured'), {
      code: 'colorConvert.profile_registry_missing',
    });
  }
  return registry;
}

export async function convertWorkingToOutput(working: Working16Image, recipeObj: unknown): Promise<OutputImage> {
  if (working.channels !== 3) {
    throw Object.assign(new Error('Only RGB 3-channel conversion is currently supported'), {
      code: 'colorConvert.channels_unsupported',
      detail: { channels: working.channels },
    });
  }

  const registry = getProfileRegistry();
  const lcms = await getLcmsNative();

  const recipe = (recipeObj ?? {}) as {
    working_space?: string;
    output?: {
      render_intent?: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric' | 'saturation';
    };
  };

  const srcIccBytes = asBuffer(await registry.get(String(recipe.working_space ?? '')), 'srcIccBytes');
  const dstIccBytes = asBuffer(await registry.getOutputProfile(recipeObj), 'dstIccBytes');

  const rgb16 = Buffer.from(
    working.pixels.buffer,
    working.pixels.byteOffset,
    working.pixels.byteLength,
  );

  const converted = lcms.convertRgb16({
    rgb16,
    width: working.width,
    height: working.height,
    srcIccBytes,
    dstIccBytes,
    intent: recipe.output?.render_intent ?? 'relative_colorimetric',
    blackPointComp: true,
  });

  const convertedBuffer = Buffer.isBuffer(converted) ? converted : Buffer.from(converted);
  const expectedBytes = working.width * working.height * 3 * 2;
  if (convertedBuffer.length !== expectedBytes) {
    throw Object.assign(new Error('LCMS output length mismatch'), {
      code: 'colorConvert.length_mismatch',
      detail: { expected_bytes: expectedBytes, actual_bytes: convertedBuffer.length },
    });
  }

  const convertedView = new Uint16Array(
    convertedBuffer.buffer,
    convertedBuffer.byteOffset,
    convertedBuffer.byteLength / Uint16Array.BYTES_PER_ELEMENT,
  );

  return {
    width: working.width,
    height: working.height,
    channels: working.channels,
    pixels: new Uint16Array(convertedView),
    outputIccProfile: Buffer.from(dstIccBytes),
  };
}
