export type OfferType = 'initial' | 'counter' | 'final' | 'accept' | 'reject' | 'withdraw';
export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'expired' | 'withdrawn';

export interface NegotiationOffer {
  offer_id: string;
  deal_id: string;
  deal_title?: string;
  proposer_person_id: string;
  proposer_name: string | null;
  offer_type: OfferType;
  terms_json: string;
  amount_usd: number | null;
  message: string | null;
  status: OfferStatus;
  expires_at: string | null;
  parent_offer_id: string | null;
  created_at: string;
  responded_at: string | null;
}

export interface NegotiationStats {
  total_offers: number;
  pending_offers: number;
  accepted_offers: number;
  avg_offer_amount: number;
}

export const OFFER_TYPE_LABELS: Record<OfferType, string> = {
  initial: 'Initial Offer',
  counter: 'Counter Offer',
  final: 'Final Offer',
  accept: 'Acceptance',
  reject: 'Rejection',
  withdraw: 'Withdrawal',
};

export const OFFER_STATUS_COLORS: Record<OfferStatus, string> = {
  pending: 'bg-amber-500/10 text-amber-400',
  accepted: 'bg-arc-success-dim text-arc-success',
  rejected: 'bg-arc-danger-dim text-arc-danger',
  expired: 'bg-arc-bg-3 text-arc-text-3',
  withdrawn: 'bg-arc-bg-3 text-arc-text-3',
};
