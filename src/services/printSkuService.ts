/**
 * Print SKU Service
 *
 * Manages the print SKU catalog and implements the canonical pricing formula:
 *
 *   COGS = (A × (Cm + Ci) × W) + L + O
 *   Price = round_to_ladder( (COGS / (1 - GM)) × M )
 *
 * Where:
 *   A = area_sq_in
 *   Cm = media_cost_per_sq_in
 *   Ci = ink_cost_per_sq_in
 *   W = waste_multiplier (1.12 default)
 *   L = labor_cost (flat per size class)
 *   O = overhead_alloc (flat per size class)
 *   GM = target_gross_margin (0.65–0.70 by media)
 *   M = modifiers (rush × borderless, multiplicative)
 *
 * Price rounding:
 *   < $200   → nearest $5
 *   $200-$1000 → nearest $10
 *   > $1000  → nearest $25
 */

export type MediaFamily = 'RAG' | 'BARYTA' | 'LUSTER' | 'METALLIC' | 'CANVAS';
export type TurnaroundTier = 'STD' | 'RUSH' | 'ECONOMY';
export type SizeClass = 'SMALL' | 'MEDIUM' | 'LARGE' | 'XL';
export type BorderPreset = 'B0' | 'B1' | 'B2' | 'CUSTOM';

export interface PrintSku {
  sku_id: string;
  sku_code: string;
  sku_type: 'PRINT';
  media_family: MediaFamily;
  width_in: number;
  height_in: number;
  area_sq_in: number;
  border_preset: BorderPreset;
  border_in: number;
  image_area_width_in: number;
  image_area_height_in: number;
  turnaround_tier: TurnaroundTier;
  size_class: SizeClass;
  is_active: boolean;
  sort_order: number;
  cached_cogs_usd?: number;
  cached_list_price_usd?: number;
  pricing_policy_id: string;
}

export interface PrintPricingPolicy {
  policy_id: string;
  policy_version: number;
  media_cost_rag: number;
  media_cost_baryta: number;
  media_cost_luster: number;
  ink_cost_rag: number;
  ink_cost_baryta: number;
  ink_cost_luster: number;
  waste_multiplier: number;
  labor_small_usd: number;
  labor_medium_usd: number;
  labor_large_usd: number;
  labor_xl_usd: number;
  overhead_small_usd: number;
  overhead_medium_usd: number;
  overhead_large_usd: number;
  overhead_xl_usd: number;
  gm_rag: number;
  gm_baryta: number;
  gm_luster: number;
  tier_mod_std: number;
  tier_mod_rush: number;
  tier_mod_economy: number;
  border_mod_b0: number;
  border_mod_b1: number;
  border_mod_b2: number;
  rounding_ladder_json: string;
}

export interface ComputedPrice {
  sku_code: string;
  area_sq_in: number;
  cogs_usd: number;
  cogs_breakdown: {
    material_cost: number;
    waste_addon: number;
    labor: number;
    overhead: number;
  };
  list_price_usd: number;
  gross_margin: number;
  target_gm: number;
  modifiers_applied: Record<string, number>;
  pricing_policy_id: string;
}

export interface SkuPrintReadiness {
  sku_code: string;
  ppi_status: 'PASS' | 'CONDITIONAL_PASS' | 'FAIL';
  effective_ppi: number;
  min_required_ppi: number;
  is_available: boolean;
  disclaimer?: string;
}

// ── Pricing Helpers ─────────────────────────────────────────────────────────

function getMediaCosts(
  media: MediaFamily,
  policy: PrintPricingPolicy,
): { mediaCost: number; inkCost: number; gm: number } {
  switch (media) {
    case 'RAG':
      return { mediaCost: policy.media_cost_rag, inkCost: policy.ink_cost_rag, gm: policy.gm_rag };
    case 'BARYTA':
      return { mediaCost: policy.media_cost_baryta, inkCost: policy.ink_cost_baryta, gm: policy.gm_baryta };
    case 'LUSTER':
      return { mediaCost: policy.media_cost_luster, inkCost: policy.ink_cost_luster, gm: policy.gm_luster };
    default:
      // Fallback: use RAG rates
      return { mediaCost: policy.media_cost_rag, inkCost: policy.ink_cost_rag, gm: policy.gm_rag };
  }
}

function getLaborOverhead(
  sizeClass: SizeClass,
  policy: PrintPricingPolicy,
): { labor: number; overhead: number } {
  switch (sizeClass) {
    case 'SMALL':
      return { labor: policy.labor_small_usd, overhead: policy.overhead_small_usd };
    case 'MEDIUM':
      return { labor: policy.labor_medium_usd, overhead: policy.overhead_medium_usd };
    case 'LARGE':
      return { labor: policy.labor_large_usd, overhead: policy.overhead_large_usd };
    case 'XL':
      return { labor: policy.labor_xl_usd, overhead: policy.overhead_xl_usd };
  }
}

