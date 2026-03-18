export type SignalDimension = 'overall' | 'exhibition' | 'quality' | 'community' | 'institutional' | 'market';

export interface CulturalScore {
  master_id: string;
  title: string;
  artist_name: string | null;
  exhibition_signal: number;
  quality_signal: number;
  community_signal: number;
  institutional_signal: number;
  market_signal: number;
  overall_cultural_score: number;
  computed_at: string;
}

export interface ScoreHistoryEntry {
  history_id: string;
  master_id: string;
  dimension: SignalDimension;
  delta: number;
  reason: string;
  created_at: string;
}

export interface CulturalLeaderboardEntry {
  master_id: string;
  title: string;
  artist_name: string | null;
  overall_cultural_score: number;
}

export interface InstitutionalPartner {
  partner_id: string;
  institution_name: string;
  institution_type: string;
  status: string;
  prestige_weight: number;
  created_at: string;
}

export interface Endorsement {
  endorsement_id: string;
  partner_id: string;
  institution_name: string;
  endorsement_type: string;
  title: string;
  description: string | null;
  significance_weight: number;
  created_at: string;
}

export const DIMENSION_LABELS: Record<SignalDimension, string> = {
  overall: 'Overall',
  exhibition: 'Exhibition',
  quality: 'Quality',
  community: 'Community',
  institutional: 'Institutional',
  market: 'Market',
};

export const DIMENSION_COLORS: Record<SignalDimension, string> = {
  overall: 'text-arc-text-1',
  exhibition: 'text-arc-gold-1',
  quality: 'text-arc-success',
  community: 'text-arc-info',
  institutional: 'text-purple-400',
  market: 'text-amber-400',
};

export const DIMENSION_MAX: Record<SignalDimension, number> = {
  overall: 100,
  exhibition: 30,
  quality: 25,
  community: 20,
  institutional: 30,
  market: 20,
};

export const ENDORSEMENT_LABELS: Record<string, string> = {
  curatorial_pick: 'Curatorial Pick',
  exhibition_feature: 'Exhibition Feature',
  academic_citation: 'Academic Citation',
  media_mention: 'Media Mention',
  permanent_collection: 'Permanent Collection',
  acquisition_interest: 'Acquisition Interest',
};

export const PARTNER_TYPE_LABELS: Record<string, string> = {
  museum: 'Museum',
  gallery: 'Gallery',
  university: 'University',
  foundation: 'Foundation',
  archive: 'Archive',
  media: 'Media',
};
