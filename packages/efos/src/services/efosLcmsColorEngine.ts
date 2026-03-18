/**
 * EFOS LittleCMS Color Engine — Three-Layer ICC Color Management
 *
 * Production-grade color management engine using LittleCMS (via lcms-wasm).
 * Implements the EFOS three-layer color architecture:
 *
 *   Layer 1 — Working Space: Adobe RGB (1998) — fixed, system-wide default
 *   Layer 2 — Input Normalization: Embedded source ICC → AdobeRGB (working)
 *   Layer 3 — Output/Media: AdobeRGB → Device ICC (printer + substrate)
 *
 * Transform chain per pixel:
 *   Source ICC (embedded) → AdobeRGB (working) → Device ICC (printer+substrate)
 *
 * Key design decisions:
 *   - Single LittleCMS WASM instance shared across all transforms
 *   - Working space profile (AdobeRGB) is the fixed center — never changes
 *   - Input normalization transform is created on-demand per source profile
 *   - Output device transform is created when a media profile is assigned
 *   - 16-bit precision throughout (Uint16Array in/out)
 *   - Deterministic: same input + same profiles + same intent = same output
 *   - Black point compensation always enabled (archival quality)
 *   - Mismatch detection: reports when source ICC ≠ AdobeRGB
 *
 * Implements ColorTransformEngine interface from efosRip types.
 */

import crypto from 'node:crypto';
import type { ColorTransformEngine } from '../types/efosRip.js';

// ── Types ───────────────────────────────────────────────────────

/** lcms-wasm module interface (dynamically loaded) */
interface LcmsModule {
  cmsOpenProfileFromMem(data: Uint8Array, len: number): number;
  cmsCreate_sRGBProfile(): number;
  cmsCloseProfile(handle: number): void;
  cmsCreateTransform(
    input: number, inputFmt: number,
    output: number, outputFmt: number,
    intent: number, flags: number,
  ): number;
  cmsDeleteTransform(handle: number): void;
  cmsDoTransform(handle: number, input: Uint16Array | Uint8ClampedArray, pixelCount: number): Uint16Array | Uint8ClampedArray;
  cmsFormatterForColorspaceOfProfile(profile: number, bytesPerElement: number, isFloat: boolean): number;
  cmsGetProfileInfoASCII(profile: number, info: number, lang: string, country: string): string;
  cmsGetColorSpaceASCII(profile: number): string;

  // Constants
  INTENT_PERCEPTUAL: number;
  INTENT_RELATIVE_COLORIMETRIC: number;
  INTENT_SATURATION: number;
  INTENT_ABSOLUTE_COLORIMETRIC: number;
  cmsFLAGS_NOCACHE: number;
  cmsFLAGS_HIGHRESPRECALC: number;
  cmsFLAGS_NOOPTIMIZE: number;
  cmsFLAGS_BLACKPOINTCOMPENSATION: number;
  cmsInfoDescription: number;
}

/** Rendering intent names → lcms constants */
const INTENT_MAP: Record<string, keyof LcmsModule> = {
  perceptual: 'INTENT_PERCEPTUAL',
  relative_colorimetric: 'INTENT_RELATIVE_COLORIMETRIC',
  saturation: 'INTENT_SATURATION',
  absolute_colorimetric: 'INTENT_ABSOLUTE_COLORIMETRIC',
};

// ── Configuration ────────────────────────────────────────────────

export interface LcmsColorEngineConfig {
  /** Working space profile bytes (.icc file — must be Adobe RGB 1998 or equivalent) */
  workingSpaceIcc: Buffer;
  /** Device/output profile bytes (optional — media ICC for printer+substrate) */
  deviceProfileIcc?: Buffer;
  /** Default gray profile bytes (Generic Gray Gamma 2.2 — for grayscale sources without embedded ICC) */
  grayProfileIcc?: Buffer;
  /** Rendering intent for normalization transform (default: relative_colorimetric) */
  normalizationIntent?: string;
  /** Rendering intent for output transform (default: relative_colorimetric) */
  outputIntent?: string;
  /** Enable black point compensation (default: true) */
  blackPointComp?: boolean;
  /** Use high-resolution precalc (default: true) */
  highResPrecalc?: boolean;
}

