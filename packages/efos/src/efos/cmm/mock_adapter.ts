/**
 * EFOS Mock CMM Adapter — Placeholder for Pipeline Testing
 *
 * Wraps separation_stub_placeholder.ts behind the CmmAdapter interface
 * so the full pipeline (decode → CMM → per-channel screening → pack →
 * checksums → strip events) can be assembled and tested today without
 * real ICC profiles or an LCMS binding.
 *
 * Behaviour:
 *   - openSession()    → creates a mock session (no native resources)
 *   - buildTransform() → validates channelset reference, stores config
 *   - convertStrip()   → delegates to separateRGBToChannelsPlaceholder()
 *   - closeSession()   → marks session as closed (idempotent)
 *
 * The mock adapter always reports engine = 'mock_placeholder' and
 * method = 'placeholder_linear' in all output.
 *
 * Swap-in contract: replace this file with LcmsCmmAdapter that satisfies
 * the same CmmAdapter interface.
 */

import { randomUUID } from 'node:crypto';
import type { ChannelSetV1 } from '../rip/channelset_types.js';
import {
  separateRGBToChannelsPlaceholder,
} from '../rip/separation_stub_placeholder.js';
import { canonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

import type {
  CmmAdapter,
  CmmSession,
  CmmTransformHandle,
  ConvertStripInputRGB,
  ConvertStripOutputPlanes,
} from './adapter.js';
import type { CmmEngine, IccTransformSpecV1 } from './types.js';
import { CmmError } from './types.js';

// ── Internal state ──────────────────────────────────────────────────────────

/**
 * Mock session stores the channelset resolved during buildTransform.
 * In a real adapter this would hold LCMS profile handles and context.
 */
interface MockSessionState {
  session: CmmSession;
  channelsets: Map<string, ChannelSetV1>;
  transforms: Map<string, MockTransformState>;
}

interface MockTransformState {
  spec_sha256: string;
  channelset: ChannelSetV1;
  channelset_sha256: string;
}

// ── Mock CMM Adapter ────────────────────────────────────────────────────────

export class MockCmmAdapter implements CmmAdapter {
  readonly engineName: CmmEngine = 'mock_placeholder';

  /**
   * Registry of channelsets available to this adapter.
   * In production this would be backed by the DB; for testing,
   * callers register channelsets before building transforms.
   */
  private readonly channelsetRegistry = new Map<string, ChannelSetV1>();

  /** Active sessions keyed by session_id */
  private readonly sessions = new Map<string, MockSessionState>();

  // ── Channelset registry (test helper) ───────────────────────────────────

  /**
   * Register a channelset so buildTransform() can resolve it.
   * In a real adapter, profiles and channelsets come from the DB.
   */
  registerChannelset(cs: ChannelSetV1, sha256: string): void {
    this.channelsetRegistry.set(sha256, cs);
  }

  // ── CmmAdapter interface ────────────────────────────────────────────────

  async openSession(): Promise<CmmSession> {
    const session: CmmSession = {
      session_id: `cmm_sess_${randomUUID()}`,
      engine: this.engineName,
      is_open: true,
    };
    this.sessions.set(session.session_id, {
      session,
      channelsets: new Map(),
      transforms: new Map(),
    });
    return session;
  }

  async buildTransform(
    session: CmmSession,
    spec: IccTransformSpecV1,
  ): Promise<CmmTransformHandle> {
    const state = this.sessions.get(session.session_id);
    if (!state || !state.session.is_open) {
      throw new CmmError('SESSION_NOT_OPEN', 'Session is not open');
    }

    // Resolve channelset from registry
    const cs = this.channelsetRegistry.get(spec.channelset_sha256);
    if (!cs) {
      throw new CmmError(
        'CHANNELSET_MISMATCH',
        `ChannelSet with sha256="${spec.channelset_sha256}" not found in mock registry. ` +
        `Call registerChannelset() before buildTransform().`,
      );
    }

    // Compute spec hash
    const spec_sha256 = sha256Hex(canonicalStringify(spec));

    // Store transform state
    const transformState: MockTransformState = {
      spec_sha256,
      channelset: cs,
      channelset_sha256: spec.channelset_sha256,
    };
    state.transforms.set(spec_sha256, transformState);

    const handle: CmmTransformHandle = {
      session_id: session.session_id,
      spec_sha256,
      channelset: cs,
      output_channels: cs.ordered_channels.length,
    };

    return handle;
  }

  async convertStrip(
    handle: CmmTransformHandle,
    input: ConvertStripInputRGB,
  ): Promise<ConvertStripOutputPlanes> {
    // Validate session is still open
    const state = this.sessions.get(handle.session_id);
    if (!state || !state.session.is_open) {
      throw new CmmError('SESSION_NOT_OPEN', 'Session is not open');
    }

    // Validate transform exists
    const txState = state.transforms.get(handle.spec_sha256);
    if (!txState) {
      throw new CmmError(
        'TRANSFORM_BUILD_FAILED',
        `No transform found for spec_sha256="${handle.spec_sha256}"`,
      );
    }

    const t0 = performance.now();

    // Delegate to the placeholder separator
    const result = separateRGBToChannelsPlaceholder({
      channelset: txState.channelset,
      channelset_sha256: txState.channelset_sha256,
      input: {
        w: input.w,
        h: input.h,
        rgb: input.rgb,
      },
    });

    const t_convert_ms = performance.now() - t0;

    // Map SeparationStubResult → ConvertStripOutputPlanes
    const planes = result.planes.map(p => ({
      key: p.key,
      data: p.data,
    }));

    return {
      planes,
      stats: result.diagnostics.stats,
      t_convert_ms,
      method: result.diagnostics.method,
    };
  }

  async closeSession(session: CmmSession): Promise<void> {
    const state = this.sessions.get(session.session_id);
    if (state) {
      state.session.is_open = false;
      state.transforms.clear();
      // Keep session entry for debugging; it will be GC'd with the adapter
    }
    // Also mark the caller's reference as closed
    session.is_open = false;
  }
}
