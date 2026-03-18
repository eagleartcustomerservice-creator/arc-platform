import { loadRgb16Native } from "./rgb16_native.js";

/**
 * @efos/lcms2-native — Public API
 *
 * Re-exports the native addon bindings and the TS adapter for
 * integration with the EFOS CMM pipeline.
 */

export type Intent = "perceptual" | "relative_colorimetric" | "absolute_colorimetric" | "saturation";
export type Adaptation = "bradford" | "cat02" | "none";

export type TransformCreateArgs = {
  srcProfileBytes: Uint8Array;
  dstProfileBytes: Uint8Array;
  deviceLinkBytes?: Uint8Array;
  intent: Intent;
  blackPointCompensation: boolean;
  adaptation: Adaptation;
  outChannels: number;
};

export type TransformHandle = { _id: number };

export { native } from "./native.js";
export { loadRgb16Native } from "./rgb16_native.js";
export { LcmsNativeCmmAdapter } from "./adapter/lcms_native_adapter.js";
export type { IccTransformSpecV1, CmmSession, TransformHandle as CmmTransformHandle } from "./adapter/lcms_native_adapter.js";
export type { ConvertRgb16Args } from "./rgb16_native.js";

export function convertRgb16(args: import("./rgb16_native.js").ConvertRgb16Args): Buffer | Uint8Array {
  const rgb16 = loadRgb16Native();
  if (typeof rgb16.convertRgb16 !== "function") {
    throw new Error("convertRgb16 is unavailable in loaded native addon");
  }
  return rgb16.convertRgb16(args);
}
