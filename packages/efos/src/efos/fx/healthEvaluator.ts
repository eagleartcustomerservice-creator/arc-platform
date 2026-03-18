/**
 * FX Health Evaluator — deterministic confidence grading + status classification.
 *
 * Given primary + secondary quotes (or lack thereof), computes:
 *   - spread_bps (BigInt-safe)
 *   - confidence grade: A / B / C / D
 *   - status: ok / divergent / stale / partial / down
 *
 * Uses pure functions — no side effects, no DB access.
 */

import { spreadBps } from './spread.js';

// ── Policy Types ─────────────────────────────────────────────────────────

export interface FxPolicy {
  primary_source: string;
  secondary_source: string;
  max_quote_age_sec: number;       // per-provider staleness gate
  max_spread_bps_A: number;        // ≤ → A
  max_spread_bps_B: number;        // ≤ → B
  max_spread_bps_C: number;        // ≤ → C
  divergence_incident_bps: number; // raise incident above this
  stale_incident_sec: number;      // raise incident if stale beyond this
  min_confidence_for_pricing: string; // 'A' | 'B' | 'C' | 'D'
}

export const DEFAULT_FX_POLICY: FxPolicy = {
  primary_source: 'coinbase',
  secondary_source: 'coingecko',
  max_quote_age_sec: 120,
  max_spread_bps_A: 10,
  max_spread_bps_B: 25,
  max_spread_bps_C: 75,
  divergence_incident_bps: 50,
  stale_incident_sec: 300,
  min_confidence_for_pricing: 'B',
};

// ── Quote Input ──────────────────────────────────────────────────────────

export interface QuoteSnapshot {
  fxRateId: string | null;
  priceUsdE8: string | null;
  observedAt: string | null;
}

// ── Health Result ────────────────────────────────────────────────────────

export type FxConfidence = 'A' | 'B' | 'C' | 'D';
export type FxStatus = 'ok' | 'divergent' | 'stale' | 'partial' | 'down';

export interface FxHealthResult {
  spreadBps: number | null;
  confidence: FxConfidence;
  status: FxStatus;
  shouldIncident: boolean;
  incidentKind: string | null;
  notes: Record<string, unknown>;
}

// ── Helpers ──────────────────────────────────────────────────────────────

function ageSec(nowIso: string, thenIso: string | null): number {
  if (!thenIso) return Infinity;
  return (new Date(nowIso).getTime() - new Date(thenIso).getTime()) / 1000;
}

const CONFIDENCE_RANK: Record<string, number> = { A: 4, B: 3, C: 2, D: 1 };

export function confidenceRank(c: string): number {
  return CONFIDENCE_RANK[c] ?? 0;
}

// ── Evaluate ─────────────────────────────────────────────────────────────

export function evaluateFxHealth(
  policy: FxPolicy,
  primary: QuoteSnapshot,
  secondary: QuoteSnapshot,
  nowIso: string,
): FxHealthResult {
  const haveP = primary.priceUsdE8 !== null && primary.observedAt !== null;
  const haveS = secondary.priceUsdE8 !== null && secondary.observedAt !== null;

  const pAge = ageSec(nowIso, primary.observedAt);
  const sAge = ageSec(nowIso, secondary.observedAt);

  const pFresh = haveP && pAge <= policy.max_quote_age_sec;
  const sFresh = haveS && sAge <= policy.max_quote_age_sec;
  const bothFresh = pFresh && sFresh;
  const partial = (haveP && !haveS) || (!haveP && haveS);

  // Spread (only when both available)
  let spread: number | null = null;
  if (haveP && haveS) {
    spread = spreadBps(BigInt(primary.priceUsdE8!), BigInt(secondary.priceUsdE8!));
  }

  // ── Confidence ──
  let confidence: FxConfidence;
  if (!haveP && !haveS) {
    confidence = 'D';
  } else if (partial) {
    // One provider only
    const activeFresh = haveP ? pFresh : sFresh;
    confidence = activeFresh ? 'C' : 'D';
  } else if (!bothFresh) {
    confidence = 'C';
  } else if (spread !== null && spread <= policy.max_spread_bps_A) {
    confidence = 'A';
  } else if (spread !== null && spread <= policy.max_spread_bps_B) {
    confidence = 'B';
  } else if (spread !== null && spread <= policy.max_spread_bps_C) {
    confidence = 'C';
  } else {
    confidence = 'D';
  }

  // ── Status ──
  let status: FxStatus;
  if (!haveP && !haveS) {
    status = 'down';
  } else if (partial) {
    status = 'partial';
  } else if (spread !== null && spread > policy.divergence_incident_bps) {
    status = 'divergent';
  } else if (pAge > policy.stale_incident_sec || sAge > policy.stale_incident_sec) {
    status = 'stale';
  } else if (bothFresh) {
    status = 'ok';
  } else {
    status = 'stale';
  }

  // ── Incident decision ──
  const shouldIncident =
    status === 'divergent' ||
    status === 'stale' ||
    status === 'down' ||
    confidence === 'D';

  let incidentKind: string | null = null;
  if (shouldIncident) {
    if (status === 'down') incidentKind = 'fx.down';
    else if (status === 'divergent') incidentKind = 'fx.divergent';
    else if (status === 'stale') incidentKind = 'fx.stale';
    else incidentKind = 'fx.low_confidence';
  }

  return {
    spreadBps: spread,
    confidence,
    status,
    shouldIncident,
    incidentKind,
    notes: {
      policy_version: 'fx.v1',
      primary_age_sec: Math.round(pAge),
      secondary_age_sec: Math.round(sAge),
      primary_fresh: pFresh,
      secondary_fresh: sFresh,
      max_quote_age_sec: policy.max_quote_age_sec,
      divergence_incident_bps: policy.divergence_incident_bps,
      stale_incident_sec: policy.stale_incident_sec,
    },
  };
}
