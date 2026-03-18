/**
 * LcmsNativeAdapter — Production CmmAdapter backed by @efos/lcms2-native
 *
 * This adapter wraps the N-API native lcms2 binding.  It:
 *   • Loads the native module lazily (so the module can be imported even if
 *     the native addon has not been compiled yet — mock will be used instead).
 *   • Maintains a per-adapter Map<session_id → nativeHandle> so the
 *     CmmTransformSession interface stays clean.
 *   • Delegates strip conversion directly to native code with no copies.
 *
 * Pre-requisite: `npm run build` inside packages/lcms2-native/
 */

import { randomUUID }    from 'node:crypto';
import { createRequire } from 'node:module';
import type {
  CmmAdapter,
  CmmTransformSpec,
  CmmTransformSession,
  CmmConvertStripArgs,
} from './cmm_adapter.js';
import { CmmError } from './cmm_adapter.js';
import type {
  TransformHandle,
  TransformCreateArgs,
} from '@efos/lcms2-native';

// ── Native module lazy-load ───────────────────────────────────────────────────

type NativeModule = {
  createTransform(args: TransformCreateArgs): TransformHandle;
  freeTransform(h: TransformHandle): void;
  convertStripRGBF32ToPlanesF32(args: {
    h:            TransformHandle;
    w:            number;
    hPx:          number;
    rgbF32:       Float32Array;
    outPlanesF32: Float32Array[];
  }): void;
};

let _native: NativeModule | null = null;
let _loadError: Error | null     = null;

function loadNative(): NativeModule {
  if (_native) return _native;
  if (_loadError) throw _loadError;

  try {
    // Use createRequire because arc-core is ESM ("type":"module") but the
    // native addon loads via CJS require().
    const req = createRequire(import.meta.url);
    _native   = req('../../../packages/lcms2-native/index.js') as NativeModule;
    return _native;
  } catch (e: unknown) {
    _loadError = e instanceof Error ? e : new Error(String(e));
    throw new CmmError(
      'cmm.transform_build_failed',
      `@efos/lcms2-native not available: ${_loadError.message}. ` +
      `Run: cd packages/lcms2-native && npm run build`,
    );
  }
}

// ── LcmsNativeAdapter ─────────────────────────────────────────────────────────

export class LcmsNativeAdapter implements CmmAdapter {
  /** session_id → native TransformHandle */
  private readonly _handles = new Map<string, TransformHandle>();

  // ── createTransform ───────────────────────────────────────────────────────

  createTransform(spec: CmmTransformSpec): CmmTransformSession {
    const native = loadNative();

    const channelKeys = spec.channelset.ordered_channels;
    const outChannels = channelKeys.length;

    const args: TransformCreateArgs = {
      srcProfileBytes:       spec.srcProfileBytes,
      dstProfileBytes:       spec.dstProfileBytes,
      intent:                spec.intent,
      blackPointCompensation: spec.blackPointCompensation,
      adaptation:            spec.adaptation,
      outChannels,
    };
    if (spec.deviceLinkBytes) {
      args.deviceLinkBytes = spec.deviceLinkBytes;
    }

    let handle: TransformHandle;
    try {
      handle = native.createTransform(args);
    } catch (e: unknown) {
      throw CmmError.fromNative(e);
    }

    const session_id: string = randomUUID();
    this._handles.set(session_id, handle);

    return {
      session_id,
      transform_sha256: '',   // filled in by CmmTransformRegistry.getOrCreate
      channel_keys:     channelKeys,
      out_channels:     outChannels,
    };
  }

  // ── convertStrip ──────────────────────────────────────────────────────────

  convertStrip(args: CmmConvertStripArgs): void {
    const native = loadNative();
    const handle = this._handles.get(args.session.session_id);

    if (!handle) {
      throw new CmmError(
        'cmm.handle_invalid',
        `No native handle for session_id="${args.session.session_id}". ` +
        `Was createTransform called?`,
      );
    }

    if (args.outPlanesF32.length !== args.session.out_channels) {
      throw new CmmError(
        'cmm.channel_count_mismatch',
        `outPlanesF32.length=${args.outPlanesF32.length} but session.out_channels=${args.session.out_channels}`,
      );
    }

    try {
      native.convertStripRGBF32ToPlanesF32({
        h:            handle,
        w:            args.w,
        hPx:          args.hPx,
        rgbF32:       args.rgbF32,
        outPlanesF32: args.outPlanesF32,
      });
    } catch (e: unknown) {
      throw CmmError.fromNative(e);
    }
  }

  // ── freeTransform ─────────────────────────────────────────────────────────

  freeTransform(session: CmmTransformSession): void {
    const native = loadNative();
    const handle = this._handles.get(session.session_id);

    if (!handle) return;  // already freed

    try {
      native.freeTransform(handle);
    } catch {
      // best-effort: log but don't throw on cleanup
    } finally {
      this._handles.delete(session.session_id);
    }
  }

  // ── Diagnostics ───────────────────────────────────────────────────────────

  /** Number of native handles currently held */
  get handleCount(): number {
    return this._handles.size;
  }

  /** Attempt to load native module; returns true if available */
  static isAvailable(): boolean {
    try {
      loadNative();
      return true;
    } catch {
      return false;
    }
  }
}
