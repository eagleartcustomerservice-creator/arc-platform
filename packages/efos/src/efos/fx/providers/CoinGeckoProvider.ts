/**
 * CoinGecko FX provider.
 *
 * Uses the public CoinGecko v3 simple/price endpoint (no API key required for
 * low-volume usage). Supports an optional COINGECKO_API_KEY env var for the
 * Pro / Demo tier which lifts rate-limits.
 *
 * Response shape:
 *   { "ethereum": { "usd": 3123.45, "last_updated_at": 1710000000 } }
 */

import { decimalToIntScaled } from '../scale.js';
import type { FxProvider, FxQuote } from '../FxProvider.js';

export class CoinGeckoProvider implements FxProvider {
  readonly source = 'coingecko';

  async fetchEthUsd(): Promise<FxQuote> {
    const apiKey = process.env.COINGECKO_API_KEY ?? '';
    const headers: Record<string, string> = { 'Accept': 'application/json' };
    if (apiKey) headers['x-cg-demo-api-key'] = apiKey;

    const url =
      'https://api.coingecko.com/api/v3/simple/price' +
      '?ids=ethereum&vs_currencies=usd&include_last_updated_at=true';

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      throw new Error(`CoinGecko HTTP ${res.status}: ${await res.text().catch(() => '?')}`);
    }

    const body = (await res.json()) as {
      ethereum?: { usd?: number; last_updated_at?: number };
    };

    const usd = body?.ethereum?.usd;
    const lastUpdatedAt = body?.ethereum?.last_updated_at;

    if (typeof usd !== 'number' || usd <= 0) {
      throw new Error(`CoinGecko: unexpected response body: ${JSON.stringify(body)}`);
    }

    // Convert to price_usd_e8 without float drift
    const priceStr = usd.toFixed(8); // safe: CoinGecko prices never need >8 dp
    const price_usd_e8 = decimalToIntScaled(priceStr, 8);

    const observed_at = lastUpdatedAt
      ? new Date(lastUpdatedAt * 1_000).toISOString()
      : new Date().toISOString();

    return {
      base: 'ETH',
      quote: 'USD',
      source: this.source,
      price_usd_e8,
      observed_at,
      evidence: { raw: body, parsed_usd: usd, price_str: priceStr },
    };
  }
}
