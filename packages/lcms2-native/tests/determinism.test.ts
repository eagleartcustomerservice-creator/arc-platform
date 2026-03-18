/**
 * @efos/lcms2-native — Determinism regression tests
 *
 * Tests use built-in LCMS2 profile generation (sRGB, LabD50, Gray22)
 * so no external ICC files are needed.
 *
 * Key assertions:
 *   1. Same input + same profiles → identical output checksum
 *   2. Bad plane counts → fast error (no silent corruption)
 *   3. Interleaved fast-path matches planar path (checksum parity)
 *   4. Channel count mismatch fails at transform creation (OS-grade invariant)
 */

import { describe, it, expect } from "vitest";
import { native } from "../src/native.js";
import { makeRgbStrip, planesF32ToU16LEBytes, sha256Hex } from "./test_utils.js";

describe("@efos/lcms2-native determinism", () => {
  it("same input + same built profiles => same output checksum", () => {
    const w = 64, h = 32;
    const rgb = makeRgbStrip(w, h);

    const src = native.createBuiltinProfileBytes("sRGB");
    const dst = native.createBuiltinProfileBytes("LabD50");

    const handle = native.createTransform({
      srcProfileBytes: src,
      dstProfileBytes: dst,
      intent: "relative_colorimetric",
      blackPointCompensation: true,
      adaptation: "bradford",
      outChannels: 3,
    });

    // Run the transform twice with the same input
    const planes1 = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    native.convertStripRGBF32ToPlanesF32({ h: handle, w, hPx: h, rgbF32: rgb, outPlanesF32: planes1 });

    const planes2 = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    native.convertStripRGBF32ToPlanesF32({ h: handle, w, hPx: h, rgbF32: rgb, outPlanesF32: planes2 });

    // Quantize to u16 and hash — must be identical
    const bytes1 = planesF32ToU16LEBytes(planes1);
    const bytes2 = planesF32ToU16LEBytes(planes2);

    expect(sha256Hex(bytes1)).toEqual(sha256Hex(bytes2));

    native.freeTransform(handle);
  });

  it("bad plane counts fails fast", () => {
    const w = 16, h = 8;
    const rgb = makeRgbStrip(w, h);
    const src = native.createBuiltinProfileBytes("sRGB");
    const dst = native.createBuiltinProfileBytes("LabD50");

    const handle = native.createTransform({
      srcProfileBytes: src,
      dstProfileBytes: dst,
      intent: "relative_colorimetric",
      blackPointCompensation: false,
      adaptation: "bradford",
      outChannels: 3,
    });

    // Pass wrong number of output planes (1 instead of 3)
    const wrongPlanes = [new Float32Array(w * h)];
    expect(() => {
      native.convertStripRGBF32ToPlanesF32({
        h: handle,
        w,
        hPx: h,
        rgbF32: rgb,
        outPlanesF32: wrongPlanes as any,
      });
    }).toThrow();

    native.freeTransform(handle);
  });

  it("interleaved fast-path matches planar path (quantized checksum)", () => {
    const w = 64, h = 32;
    const rgb = makeRgbStrip(w, h);
    const src = native.createBuiltinProfileBytes("sRGB");
    const dst = native.createBuiltinProfileBytes("LabD50");

    const handle = native.createTransform({
      srcProfileBytes: src,
      dstProfileBytes: dst,
      intent: "relative_colorimetric",
      blackPointCompensation: true,
      adaptation: "bradford",
      outChannels: 3,
    });

    // Path A: planar only (current default behavior)
    const planesPlanar = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    native.convertStripRGBF32ToPlanesF32({
      h: handle, w, hPx: h, rgbF32: rgb,
      outPlanesF32: planesPlanar,
    });

    // Path B: interleaved fast-path + scatter to planes
    const outInter = new Float32Array(w * h * 3);
    const planesFromInter = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    native.convertStripRGBF32ToPlanesF32({
      h: handle, w, hPx: h, rgbF32: rgb,
      outInterleavedF32: outInter,
      outPlanesF32: planesFromInter,
    });

    // Both paths must produce identical quantized checksums
    const a = sha256Hex(planesF32ToU16LEBytes(planesPlanar));
    const b = sha256Hex(planesF32ToU16LEBytes(planesFromInter));
    expect(a).toEqual(b);

    native.freeTransform(handle);
  });

  it("channel count mismatch fails at transform creation", () => {
    const src = native.createBuiltinProfileBytes("sRGB");
    const dst = native.createBuiltinProfileBytes("LabD50"); // 3 channels (Lab)

    // Declare outChannels=4 but dst profile is 3-channel Lab → must throw
    expect(() => {
      native.createTransform({
        srcProfileBytes: src,
        dstProfileBytes: dst,
        intent: "relative_colorimetric",
        blackPointCompensation: false,
        adaptation: "bradford",
        outChannels: 4,
      });
    }).toThrow();
  });
});
