export class FeeTierService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getTraderVolume(personId: string, days: number = 30): number {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const row = this.db.prepare(`
      SELECT SUM(total_value_usd) as vol FROM trade_executions
      WHERE (buyer_person_id = ? OR seller_person_id = ?) AND matched_at >= ?
    `).get(personId, personId, since) as any;
    return row?.vol ?? 0;
  }

  getApplicableTier(personId: string): any {
    const volume = this.getTraderVolume(personId);

    const tiers = this.db.prepare(
      "SELECT * FROM exchange_fee_tiers WHERE status = 'active' ORDER BY min_volume_30d_usd DESC",
    ).all() as any[];

    // Find highest tier the trader qualifies for
    for (const tier of tiers) {
      if (volume >= tier.min_volume_30d_usd) {
        return { ...tier, trader_volume_30d: volume };
      }
    }

    // Default to first (lowest) tier
    return tiers.length > 0 ? { ...tiers[tiers.length - 1], trader_volume_30d: volume } : null;
  }

  calculateFees(personId: string, orderValueCents: number, isMaker: boolean): { feeBps: number; feeCents: number; tierName: string } {
    const tier = this.getApplicableTier(personId);
    if (!tier) return { feeBps: 250, feeCents: Math.round(orderValueCents * 250 / 10000), tierName: 'Default' };

    const feeBps = isMaker ? tier.maker_fee_bps : tier.taker_fee_bps;
    const feeCents = Math.round(orderValueCents * feeBps / 10000);

    return { feeBps, feeCents, tierName: tier.tier_name };
  }

  getTiers(): any[] {
    return this.db.prepare("SELECT * FROM exchange_fee_tiers WHERE status = 'active' ORDER BY min_volume_30d_usd").all();
  }
}
