/**
 * Coinbase FX provider.
 *
 * Uses the public Coinbase v2 spot price endpoint (no auth required).
 *
 * Response shape:
 *   { "data": { "base": "ETH", "currency": "USD", "amount": "3123.45" } }
 *
 * observed_at is set to the current wall-clock time because the Coinbase spot
 * endpoint does not return a server timestamp.
 */

import { decimalToIntScaled } from '../scale.js';
import type { FxProvider, FxQuote } from '../FxProvider.js';

export class CoinbaseProvider implements FxProvider {
  readonly source = 'coinbase';

  async fetchEthUsd(): Promise<FxQuote> {
    const url = 'https://api.coinbase.com/v2/prices/ETH-USD/spot';
    const res  = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal:  AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new Error(`Coinbase HTTP ${res.status}: ${await res.text().catch(() => '?')}`);
    }

    const body = (await res.json()) as {
      data?: { base?: string; currency?: string; amount?: string };
    };

    const amountStr = body?.data?.amount;
    if (!amountStr || !/^\d+(\.\d+)?$/.test(amountStr)) {
      throw new Error(`Coinbase: unexpected response body: ${JSON.stringify(body)}`);
    }

    const price_usd_e8  = decimalToIntScaled(amountStr, 8);
    const observed_at   = new Date().toISOString();

    return {
      base:     'ETH',
      quote:    'USD',
      source:   this.source,
      price_usd_e8,
      observed_at,
      evidence: { raw: body, parsed_amount: amountStr },
    };
  }
}
