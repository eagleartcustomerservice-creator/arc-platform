/**
 * writeFxQuote — persist a normalised FxQuote to efos_fx_rates.
 *
 * Uses INSERT OR IGNORE so duplicate (base, quote, source, observed_at)
 * rows from rapid polling are silently dropped.
 */

import crypto from 'node:crypto';
import type { FxQuote } from './FxProvider.js';

export interface WriteFxQuoteResult {
  id: string;
  inserted: boolean;
}

export function writeFxQuote(db: any, q: FxQuote): WriteFxQuoteResult {
  const id       = `fx_${crypto.randomUUID()}`;
  const now      = new Date().toISOString();

  const info = db.prepare(`
    INSERT OR IGNORE INTO efos_fx_rates
      (id, base_asset, quote_asset, source, price_usd_e8,
       observed_at, fetched_at, evidence_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    q.base,
    q.quote,
    q.source,
    q.price_usd_e8,
    q.observed_at,
    now,
    JSON.stringify(q.evidence ?? {}),
  );

  return { id, inserted: info.changes > 0 };
}
