/**
 * orderDraft — cross-page order state
 *
 * Persists the in-progress order across the 5-step POD workflow:
 *   Upload → Build → Proof → Checkout → Orders
 *
 * Uses sessionStorage so it clears when the tab closes.
 */

const KEY = 'eagle_order_draft';

export interface AssetMeta {
  id: string;
  filename: string;
  width_px: number;
  height_px: number;
  dpi: number;
  color_space?: string;
  bit_depth?: number;
  preflight_status: 'pending' | 'processing' | 'passed' | 'warnings' | 'failed';
  preflight_checks?: PreflightCheck[];
}

export interface PreflightCheck {
  check: string;
  passed: boolean;
  severity: 'info' | 'warning' | 'error';
  message: string;
}

export interface OrderDraft {
  asset_id?: string;
  asset?: AssetMeta;
  spec_id?: string;
  spec_name?: string;       // e.g. "16×20" – Hahnemühle Photo Rag 308"
  crop_mode?: 'fit' | 'fill';
  order_id?: string;
  order_item_id?: string;
  proof_id?: string;
  quantity?: number;
}

function isClient() {
  return typeof window !== 'undefined';
}

export function getDraft(): OrderDraft {
  if (!isClient()) return {};
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OrderDraft) : {};
  } catch {
    return {};
  }
}

export function setDraft(updates: Partial<OrderDraft>): OrderDraft {
  const current = getDraft();
  const next = { ...current, ...updates };
  if (isClient()) {
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }
  return next;
}

export function clearDraft(): void {
  if (isClient()) {
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  }
}
