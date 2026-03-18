export type InviteTier = 'founding' | 'pioneer' | 'early' | 'standard';
export type InviteStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export interface Invitation {
  invitation_id: string;
  invite_code: string;
  inviter_person_id: string;
  inviter_name: string | null;
  invitee_email: string | null;
  invitee_person_id: string | null;
  invitee_name: string | null;
  tier: InviteTier;
  status: InviteStatus;
  message: string | null;
  created_at: string;
  accepted_at: string | null;
  expires_at: string;
}

export interface InviteStats {
  total_sent: number;
  accepted: number;
  pending: number;
  expired: number;
  revoked: number;
}

export const TIER_LABELS: Record<InviteTier, string> = {
  founding: 'Founding',
  pioneer: 'Pioneer',
  early: 'Early',
  standard: 'Standard',
};

export const TIER_COLORS: Record<InviteTier, string> = {
  founding: 'bg-arc-gold-dim text-arc-gold-1',
  pioneer: 'bg-purple-500/10 text-purple-400',
  early: 'bg-arc-info-dim text-arc-info',
  standard: 'bg-arc-bg-3 text-arc-text-3',
};

export const STATUS_COLORS: Record<InviteStatus, string> = {
  pending: 'bg-amber-500/10 text-amber-400',
  accepted: 'bg-arc-success-dim text-arc-success',
  expired: 'bg-arc-bg-3 text-arc-text-3',
  revoked: 'bg-arc-danger-dim text-arc-danger',
};
