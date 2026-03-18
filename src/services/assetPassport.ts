/**
 * Asset Passport Composition Service
 *
 * The passport is a COMPOSITION FUNCTION, not a new entity.
 * It reads from 10+ existing tables and assembles a unified DTO
 * with server-side redaction (public vs internal views).
 *
 * Tables consumed:
 *   master_assets, people, arc_asset_provenance, arc_rights_grants,
 *   arc_derivatives, arc_derivative_entitlements, arc_derivative_recipes,
 *   arc_utility_schedules, print_skus, domain_event, optical_certifications
 */

import type { Database } from 'better-sqlite3';
import type {
  ViewMode,
  AssetPassportDTO,
  PassportAssetSection,
  PassportTrustSection,
  PassportRightsSection,
  PassportUtilitySection,
  PassportDerivativesSection,
  PassportCommerceSection,
  PassportAuditSection,
  PassportEffectiveRight,
  PassportUtilityItem,
  PassportDerivativeItem,
  PassportAuditEvent,
} from '../types/assetPassport.js';

export class AssetPassportService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  /**
   * Compose the full Asset Passport DTO for a given asset.
   * Server-side redaction is applied based on ViewMode.
   */
  compose(assetId: string, view: ViewMode): AssetPassportDTO {
    // ── 1. Load asset + artist ──
    const asset = this.loadAsset(assetId);
    if (!asset) {
      throw new Error(`Asset not found: ${assetId}`);
    }

    // ── 2. Load trust section ──
    const trust = this.loadTrust(assetId, view);

    // ── 3. Load rights section ──
    const rights = this.loadRights(assetId);

    // ── 4. Load utility section ──
    const utility = this.loadUtility(assetId);

    // ── 5. Load derivatives section ──
    const derivatives = this.loadDerivatives(assetId, view);

    // ── 6. Load commerce section ──
    const commerce = this.loadCommerce(assetId, rights);

    // ── 7. Load audit section ──
    const audit = this.loadAudit(assetId, view);

    return {
      passport_version: '1.0',
      view,
      asset,
      trust,
      rights,
      utility,
      derivatives,
      commerce,
      audit,
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // Private section loaders
  // ═══════════════════════════════════════════════════════════════

  private loadAsset(assetId: string): PassportAssetSection | null {
    const row = this.db.prepare(`
      SELECT m.master_id, m.title, m.asset_kind, m.creator_person_id, m.created_at,
             p.full_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.master_id = ?
    `).get(assetId) as any;

    if (!row) return null;

    return {
      asset_id: row.master_id,
      asset_kind: row.asset_kind ?? 'master_capture',
      title: row.title,
      artist: {
        artist_id: row.creator_person_id,
        display_name: row.full_name ?? 'Unknown Artist',
      },
      created_at: row.created_at,
      thumbnail_url: null, // No thumbnail_file_id in master_assets schema
    };
  }

  private loadTrust(assetId: string, view: ViewMode): PassportTrustSection {
    // Load provenance
    const prov = this.db.prepare(`
      SELECT * FROM arc_asset_provenance WHERE master_asset_id = ?
    `).get(assetId) as any | undefined;

    // Load certifications
    const certs = this.tableExists('optical_certifications')
      ? (this.db.prepare(`
          SELECT certificate_id, precision_level, print_authorized, certification_date
          FROM optical_certifications WHERE master_id = ?
        `).all(assetId) as any[])
      : [];

    // Build badge
    let badge = null;
    if (prov) {
      const badgeCodes: string[] = prov.badge_codes ? JSON.parse(prov.badge_codes) : [];
      const primaryBadge = badgeCodes[0] ?? prov.provenance_class;
      badge = {
        code: primaryBadge,
        label: this.badgeLabel(primaryBadge),
        signed_at: prov.cert_signed_at ?? null,
      };
    }

    // Build evidence (redacted for public)
    const evidence = prov
      ? [
          {
            type: prov.evidence_type,
            ref_id: view === 'internal' ? prov.evidence_id : null,
            display: this.evidenceDisplay(prov.evidence_type, view),
          },
        ]
      : [];

    const certifications = certs.map((c: any) => ({
      cert_id: c.certificate_id,
      level: `OPC Level ${c.precision_level}`,
      status: c.print_authorized ? 'active' : 'inactive',
      issued_at: c.certification_date ?? null,
    }));

    return {
      provenance_class: prov?.provenance_class ?? null,
      badge,
      evidence,
      certifications,
    };
  }

  private loadRights(assetId: string): PassportRightsSection {
    const now = new Date().toISOString();

    const grants = this.db.prepare(`
      SELECT grant_id, right_type, grantee_type, grantee_id,
             territory, max_editions, editions_used,
             valid_from, valid_until, status
      FROM arc_rights_grants
      WHERE master_asset_id = ?
      ORDER BY created_at DESC
    `).all(assetId) as any[];

    const effectiveRights: PassportEffectiveRight[] = grants.map((g: any) => {
      // Determine effective status
      let effectiveStatus = g.status;
      if (g.status === 'active') {
        if (g.valid_until && g.valid_until < now) {
          effectiveStatus = 'expired';
        }
        if (g.max_editions !== null && g.editions_used >= g.max_editions) {
          effectiveStatus = 'exhausted';
        }
      }

      const constraints: Record<string, unknown> = {};
      if (g.territory && g.territory !== 'WORLDWIDE') {
        constraints.territory = g.territory;
      }
      if (g.max_editions !== null) {
        constraints.max_editions = g.max_editions;
        constraints.editions_used = g.editions_used;
      }
      if (g.valid_until) {
        constraints.valid_until = g.valid_until;
      }

      return {
        scope: g.right_type,
        status: effectiveStatus,
        constraints,
      };
    });

    // Compute availability flags
    const hasActive = (type: string) =>
      effectiveRights.some((r) => r.scope === type && r.status === 'active');

    return {
      effective_rights: effectiveRights,
      availability: {
        can_print: hasActive('PRINT'),
        can_license: hasActive('LICENSE'),
        can_mint: hasActive('MINT'),
      },
    };
  }

  private loadUtility(assetId: string): PassportUtilitySection {
    const now = new Date().toISOString();

    const schedules = this.tableExists('arc_utility_schedules')
      ? (this.db.prepare(`
          SELECT * FROM arc_utility_schedules
          WHERE master_asset_id = ? AND is_enabled = 1
          ORDER BY milestone_at ASC
        `).all(assetId) as any[])
      : [];

    // Split into now (past milestone_at) and future
    const nowItems: PassportUtilityItem[] = [];
    const futureItems: PassportUtilityItem[] = [];

    for (const s of schedules) {
      const item: PassportUtilityItem = {
        utility_code: s.utility_code,
        label: s.label,
        is_enabled: true,
        milestone_at: s.milestone_at,
      };

      if (s.milestone_at <= now) {
        nowItems.push(item);
      } else {
        futureItems.push(item);
      }
    }

    // Next unlock is the first future item
    const nextItems = futureItems.length > 0 ? [futureItems[0]] : [];
    const nextAt = futureItems.length > 0 ? futureItems[0].milestone_at! : null;
    const nextInSeconds = nextAt
      ? Math.max(0, Math.floor((new Date(nextAt).getTime() - Date.now()) / 1000))
      : null;

    return {
      now: nowItems,
      next_unlock: {
        at: nextAt,
        in_seconds: nextInSeconds,
        items: nextItems,
      },
      timeline: schedules.map((s: any) => ({
        utility_code: s.utility_code,
        label: s.label,
        is_enabled: true,
        milestone_at: s.milestone_at,
      })),
    };
  }

  private loadDerivatives(assetId: string, view: ViewMode): PassportDerivativesSection {
    if (!this.tableExists('arc_derivatives')) {
      return { print_ready: [], previews: [] };
    }

    const derivs = this.db.prepare(`
      SELECT d.derivative_id, d.status, d.output_file_path,
             r.recipe_name, r.output_type
      FROM arc_derivatives d
      LEFT JOIN arc_derivative_recipes r ON r.recipe_id = d.recipe_id
      WHERE d.master_asset_id = ?
      ORDER BY d.created_at DESC
    `).all(assetId) as any[];

    const mapItem = (d: any): PassportDerivativeItem => ({
      derivative_id: d.derivative_id,
      recipe_name: d.recipe_name ?? 'Unknown',
      output_type: d.output_type ?? 'unknown',
      status: d.status,
      download_url: view === 'internal' ? d.output_file_path : null,
    });

    const printReady = derivs
      .filter((d: any) => d.output_type === 'print' && d.status === 'complete')
      .map(mapItem);

    const previews = derivs
      .filter((d: any) => d.output_type !== 'print' || d.status !== 'complete')
      .map(mapItem);

    return { print_ready: printReady, previews };
  }

  private loadCommerce(assetId: string, rights: PassportRightsSection): PassportCommerceSection {
    // Load SKUs if table exists
    const skus = this.tableExists('print_skus')
      ? (this.db.prepare(`
          SELECT sku_id, sku_code, media_family, width_in, height_in,
                 cached_list_price_usd, is_active
          FROM print_skus
          WHERE is_active = 1
          ORDER BY sort_order ASC
          LIMIT 20
        `).all() as any[])
      : [];

    const skuItems = skus.map((s: any) => ({
      sku_id: s.sku_id,
      label: s.sku_code,
      size: `${s.width_in}×${s.height_in}`,
      price_usd: s.cached_list_price_usd ?? null,
      can_buy: rights.availability.can_print,
    }));

    // Count active licenses
    const licenseCount = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM arc_rights_grants
      WHERE master_asset_id = ? AND right_type = 'LICENSE' AND status = 'active'
    `).get(assetId) as any;

    return {
      skus: skuItems,
      active_licenses_count: licenseCount?.cnt ?? 0,
    };
  }

  private loadAudit(assetId: string, view: ViewMode): PassportAuditSection {
    if (!this.tableExists('domain_event')) {
      return { recent_events: [] };
    }

    const events = this.db.prepare(`
      SELECT event_id, event_type, occurred_at, actor_id, event_data
      FROM domain_event
      WHERE aggregate_id = ?
      ORDER BY occurred_at DESC
      LIMIT 10
    `).all(assetId) as any[];

    const recentEvents: PassportAuditEvent[] = events.map((e: any) => ({
      at: e.occurred_at,
      event_type: e.event_type,
      summary: this.eventSummary(e.event_type),
      actor: view === 'internal' ? e.actor_id : null,
    }));

    return { recent_events: recentEvents };
  }

  // ═══════════════════════════════════════════════════════════════
  // Helpers
  // ═══════════════════════════════════════════════════════════════

  private tableExists(tableName: string): boolean {
    const row = this.db.prepare(
      "SELECT 1 as ok FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
    ).get(tableName) as { ok: 1 } | undefined;
    return !!row;
  }

  private badgeLabel(code: string): string {
    const labels: Record<string, string> = {
      CHROMA_CERTIFIED: 'Chroma Certified',
      CHROMA_CAPTURED: 'Chroma Captured',
      OPC_LEVEL_5: 'OPC Level 5 — Museum',
      OPC_LEVEL_4: 'OPC Level 4 — Gallery',
      ARTIST_VERIFIED: 'Artist Verified',
      PROVENANCE_COMPLETE: 'Provenance Complete',
      UNVERIFIED: 'Unverified',
    };
    return labels[code] ?? code;
  }

  private evidenceDisplay(evidenceType: string, view: ViewMode): string {
    if (view === 'public') {
      const publicLabels: Record<string, string> = {
        CAPTURE_SESSION: 'Verified via Chroma Capture',
        ARTIST_KYC: 'Artist Identity Verified',
        MANUAL_ADMIN: 'Admin Reviewed',
      };
      return publicLabels[evidenceType] ?? 'Verified';
    }
    // Internal view shows evidence type directly
    return evidenceType;
  }

  private eventSummary(eventType: string): string {
    const summaries: Record<string, string> = {
      'asset.created': 'Asset created',
      'asset.certified': 'Certification issued',
      'asset.provenance_assigned': 'Provenance classified',
      'asset.rights_granted': 'Rights grant issued',
      'asset.derivative_generated': 'Derivative rendered',
      'asset.listed': 'Listed on marketplace',
      'order.created': 'Order placed',
      'order.completed': 'Order fulfilled',
    };
    return summaries[eventType] ?? eventType;
  }
}
