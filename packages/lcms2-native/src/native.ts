/**
 * @efos/lcms2-native — Native addon loader
 *
 * Loads the .node binary from build/Release (cmake-js default output).
 * Falls back to a path relative to this file for when the package is
 * consumed from dist/.
 */

import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);

function loadNative() {
  // cmake-js default output path:
  // <pkg>/build/Release/<target>.node
  const localPath = path.join(process.cwd(), "build", "Release", "efos_lcms2_native.node");
  try {
    return require(localPath);
  } catch {
    // fallback: resolve relative to this file (dist) if invoked elsewhere
    const alt = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "build", "Release", "efos_lcms2_native.node");
    return require(alt);
  }
}

export const native = loadNative() as {
  createTransform(args: {
    srcProfileBytes: Uint8Array;
    dstProfileBytes: Uint8Array;
    deviceLinkBytes?: Uint8Array;
    intent: "perceptual" | "relative_colorimetric" | "absolute_colorimetric" | "saturation";
    blackPointCompensation: boolean;
    adaptation: "bradford" | "cat02" | "none";
    outChannels: number;
  }): { _id: number };

  freeTransform(h: { _id: number }): void;

  convertStripRGBF32ToPlanesF32(args: {
    h: { _id: number };
    w: number;
    hPx: number;
    rgbF32: Float32Array;
    // either provide planar outputs...
    outPlanesF32?: Float32Array[];
    // ...or provide an interleaved output buffer (fast-path, zero-copy)
    outInterleavedF32?: Float32Array;
  }): void;

  createBuiltinProfileBytes(kind: "sRGB" | "LabD50" | "Gray22"): Uint8Array;
};
