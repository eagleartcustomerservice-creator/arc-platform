export interface Holding {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  edition_type: string;
  edition_number: number | null;
  price_usd: number | null;
}

export interface CompositionEntry {
  edition_type: string;
  count: number;
  total_value_usd: number;
}

export interface WatchlistItem {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  price_usd: number | null;
  status: string;
}

export interface PortfolioData {
  holdings: Holding[];
  total_value_usd: number;
  token_count: number;
  composition: CompositionEntry[];
  watchlist: WatchlistItem[];
}

export interface PortfolioResponse {
  ok: boolean;
  data: PortfolioData;
  timestamp: string;
}

export interface ActivityEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  event_data: Record<string, unknown>;
}

export interface ActivityResponse {
  ok: boolean;
  data: ActivityEvent[];
  timestamp: string;
}
