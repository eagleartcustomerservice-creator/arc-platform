export type ForumCategory = 'market' | 'artist_spotlight' | 'technical' | 'collecting' | 'platform_news' | 'general';
export type EntityType = 'asset' | 'artist' | 'era';

export interface ForumThread {
  thread_id: string;
  category: ForumCategory;
  title: string;
  body: string;
  author_person_id: string;
  author_name: string | null;
  is_question: number;
  entity_type: EntityType | null;
  entity_id: string | null;
  vote_count: number;
  reply_count: number;
  accepted_reply_id: string | null;
  pinned: number;
  locked: number;
  created_at: string;
  updated_at: string;
}

export interface ForumReply {
  reply_id: string;
  thread_id: string;
  parent_reply_id: string | null;
  author_person_id: string;
  author_name: string | null;
  body: string;
  is_accepted_answer: number;
  vote_count: number;
  created_at: string;
  updated_at: string;
}

export const CATEGORY_LABELS: Record<ForumCategory, string> = {
  market: 'Market Discussion',
  artist_spotlight: 'Artist Spotlight',
  technical: 'Technical',
  collecting: 'Collecting Tips',
  platform_news: 'Platform News',
  general: 'General',
};

export const CATEGORY_COLORS: Record<ForumCategory, string> = {
  market: 'bg-arc-gold-dim text-arc-gold-1',
  artist_spotlight: 'bg-purple-500/10 text-purple-400',
  technical: 'bg-arc-info-dim text-arc-info',
  collecting: 'bg-arc-success-dim text-arc-success',
  platform_news: 'bg-arc-warning-dim text-arc-warning',
  general: 'bg-arc-bg-3 text-arc-text-3',
};
