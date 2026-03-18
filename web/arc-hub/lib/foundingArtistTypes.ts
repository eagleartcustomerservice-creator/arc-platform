export type ArtistTier = 'founding' | 'pioneer' | 'established' | 'emerging';
export type MilestoneType =
  | 'first_asset'
  | 'first_sale'
  | 'first_exhibition'
  | 'quality_threshold'
  | 'community_contribution'
  | 'ten_assets'
  | 'hundred_sales'
  | 'institutional_recognition';

export interface ArtistTierInfo {
  person_id: string;
  full_name: string | null;
  tier: ArtistTier;
  enrolled_at: string;
  milestone_count: number;
  perks_json: string | null;
  updated_at: string;
}

export interface Milestone {
  milestone_id: string;
  person_id: string;
  milestone_type: MilestoneType;
  detail_json: string | null;
  achieved_at: string;
}

export interface FoundingRosterEntry {
  person_id: string;
  full_name: string | null;
  tier: ArtistTier;
  enrolled_at: string;
  milestone_count: number;
}

export interface ProgramStats {
  total_enrolled: number;
  founding_count: number;
  pioneer_count: number;
  established_count: number;
  emerging_count: number;
  total_milestones: number;
}

export const TIER_RANK: Record<ArtistTier, number> = {
  founding: 0,
  pioneer: 1,
  established: 2,
  emerging: 3,
};

export const TIER_LABELS: Record<ArtistTier, string> = {
  founding: 'Founding',
  pioneer: 'Pioneer',
  established: 'Established',
  emerging: 'Emerging',
};

export const TIER_COLORS: Record<ArtistTier, string> = {
  founding: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
  pioneer: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  established: 'bg-arc-info-dim text-arc-info border-arc-info/20',
  emerging: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
};

export const MILESTONE_LABELS: Record<MilestoneType, string> = {
  first_asset: 'First Asset Uploaded',
  first_sale: 'First Sale',
  first_exhibition: 'First Exhibition',
  quality_threshold: 'Quality Threshold Met',
  community_contribution: 'Community Contribution',
  ten_assets: '10 Assets Uploaded',
  hundred_sales: '100 Sales',
  institutional_recognition: 'Institutional Recognition',
};

export const MILESTONE_ICONS: Record<MilestoneType, string> = {
  first_asset: 'M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M6.75 21h10.5a2.25 2.25 0 002.25-2.25V5.25a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v13.5a2.25 2.25 0 002.25 2.25z',
  first_sale: 'M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z',
  first_exhibition: 'M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21',
  quality_threshold: 'M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z',
  community_contribution: 'M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z',
  ten_assets: 'M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0L12 17.25 6.429 14.25m11.142 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25',
  hundred_sales: 'M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.996.178-1.768.882-1.768 1.87C3.482 7.56 6.78 8.25 12 8.25c5.22 0 8.518-.69 8.518-2.143 0-.989-.772-1.693-1.768-1.87M12 12.75c3.313 0 6-1.007 6-2.25S15.313 8.25 12 8.25 6 9.257 6 10.5s2.687 2.25 6 2.25z',
  institutional_recognition: 'M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z',
};
