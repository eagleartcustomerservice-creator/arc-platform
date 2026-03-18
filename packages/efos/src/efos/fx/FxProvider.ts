/**
 * FX provider adapter contract.
 *
 * Every provider returns a single normalised FxQuote regardless of source.
 * price_usd_e8 is a decimal BigInt string (USD * 1e8) to avoid float drift.
 */

export type FxQuote = {
  base: 'ETH';
  quote: 'USD';
  source: string;
  /** USD × 1e8 as decimal string.  e.g. $3 123.45 → "312345000000" */
  price_usd_e8: string;
  /** ISO timestamp from the provider (market/server time) */
  observed_at: string;
  /** Raw response + parsing notes for audit */
  evidence: unknown;
};

export interface FxProvider {
  readonly source: string;
  fetchEthUsd(): Promise<FxQuote>;
}