// ── Profile Mismatch Detection ──────────────────────────────────

export interface ProfileMismatchInfo {
  /** Whether the source ICC matches the working space */
  matches_working_space: boolean;
  /** Source profile description (from ICC header) */
  source_profile_name: string;
  /** Source profile color space */
  source_color_space: string;
  /** Working space profile description */
  working_space_name: string;
  /** Working space color space */
  working_space_color_space: string;
  /** SHA-256 of source profile bytes */
  source_profile_sha256: string;
  /** SHA-256 of working space profile bytes */
  working_space_sha256: string;
}

// ── Engine ───────────────────────────────────────────────────────

export class LcmsColorEngine implements ColorTransformEngine {
  private lcms: LcmsModule | null = null;
  private config: LcmsColorEngineConfig;

  // Profile handles (owned, must be closed)
  private workingSpaceHandle = 0;        // AdobeRGB — the fixed center
  private deviceProfileHandle = 0;       // Media ICC (printer+substrate)
  private grayProfileHandle = 0;         // Generic Gray Gamma 2.2 (default gray source)

  // Transform handles
  // Normalization: source → working space (created on-demand per source profile)
  private normXform16Handle = 0;
  private normXform8Handle = 0;
  private normSourceHandle = 0;          // handle to the source profile used for normalization
  private normSourceSha256 = '';         // SHA-256 of source profile bytes (cache key)
  private normSourceIsGray = false;      // whether the cached normalization source is a Gray profile

  // Gray→Working Space: persistent transforms for the default gray profile
  // (created at init if grayProfileIcc provided; used for grayscale sources without embedded ICC)
  private gray2wsXform16Handle = 0;
  private gray2wsXform8Handle = 0;

  // Output: working space → device (created at init if deviceProfileIcc provided)
  private outputXform16Handle = 0;
  private outputXform8Handle = 0;

  // Working space identity — SHA-256 of the working space ICC bytes
  private workingSpaceSha256 = '';

  private initialized = false;

  constructor(config: LcmsColorEngineConfig) {
    this.config = config;
  }

