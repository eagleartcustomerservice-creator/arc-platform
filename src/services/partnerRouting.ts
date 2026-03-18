/**
 * Partner Routing Service
 *
 * Automated partner selection for print fulfillment.
 * Pipeline: capability → capacity → quality → cost scoring.
 *
 * When no external partner qualifies, falls back to EFA Master Lab.
 */

export interface RoutingCriteria {
  printSize: string;
  paperType: string;
  finish?: string;
  quantity: number;
  rush?: boolean;
  shippingCountry?: string;
}

export interface RoutingDecision {
  partner_id: string;
  partner_name: string;
  strategy: 'scored' | 'fallback' | 'manual';
  score: number;
  reasons: string[];
  capacity_headroom: number;
  estimated_days: number;
  selected_at: string;
}

interface PartnerRow {
  partner_id: string;
  partner_name: string;
  partner_type: string;
  country: string;
  capabilities_json: string;
  max_daily_capacity: number;
  current_capacity: number;
  supports_rush_orders: number;
  qc_pass_rate: number;
  on_time_delivery_rate: number;
  defect_rate: number;
  is_active: number;
  is_accepting_orders: number;
  maintenance_mode: number;
}

interface CapacitySnapshot {
  max_capacity: number;
  current_capacity: number;
  orders_in_queue: number;
  orders_in_production: number;
}

