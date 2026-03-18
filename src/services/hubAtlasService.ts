/**
 * Hub Atlas Service
 *
 * Aggregates platform-wide statistics across all domains into a single
 * "pulse" view. Feeds the /hub/atlas endpoint and Cortex brain telemetry.
 *
 * All queries use safe COUNT/SUM patterns that return 0 when tables are
 * empty or events haven't flowed yet.
 */

export interface AtlasOverview {
  platform: PlatformStats;
  exchange: ExchangeStats;
  licensing: LicensingStats;
  community: CommunityStats;
  creator: CreatorStats;
  efos: EfosStats;
  trust: TrustStats;
  timestamp: string;
}

export interface PlatformStats {
  total_users: number;
  total_assets: number;
  events_today: number;
  events_total: number;
}

export interface ExchangeStats {
  active_listings: number;
  total_trades: number;
  trade_volume_usd: number;
  open_orders: number;
  active_halts: number;
  settlement_pending: number;
}

export interface LicensingStats {
  active_deals: number;
  total_deals: number;
  active_licenses: number;
  total_revenue_cents: number;
  pending_approvals: number;
  compliance_events: number;
}

export interface CommunityStats {
  total_follows: number;
  total_reactions: number;
  total_messages: number;
  active_events: number;
  galleries_published: number;
  badges_awarded: number;
}

export interface CreatorStats {
  active_creators: number;
  works_published: number;
  works_by_state: Record<string, number>;
  total_fractional_listings: number;
  total_funding_usd: number;
}

export interface EfosStats {
  total_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  active_devices: number;
  active_materials: number;
}

export interface TrustStats {
  total_scans: number;
  approved_scans: number;
  blocked_scans: number;
  pending_review: number;
  active_certificates: number;
  registered_artworks: number;
  suspended_artists: number;
}

export class HubAtlasService {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  /**
   * Safe query helper — returns default value if table doesn't exist
   */
  private safeGet(sql: string, params: any[] = [], defaultVal: any = {}): any {
    try {
      return this.db.prepare(sql).get(...params) ?? defaultVal;
    } catch {
      return defaultVal;
    }
  }

  private safeAll(sql: string, params: any[] = []): any[] {
    try {
      return this.db.prepare(sql).all(...params);
    } catch {
      return [];
    }
  }

  getOverview(): AtlasOverview {
    return {
      platform: this.getPlatformStats(),
      exchange: this.getExchangeStats(),
      licensing: this.getLicensingStats(),
      community: this.getCommunityStats(),
      creator: this.getCreatorStats(),
      efos: this.getEfosStats(),
      trust: this.getTrustStats(),
      timestamp: new Date().toISOString(),
    };
  }

  getPlatformStats(): PlatformStats {
    const today = new Date().toISOString().slice(0, 10);
    const row = this.safeGet(`
      SELECT
        (SELECT COUNT(*) FROM people) AS total_users,
        (SELECT COUNT(*) FROM master_assets) AS total_assets,
        (SELECT COUNT(*) FROM domain_event WHERE partition_key = ?) AS events_today,
        (SELECT COUNT(*) FROM domain_event) AS events_total
    `, [today], { total_users: 0, total_assets: 0, events_today: 0, events_total: 0 });
    return {
      total_users: row.total_users ?? 0,
      total_assets: row.total_assets ?? 0,
      events_today: row.events_today ?? 0,
      events_total: row.events_total ?? 0,
    };
  }

