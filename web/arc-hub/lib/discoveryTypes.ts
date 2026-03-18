export interface DiscoveryAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  era_id: string;
  quality_score: number | null;
  created_at: string;
  event_count?: number;
}

export interface DiscoveryResponse {
  ok: boolean;
  data: DiscoveryAsset[];
  timestamp: string;
}

export type DiscoveryTab = 'trending' | 'new' | 'certified';

export const DISCOVERY_TAB_LABELS: Record<DiscoveryTab, string> = {
  trending: 'Trending',
  new: 'Newly Minted',
  certified: 'Certified',
};

export const STATE_COLORS: Record<string, string> = {
  captured: 'text-arc-info',
  mastered: 'text-arc-gold-1',
  activated: 'text-arc-success',
  distributed: 'text-arc-warning',
  archived: 'text-arc-text-3',
};