function getTierModifier(tier: TurnaroundTier, policy: PrintPricingPolicy): number {
  switch (tier) {
    case 'STD':     return policy.tier_mod_std;
    case 'RUSH':    return policy.tier_mod_rush;
    case 'ECONOMY': return policy.tier_mod_economy;
  }
}

function getBorderModifier(border: BorderPreset, policy: PrintPricingPolicy): number {
  switch (border) {
    case 'B0':     return policy.border_mod_b0;
    case 'B1':     return policy.border_mod_b1;
    case 'B2':     return policy.border_mod_b2;
    case 'CUSTOM': return policy.border_mod_b0; // same risk as borderless by default
  }
}

export function roundToLadder(price: number, ladderJson: string): number {
  interface Rung { max_price: number; step: number }
  let ladder: Rung[] = [{ max_price: 200, step: 5 }, { max_price: 1000, step: 10 }, { max_price: 999999, step: 25 }];
  try {
    ladder = JSON.parse(ladderJson);
  } catch { /* use default */ }

  for (const rung of ladder) {
    if (price <= rung.max_price) {
      return Math.ceil(price / rung.step) * rung.step;
    }
  }
  const last = ladder[ladder.length - 1];
  return Math.ceil(price / last.step) * last.step;
}

export function computeSkuPrice(sku: PrintSku, policy: PrintPricingPolicy): ComputedPrice {
  const { mediaCost, inkCost, gm } = getMediaCosts(sku.media_family, policy);
  const { labor, overhead } = getLaborOverhead(sku.size_class, policy);
  const tierMod = getTierModifier(sku.turnaround_tier, policy);
  const borderMod = getBorderModifier(sku.border_preset, policy);

  // COGS formula
  const rawMaterialCost = sku.area_sq_in * (mediaCost + inkCost);
  const wasteCost = rawMaterialCost * (policy.waste_multiplier - 1);
  const material_cost = rawMaterialCost + wasteCost;
  const cogs = material_cost + labor + overhead;

  // Price formula: COGS / (1 - GM) * modifiers
  const combinedModifier = tierMod * borderMod;
  const rawPrice = (cogs / (1 - gm)) * combinedModifier;
  const list_price_usd = roundToLadder(rawPrice, policy.rounding_ladder_json);

  const actual_gm = (list_price_usd - cogs) / list_price_usd;

  return {
    sku_code: sku.sku_code,
    area_sq_in: sku.area_sq_in,
    cogs_usd: Math.round(cogs * 100) / 100,
    cogs_breakdown: {
      material_cost: Math.round(material_cost * 100) / 100,
      waste_addon: Math.round(wasteCost * 100) / 100,
      labor: Math.round(labor * 100) / 100,
      overhead: Math.round(overhead * 100) / 100,
    },
    list_price_usd,
    gross_margin: Math.round(actual_gm * 1000) / 1000,
    target_gm: gm,
    modifiers_applied: {
      tier: tierMod,
      border: borderMod,
      combined: combinedModifier,
    },
    pricing_policy_id: policy.policy_id,
  };
}

// ── Effective PPI Calculation ──────────────────────────────────────────────

const PPI_THRESHOLDS = [
  { maxLongEdge: 16,       minPass: 300, minConditional: 240 },
  { maxLongEdge: 24,       minPass: 240, minConditional: 200 },
  { maxLongEdge: 40,       minPass: 200, minConditional: 180 },
  { maxLongEdge: Infinity, minPass: 180, minConditional: 160 },
];

export function computeEffectivePpi(
  pixelWidth: number,
  pixelHeight: number,
  printWidthIn: number,
  printHeightIn: number,
): { ppi: number; longEdge: number } {
  const ppi = Math.min(pixelWidth / printWidthIn, pixelHeight / printHeightIn);
  const longEdge = Math.max(printWidthIn, printHeightIn);
  return { ppi, longEdge };
}

export function checkSkuReadiness(
  sku: PrintSku,
  pixelWidth: number,
  pixelHeight: number,
): SkuPrintReadiness {
  const { ppi, longEdge } = computeEffectivePpi(
    pixelWidth,
    pixelHeight,
    sku.image_area_width_in,
    sku.image_area_height_in,
  );

  const threshold = PPI_THRESHOLDS.find((t) => longEdge <= t.maxLongEdge) ?? PPI_THRESHOLDS[PPI_THRESHOLDS.length - 1];

  if (ppi >= threshold.minPass) {
    return {
      sku_code: sku.sku_code,
      ppi_status: 'PASS',
      effective_ppi: Math.round(ppi),
      min_required_ppi: threshold.minPass,
      is_available: true,
    };
  }

  if (ppi >= threshold.minConditional) {
    return {
      sku_code: sku.sku_code,
      ppi_status: 'CONDITIONAL_PASS',
      effective_ppi: Math.round(ppi),
      min_required_ppi: threshold.minPass,
      is_available: true,
      disclaimer: 'Large Format / Viewing Distance — image may appear softer at close inspection.',
    };
  }

  return {
    sku_code: sku.sku_code,
    ppi_status: 'FAIL',
    effective_ppi: Math.round(ppi),
    min_required_ppi: threshold.minPass,
    is_available: false,
    disclaimer: `Resolution too low for this size (${Math.round(ppi)} PPI, minimum ${threshold.minConditional} PPI required).`,
  };
}