  /**
   * Lazily initialize the WASM module, open the working space profile,
   * and optionally create the output device transform.
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    // Dynamic import — lcms-wasm is ESM-only
    const { instantiate } = await import('lcms-wasm');
    this.lcms = (await instantiate()) as unknown as LcmsModule;

    const lcms = this.lcms;

    // ── Open working space profile (AdobeRGB — the fixed center) ──
    const wsArr = new Uint8Array(this.config.workingSpaceIcc);
    this.workingSpaceHandle = lcms.cmsOpenProfileFromMem(wsArr, wsArr.byteLength);
    if (!this.workingSpaceHandle) {
      throw new Error('LcmsColorEngine: failed to open working space ICC profile');
    }
    this.workingSpaceSha256 = crypto.createHash('sha256').update(this.config.workingSpaceIcc).digest('hex');

    // ── Open default gray profile (Generic Gray Gamma 2.2 — if provided) ──
    if (this.config.grayProfileIcc) {
      const grayArr = new Uint8Array(this.config.grayProfileIcc);
      this.grayProfileHandle = lcms.cmsOpenProfileFromMem(grayArr, grayArr.byteLength);
      if (!this.grayProfileHandle) {
        throw new Error('LcmsColorEngine: failed to open Gray Gamma 2.2 ICC profile');
      }
      this._createGrayToWorkingSpaceTransforms();
    }

    // ── Open device/media profile (if provided) ──
    if (this.config.deviceProfileIcc) {
      const devArr = new Uint8Array(this.config.deviceProfileIcc);
      this.deviceProfileHandle = lcms.cmsOpenProfileFromMem(devArr, devArr.byteLength);
      if (!this.deviceProfileHandle) {
        throw new Error('LcmsColorEngine: failed to open device/media ICC profile');
      }
      this._createOutputTransforms();
    }

    this.initialized = true;
  }

  /**
   * Detect whether the source image's embedded ICC profile matches
   * the working space (AdobeRGB). Returns a mismatch info object.
   *
   * This is used by the pipeline to notify users when their source
   * profile differs from the system working space.
   */
  async detectProfileMismatch(sourceIccBytes: Buffer): Promise<ProfileMismatchInfo> {
    await this.init();
    const lcms = this.lcms!;

    const sourceSha256 = crypto.createHash('sha256').update(sourceIccBytes).digest('hex');
    const matchesByHash = sourceSha256 === this.workingSpaceSha256;

    // Open source profile temporarily to read metadata
    const srcArr = new Uint8Array(sourceIccBytes);
    const srcHandle = lcms.cmsOpenProfileFromMem(srcArr, srcArr.byteLength);
    if (!srcHandle) {
      return {
        matches_working_space: false,
        source_profile_name: 'unreadable',
        source_color_space: 'unknown',
        working_space_name: lcms.cmsGetProfileInfoASCII(this.workingSpaceHandle, lcms.cmsInfoDescription, 'en', 'US'),
        working_space_color_space: lcms.cmsGetColorSpaceASCII(this.workingSpaceHandle),
        source_profile_sha256: sourceSha256,
        working_space_sha256: this.workingSpaceSha256,
      };
    }

    const info: ProfileMismatchInfo = {
      matches_working_space: matchesByHash,
      source_profile_name: lcms.cmsGetProfileInfoASCII(srcHandle, lcms.cmsInfoDescription, 'en', 'US'),
      source_color_space: lcms.cmsGetColorSpaceASCII(srcHandle),
      working_space_name: lcms.cmsGetProfileInfoASCII(this.workingSpaceHandle, lcms.cmsInfoDescription, 'en', 'US'),
      working_space_color_space: lcms.cmsGetColorSpaceASCII(this.workingSpaceHandle),
      source_profile_sha256: sourceSha256,
      working_space_sha256: this.workingSpaceSha256,
    };

    lcms.cmsCloseProfile(srcHandle);
    return info;
  }

  /**
   * Set or replace the device/media ICC profile (Layer 3).
   *
   * This is called when the user selects a media profile for the
   * printer+substrate combination. Does NOT affect the working space.
   */
  async setDeviceProfile(deviceIccBytes: Buffer): Promise<void> {
    await this.init();
    const lcms = this.lcms!;

    // Close existing device profile + output transforms
    this._destroyOutputTransforms();

    const devArr = new Uint8Array(deviceIccBytes);
    this.deviceProfileHandle = lcms.cmsOpenProfileFromMem(devArr, devArr.byteLength);
    if (!this.deviceProfileHandle) {
      throw new Error('LcmsColorEngine: failed to open device/media ICC profile');
    }

    this._createOutputTransforms();
  }

