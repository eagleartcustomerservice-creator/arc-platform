export type RightType = 'reproduction' | 'exhibition' | 'digital' | 'derivative' | 'merchandise';
export type RightStatus = 'active' | 'expired' | 'revoked';

export interface LicensingRight {
  right_id: string;
  master_id: string;
  asset_title: string;
  artist_name: string | null;
  organization_name: string | null;
  right_type: string;
  territory: string | null;
  base_fee_usd: number;
  status: string;
  created_at: string;
}

export interface LicensingRightDetail extends LicensingRight {
  organization_id: string | null;
  updated_at: string;
}

export interface LicensingStats {
  total_rights: number;
  active_rights: number;
  assets_with_rights: number;
  total_base_fees: number;
}

export interface LicensingDeal {
  deal_id: string;
  title: string | null;
  organization_id: string | null;
  buyer_name: string | null;
  stage: string;
  deal_value_usd: number | null;
  created_at: string;
}

export interface DealsSummary {
  total_deals: number;
  early_stage: number;
  mid_stage: number;
  closed_won: number;
  closed_lost: number;
  total_value: number;
}

export interface LicensingDiscoverFilters {
  rightType?: string;
  territory?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  limit?: number;
}

export const RIGHT_TYPE_LABELS: Record<string, string> = {
  reproduction: 'Reproduction',
  exhibition: 'Exhibition',
  digital: 'Digital',
  derivative: 'Derivative',
  merchandise: 'Merchandise',
};

export const RIGHT_TYPE_COLORS: Record<string, string> = {
  reproduction: 'bg-arc-gold-dim text-arc-gold-1',
  exhibition: 'bg-purple-500/10 text-purple-400',
  digital: 'bg-arc-info-dim text-arc-info',
  derivative: 'bg-teal-500/10 text-teal-400',
  merchandise: 'bg-amber-500/10 text-amber-400',
};

export const TERRITORY_LABELS: Record<string, string> = {
  worldwide: 'Worldwide',
  north_america: 'North America',
  europe: 'Europe',
  asia_pacific: 'Asia Pacific',
  latin_america: 'Latin America',
  middle_east: 'Middle East & Africa',
};
