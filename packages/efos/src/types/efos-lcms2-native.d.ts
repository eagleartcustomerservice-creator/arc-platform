/**
 * Ambient type declarations for @efos/lcms2-native.
 *
 * The actual package lives at packages/lcms2-native/ outside rootDir.
 * We re-declare the public surface here so src/ code can import types
 * without escaping rootDir at compile time.
 *
 * Keep in sync with packages/lcms2-native/index.d.ts.
 */

declare module '@efos/lcms2-native' {
  /** lcms2 rendering intent codes */
  export type Intent =
    | 'perceptual'
    | 'relative_colorimetric'
    | 'saturation'
    | 'absolute_colorimetric';

  /** Chromatic adaptation algorithm used when building the transform */
  export type Adaptation = 'bradford' | 'cat02' | 'none';

  /** Arguments to createTransform() */
  export interface TransformCreateArgs {
    /** sRGB (or other source) ICC profile bytes */
    srcProfileBytes: Uint8Array;
    /** Destination ICC profile bytes */
    dstProfileBytes: Uint8Array;
    /** Optional device link ICC profile bytes (src/dst are ignored when provided) */
    deviceLinkBytes?: Uint8Array;
    /** Number of output ink channels (validated against dstProfile) */
    outChannels: number;
    /** Rendering intent */
    intent: Intent;
    /** Apply black-point compensation */
    blackPointCompensation: boolean;
    /** Chromatic adaptation method */
    adaptation: Adaptation;
  }

  /** Opaque handle returned by createTransform().  Do not inspect _id directly. */
  export interface TransformHandle {
    readonly _id: number;
  }

  /** Arguments to convertStripRGBF32ToPlanesF32() */
  export interface ConvertStripArgs {
    /** Handle from createTransform() */
    h: TransformHandle;
    /** Strip width in pixels */
    w: number;
    /** Strip height in pixels */
    hPx: number;
    /**
     * Interleaved RGB float input.  Length must equal w × hPx × 3.
     * Values in [0, 1].
     */
    rgbF32: Float32Array;
    /**
     * Pre-allocated output planes — one Float32Array per ink channel.
     * Length of each plane must equal w × hPx.
     */
    outPlanesF32: Float32Array[];
  }

  /**
   * Build a colour transform from src → dst profile.
   *
   * @throws {Error} code=cmm.profile_invalid      — malformed ICC bytes
   * @throws {Error} code=cmm.transform_build_failed — lcms2 rejected params
   * @throws {Error} code=cmm.channel_count_mismatch — outChannels ≠ profile channels
   */
  export function createTransform(args: TransformCreateArgs): TransformHandle;

  /**
   * Release a transform and its associated lcms2 resources.
   *
   * @throws {Error} code=cmm.handle_invalid — handle already freed or invalid
   */
  export function freeTransform(h: TransformHandle): void;

  /**
   * Convert an interleaved RGB F32 strip to per-channel planar F32 output.
   *
   * @throws {Error} code=cmm.handle_invalid          — bad / freed handle
   * @throws {Error} code=cmm.channel_count_mismatch  — outPlanesF32.length ≠ outChannels
   * @throws {Error} code=cmm.buffer_size_mismatch     — rgbF32 or plane size wrong
   * @throws {Error} code=cmm.convert_failed           — lcms2 runtime error
   */
  export function convertStripRGBF32ToPlanesF32(args: ConvertStripArgs): void;
}