  /**
   * Apply the full three-layer color transform to a pixel buffer.
   *
   * Transform chain:
   *   1. If source ICC provided and ≠ working space: normalize (source → AdobeRGB)
   *      - RGB source ICC: standard 3ch → 3ch transform
   *      - Gray source ICC: extract R channel, 1ch → 3ch Gray→AdobeRGB transform
   *   2. If no embedded ICC but source was grayscale: use default gray profile
   *   3. If device profile present: output transform (AdobeRGB → device)
   *   4. If neither: identity pass-through
   *
   * Supports both 8-bit and 16-bit input (detected from buffer size).
   */
  async transform(
    pixels: Buffer,
    width: number,
    height: number,
    channels: number,
    context?: { iccProfile?: Buffer; sourceColorSpace?: 'rgb' | 'gray' },
  ): Promise<Buffer> {
    await this.init();

    const pixelCount = width * height;
    const bytesPerPixel = pixels.length / pixelCount;
    const is16bit = bytesPerPixel === channels * 2;

    let current = pixels;

    // ── Layer 2: Input normalization (source → working space) ──
    if (context?.iccProfile && context.iccProfile.length > 0) {
      const sourceSha = crypto.createHash('sha256').update(context.iccProfile).digest('hex');

      // Only normalize if source ≠ working space
      if (sourceSha !== this.workingSpaceSha256) {
        await this._ensureNormalizationTransform(context.iccProfile, sourceSha);

        // If the source ICC is a Gray profile, use the gray→RGB normalization path
        if (this.normSourceIsGray) {
          current = this._applyGrayNormalization(current, pixelCount, channels, is16bit, this.normXform16Handle, this.normXform8Handle);
        } else {
          current = this._applyTransform(
            current,
            pixelCount,
            channels,
            is16bit,
            this.normXform16Handle,
            this.normXform8Handle,
          );
        }
      }
      // else: source = working space, no normalization needed
    } else if (context?.sourceColorSpace === 'gray' && this.grayProfileHandle && this.gray2wsXform16Handle) {
      // Grayscale source without embedded ICC — use default Gray Gamma 2.2 profile
      current = this._applyGrayNormalization(current, pixelCount, channels, is16bit, this.gray2wsXform16Handle, this.gray2wsXform8Handle);
    }

    // ── Layer 3: Output transform (working space → device) ──
    if (this.deviceProfileHandle && this.outputXform16Handle) {
      current = this._applyTransform(
        current,
        pixelCount,
        channels,
        is16bit,
        this.outputXform16Handle,
        this.outputXform8Handle,
      );
    }

    return current;
  }

  /**
   * Transform a 16-bit RGB strip through the full three-layer chain.
   *
   * Direct strip-level API for the tile streaming pipeline.
   * If sourceIcc is provided and differs from working space, normalizes first.
   * For grayscale sources: extracts R channel, applies Gray→AdobeRGB, outputs 3ch.
   * Then applies output transform if a device profile is set.
   */
  async transformStrip16(
    strip: Uint16Array,
    pixelCount: number,
    sourceIcc?: Buffer,
    sourceColorSpace?: 'rgb' | 'gray',
  ): Promise<Uint16Array> {
    await this.init();
    const lcms = this.lcms!;
    let current = strip;

    // Layer 2: Normalize if needed
    if (sourceIcc && sourceIcc.length > 0) {
      const sha = crypto.createHash('sha256').update(sourceIcc).digest('hex');
      if (sha !== this.workingSpaceSha256) {
        await this._ensureNormalizationTransform(sourceIcc, sha);

        if (this.normSourceIsGray) {
          // Gray source ICC: extract R channel (1ch) → Gray→AdobeRGB transform → 3ch output
          current = this._applyGrayNormStrip16(current, pixelCount, this.normXform16Handle);
        } else {
          current = lcms.cmsDoTransform(this.normXform16Handle, current, pixelCount) as Uint16Array;
        }
      }
    } else if (sourceColorSpace === 'gray' && this.grayProfileHandle && this.gray2wsXform16Handle) {
      // Grayscale source without embedded ICC — use default Gray Gamma 2.2
      current = this._applyGrayNormStrip16(current, pixelCount, this.gray2wsXform16Handle);
    }

    // Layer 3: Output transform
    if (this.deviceProfileHandle && this.outputXform16Handle) {
      current = lcms.cmsDoTransform(this.outputXform16Handle, current, pixelCount) as Uint16Array;
    }

    return current;
  }

