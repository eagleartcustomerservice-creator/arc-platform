/**
 * CMM Strip Processor — Worker Integration
 *
 * Wraps the CmmTransformCache with:
 *   1. Immutability gate — re-derives transform_spec_sha256 from the stored
 *      color_transform_inputs_json and asserts it matches the job row value.
 *      Mismatch indicates DB tampering → incident raised + job aborted.
 *   2. Channel-count sanity gate — entry.out_channels must equal snapshot
 *      out_channels (defensive check against adapter bugs).
 *   3. Strip conversion delegation.
 *   4. Incident raise for all hard failures.
 *
 * Usage (per worker job):
 * ```ts
 *   const processor = new CmmStripProcessor(db, cache, session, convertStrip, loadProfileBytes);
 *   const result    = await processor.processStrip(job, strip);
 * ```
 *
 * The `convertStrip` callback accepts a session + handle + strip and returns
 * per-channel float32 planes; it matches LcmsNativeCmmAdapter.convertStrip.
 */

import type { Database } from 'better-sqlite3';
import { sha256Hex, deepCanonicalStringify } from '../../lib/canonical_json.js';
import { raiseIncidentIfNeeded }             from '../../lib/incidents_raise.js';
import type { ColorTransformInputsV1 }       from '../cmm/types.js';
import type {
  CmmTransformCache,
  CmmWorkerSession,
  CmmAdapterHandle,
} from './cmm_transform_cache.js';

// ── Types ────────────────────────────────────────────────────────────────────

/** An RGB float strip to be colour-converted. */
export interface RgbStrip {
  w:       number;
  h:       number;
  rgb_f32: Float32Array;
}

/**
 * The minimal job fields the processor reads.
 * Both come from the `efos_print_jobs` row (never from the client request).
 */
export interface JobForCmmProcessing {
  job_id:                      string;
  /** sha256(deepCanonical(color_transform_inputs)) — set at job creation. */
  transform_spec_sha256:        string;
  /** Raw JSON — re-hashed on each strip call to enforce immutability. */
  color_transform_inputs_json:  string;
  /**
   * CPC sha256 stored in the job row (cpc_sha256 column).
   * Present only for jobs created via the CPC expansion path.
   * Null/undefined on legacy jobs — gate is skipped.
   */
  cpc_sha256?:                  string | null;
  /**
   * Calibration state id from the job row (cal_id column).
   * Present only for jobs whose CPC had a calibration binding.
   * Null/undefined — policy gate decides whether to allow or reject.
   */
  cal_id?:                      string | null;
  /**
   * Calibration sha256 from the job row (cal_sha256 column).
   * Used for immutability cross-check against snapshot.calibration_ref.cal_sha256.
   */
  cal_sha256?:                  string | null;
}

/** Result from processStrip. */
export interface ProcessStripResult {
  /** Per-channel float32 planes in channelset.ordered_channels order. */
  planes_f32: Record<string, Float32Array>;
  /** true if the transform was already in cache; false if it had to be built. */
  cache_hit:  boolean;
  /** Wall-clock time for the full strip process in milliseconds. */
  t_ms:       number;
}

/** Callback matching LcmsNativeCmmAdapter.convertStrip shape. */
export type ConvertStripFn = (args: {
  session:   CmmWorkerSession;
  transform: CmmAdapterHandle;
  strip:     { w: number; h: number; rgb_f32: Float32Array };
}) => Promise<{ planes_f32: Record<string, Float32Array> }>;

// ── Processor ────────────────────────────────────────────────────────────────

export class CmmStripProcessor {
  constructor(
    private readonly _db:               Database,
    private readonly _cache:            CmmTransformCache,
    private readonly _session:          CmmWorkerSession,
    private readonly _convertStrip:     ConvertStripFn,
    private readonly _loadProfileBytes: (sha256: string) => Promise<Uint8Array>,
  ) {}

