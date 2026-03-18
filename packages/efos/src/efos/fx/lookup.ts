/**
 * FX Lookup — time-aligned FX quote selection.
 *
 * Given an event time (e.g. mined_at), finds the nearest ETH/USD quote
 * at or before that time. Supports optional source preference and freshness gate.
 *
 * Rule:
 *   SELECT WHERE base_asset='ETH' AND quote_asset='USD'
 *     AND observed_at <= event_time
 *     ORDER BY observed_at DESC LIMIT 1
 */

import type { Database } from 'better-sqlite3';

// ── Types ────────────────────────────────────────────────────────

export interface FxLookupResult {
  id: string;
  source: string;
  price_usd_e8: string;
  observed_at: string;
  fetched_at: string;
}

export interface FxLookupArgs {
  /** ISO timestamp of the event (e.g. mined_at) */
  eventTimeIso: string;
  /** Optional preferred FX source (e.g. 'coingecko', 'coinbase') */
  source?: string | null;
}

// ── SQL ──────────────────────────────────────────────────────────

const SQL_FX_AT_OR_BEFORE = `
  SELECT id, source, price_usd_e8, observed_at, fetched_at
  FROM efos_fx_rates
  WHERE base_asset = 'ETH'
    AND quote_asset = 'USD'
    AND observed_at <= ?
  ORDER BY observed_at DESC
  LIMIT 1
`;

const SQL_FX_AT_OR_BEFORE_WITH_SOURCE = `
  SELECT id, source, price_usd_e8, observed_at, fetched_at
  FROM efos_fx_rates
  WHERE base_asset = 'ETH'
    AND quote_asset = 'USD'
    AND source = ?
    AND observed_at <= ?
  ORDER BY observed_at DESC
  LIMIT 1
`;

// ── Lookup ───────────────────────────────────────────────────────

/**
 * Find the nearest ETH/USD FX quote at or before `eventTimeIso`.
 *
 * If `source` is provided, filters to that source first.
 * If no quote found with the preferred source, falls back to any source.
 *
 * @returns FxLookupResult or null if no quote exists before the event time.
 */
export function lookupFxAtOrBefore(
  db: Database,
  args: FxLookupArgs,
): FxLookupResult | null {
  const { eventTimeIso, source } = args;

  // Try preferred source first
  if (source) {
    const row = db.prepare(SQL_FX_AT_OR_BEFORE_WITH_SOURCE).get(source, eventTimeIso) as FxLookupResult | undefined;
    if (row) return row;
    // Fall through to any-source lookup
  }

  // Any source
  const row = db.prepare(SQL_FX_AT_OR_BEFORE).get(eventTimeIso) as FxLookupResult | undefined;
  return row ?? null;
}

/**
 * Compute age in seconds between two ISO timestamps.
 */
export function fxAgeSec(eventTimeIso: string, observedAtIso: string): number {
  return (new Date(eventTimeIso).getTime() - new Date(observedAtIso).getTime()) / 1000;
}