  /**
   * Get profile metadata for logging/attestation — three-layer info.
   * Includes active rendering intents for each layer and gray profile status.
   */
  getProfileInfo(): {
    working_space_name: string;
    working_space_colorspace: string;
    device_name: string;
    device_colorspace: string;
    normalization_source_name: string;
    normalization_active: boolean;
    normalization_intent: string;
    output_active: boolean;
    output_intent: string;
    gray_profile_name: string;
    gray_profile_active: boolean;
  } {
    if (!this.lcms || !this.initialized) {
      return {
        working_space_name: 'uninitialized',
        working_space_colorspace: 'unknown',
        device_name: 'none',
        device_colorspace: 'unknown',
        normalization_source_name: 'none',
        normalization_active: false,
        normalization_intent: this.config.normalizationIntent ?? 'relative_colorimetric',
        output_active: false,
        output_intent: this.config.outputIntent ?? 'relative_colorimetric',
        gray_profile_name: 'none',
        gray_profile_active: false,
      };
    }
    const lcms = this.lcms;
    return {
      working_space_name: lcms.cmsGetProfileInfoASCII(this.workingSpaceHandle, lcms.cmsInfoDescription, 'en', 'US'),
      working_space_colorspace: lcms.cmsGetColorSpaceASCII(this.workingSpaceHandle),
      device_name: this.deviceProfileHandle
        ? lcms.cmsGetProfileInfoASCII(this.deviceProfileHandle, lcms.cmsInfoDescription, 'en', 'US')
        : 'none',
      device_colorspace: this.deviceProfileHandle
        ? lcms.cmsGetColorSpaceASCII(this.deviceProfileHandle)
        : 'unknown',
      normalization_source_name: this.normSourceHandle
        ? lcms.cmsGetProfileInfoASCII(this.normSourceHandle, lcms.cmsInfoDescription, 'en', 'US')
        : 'none',
      normalization_active: this.normXform16Handle !== 0,
      normalization_intent: this.config.normalizationIntent ?? 'relative_colorimetric',
      output_active: this.outputXform16Handle !== 0,
      output_intent: this.config.outputIntent ?? 'relative_colorimetric',
      gray_profile_name: this.grayProfileHandle
        ? lcms.cmsGetProfileInfoASCII(this.grayProfileHandle, lcms.cmsInfoDescription, 'en', 'US')
        : 'none',
      gray_profile_active: this.gray2wsXform16Handle !== 0,
    };
  }

  /** Get the working space SHA-256 (for external comparison) */
  getWorkingSpaceSha256(): string {
    return this.workingSpaceSha256;
  }

  /** Get the active rendering intents */
  getIntents(): { normalizationIntent: string; outputIntent: string } {
    return {
      normalizationIntent: this.config.normalizationIntent ?? 'relative_colorimetric',
      outputIntent: this.config.outputIntent ?? 'relative_colorimetric',
    };
  }

  /**
   * Update rendering intents and rebuild output transform.
   *
   * This allows per-job intent override without reconstructing the engine.
   * The normalization transform is rebuilt lazily on next transform call
   * (since it depends on the source profile which varies per image).
   * The output transform is rebuilt immediately if a device profile is loaded.
   */
  async setIntents(intents: {
    normalizationIntent?: string;
    outputIntent?: string;
  }): Promise<void> {
    const changed =
      (intents.normalizationIntent && intents.normalizationIntent !== this.config.normalizationIntent) ||
      (intents.outputIntent && intents.outputIntent !== this.config.outputIntent);

    if (!changed) return;

    if (intents.normalizationIntent) {
      this.config.normalizationIntent = intents.normalizationIntent;
      // Invalidate cached normalization transform — will be rebuilt on next transform()
      this._destroyNormalizationTransforms();
    }

    if (intents.outputIntent) {
      this.config.outputIntent = intents.outputIntent;
      // Rebuild output transform immediately if device profile is loaded
      if (this.initialized && this.deviceProfileHandle) {
        // Close old output transforms but keep the device profile handle
        if (this.outputXform16Handle) {
          this.lcms!.cmsDeleteTransform(this.outputXform16Handle);
          this.outputXform16Handle = 0;
        }
        if (this.outputXform8Handle) {
          this.lcms!.cmsDeleteTransform(this.outputXform8Handle);
          this.outputXform8Handle = 0;
        }
        this._createOutputTransforms();
      }
    }
  }

  /** Check if a device/media profile is currently assigned */
  hasDeviceProfile(): boolean {
    return this.deviceProfileHandle !== 0;
  }

  /** Check if a default gray profile is loaded */
  hasGrayProfile(): boolean {
    return this.grayProfileHandle !== 0;
  }