  getExchangeStats(): ExchangeStats {
    const listings = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM fractional_listings WHERE status = 'active'`,
      [], { cnt: 0 },
    );
    const trades = this.safeGet(`
      SELECT COUNT(*) AS cnt, COALESCE(SUM(total_value_usd), 0) AS volume
      FROM trade_executions
    `, [], { cnt: 0, volume: 0 });
    const orders = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM share_orders WHERE order_status IN ('open', 'partially_filled')`,
      [], { cnt: 0 },
    );
    const halts = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM exchange_circuit_breakers WHERE status = 'halted'`,
      [], { cnt: 0 },
    );
    const pending = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM exchange_settlement_monitor WHERE status = 'pending'`,
      [], { cnt: 0 },
    );
    return {
      active_listings: listings.cnt ?? 0,
      total_trades: trades.cnt ?? 0,
      trade_volume_usd: Number(trades.volume) || 0,
      open_orders: orders.cnt ?? 0,
      active_halts: halts.cnt ?? 0,
      settlement_pending: pending.cnt ?? 0,
    };
  }

  getLicensingStats(): LicensingStats {
    const deals = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN stage IN ('active','negotiation','proposal','legal_review','pending_approval','approved','signing') THEN 1 ELSE 0 END) AS active,
        COALESCE(SUM(total_value_cents), 0) AS revenue
      FROM licensing_deals
    `, [], { total: 0, active: 0, revenue: 0 });
    const licenses = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM licensing_licenses WHERE status = 'active'`,
      [], { cnt: 0 },
    );
    const approvals = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM licensing_approval_decisions WHERE decision = 'deferred'`,
      [], { cnt: 0 },
    );
    const compliance = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM licensing_compliance_events WHERE severity IN ('high', 'critical')`,
      [], { cnt: 0 },
    );
    return {
      active_deals: deals.active ?? 0,
      total_deals: deals.total ?? 0,
      active_licenses: licenses.cnt ?? 0,
      total_revenue_cents: Number(deals.revenue) || 0,
      pending_approvals: approvals.cnt ?? 0,
      compliance_events: compliance.cnt ?? 0,
    };
  }

  getCommunityStats(): CommunityStats {
    const follows = this.safeGet(`SELECT COUNT(*) AS cnt FROM community_follows`, [], { cnt: 0 });
    const reactions = this.safeGet(`SELECT COUNT(*) AS cnt FROM community_reactions`, [], { cnt: 0 });
    const messages = this.safeGet(`SELECT COUNT(*) AS cnt FROM community_messages WHERE deleted_at IS NULL`, [], { cnt: 0 });
    const events = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM community_events WHERE status IN ('published', 'live')`,
      [], { cnt: 0 },
    );
    const galleries = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM community_galleries WHERE status = 'active' AND visibility = 'public'`,
      [], { cnt: 0 },
    );
    const badges = this.safeGet(`SELECT COUNT(*) AS cnt FROM community_badge_awards`, [], { cnt: 0 });
    return {
      total_follows: follows.cnt ?? 0,
      total_reactions: reactions.cnt ?? 0,
      total_messages: messages.cnt ?? 0,
      active_events: events.cnt ?? 0,
      galleries_published: galleries.cnt ?? 0,
      badges_awarded: badges.cnt ?? 0,
    };
  }

  getCreatorStats(): CreatorStats {
    const creators = this.safeGet(
      `SELECT COUNT(DISTINCT creator_person_id) AS cnt FROM master_assets WHERE state IN ('activated', 'distributed')`,
      [], { cnt: 0 },
    );
    const works = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM master_assets`,
      [], { cnt: 0 },
    );
    const stateRows = this.safeAll(
      `SELECT state, COUNT(*) AS cnt FROM master_assets GROUP BY state`,
    );
    const works_by_state: Record<string, number> = {};
    for (const r of stateRows) {
      works_by_state[r.state] = r.cnt;
    }
    const fractional = this.safeGet(`
      SELECT COUNT(*) AS cnt, COALESCE(SUM(funding_raised_usd), 0) AS funding
      FROM fractional_listings
    `, [], { cnt: 0, funding: 0 });
    return {
      active_creators: creators.cnt ?? 0,
      works_published: works.cnt ?? 0,
      works_by_state,
      total_fractional_listings: fractional.cnt ?? 0,
      total_funding_usd: Number(fractional.funding) || 0,
    };
  }

  getEfosStats(): EfosStats {
    const jobs = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN production_state = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN production_state = 'failed' THEN 1 ELSE 0 END) AS failed
      FROM efos_sublimation_jobs
    `, [], { total: 0, completed: 0, failed: 0 });
    const devices = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM efos_sublimation_device_profiles WHERE status = 'active'`,
      [], { cnt: 0 },
    );
    const materials = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM efos_sublimation_materials WHERE status = 'active'`,
      [], { cnt: 0 },
    );
    return {
      total_jobs: jobs.total ?? 0,
      completed_jobs: jobs.completed ?? 0,
      failed_jobs: jobs.failed ?? 0,
      active_devices: devices.cnt ?? 0,
      active_materials: materials.cnt ?? 0,
    };
  }

  getTrustStats(): TrustStats {
    const scans = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN decision = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN decision = 'blocked' THEN 1 ELSE 0 END) AS blocked,
        SUM(CASE WHEN decision = 'pending_review' THEN 1 ELSE 0 END) AS pending
      FROM avms_scan_results
    `, [], { total: 0, approved: 0, blocked: 0, pending: 0 });
    const certs = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM ave_authorship_certificates WHERE status = 'active'`,
      [], { cnt: 0 },
    );
    const registry = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM gar_artwork_registry WHERE registration_status IN ('registered', 'verified')`,
      [], { cnt: 0 },
    );
    const suspended = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM vgs_artist_trust_scores WHERE status IN ('suspended', 'banned')`,
      [], { cnt: 0 },
    );
    return {
      total_scans: scans.total ?? 0,
      approved_scans: scans.approved ?? 0,
      blocked_scans: scans.blocked ?? 0,
      pending_review: scans.pending ?? 0,
      active_certificates: certs.cnt ?? 0,
      registered_artworks: registry.cnt ?? 0,
      suspended_artists: suspended.cnt ?? 0,
    };
  }
}
