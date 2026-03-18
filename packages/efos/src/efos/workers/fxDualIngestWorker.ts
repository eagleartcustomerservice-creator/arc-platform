/**
 * FX Dual-Ingest Worker — fetches from primary + secondary FX providers,
 * evaluates health, persists snapshots, and raises incidents on anomalies.
 *
 * Cycle (default every 60s):
 *   1. Fetch primary quote (try/catch — non-fatal)
 *   2. Fetch secondary quote (try/catch — non-fatal)
 *   3. Persist any successful quotes (via writeFxQuote)
 *   4. Evaluate health snapshot (spread, staleness, confidence)
 *   5. Persist efos_fx_health row
 *   6. If divergent/stale/down → raise incident (idempotent via incident_key)
 */

import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import type { FxProvider, FxQuote } from '../fx/FxProvider.js';
import { writeFxQuote } from '../fx/writeFxQuote.js';
import {
  evaluateFxHealth,
  DEFAULT_FX_POLICY,
  type FxPolicy,
  type QuoteSnapshot,
} from '../fx/healthEvaluator.js';
import { nowIso } from '../../services/efosUtil.js';

const POLL_INTERVAL_MS = 60_000; // 60s

// ── SQL ──────────────────────────────────────────────────────────────────

const SQL_LATEST_RATE = `
  SELECT id, price_usd_e8, observed_at
  FROM efos_fx_rates
  WHERE base_asset = 'ETH' AND quote_asset = 'USD' AND source = ?
  ORDER BY observed_at DESC
  LIMIT 1
`;

const SQL_INSERT_HEALTH = `
  INSERT INTO efos_fx_health
    (id, base_asset, quote_asset, primary_source, secondary_source,
     primary_fx_rate_id, secondary_fx_rate_id,
     primary_price_usd_e8, secondary_price_usd_e8,
     spread_bps, confidence, status, notes_json, evaluated_at)
  VALUES (?, 'ETH', 'USD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_OPEN_FX_INCIDENT = `
  SELECT incident_id, status, kind FROM efos_incidents
  WHERE kind LIKE 'fx.%' AND status IN ('open', 'acknowledged')
  ORDER BY created_at DESC LIMIT 1
`;

const SQL_INSERT_INCIDENT = `
  INSERT INTO efos_incidents (
    incident_id, incident_key, kind, severity, status,
    job_id, first_detected_at, last_detected_at, detected_count,
    message, details_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, 'open', ?, ?, ?, 1, ?, ?, ?, ?)
`;

const SQL_UPDATE_INCIDENT = `
  UPDATE efos_incidents
  SET severity = ?, last_detected_at = ?, detected_count = detected_count + 1,
      message = ?, details_json = ?, updated_at = ?
  WHERE incident_id = ?
`;

const SQL_RESOLVE_FX_INCIDENTS = `
  UPDATE efos_incidents
  SET status = 'resolved', resolved_at = ?, resolved_by = 'system', updated_at = ?
  WHERE kind LIKE 'fx.%' AND status IN ('open', 'acknowledged')