  /**
   * Release all LittleCMS handles.
   * Must be called when the engine is no longer needed.
   */
  destroy(): void {
    if (!this.lcms) return;

    this._destroyNormalizationTransforms();
    this._destroyOutputTransforms();
    this._destroyGrayTransforms();

    if (this.workingSpaceHandle) {
      this.lcms.cmsCloseProfile(this.workingSpaceHandle);
      this.workingSpaceHandle = 0;
    }

    this.initialized = false;
  }

  // ── Private: Transform creation ────────────────────────────────

  /**
   * Ensure the normalization transform (source → working space) is
   * built for the given source profile. Uses SHA-256 as cache key —
   * if the source hasn't changed, reuse the existing transform.
   *
   * Detects whether the source ICC is a Gray profile (1-channel input,
   * 3-channel output). The caller must check normSourceIsGray to decide
   * whether to use the gray normalization path.
   */
  private async _ensureNormalizationTransform(
    sourceIccBytes: Buffer,
    sourceSha256: string,
  ): Promise<void> {
    if (this.normSourceSha256 === sourceSha256 && this.normXform16Handle) {
      return; // already built for this source
    }

    const lcms = this.lcms!;

    // Tear down previous normalization transform if any
    this._destroyNormalizationTransforms();

    // Open source profile
    const srcArr = new Uint8Array(sourceIccBytes);
    this.normSourceHandle = lcms.cmsOpenProfileFromMem(srcArr, srcArr.byteLength);
    if (!this.normSourceHandle) {
      throw new Error('LcmsColorEngine: failed to open source ICC for normalization');
    }
    this.normSourceSha256 = sourceSha256;

    // Detect if this is a Gray color space profile
    const srcColorSpace = lcms.cmsGetColorSpaceASCII(this.normSourceHandle);
    this.normSourceIsGray = srcColorSpace.toUpperCase().includes('GRAY');

    // Resolve intent
    const intentName = this.config.normalizationIntent ?? 'relative_colorimetric';
    const intentKey = INTENT_MAP[intentName];
    if (!intentKey) {
      throw new Error(`LcmsColorEngine: unknown normalization intent "${intentName}"`);
    }
    const intent = lcms[intentKey] as number;
    const flags = this._buildFlags();

    // Create 16-bit: source → working space
    // For Gray profiles: input format = 1-channel gray, output = 3-channel RGB
    // LittleCMS handles the channel expansion natively
    const inFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.normSourceHandle, 2, false);
    const outFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 2, false);
    this.normXform16Handle = lcms.cmsCreateTransform(
      this.normSourceHandle, inFmt16,
      this.workingSpaceHandle, outFmt16,
      intent, flags,
    );
    if (!this.normXform16Handle) {
      throw new Error('LcmsColorEngine: failed to create 16-bit normalization transform');
    }

    // Create 8-bit: source → working space
    const inFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.normSourceHandle, 1, false);
    const outFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 1, false);
    this.normXform8Handle = lcms.cmsCreateTransform(
      this.normSourceHandle, inFmt8,
      this.workingSpaceHandle, outFmt8,
      intent, flags,
    );
  }

  /**
   * Create the output transform: working space → device profile.
   * Called at init() if deviceProfileIcc is provided, or when
   * setDeviceProfile() is called.
   */
  private _createOutputTransforms(): void {
    const lcms = this.lcms!;

    const intentName = this.config.outputIntent ?? 'relative_colorimetric';
    const intentKey = INTENT_MAP[intentName];
    if (!intentKey) {
      throw new Error(`LcmsColorEngine: unknown output intent "${intentName}"`);
    }
    const intent = lcms[intentKey] as number;
    const flags = this._buildFlags();

    // 16-bit: working space → device
    const inFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 2, false);
    const outFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.deviceProfileHandle, 2, false);
    this.outputXform16Handle = lcms.cmsCreateTransform(
      this.workingSpaceHandle, inFmt16,
      this.deviceProfileHandle, outFmt16,
      intent, flags,
    );
    if (!this.outputXform16Handle) {
      throw new Error('LcmsColorEngine: failed to create 16-bit output transform');
    }

    // 8-bit: working space → device
    const inFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 1, false);
    const outFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.deviceProfileHandle, 1, false);
    this.outputXform8Handle = lcms.cmsCreateTransform(
      this.workingSpaceHandle, inFmt8,
      this.deviceProfileHandle, outFmt8,
      intent, flags,
    );
  }

  /** Build the LittleCMS flags from config */
  private _buildFlags(): number {
    const lcms = this.lcms!;
    let flags = lcms.cmsFLAGS_NOCACHE; // we handle caching ourselves
    if (this.config.blackPointComp !== false) {
      flags |= lcms.cmsFLAGS_BLACKPOINTCOMPENSATION;
    }
    if (this.config.highResPrecalc !== false) {
      flags |= lcms.cmsFLAGS_HIGHRESPRECALC;
    }
    return flags;
  }

  /** Apply a transform to a pixel buffer (8-bit or 16-bit) */
  private _applyTransform(
    pixels: Buffer,
    pixelCount: number,
    channels: number,
    is16bit: boolean,
    xform16: number,
    xform8: number,
  ): Buffer {
    const lcms = this.lcms!;

    if (is16bit) {
      const input = new Uint16Array(pixels.buffer, pixels.byteOffset, pixelCount * channels);
      const output = lcms.cmsDoTransform(xform16, input, pixelCount) as Uint16Array;
      return Buffer.from(output.buffer, output.byteOffset, output.byteLength);
    } else {
      const input = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixelCount * channels);
      const output = lcms.cmsDoTransform(xform8, input, pixelCount) as Uint8ClampedArray;
      return Buffer.from(output.buffer, output.byteOffset, output.byteLength);
    }
  }

  // ── Private: Cleanup helpers ───────────────────────────────────

  /**
   * Create persistent Gray→Working Space transforms.
   *
   * These are created at init() when a default gray profile is provided.
   * Used for grayscale source images that don't have an embedded ICC profile.
   * The transform takes 1-channel gray input and produces 3-channel AdobeRGB output.
   */
  private _createGrayToWorkingSpaceTransforms(): void {
    const lcms = this.lcms!;

    const intentName = this.config.normalizationIntent ?? 'relative_colorimetric';
    const intentKey = INTENT_MAP[intentName];
    if (!intentKey) {
      throw new Error(`LcmsColorEngine: unknown normalization intent "${intentName}"`);
    }
    const intent = lcms[intentKey] as number;
    const flags = this._buildFlags();

    // 16-bit: gray → working space (1ch input → 3ch output)
    const inFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.grayProfileHandle, 2, false);
    const outFmt16 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 2, false);
    this.gray2wsXform16Handle = lcms.cmsCreateTransform(
      this.grayProfileHandle, inFmt16,
      this.workingSpaceHandle, outFmt16,
      intent, flags,
    );
    if (!this.gray2wsXform16Handle) {
      throw new Error('LcmsColorEngine: failed to create 16-bit Gray→WorkingSpace transform');
    }

    // 8-bit: gray → working space
    const inFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.grayProfileHandle, 1, false);
    const outFmt8 = lcms.cmsFormatterForColorspaceOfProfile(this.workingSpaceHandle, 1, false);
    this.gray2wsXform8Handle = lcms.cmsCreateTransform(
      this.grayProfileHandle, inFmt8,
      this.workingSpaceHandle, outFmt8,
      intent, flags,
    );
  }

  /**
   * Apply gray normalization to a 3-channel RGB buffer.
   *
   * Since the decoder already expanded gray→RGB (R=G=B=gray_value),
   * we extract just the R channel (1 value per pixel), pass it through
   * the Gray→AdobeRGB transform (which applies proper gamma linearization
   * and maps into AdobeRGB), and get back 3-channel AdobeRGB output.
   *
   * This ensures that the gamma 2.2 tone curve encoded in the gray
   * values is correctly linearized before entering the working space.
   */
  private _applyGrayNormalization(
    pixels: Buffer,
    pixelCount: number,
    channels: number,
    is16bit: boolean,
    xform16: number,
    xform8: number,
  ): Buffer {
    const lcms = this.lcms!;

    if (is16bit) {
      // Extract R channel from interleaved RGB16 → 1ch gray strip
      const rgb16 = new Uint16Array(pixels.buffer, pixels.byteOffset, pixelCount * channels);
      const gray16 = new Uint16Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        gray16[i] = rgb16[i * channels]; // R value (= G = B for grayscale)
      }
      // Transform: 1ch gray → 3ch AdobeRGB
      const output = lcms.cmsDoTransform(xform16, gray16, pixelCount) as Uint16Array;
      return Buffer.from(output.buffer, output.byteOffset, output.byteLength);
    } else {
      // Extract R channel from interleaved RGB8 → 1ch gray strip
      const rgb8 = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixelCount * channels);
      const gray8 = new Uint8ClampedArray(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        gray8[i] = rgb8[i * channels]; // R value (= G = B for grayscale)
      }
      // Transform: 1ch gray → 3ch AdobeRGB
      const output = lcms.cmsDoTransform(xform8, gray8, pixelCount) as Uint8ClampedArray;
      return Buffer.from(output.buffer, output.byteOffset, output.byteLength);
    }
  }

  /**
   * Apply gray normalization to a 16-bit RGB strip (strip-level API).
   *
   * Extracts R channel from interleaved RGB16, transforms through
   * Gray→AdobeRGB, and returns 3-channel AdobeRGB Uint16Array.
   */
  private _applyGrayNormStrip16(
    strip: Uint16Array,
    pixelCount: number,
    xform16: number,
  ): Uint16Array {
    const lcms = this.lcms!;

    // Extract R channel from interleaved RGB16
    const gray16 = new Uint16Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      gray16[i] = strip[i * 3]; // R value (= G = B for grayscale)
    }
    // Transform: 1ch gray → 3ch AdobeRGB
    return lcms.cmsDoTransform(xform16, gray16, pixelCount) as Uint16Array;
  }

  // ── Private: Cleanup helpers ───────────────────────────────────

  private _destroyNormalizationTransforms(): void {
    if (!this.lcms) return;
    if (this.normXform16Handle) {
      this.lcms.cmsDeleteTransform(this.normXform16Handle);
      this.normXform16Handle = 0;
    }
    if (this.normXform8Handle) {
      this.lcms.cmsDeleteTransform(this.normXform8Handle);
      this.normXform8Handle = 0;
    }
    if (this.normSourceHandle) {
      this.lcms.cmsCloseProfile(this.normSourceHandle);
      this.normSourceHandle = 0;
    }
    this.normSourceSha256 = '';
    this.normSourceIsGray = false;
  }

  private _destroyOutputTransforms(): void {
    if (!this.lcms) return;
    if (this.outputXform16Handle) {
      this.lcms.cmsDeleteTransform(this.outputXform16Handle);
      this.outputXform16Handle = 0;
    }
    if (this.outputXform8Handle) {
      this.lcms.cmsDeleteTransform(this.outputXform8Handle);
      this.outputXform8Handle = 0;
    }
    if (this.deviceProfileHandle) {
      this.lcms.cmsCloseProfile(this.deviceProfileHandle);
      this.deviceProfileHandle = 0;
    }
  }

  private _destroyGrayTransforms(): void {
    if (!this.lcms) return;
    if (this.gray2wsXform16Handle) {
      this.lcms.cmsDeleteTransform(this.gray2wsXform16Handle);
      this.gray2wsXform16Handle = 0;
    }
    if (this.gray2wsXform8Handle) {
      this.lcms.cmsDeleteTransform(this.gray2wsXform8Handle);
      this.gray2wsXform8Handle = 0;
    }
    if (this.grayProfileHandle) {
      this.lcms.cmsCloseProfile(this.grayProfileHandle);
      this.grayProfileHandle = 0;
    }
  }
}
