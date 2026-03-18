/**
 * EFOS RIP Screening Glue — Runtime builder + strip loop contract
 *
 * Connects the screening runtime to the actual RIP worker:
 *   1. Builds the normalized ScreeningRuntimeV1 once per job
 *   2. Provides deriveStripSeed + makeRng for per-strip determinism
 *   3. Emits instrumented StripEvents with provenance fields
 *   4. Detects immutability breaches on retry attempts
 *
 * Usage in the RIP worker:
 *
 *   const ctx = buildScreeningContext(db, job);
 *   for (const strip of strips) {
 *     const { rng, seed } = ctx.prepareStrip(strip.index);
 *     // ... run dither using ctx.runtime + rng ...
 *     ctx.emitStripEvent(strip, seed, timings);
 *   }
 */

import type { Database } from 'better-sqlite3';
import { normalizeScreeningRuntime } from './screening_normalize.js';
import { deriveStripSeed } from './screening_seed.js';
import { makeRng, type DeterministicRng } from './deterministic_rng.js';
import type { ScreeningRuntimeV1 } from './screening_runtime.js';
import type { StripEvent, StripStage, StripStatus, CacheStatus } from './strip_instrumentation.js';
import {
  writeStripEvent,
  checkImmutabilityBreach,
  type StripEventContext,
} from './strip_events_writer.js';

// ── Input types ─────────────────────────────────────────────────

export interface RipJobScreeningInput {
  job_id: string;
  attempt: number;

  /** Screening block from TransformSpec (mode, seed, params) */
  screening: {
    mode: 'ordered' | 'error_diffusion' | 'stochastic';
    seed: number;
    params: Record<string, unknown>;
  };

  /** SHA-256 of the full TransformSpec canonical JSON */
  transform_spec_sha256: string;

  /** Engine version string for seed salt derivation */
  engine_salt: string;
}

// ── Per-strip preparation result ────────────────────────────────

export interface StripPreparation {
  /** Deterministic seed for this strip */
  seed: number;
  /** Ready-to-use PRNG initialized with the strip seed */
  rng: DeterministicRng;
}

// ── Screening context (built once per job) ──────────────────────

export interface ScreeningContext {
  /** The normalized runtime contract */
  runtime: ScreeningRuntimeV1;

  /** Event context for the strip events writer */
  eventContext: StripEventContext;

  /**
   * Prepare PRNG for a specific strip.
   * Returns the deterministic seed and an initialized PRNG.
   */
  prepareStrip(stripIndex: number, channelIndex?: number): StripPreparation;

  /**
   * Emit a strip event with full determinism provenance.
   */
  emitStripEvent(ev: StripEvent): void;

  /**
   * Emit a strip event from raw timings (convenience builder).
   */
  emitDitherEvent(args: {
    strip_index: number;
    strip_y_px: number;
    strip_h_px: number;
    strip_w_px: number;
    screening_strip_seed: number;
    t_decode_ms?: number;
    t_color_ms?: number;
    t_dither_ms?: number;
    t_total_ms?: number;
    bytes_in?: number;
    bytes_out?: number;
    cache_status?: CacheStatus;
    cache_key?: string;
    status?: StripStatus;
  }): void;

  /**
   * Check for immutability breach (params_sha256 changed between attempts).
   * Returns the mismatched hash or null if no breach.
   */
  checkBreach(): string | null;
}

// ── Builder ─────────────────────────────────────────────────────

/**
 * Build a ScreeningContext for a RIP job. Called once at job start.
 *
 * The returned context provides:
 *   - runtime: the normalized ScreeningRuntimeV1
 *   - prepareStrip(index): per-strip seed + PRNG
 *   - emitStripEvent(ev): persists strip event with provenance
 *   - checkBreach(): detects immutability violations on retry
 */
export function buildScreeningContext(
  db: Database,
  input: RipJobScreeningInput,
): ScreeningContext {
  // 1. Normalize screening params into runtime contract
  const runtime = normalizeScreeningRuntime({
    mode: input.screening.mode,
    seed: input.screening.seed,
    params: input.screening.params,
    engineSalt: input.engine_salt,
  });

  // 2. Build event context (reused for all strip events in this job)
  const eventContext: StripEventContext = {
    job_id: input.job_id,
    attempt: input.attempt,
    transform_spec_sha256: input.transform_spec_sha256,
    screening_mode: runtime.mode,
    screening_params_sha256: runtime.params_sha256,
    screening_seed_base: runtime.seed_base,
    screening_seed_salt: runtime.seed_salt,
  };

  return {
    runtime,
    eventContext,

    prepareStrip(stripIndex: number, channelIndex?: number): StripPreparation {
      const seed = deriveStripSeed({
        seed_base: runtime.seed_base,
        strip_index: stripIndex,
        channel_index: channelIndex,
        seed_salt: runtime.seed_salt + '|' + runtime.params_sha256,
      });
      return { seed, rng: makeRng(seed) };
    },

    emitStripEvent(ev: StripEvent): void {
      writeStripEvent(db, eventContext, ev);
    },

    emitDitherEvent(args): void {
      const ev: StripEvent = {
        strip_index: args.strip_index,
        strip_y_px: args.strip_y_px,
        strip_h_px: args.strip_h_px,
        strip_w_px: args.strip_w_px,
        stage: 'dither' as StripStage,
        status: args.status ?? 'ok',
        screening_strip_seed: args.screening_strip_seed,
        t_decode_ms: args.t_decode_ms,
        t_color_ms: args.t_color_ms,
        t_dither_ms: args.t_dither_ms,
        t_total_ms: args.t_total_ms,
        pixels: args.strip_w_px * args.strip_h_px,
        bytes_in: args.bytes_in,
        bytes_out: args.bytes_out,
        cache_status: args.cache_status,
        cache_key: args.cache_key,
      };
      writeStripEvent(db, eventContext, ev);
    },

    checkBreach(): string | null {
      return checkImmutabilityBreach(db, input.job_id, runtime.params_sha256);
    },
  };
}
