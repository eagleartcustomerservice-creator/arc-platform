export interface MarketOverview {
  total_volume_usd: number;
  active_listings: number;
  total_sales: number;
  avg_sale_price_usd: number;
}

export interface DailyTrend {
  date: string;
  volume_usd: number;
  sale_count: number;
  avg_price_usd: number;
}

export interface TopArtist {
  person_id: string;
  full_name: string;
  total_volume_usd: number;
  sale_count: number;
}

export interface EditionDistribution {
  edition_type: string;
  count: number;
}

export interface MarketOverviewResponse {
  ok: boolean;
  data: MarketOverview;
  timestamp: string;
}

export interface MarketTrendsResponse {
  ok: boolean;
  data: DailyTrend[];
  timestamp: string;
}

export interface TopArtistsResponse {
  ok: boolean;
  data: TopArtist[];
  timestamp: string;
}

export interface EditionDistributionResponse {
  ok: boolean;
  data: EditionDistribution[];
  timestamp: string;
}