`;

// ── Worker ───────────────────────────────────────────────────────────────

export interface FxDualIngestWorkerHandle {
  stop: () => void;
}

export function startFxDualIngestWorker(
  db: Database,
  log: FastifyBaseLogger,
  providers: { primary: FxProvider; secondary: FxProvider },
  policy?: Partial<FxPolicy>,
): FxDualIngestWorkerHandle {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const fxPolicy: FxPolicy = { ...DEFAULT_FX_POLICY, ...policy };

  /**
   * Fetch a quote from a provider (non-fatal on failure).
   */
  async function fetchQuote(provider: FxProvider, label: string): Promise<FxQuote | null> {
    try {
      return await provider.fetchEthUsd();
    } catch (err: unknown) {
      log.warn({ error: (err as Error).message, source: label }, 'fxDualIngest: fetch failed');
      return null;
    }
  }

  /**
   * Get latest stored rate for a source (fallback when fetch fails).
   */
  function latestStored(source: string): { id: string; price_usd_e8: string; observed_at: string } | null {
    return db.prepare(SQL_LATEST_RATE).get(source) as {
      id: string; price_usd_e8: string; observed_at: string;
    } | null;
  }

  /**
   * Build a QuoteSnapshot from a fresh fetch or stored fallback.
   */
  function buildSnapshot(
    fresh: FxQuote | null,
    freshId: string | null,
    source: string,
  ): QuoteSnapshot {
    if (fresh && freshId) {
      return {
        fxRateId: freshId,
        priceUsdE8: fresh.price_usd_e8,
        observedAt: fresh.observed_at,
      };
    }
    // Fallback to latest stored
    const stored = latestStored(source);
    if (stored) {
      return {
        fxRateId: stored.id,
        priceUsdE8: stored.price_usd_e8,
        observedAt: stored.observed_at,
      };
    }
    return { fxRateId: null, priceUsdE8: null, observedAt: null };
  }

  /**
   * Raise or update an FX incident (idempotent).
   */
  function handleIncident(
    kind: string,
    status: string,
    confidence: string,
    spreadBps: number | null,
    healthId: string,
    t: string,
  ): void {
    const severity = status === 'down' ? 'critical'
      : status === 'divergent' ? 'critical'
        : 'warning';

    const msg = `FX ${status}: confidence=${confidence}, spread=${spreadBps ?? '?'}bps`;
    const details = JSON.stringify({
      fx_health_id: healthId,
      status,
      confidence,
      spread_bps: spreadBps,
      primary_source: fxPolicy.primary_source,
      secondary_source: fxPolicy.secondary_source,
    });

    // Check for existing open FX incident
    const existing = db.prepare(SQL_OPEN_FX_INCIDENT).get() as {
      incident_id: string; status: string; kind: string;
    } | undefined;

    if (existing) {
      // Update existing incident
      db.prepare(SQL_UPDATE_INCIDENT).run(severity, t, msg, details, t, existing.incident_id);
      log.info({ incident_id: existing.incident_id, kind }, 'fxDualIngest: updated existing FX incident');
    } else {
      // Create new incident
      const incId = `inc_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const key = `fx:${kind}:${t.slice(0, 13)}`; // hourly dedup key
      try {
        db.prepare(SQL_INSERT_INCIDENT).run(
          incId, key, kind, severity,
          'ETH/USD', // job_id (using pair as subject)
          t, t, // first_detected_at, last_detected_at
          msg, details, t, t,
        );
        log.warn({ incident_id: incId, kind, status, confidence }, 'fxDualIngest: created FX incident');
      } catch (err: unknown) {
        // UNIQUE constraint collision — another incident created concurrently
        log.debug({ error: (err as Error).message }, 'fxDualIngest: incident already exists (idempotent)');
      }
    }
  }

  async function tick(): Promise<void> {
    const t = nowIso();

    // 1. Fetch both providers
    const [primaryQuote, secondaryQuote] = await Promise.all([
      fetchQuote(providers.primary, fxPolicy.primary_source),
      fetchQuote(providers.secondary, fxPolicy.secondary_source),
    ]);

    // 2. Persist any successful quotes
    let primaryId: string | null = null;
    let secondaryId: string | null = null;

    if (primaryQuote) {
      const r = writeFxQuote(db, primaryQuote);
      primaryId = r.id;
    }
    if (secondaryQuote) {
      const r = writeFxQuote(db, secondaryQuote);
      secondaryId = r.id;
    }

    // 3. Build snapshots (use fresh quote or fallback to stored)
    const pSnap = buildSnapshot(primaryQuote, primaryId, fxPolicy.primary_source);
    const sSnap = buildSnapshot(secondaryQuote, secondaryId, fxPolicy.secondary_source);

    // 4. Evaluate health
    const health = evaluateFxHealth(fxPolicy, pSnap, sSnap, t);

    // 5. Persist health snapshot
    const healthId = `fxh_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    db.prepare(SQL_INSERT_HEALTH).run(
      healthId,
      fxPolicy.primary_source,
      fxPolicy.secondary_source,
      pSnap.fxRateId,
      sSnap.fxRateId,
      pSnap.priceUsdE8,
      sSnap.priceUsdE8,
      health.spreadBps,
      health.confidence,
      health.status,
      JSON.stringify(health.notes),
      t,
    );

    log.info(
      {
        confidence: health.confidence,
        status: health.status,
        spread_bps: health.spreadBps,
        primary: pSnap.priceUsdE8 ? 'ok' : 'miss',
        secondary: sSnap.priceUsdE8 ? 'ok' : 'miss',
      },
      'fxDualIngest: health evaluated',
    );

    // 6. Incident handling
    if (health.shouldIncident && health.incidentKind) {
      handleIncident(
        health.incidentKind,
        health.status,
        health.confidence,
        health.spreadBps,
        healthId,
        t,
      );
    } else if (health.status === 'ok') {
      // Auto-resolve any open FX incidents
      const resolved = db.prepare(SQL_RESOLVE_FX_INCIDENTS).run(t, t);
      if (resolved.changes > 0) {
        log.info({ resolved: resolved.changes }, 'fxDualIngest: auto-resolved FX incidents');
      }
    }
  }

  // Initial tick
  tick().catch((err: unknown) => {
    log.warn({ error: (err as Error).message }, 'fxDualIngest: initial tick failed');
  });

  timer = setInterval(() => {
    if (stopped) return;
    tick().catch((err: unknown) => {
      log.warn({ error: (err as Error).message }, 'fxDualIngest: tick failed');
    });
  }, POLL_INTERVAL_MS);

  log.info(
    { primary: fxPolicy.primary_source, secondary: fxPolicy.secondary_source },
    'fxDualIngest: started (polling every 60s)',
  );

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      log.info('fxDualIngest: stopped');
    },
  };
}