// ── PrintSkuService ────────────────────────────────────────────────────────

export class PrintSkuService {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  /** List all active SKUs, ordered by sort_order. */
  listActive(): PrintSku[] {
    return this.db
      .prepare(`SELECT * FROM print_skus WHERE is_active = 1 ORDER BY sort_order ASC`)
      .all()
      .map(this.mapRow);
  }

  /** Get a SKU by code. */
  getBySku(skuCode: string): PrintSku | null {
    const row = this.db
      .prepare(`SELECT * FROM print_skus WHERE sku_code = ?`)
      .get(skuCode);
    return row ? this.mapRow(row) : null;
  }

  /** Get the active pricing policy. */
  getPricingPolicy(policyId = 'print_pricing_v1'): PrintPricingPolicy | null {
    return this.db
      .prepare(`SELECT * FROM print_pricing_policies WHERE policy_id = ?`)
      .get(policyId) ?? null;
  }

  /**
   * Compute price for a specific SKU using the active pricing policy.
   */
  computePrice(skuCode: string, policyId = 'print_pricing_v1'): ComputedPrice {
    const sku = this.getBySku(skuCode);
    if (!sku) throw new Error(`SKU '${skuCode}' not found`);

    const policy = this.getPricingPolicy(policyId);
    if (!policy) throw new Error(`Pricing policy '${policyId}' not found`);

    return computeSkuPrice(sku, policy);
  }

  /**
   * Compute prices for all active SKUs and cache them.
   * Call this after policy changes.
   */
  recomputeAllPrices(policyId = 'print_pricing_v1'): { updated: number; errors: string[] } {
    const skus = this.listActive();
    const policy = this.getPricingPolicy(policyId);
    if (!policy) throw new Error(`Pricing policy '${policyId}' not found`);

    let updated = 0;
    const errors: string[] = [];
    const now = new Date().toISOString();

    for (const sku of skus) {
      try {
        const price = computeSkuPrice(sku, policy);
        this.db
          .prepare(
            `UPDATE print_skus SET
               cached_cogs_usd = ?,
               cached_list_price_usd = ?,
               pricing_policy_id = ?,
               pricing_computed_at = ?,
               updated_at = ?
             WHERE sku_code = ?`,
          )
          .run(
            price.cogs_usd,
            price.list_price_usd,
            policyId,
            now,
            now,
            sku.sku_code,
          );
        updated++;
      } catch (err: any) {
        errors.push(`${sku.sku_code}: ${err.message}`);
      }
    }

    return { updated, errors };
  }

  /**
   * Check which SKUs are available for a given master asset based on pixel dimensions.
   * Returns available SKUs with effective PPI and pricing.
   */
  checkMasterReadiness(
    pixelWidth: number,
    pixelHeight: number,
    policyId = 'print_pricing_v1',
  ): Array<SkuPrintReadiness & { price?: ComputedPrice }> {
    const skus = this.listActive();
    const policy = this.getPricingPolicy(policyId);

    return skus.map((sku) => {
      const readiness = checkSkuReadiness(sku, pixelWidth, pixelHeight);
      const price = policy ? computeSkuPrice(sku, policy) : undefined;
      return { ...readiness, price };
    });
  }

  /** Determine size class from paper dimensions. */
  static getSizeClass(widthIn: number, heightIn: number): SizeClass {
    const longEdge = Math.max(widthIn, heightIn);
    if (longEdge <= 14) return 'SMALL';
    if (longEdge <= 24) return 'MEDIUM';
    if (longEdge <= 30) return 'LARGE';
    return 'XL';
  }

  private mapRow(row: any): PrintSku {
    return {
      sku_id: row.sku_id,
      sku_code: row.sku_code,
      sku_type: 'PRINT',
      media_family: row.media_family,
      width_in: row.width_in,
      height_in: row.height_in,
      area_sq_in: row.area_sq_in,
      border_preset: row.border_preset,
      border_in: row.border_in,
      image_area_width_in: row.image_area_width_in,
      image_area_height_in: row.image_area_height_in,
      turnaround_tier: row.turnaround_tier,
      size_class: row.size_class,
      is_active: !!row.is_active,
      sort_order: row.sort_order,
      cached_cogs_usd: row.cached_cogs_usd ?? undefined,
      cached_list_price_usd: row.cached_list_price_usd ?? undefined,
      pricing_policy_id: row.pricing_policy_id,
    };
  }
}
