/**
 * fxIngestWorker — polls ETH/USD price every 60 seconds and persists to DB.
 *
 * Failure is non-fatal: any error is logged as a warning and the interval
 * continues.  CoinGecko is tried first; if it fails Coinbase is used as
 * a fallback.
 */

import { writeFxQuote } from '../fx/writeFxQuote.js';
import { CoinGeckoProvider }  from '../fx/providers/CoinGeckoProvider.js';
import { CoinbaseProvider }   from '../fx/providers/CoinbaseProvider.js';
import type { FxProvider }    from '../fx/FxProvider.js';

export interface FxIngestWorkerHandle {
  stop: () => void;
}

const INTERVAL_MS = 60_000; // 60 s

export function startFxIngestWorker(db: any, log: any): FxIngestWorkerHandle {
  const providers: FxProvider[] = [
    new CoinGeckoProvider(),
    new CoinbaseProvider(),
  ];

  async function ingest(): Promise<void> {
    for (const provider of providers) {
      try {
        const quote  = await provider.fetchEthUsd();
        const result = writeFxQuote(db, quote);
        if (result.inserted) {
          log.debug(
            { source: provider.source, price_usd_e8: quote.price_usd_e8, observed_at: quote.observed_at },
            'efos.fx: rate ingested',
          );
        } else {
          log.trace(
            { source: provider.source, observed_at: quote.observed_at },
            'efos.fx: duplicate row skipped (INSERT OR IGNORE)',
          );
        }
        return; // success — skip fallback providers
      } catch (err: any) {
        log.warn(
          { provider: provider.source, error: err?.message },
          'efos.fx: provider fetch failed, trying fallback',
        );
      }
    }
    log.warn('efos.fx: all providers failed — no rate stored this cycle');
  }

  // Run immediately on startup, then on interval
  void ingest();
  const timer = setInterval(() => void ingest(), INTERVAL_MS);

  return {
    stop: () => clearInterval(timer),
  };
}