export class PartnerRoutingService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Select the best partner for a print order.
   *
   * Pipeline:
   * 1. Load active, accepting, non-maintenance partners
   * 2. Filter by capability match (size + paper + finish)
   * 3. Filter by capacity (latest snapshot or partner.current_capacity)
   * 4. Filter by rush capability (if rush requested)
   * 5. Score: quality composite × capacity headroom
   * 6. Return top pick or fallback to EFA master lab
   */
  selectPartner(criteria: RoutingCriteria): RoutingDecision {
    const now = new Date().toISOString();

    // 1. Load all active, accepting, non-maintenance partners
    const partners: PartnerRow[] = this.db
      .prepare(
        `
      SELECT partner_id, partner_name, partner_type, country,
             capabilities_json, max_daily_capacity, current_capacity,
             supports_rush_orders, qc_pass_rate, on_time_delivery_rate,
             defect_rate, is_active, is_accepting_orders, maintenance_mode
      FROM print_partners
      WHERE is_active = 1
        AND is_accepting_orders = 1
        AND maintenance_mode = 0
    `,
      )
      .all();

    if (partners.length === 0) {
      return this.fallbackDecision('No active partners found', now);
    }

    // 2. Filter by capability match
    const capable = partners.filter((p) => {
      let caps: any = {};
      try {
        caps = JSON.parse(p.capabilities_json || '{}');
      } catch {
        return false;
      }

      const sizes: string[] = caps.sizes || [];
      const papers: string[] = caps.papers || [];
      const finishes: string[] = caps.finishes || [];

      // Size must match (or partner supports all sizes if array is empty)
      const sizeOk = sizes.length === 0 || sizes.includes(criteria.printSize);
      // Paper must match
      const paperOk = papers.length === 0 || papers.includes(criteria.paperType);
      // Finish must match (if specified)
      const finishOk = !criteria.finish || finishes.length === 0 || finishes.includes(criteria.finish);

      return sizeOk && paperOk && finishOk;
    });

    if (capable.length === 0) {
      return this.fallbackDecision(`No partner supports ${criteria.printSize} + ${criteria.paperType}`, now);
    }

    // 3. Filter by capacity
    const withCapacity = capable.filter((p) => {
      const snapshot = this.getLatestCapacitySnapshot(p.partner_id);
      const available = snapshot
        ? snapshot.current_capacity - snapshot.orders_in_queue - snapshot.orders_in_production
        : p.current_capacity;
      return available >= criteria.quantity;
    });

    const candidates = withCapacity.length > 0 ? withCapacity : capable;

    // 4. Filter by rush capability (if rush requested)
    let rushFiltered = candidates;
    if (criteria.rush) {
      const rushCapable = candidates.filter((p) => p.supports_rush_orders === 1);
      if (rushCapable.length > 0) {
        rushFiltered = rushCapable;
      }
      // If no rush-capable partners, still use all candidates (soft filter)
    }

    // 5. Score each candidate
    const scored = rushFiltered.map((p) => {
      const snapshot = this.getLatestCapacitySnapshot(p.partner_id);
      const maxCap = snapshot?.max_capacity || p.max_daily_capacity || 50;
      const currentAvail = snapshot
        ? snapshot.current_capacity - snapshot.orders_in_queue - snapshot.orders_in_production
        : p.current_capacity;

      // Quality composite: 40% QC pass + 30% on-time + 30% (1 - defect)
      const qualityScore =
        0.4 * (p.qc_pass_rate || 0) + 0.3 * (p.on_time_delivery_rate || 0) + 0.3 * (1 - (p.defect_rate || 0));

      // Capacity headroom: 0-1 ratio of available capacity
      const headroom = Math.max(0, Math.min(1, currentAvail / maxCap));

      // Combined score
      const score = qualityScore * (0.7 + 0.3 * headroom);

      return { partner: p, score, headroom, currentAvail };
    });

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);

    const best = scored[0];
    const reasons: string[] = [];
    if (best.partner.qc_pass_rate > 0.9) reasons.push('high QC pass rate');
    if (best.partner.on_time_delivery_rate > 0.9) reasons.push('reliable on-time delivery');
    if (best.headroom > 0.5) reasons.push('strong capacity headroom');
    if (best.partner.partner_type === 'master_lab') reasons.push('EFA master lab');
    if (reasons.length === 0) reasons.push('best available score');

    // Estimate days
    const baseDays = criteria.rush ? 3 : 5;
    const volumeDelay = Math.ceil(criteria.quantity / 25);
    const estimatedDays = baseDays + volumeDelay;

    this.logger.info(
      {
        partner_id: best.partner.partner_id,
        score: best.score.toFixed(3),
        headroom: best.headroom.toFixed(3),
        candidates: scored.length,
      },
      'PartnerRouting: partner selected',
    );

    return {
      partner_id: best.partner.partner_id,
      partner_name: best.partner.partner_name,
      strategy: 'scored',
      score: parseFloat(best.score.toFixed(4)),
      reasons,
      capacity_headroom: parseFloat(best.headroom.toFixed(4)),
      estimated_days: estimatedDays,
      selected_at: now,
    };
  }

  /**
   * Get the latest capacity snapshot for a partner.
   */
  private getLatestCapacitySnapshot(partnerId: string): CapacitySnapshot | null {
    const row = this.db
      .prepare(
        `
      SELECT max_capacity, current_capacity, orders_in_queue, orders_in_production
      FROM partner_capacity_log
      WHERE partner_id = ?
      ORDER BY snapshot_at DESC
      LIMIT 1
    `,
      )
      .get(partnerId) as CapacitySnapshot | undefined;

    return row || null;
  }

  /**
   * Build a fallback routing decision pointing to EFA Master Lab.
   */
  private fallbackDecision(reason: string, selectedAt: string): RoutingDecision {
    this.logger.warn({ reason }, 'PartnerRouting: falling back to EFA Master Lab');

    return {
      partner_id: 'partner_efa_master',
      partner_name: 'EFA Optical Precision Lab (Master Hub)',
      strategy: 'fallback',
      score: 0,
      reasons: [reason, 'fallback to EFA master lab'],
      capacity_headroom: 1,
      estimated_days: 6, // conservative fallback
      selected_at: selectedAt,
    };
  }

  /**
   * Get all active partners with their current quality metrics.
   */
  listActivePartners(): PartnerRow[] {
    return this.db
      .prepare(
        `
      SELECT partner_id, partner_name, partner_type, country,
             capabilities_json, max_daily_capacity, current_capacity,
             supports_rush_orders, qc_pass_rate, on_time_delivery_rate,
             defect_rate, is_active, is_accepting_orders, maintenance_mode
      FROM print_partners
      WHERE is_active = 1
      ORDER BY partner_name
    `,
      )
      .all();
  }
}
