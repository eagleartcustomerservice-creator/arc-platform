/**
 * printApi — Client-side helpers for the public print-pricing endpoints.
 *
 * All endpoints are unauthenticated and return JSON.
 * Base URL defaults to relative `/v1/print-pricing` so requests go through
 * the Next.js rewrites to the Fastify backend.
 */

const BASE =
  typeof window !== 'undefined'
    ? '/v1/print-pricing'
    : (process.env.PRINT_API_URL ?? 'http://localhost:3000/v1/print-pricing');

/* ── Types ── */

export interface PrintSize {
  size_id: string;
  label: string;
  width_in: number;
  height_in: number;
}

export interface PrintPaper {
  paper_id: string;
  label: string;
  category: string;
  weight_gsm: number;
}

export interface PriceResult {
  size_id: string;
  paper_id: string;
  product_type: string;
  unit_price_usd: number;
  quantity: number;
  total_price_usd: number;
}

export interface BulkPriceResult {
  items: PriceResult[];
  grand_total_usd: number;
}

/* ── Helpers ── */

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? body.reason ?? `API ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/* ── Public API ── */

export function fetchPrintSizes(): Promise<PrintSize[]> {
  return json<PrintSize[]>(`${BASE}/sizes`);
}

export function fetchPrintPapers(): Promise<PrintPaper[]> {
  return json<PrintPaper[]>(`${BASE}/papers`);
}

export function calculatePrice(params: {
  size_id: string;
  paper_id: string;
  product_type: string;
  quantity: number;
}): Promise<PriceResult> {
  return json<PriceResult>(`${BASE}/calculate`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function calculateBulkPrice(
  items: Array<{
    size_id: string;
    paper_id: string;
    product_type: string;
    quantity: number;
  }>,
): Promise<BulkPriceResult> {
  return json<BulkPriceResult>(`${BASE}/calculate-bulk`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}