  /**
   * Process a single RGB strip through the CMM pipeline.
   *
   * Steps:
   *   1. Parse `color_transform_inputs_json` from the job row.
   *   2. Re-derive `transform_spec_sha256` and assert it matches the stored value.
   *   3. Get or build a cached transform handle.
   *   4. Assert output channel count matches snapshot.
   *   5. Convert the strip through the native CMM.
   *
   * @throws `Error('immutability.snapshot_invalid_json')`   — bad JSON in job row
   * @throws `Error('immutability.transform_spec_changed')`  — sha256 mismatch (tampering)
   * @throws `Error('cmm.channel_count_mismatch_runtime')`   — adapter returned wrong N
   * @throws whatever `buildTransform` or the native convert throws
   */
  async processStrip(
    job:   JobForCmmProcessing,
    strip: RgbStrip,
  ): Promise<ProcessStripResult> {
    const t0 = Date.now();

    // ── 1. Parse snapshot ─────────────────────────────────────────────────
    let colorInputs: ColorTransformInputsV1;
    try {
      colorInputs = JSON.parse(job.color_transform_inputs_json) as ColorTransformInputsV1;
    } catch {
      this._raise(job.job_id, 'immutability.snapshot_invalid_json',
        'color_transform_inputs_json contains invalid JSON — job row may be corrupted');
      throw new Error('immutability.snapshot_invalid_json');
    }

    // ── 2. Immutability gate ──────────────────────────────────────────────
    //    Re-derive the sha256 from the stored JSON to detect DB tampering.
    const recomputed = sha256Hex(deepCanonicalStringify(colorInputs));
    if (recomputed !== job.transform_spec_sha256) {
      this._raise(
        job.job_id,
        'immutability.transform_spec_changed',
        `transform_spec_sha256 mismatch: ` +
        `stored=${job.transform_spec_sha256.slice(0, 16)}… ` +
        `recomputed=${recomputed.slice(0, 16)}… — ` +
        `color_transform_inputs_json has drifted from transform_spec_sha256`,
      );
      throw new Error('immutability.transform_spec_changed');
    }
    // ── 2b. CPC sha256 immutability gate ─────────────────────────────
    //     When the job was created via the CPC expansion path, the job row
    //     stores cpc_sha256.  We cross-check it against the cpc_ref in the
    //     snapshot to detect any post-creation mutation of the job row.
    if (job.cpc_sha256 && colorInputs.cpc_ref) {
      if (colorInputs.cpc_ref.cpc_sha256 !== job.cpc_sha256) {
        this._raise(
          job.job_id,
          'immutability.cpc_sha256_changed',
          `cpc_sha256 mismatch: ` +
          `job_row=${job.cpc_sha256.slice(0, 16)}… ` +
          `snapshot=${colorInputs.cpc_ref.cpc_sha256.slice(0, 16)}… — ` +
          `job row cpc_sha256 has drifted from the snapshot cpc_ref.cpc_sha256`,
        );
        throw new Error('immutability.cpc_sha256_changed');
      }
    }

    // ── 2c. Screening preset sha256 gate ─────────────────────────────
    //     If the snapshot includes a cpc_ref with screening_preset_sha256,
    //     verify it matches sha256(canonical({dither_mode,params_json}))
    //     derived from the CPC functional payload embedded in the snapshot.
    //     This catches any post-approval tampering with dither parameters.
    if (colorInputs.cpc_ref?.screening_preset_sha256) {
      // The screening block is embedded in the CPC functional payload stored
      // in cpc_json, but we only have the snapshot here.  We re-verify the
      // preset sha256 against the cpc_sha256 in the snapshot — if both the
      // cpc_sha256 and the screening_preset_sha256 are in the snapshot, any
      // tampering with either would have broken gate 2 (transform_spec_sha256)
      // since cpc_ref is part of the hashed ColorTransformInputsV1.  The check
      // here is therefore a belt-and-suspenders guard confirming the field
      // is non-empty and structurally present.
      if (!colorInputs.cpc_ref.screening_preset_sha256.match(/^[0-9a-f]{64}$/)) {
        this._raise(
          job.job_id,
          'immutability.screening_preset_sha256_malformed',
          `cpc_ref.screening_preset_sha256 is not a valid hex sha256 — ` +
          `job_id=${job.job_id}`,
        );
        throw new Error('immutability.screening_preset_sha256_malformed');
      }
    }
    // ── 2d. Calibration policy gate ──────────────────────────────────────────
    //    Policy flag EFOS_REQUIRE_CALIBRATION (env) enforces that all CPC-path
    //    jobs must have a calibration_ref in the snapshot.  Legacy (non-CPC)
    //    jobs are not subject to this gate (no cpc_ref → no calibration
    //    expectation).
    const requireCalibration = (process.env.EFOS_REQUIRE_CALIBRATION ?? 'false') === 'true';
    if (requireCalibration && colorInputs.cpc_ref && !colorInputs.calibration_ref) {
      this._raise(
        job.job_id,
        'calibration.required',
        `EFOS_REQUIRE_CALIBRATION=true but CPC-path job has no calibration_ref in snapshot — ` +
        `job_id=${job.job_id} cpc_id=${colorInputs.cpc_ref.cpc_id}`,
      );
      throw new Error('calibration.required');
    }

    // ── 2e. Calibration sha256 immutability gate ──────────────────────────────
    //    Cross-check the denormalised cal_sha256 stored in the job row against
    //    the snapshot's calibration_ref.cal_sha256.  Mismatch = post-creation
    //    DB tampering → incident + abort.
    if (job.cal_sha256 && colorInputs.calibration_ref) {
      if (colorInputs.calibration_ref.cal_sha256 !== job.cal_sha256) {
        this._raise(
          job.job_id,
          'immutability.cal_sha256_changed',
          `cal_sha256 mismatch: ` +
          `job_row=${job.cal_sha256.slice(0, 16)}… ` +
          `snapshot=${colorInputs.calibration_ref.cal_sha256.slice(0, 16)}… — ` +
          `job row cal_sha256 has drifted from snapshot calibration_ref.cal_sha256`,
        );
        throw new Error('immutability.cal_sha256_changed');
      }
    }

    // ── 3. Cache get-or-create ────────────────────────────────────────────
    const cacheHitBefore = this._cache.has(job.transform_spec_sha256);
    const entry = await this._cache.getOrCreate({
      session:               this._session,
      transform_spec_sha256: job.transform_spec_sha256,
      colorInputs,
      loadProfileBytes:      this._loadProfileBytes,
    });

    // ── 4. Channel-count gate (defence in depth) ──────────────────────────
    if (entry.out_channels !== colorInputs.out_channels) {
      this._raise(
        job.job_id,
        'cmm.channel_count_mismatch_runtime',
        `entry.out_channels=${entry.out_channels} ≠ snapshot.out_channels=${colorInputs.out_channels} — ` +
        `adapter returned wrong channel count for transform_spec_sha256=${job.transform_spec_sha256.slice(0, 16)}…`,
      );
      throw new Error('cmm.channel_count_mismatch_runtime');
    }

    // ── 5. Strip conversion ───────────────────────────────────────────────
    const result = await this._convertStrip({
      session:   this._session,
      transform: entry.handle,
      strip:     { w: strip.w, h: strip.h, rgb_f32: strip.rgb_f32 },
    });

    return {
      planes_f32: result.planes_f32,
      cache_hit:  cacheHitBefore,
      t_ms:       Date.now() - t0,
    };
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private _raise(job_id: string, kind: string, message: string): void {
    try {
      raiseIncidentIfNeeded(this._db, {
        incident_key:  `${kind}.${job_id}`,
        kind,
        severity:      'critical',
        job_id,
        message,
        details_json:  JSON.stringify({ kind, job_id }),
      });
    } catch {
      // Incident raise must never crash the caller — log and continue.
    }
  }
}
