/**
 * Optional loader for the minimal node-gyp addon that exposes:
 *   convertRgb16({ rgb16, width, height, srcIccBytes, dstIccBytes, intent, blackPointComp })
 */

import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export type ConvertRgb16Args = {
  rgb16: Buffer;
  width: number;
  height: number;
  srcIccBytes: Buffer;
  dstIccBytes: Buffer;
  intent?: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric' | 'saturation';
  blackPointComp?: boolean;
};

type Rgb16Native = {
  convertRgb16: (args: ConvertRgb16Args) => Buffer | Uint8Array;
};

let cache: Rgb16Native | null = null;

export function loadRgb16Native(): Rgb16Native {
  if (cache) return cache;

  const localPath = path.join(process.cwd(), 'build', 'Release', 'lcms2_native.node');
  try {
    cache = require(localPath) as Rgb16Native;
    return cache;
  } catch {
    const alt = path.join(
      path.dirname(new URL(import.meta.url).pathname),
      '..',
      'build',
      'Release',
      'lcms2_native.node',
    );
    cache = require(alt) as Rgb16Native;
    return cache;
  }
}

