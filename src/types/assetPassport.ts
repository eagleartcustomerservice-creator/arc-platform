/**
 * Asset Passport + Utility Schedule — Type Definitions
 *
 * The Asset Passport is a composition function, NOT a new entity.
 * It reads from 10+ existing tables and assembles a unified DTO
 * with server-side redaction (public vs internal views).
 *
 * Utility schedules complement the existing T0–T3 hold-duration system
 * (migration 042) with calendar-based milestone unlocks.
 */

// ═══════════════════════════════════════════════════════════════
// View Mode — controls server-side redaction
// ═══════════════════════════════════════════════════════════════

export type ViewMode = 'public' | 'internal';

// ═══════════════════════════════════════════════════════════════
// Utility Codes — scheduled milestone types
// ═══════════════════════════════════════════════════════════════

export type UtilityCode =
  | 'PRINT_BUY'
  | 'HIRES_VIEW'
  | 'LICENSE_TIER_A'
  | 'LICENSE_TIER_B'
  | 'COLLECTOR_PERKS'
  | 'MINT_ELIGIBLE'
  | 'CUSTOM';

export const UTILITY_CODES: UtilityCode[] = [
  'PRINT_BUY',
  'HIRES_VIEW',
  'LICENSE_TIER_A',
  'LICENSE_TIER_B',
  'COLLECTOR_PERKS',
  'MINT_ELIGIBLE',
  'CUSTOM',
];

// ═══════════════════════════════════════════════════════════════
// Row Interface — arc_utility_schedules
// ═══════════════════════════════════════════════════════════════

export interface ArcUtilityScheduleRow {
  schedule_id: string;
  master_asset_id: string;
  milestone_at: string;
  utility_code: UtilityCode;
  label: string;
  description: string | null;
  condition_json: string | null;
  is_enabled: number; // SQLite integer 0|1
  created_by: string;
  created_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Input Types
// ═══════════════════════════════════════════════════════════════

export interface CreateUtilityScheduleInput {
  master_asset_id: string;
  milestone_at: string;
  utility_code: UtilityCode;
  label: string;
  description?: string;
  condition_json?: string;
  created_by: string;
}

export interface UpdateUtilityScheduleInput {
  milestone_at?: string;
  label?: string;
  description?: string;
  condition_json?: string;
  is_enabled?: number;
}

// ═══════════════════════════════════════════════════════════════
// Asset Passport DTO — the composed output
// ═══════════════════════════════════════════════════════════════

export interface PassportAssetSection {
  asset_id: string;
  asset_kind: string;
  title: string;
  artist: {
    artist_id: string;
    display_name: string;
  };
  created_at: string;
  thumbnail_url: string | null;
}

export interface PassportTrustBadge {
  code: string;
  label: string;
  signed_at: string | null;
}

export interface PassportTrustEvidence {
  type: string;
  ref_id: string | null;
  display: string;
}

export interface PassportTrustSection {
  provenance_class: string | null;
  badge: PassportTrustBadge | null;
  evidence: PassportTrustEvidence[];
  certifications: Array<{
    cert_id: string;
    level: string;
    status: string;
    issued_at: string | null;
  }>;
}

export interface PassportEffectiveRight {
  scope: string;
  status: string;
  constraints: Record<string, unknown>;
}

export interface PassportRightsSection {
  effective_rights: PassportEffectiveRight[];
  availability: {
    can_print: boolean;
    can_license: boolean;
    can_mint: boolean;
  };
}

export interface PassportUtilityItem {
  utility_code: string;
  label: string;
  is_enabled: boolean;
  milestone_at?: string;
}

export interface PassportUtilitySection {
  now: PassportUtilityItem[];
  next_unlock: {
    at: string | null;
    in_seconds: number | null;
    items: PassportUtilityItem[];
  };
  timeline: PassportUtilityItem[];
}

export interface PassportDerivativeItem {
  derivative_id: string;
  recipe_name: string;
  output_type: string;
  status: string;
  download_url: string | null; // redacted for public view
}

export interface PassportDerivativesSection {
  print_ready: PassportDerivativeItem[];
  previews: PassportDerivativeItem[];
}

export interface PassportSkuItem {
  sku_id: string;
  label: string;
  size: string;
  price_usd: number | null;
  can_buy: boolean;
}

export interface PassportCommerceSection {
  skus: PassportSkuItem[];
  active_licenses_count: number;
}

export interface PassportAuditEvent {
  at: string;
  event_type: string;
  summary: string;
  actor: string | null; // redacted for public view
}

export interface PassportAuditSection {
  recent_events: PassportAuditEvent[];
}

export interface AssetPassportDTO {
  passport_version: '1.0';
  view: ViewMode;
  asset: PassportAssetSection;
  trust: PassportTrustSection;
  rights: PassportRightsSection;
  utility: PassportUtilitySection;
  derivatives: PassportDerivativesSection;
  commerce: PassportCommerceSection;
  audit: PassportAuditSection;
}
