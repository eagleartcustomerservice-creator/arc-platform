export type ReputationDimension = 'overall' | 'creator' | 'collector' | 'community';

export interface ReputationScore {
  person_id: string;
  full_name: string | null;
  creator_score: number;
  collector_score: number;
  community_score: number;
  overall_score: number;
  computed_at: string;
}

export interface ReputationHistoryEntry {
  history_id: string;
  person_id: string;
  dimension: string;
  delta: number;
  reason: string;
  source_type: string | null;
  source_id: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  person_id: string;
  full_name: string | null;
  score: number;
  rank: number;
}

export const DIMENSION_LABELS: Record<ReputationDimension, string> = {
  overall: 'Overall',
  creator: 'Creator',
  collector: 'Collector',
  community: 'Community',
};

export const DIMENSION_COLORS: Record<ReputationDimension, string> = {
  overall: 'text-arc-gold-1',
  creator: 'text-purple-400',
  collector: 'text-arc-success',
  community: 'text-arc-info',
};
