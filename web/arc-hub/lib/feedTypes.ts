export interface FeedItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_identity_type: string | null;
  event_data: Record<string, unknown>;
}

export interface FeedResponse {
  ok: boolean;
  data: { items: FeedItem[]; total: number };
  timestamp: string;
}

export const EVENT_LABELS: Record<string, string> = {
  'token.minted': 'Token Minted',
  'order.created': 'Order Placed',
  'order.completed': 'Order Completed',
  'listing.created': 'New Listing',
  'listing.sold': 'Listing Sold',
  'lab.job_claimed': 'Lab Job Claimed',
  'lab.job_completed': 'Lab Job Completed',
  'asset.captured': 'Asset Captured',
  'asset.mastered': 'Asset Mastered',
  'verification.completed': 'Verification Complete',
  'payout.initiated': 'Payout Initiated',
  'license.created': 'License Created',
};

export const EVENT_COLORS: Record<string, string> = {
  'token.minted': 'text-arc-gold-1',
  'order.created': 'text-arc-info',
  'order.completed': 'text-arc-success',
  'listing.created': 'text-arc-gold-2',
  'listing.sold': 'text-arc-success',
  'asset.captured': 'text-arc-info',
  'verification.completed': 'text-arc-success',
  'payout.initiated': 'text-arc-warning',
};
