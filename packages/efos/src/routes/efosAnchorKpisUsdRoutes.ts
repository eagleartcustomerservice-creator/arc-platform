/**
 * EFOS Anchor USD KPI Routes — accounting-grade, BigInt-safe
 *
 * Routes:
 *   GET  /efos/anchors/kpis-usd           — USD cost KPIs from stored cost_usd_e8
 *   GET  /efos/anchors/cost-usd/by-day    — daily USD cost series for charting
 *   POST /efos/analytics/usd/backfill     — backfill historical attempts with USD pricing
 *
 * Priority: uses persisted cost_usd_e8 (immutable, time-aligned FX).
 * Fallback: attempts without cost_usd_e8 use latest spot rate (flagged).
 *
 * All USD values returned as:
 *   _e8   string — USD × 1e8 exact integer string
 *   _usd  string — human-readable decimal string
 *   _cents string — whole cents (integer string)
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk } from '@arc/shared/utils/response';
import { fxRatesKpiUsdQuerySchema } from '../schemas/efosFxRates.js';
import {
  bi,
  quantileBigInt,
  sumBigInt,
  sortBigIntAsc,
} from '../efos/analytics/bigint.js';
import { weiToUsdE8, weiCostToUsdE8, usdE8ToUsdString, usdE8ToCents } from '../efos/analytics/usd.js';
import { lookupFxAtOrBefore, fxAgeSec } from '../efos/fx/lookup.js';
import { nowIso } from '../services/efosUtil.js';
import type { Database } from 'better-sqlite3';

// ── Helpers ──────────────────────────────────────────────────────────────

function loadLatestFxRate(
  db: Database,
  source?: string | null,
): { id: string; price_usd_e8: string; source: string; observed_at: string; fetched_at: string } | null {
  const sourceClause = source ? 'AND source = ?' : '';
  const params: unknown[] = source ? [source] : [];

  return db.prepare(`
    SELECT id, price_usd_e8, source, observed_at, fetched_at
    FROM   efos_fx_rates
    WHERE  base_asset = 'ETH' AND quote_asset = 'USD'
           ${sourceClause}
    ORDER  BY observed_at DESC
    LIMIT  1
  `).get(...params) as { id: string; price_usd_e8: string; source: string; observed_at: string; fetched_at: string } | null;
}

function usdFields(usdE8: bigint) {
  return {
    e8: usdE8.toString(),
    usd: usdE8ToUsdString(usdE8),
    cents: usdE8ToCents(usdE8).toString(),
  };
}

const SQL_CHAIN_FX_PREFS = `
  SELECT fx_source_preference, fx_max_age_sec
  FROM efos_chain_network_registry
  WHERE chain = ? AND is_enabled = 1
  LIMIT 1
`;

// ── Plugin ───────────────────────────────────────────────────────────────

export default async function efosAnchorKpisUsdRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/anchors/kpis-usd ──────────────────────────────────────────
  fastify.get(
    '/efos/anchors/kpis-usd',
    { schema: { querystring: fxRatesKpiUsdQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string; days?: number; source?: string };
      const days = Math.min(query.days ?? 30, 365);
      const chainKey = query.chain_key ?? null;
      const fxSource = query.source ?? null;

      // Load latest FX rate for fallback + display
      const fxRow = loadLatestFxRate(db, fxSource);
      if (!fxRow) {
        reply.code(404);
        return reply.send({
          ok: false,
          error: { code: 'efos.fx_rate.not_found', message: 'No ETH/USD FX rate available' },
        });
      }
      const spotEthUsdE8 = bi(fxRow.price_usd_e8);

      const chainClause = chainKey ? 'AND aj.chain_key = ?' : '';
      const params: unknown[] = [`-${days} days`];
      if (chainKey) params.push(chainKey);

      // Fetch attempts with both cost_wei and cost_usd_e8 (the latter may be NULL)
      const rows = db.prepare(`
        SELECT aj.id AS anchor_job_id, aj.status,
               ta.cost_wei, ta.cost_usd_e8
        FROM efos_anchor_jobs aj
        LEFT JOIN efos_tx_attempts ta ON ta.anchor_job_id = aj.id
        WHERE aj.created_at >= datetime('now', ?)
              ${chainClause}
        ORDER BY aj.id
      `).all(...params) as {
        anchor_job_id: string; status: string;
        cost_wei: string | null; cost_usd_e8: string | null;
      }[];

      // Per-job USD totals for confirmed jobs
      // Use persisted cost_usd_e8 when available; fallback to spot conversion
      const confirmedJobUsd = new Map<string, bigint>();
      let persistedCount = 0;
      let spotFallbackCount = 0;

      for (const r of rows) {
        if (r.status === 'confirmed') {
          let attemptUsd = 0n;
          if (r.cost_usd_e8) {
            attemptUsd = bi(r.cost_usd_e8);
            persistedCount++;
          } else if (r.cost_wei) {
            attemptUsd = weiToUsdE8(bi(r.cost_wei), spotEthUsdE8);
            spotFallbackCount++;
          }

          if (attemptUsd > 0n) {
            const prev = confirmedJobUsd.get(r.anchor_job_id) ?? 0n;
            confirmedJobUsd.set(r.anchor_job_id, prev + attemptUsd);
          }
        }
      }

      const perJobCosts = Array.from(confirmedJobUsd.values()).filter((v) => v > 0n);
      const sorted = sortBigIntAsc(perJobCosts);
      const spend = sumBigInt(perJobCosts);
      const avg = perJobCosts.length > 0 ? spend / BigInt(perJobCosts.length) : 0n;
      const p50 = quantileBigInt(sorted, 0.50);
      const p95 = quantileBigInt(sorted, 0.95);

      // Status counts (deduplicated)
      const statusCounts: Record<string, number> = {};
      const seenJobs = new Set<string>();
      for (const r of rows) {
        if (!seenJobs.has(r.anchor_job_id)) {
          seenJobs.add(r.anchor_job_id);
          statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
        }
      }

      return sendOk(reply, {
        chain_key: chainKey,
        window_days: days,

        spend: usdFields(spend),
        avg_cost_per_confirmed: usdFields(avg),
        p50_cost_per_confirmed: usdFields(p50),
        p95_cost_per_confirmed: usdFields(p95),

        confirmed_jobs: confirmedJobUsd.size,
        status_counts: statusCounts,

        // Pricing provenance
        pricing: {
          persisted_attempts: persistedCount,
          spot_fallback_attempts: spotFallbackCount,
          accounting_grade: spotFallbackCount === 0,
        },

        fx: {
          source: fxRow.source,
          price_usd_e8: fxRow.price_usd_e8,
          eth_usd: usdE8ToUsdString(spotEthUsdE8),
          observed_at: fxRow.observed_at,
          fetched_at: fxRow.fetched_at,
        },
      });
    },
  );

  // ── GET /efos/anchors/cost-usd/by-day ───────────────────────────────────
  fastify.get(
    '/efos/anchors/cost-usd/by-day',
    { schema: { querystring: fxRatesKpiUsdQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string; days?: number; source?: string };
      const days = Math.min(query.days ?? 30, 365);
      const chainKey = query.chain_key ?? null;
      const fxSource = query.source ?? null;

      const fxRow = loadLatestFxRate(db, fxSource);
      if (!fxRow) {
        reply.code(404);
        return reply.send({
          ok: false,
          error: { code: 'efos.fx_rate.not_found', message: 'No ETH/USD FX rate available' },
        });
      }
      const spotEthUsdE8 = bi(fxRow.price_usd_e8);

      const chainClause = chainKey ? 'AND aj.chain_key = ?' : '';
      const params: unknown[] = [`-${days} days`];
      if (chainKey) params.push(chainKey);

      const rows = db.prepare(`
        SELECT
          ta.cost_wei, ta.cost_usd_e8,
          ta.created_at,
          aj.id AS anchor_job_id,
          aj.status
        FROM efos_tx_attempts ta
        JOIN efos_anchor_jobs aj ON aj.id = ta.anchor_job_id
        WHERE ta.cost_wei IS NOT NULL
              AND ta.created_at >= datetime('now', ?)
              ${chainClause}
        ORDER BY ta.created_at ASC
      `).all(...params) as {
        cost_wei: string; cost_usd_e8: string | null; created_at: string;
        anchor_job_id: string; status: string;
      }[];

      // Bucket by UTC day
      const buckets = new Map<string, {
        spendUsdE8: bigint;
        confirmedJobs: Set<string>;
        jobCostE8: Map<string, bigint>;
        attemptCount: number;
      }>();

      for (const r of rows) {
        const day = r.created_at.slice(0, 10);
        if (!buckets.has(day)) {
          buckets.set(day, {
            spendUsdE8: 0n,
            confirmedJobs: new Set(),
            jobCostE8: new Map(),
            attemptCount: 0,
          });
        }
        const b = buckets.get(day)!;

        // Use persisted cost_usd_e8 when available; fallback to spot
        const usdE8 = r.cost_usd_e8
          ? bi(r.cost_usd_e8)
          : weiToUsdE8(bi(r.cost_wei), spotEthUsdE8);

        b.spendUsdE8 += usdE8;
        b.attemptCount++;

        if (r.status === 'confirmed') {
          b.confirmedJobs.add(r.anchor_job_id);
          const prev = b.jobCostE8.get(r.anchor_job_id) ?? 0n;
          b.jobCostE8.set(r.anchor_job_id, prev + usdE8);
        }
      }

      const series = Array.from(buckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, b]) => {
          const confirmedCount = b.confirmedJobs.size;
          let avgE8 = 0n;
          if (confirmedCount > 0) {
            let s = 0n;
            for (const v of b.jobCostE8.values()) s += v;
            avgE8 = s / BigInt(confirmedCount);
          }

          return {
            day,
            spend_usd_e8: b.spendUsdE8.toString(),
            spend_usd: usdE8ToUsdString(b.spendUsdE8),
            spend_usd_cents: usdE8ToCents(b.spendUsdE8).toString(),
            avg_cost_usd_e8: avgE8.toString(),
            avg_cost_usd: usdE8ToUsdString(avgE8),
            avg_cost_usd_cents: usdE8ToCents(avgE8).toString(),
            confirmed_jobs: confirmedCount,
            attempt_count: b.attemptCount,
          };
        });

      return sendOk(reply, {
        series,
        chain_key: chainKey,
        window_days: days,
        fx: {
          source: fxRow.source,
          price_usd_e8: fxRow.price_usd_e8,
          eth_usd: usdE8ToUsdString(spotEthUsdE8),
          observed_at: fxRow.observed_at,
          fetched_at: fxRow.fetched_at,
        },
      });
    },
  );

  // ── POST /efos/analytics/usd/backfill — price historical attempts ──
  fastify.post(
    '/efos/analytics/usd/backfill',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string; days?: number };
      const days = Math.min(Number(query.days ?? 30), 365);
      const chainKey = query.chain_key ?? null;

      const chainClause = chainKey ? 'AND aj.chain_key = ?' : '';
      const params: unknown[] = [`-${days} days`];
      if (chainKey) params.push(chainKey);

      // Find unpriced mined attempts
      const rows = db.prepare(`
        SELECT ta.id, aj.chain_key, ta.mined_at, ta.cost_wei
        FROM efos_tx_attempts ta
        JOIN efos_anchor_jobs aj ON aj.id = ta.anchor_job_id
        WHERE ta.cost_wei IS NOT NULL
          AND ta.mined_at IS NOT NULL
          AND ta.cost_usd_e8 IS NULL
          AND ta.mined_at >= datetime('now', ?)
          ${chainClause}
        ORDER BY ta.mined_at ASC
        LIMIT 1000
      `).all(...params) as {
        id: string; chain_key: string; mined_at: string; cost_wei: string;
      }[];

      let priced = 0;
      let skippedNoFx = 0;
      let skippedOldFx = 0;
      const now = nowIso();

      const setUsdStmt = db.prepare(`
        UPDATE efos_tx_attempts
        SET fx_rate_id       = ?,
            usd_price_source = ?,
            cost_usd_e8      = ?,
            usd_priced_at    = ?
        WHERE id = ? AND cost_usd_e8 IS NULL
      `);

      for (const r of rows) {
        // Resolve chain-level FX prefs
        const chain = r.chain_key.includes(':') ? r.chain_key.split(':')[0] : r.chain_key;
        const chainRow = db.prepare(SQL_CHAIN_FX_PREFS).get(chain) as {
          fx_source_preference: string | null;
          fx_max_age_sec: number | null;
        } | undefined;

        const sourcePref = chainRow?.fx_source_preference ?? null;
        const maxAgeSec = chainRow?.fx_max_age_sec ?? 300;

        const fx = lookupFxAtOrBefore(db, {
          eventTimeIso: r.mined_at,
          source: sourcePref,
        });

        if (!fx) {
          skippedNoFx++;
          continue;
        }

        const age = fxAgeSec(r.mined_at, fx.observed_at);
        if (age > maxAgeSec) {
          skippedOldFx++;
          continue;
        }

        const usdE8 = weiCostToUsdE8(bi(r.cost_wei), bi(fx.price_usd_e8));

        const info = setUsdStmt.run(
          fx.id,
          fx.source,
          usdE8.toString(),
          now,
          r.id,
        );

        if (info.changes > 0) priced++;
      }

      return sendOk(reply, {
        scanned: rows.length,
        priced,
        skipped_no_fx: skippedNoFx,
        skipped_old_fx: skippedOldFx,
      });
    },
  );
}
