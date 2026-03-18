/**
 * EFOS Strip Events Writer — Persist per-strip instrumentation
 *
 * Converts StripEvent objects into efos_strip_events rows with
 * determinism provenance fields (spec hash, params hash, seeds).
 *
 * Throughput rates (mpix/s, mb/s) are computed at write time
 * from the raw pixel/byte counts and timing data.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { StripEvent } from './strip_instrumentation.js';

function nowIso(): string {
  return new Date().toISOString();
}

function eventId(): string {
  return `se_${randomUUID()}`;
}

export interface StripEventContext {
  job_id: string;
  attempt: number;
  transform_spec_sha256: string;
  screening_mode: string;
  screening_params_sha256: string;
  screening_seed_base: number;
  screening_seed_salt: string;
}

/**
 * Persist a single strip event with full determinism provenance.
 */
export function writeStripEvent(
  db: Database,
  ctx: StripEventContext,
  ev: StripEvent,
): void {
  const t = nowIso();
  const pixels = ev.pixels;
  const total_ms = ev.t_total_ms ?? null;
  const mpix_per_s = total_ms && total_ms > 0
    ? (pixels / 1_000_000) / (total_ms / 1000)
    : null;
  const mb_per_s = (ev.bytes_out && total_ms && total_ms > 0)
    ? ((ev.bytes_out / (1024 * 1024)) / (total_ms / 1000))
    : null;

  db.prepare(`
    INSERT INTO efos_strip_events (
      event_id, job_id, event_type, at,
      attempt,
      strip_index, strip_y_px, strip_h_px, strip_w_px,
      stage, status,
      transform_spec_sha256, screening_mode, screening_params_sha256,
      screening_seed_base, screening_seed_salt, screening_strip_seed,
      t_decode_ms, t_color_ms, t_dither_ms, t_total_ms,
      pixels, bytes_in, bytes_out,
      mpix_per_s, mb_per_s,
      cache_status, cache_key,
      error_code, error_message,
      channel_u8_sha256_json, channel_packed_sha256_json,
      packed_format, packed_row_bytes
    ) VALUES (
      ?, ?, ?, ?,
      ?,
      ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?,
      ?, ?,
      ?, ?,
      ?, ?,
      ?, ?
    )
  `).run(
    eventId(),
    ctx.job_id,
    `strip_${ev.stage}`,      // event_type: strip_decoded, strip_color, strip_dither, etc.
    t,
    ctx.attempt,
    ev.strip_index,
    ev.strip_y_px,
    ev.strip_h_px,
    ev.strip_w_px,
    ev.stage,
    ev.status,
    ctx.transform_spec_sha256,
    ctx.screening_mode,
    ctx.screening_params_sha256,
    ctx.screening_seed_base,
    ctx.screening_seed_salt,
    ev.screening_strip_seed,
    ev.t_decode_ms ?? null,
    ev.t_color_ms ?? null,
    ev.t_dither_ms ?? null,
    ev.t_total_ms ?? null,
    pixels,
    ev.bytes_in ?? null,
    ev.bytes_out ?? null,
    mpix_per_s,
    mb_per_s,
    ev.cache_status ?? null,
    ev.cache_key ?? null,
    ev.error_code ?? null,
    ev.error_message ?? null,
    ev.channel_u8_sha256_json ?? null,
    ev.channel_packed_sha256_json ?? null,
    ev.packed_format ?? null,
    ev.packed_row_bytes ?? null,
  );
}

/**
 * Batch-insert multiple strip events in a transaction for performance.
 */
export function writeStripEventBatch(
  db: Database,
  ctx: StripEventContext,
  events: StripEvent[],
): void {
  const writeFn = db.transaction((evts: StripEvent[]) => {
    for (const ev of evts) {
      writeStripEvent(db, ctx, ev);
    }
  });
  writeFn(events);
}

/**
 * Check for immutability breach: if a retry attempt has different params_sha256.
 *
 * Returns null if no breach, or the mismatched previous hash if breached.
 */
export function checkImmutabilityBreach(
  db: Database,
  job_id: string,
  current_params_sha256: string,
): string | null {
  const row = db.prepare(`
    SELECT screening_params_sha256
    FROM efos_strip_events
    WHERE job_id = ?
      AND screening_params_sha256 IS NOT NULL
      AND screening_params_sha256 != ?
    LIMIT 1
  `).get(job_id, current_params_sha256) as { screening_params_sha256: string } | undefined;

  return row ? row.screening_params_sha256 : null;
}
