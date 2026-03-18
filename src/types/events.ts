/**
 * Data Lake Event Contract
 *
 * Defines the schema for all platform events written to the data lake.
 * Events are immutable, append-only records of business actions.
 */

// ============================================================================
// Base Event Structure
// ============================================================================

export interface BaseEvent {
  event_id: string; // UUID
  event_type: string; // e.g., 'user.created', 'transaction.completed'
  event_category: 'user' | 'transaction' | 'artwork' | 'nft' | 'marketplace' | 'compliance' | 'admin';
  timestamp: string; // ISO 8601
  actor_person_id?: string; // Who triggered the event
  actor_role?: string; // Their role at the time
  session_id?: string; // Session/request correlation
  ip_address?: string;
  user_agent?: string;
  metadata?: Record<string, any>; // Event-specific data
}

// ============================================================================
// User Events
// ============================================================================

export interface UserCreatedEvent extends BaseEvent {
  event_type: 'user.created';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    identity_type: 'artist' | 'collector' | 'institutional' | 'lab_technician' | 'curator';
    tier: string;
    verified: boolean;
  };
}

export interface UserVerifiedEvent extends BaseEvent {
  event_type: 'user.verified';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    verification_method: 'email' | 'manual' | 'oauth';
  };
}

export interface UserSuspendedEvent extends BaseEvent {
  event_type: 'user.suspended';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    reason: string;
    suspended_by: string;
  };
}

export interface UserReactivatedEvent extends BaseEvent {
  event_type: 'user.reactivated';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    reactivated_by: string;
  };
}

export interface UserDeletedEvent extends BaseEvent {
  event_type: 'user.deleted';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    deleted_by: string;
    retention_days: number;
  };
}

export interface UserTierChangedEvent extends BaseEvent {
  event_type: 'user.tier_changed';
  event_category: 'user';
  metadata: {
    person_id: string;
    email: string;
    old_tier: string;
    new_tier: string;
    reason: string;
  };
}

// ============================================================================
// Transaction Events
// ============================================================================

export interface TransactionCreatedEvent extends BaseEvent {
  event_type: 'transaction.created';
  event_category: 'transaction';
  metadata: {
    transaction_id: string;
    transaction_type: 'payment' | 'refund' | 'payout' | 'fee' | 'adjustment';
    amount_usd: number;
    from_person_id?: string;
    to_person_id?: string;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    payment_method?: string;
    description?: string;
  };
}

export interface TransactionCompletedEvent extends BaseEvent {
  event_type: 'transaction.completed';
  event_category: 'transaction';
  metadata: {
    transaction_id: string;
    transaction_type: string;
    amount_usd: number;
    from_person_id?: string;
    to_person_id?: string;
    processing_time_ms: number;
    payment_provider?: string;
  };
}

export interface TransactionFailedEvent extends BaseEvent {
  event_type: 'transaction.failed';
  event_category: 'transaction';
  metadata: {
    transaction_id: string;
    transaction_type: string;
    amount_usd: number;
    from_person_id?: string;
    to_person_id?: string;
    failure_reason: string;
    error_code?: string;
  };
}

export interface TransactionRefundedEvent extends BaseEvent {
  event_type: 'transaction.refunded';
  event_category: 'transaction';
  metadata: {
    transaction_id: string;
    original_transaction_id: string;
    amount_usd: number;
    refund_reason: string;
    refunded_by: string;
    partial_refund: boolean;
  };
}

// ============================================================================
// Artwork Events
// ============================================================================

export interface ArtworkCreatedEvent extends BaseEvent {
  event_type: 'artwork.created';
  event_category: 'artwork';
  metadata: {
    artwork_id: string;
    artist_person_id: string;
    title: string;
    medium: string;
    price_usd?: number;
    visibility: 'public' | 'private' | 'unlisted';
  };
}

export interface ArtworkPublishedEvent extends BaseEvent {
  event_type: 'artwork.published';
  event_category: 'artwork';
  metadata: {
    artwork_id: string;
    artist_person_id: string;
    title: string;
    price_usd?: number;
  };
}

export interface ArtworkPurchasedEvent extends BaseEvent {
  event_type: 'artwork.purchased';
  event_category: 'artwork';
  metadata: {
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id: string;
    transaction_id: string;
    price_usd: number;
    edition_number?: number;
    total_editions?: number;
  };
}

export interface ArtworkDeletedEvent extends BaseEvent {
  event_type: 'artwork.deleted';
  event_category: 'artwork';
  metadata: {
    artwork_id: string;
    artist_person_id: string;
    deletion_reason: string;
    deleted_by: string;
  };
}

// ============================================================================
// NFT Events
// ============================================================================

export interface NftMintRequestedEvent extends BaseEvent {
  event_type: 'nft.mint_requested';
  event_category: 'nft';
  metadata: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id?: string;
    token_standard: 'ERC721' | 'ERC1155';
    quantity: number;
  };
}

export interface NftMintCompletedEvent extends BaseEvent {
  event_type: 'nft.mint_completed';
  event_category: 'nft';
  metadata: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id?: string;
    token_id: string;
    contract_address: string;
    blockchain_tx_hash: string;
    gas_used: number;
    gas_price_gwei: number;
  };
}

export interface NftMintFailedEvent extends BaseEvent {
  event_type: 'nft.mint_failed';
  event_category: 'nft';
  metadata: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    failure_reason: string;
    error_code?: string;
    retry_count: number;
  };
}

export interface NftTransferredEvent extends BaseEvent {
  event_type: 'nft.transferred';
  event_category: 'nft';
  metadata: {
    token_id: string;
    contract_address: string;
    from_person_id: string;
    to_person_id: string;
    blockchain_tx_hash: string;
    transfer_type: 'sale' | 'gift' | 'burn' | 'other';
  };
}

// ============================================================================
// Marketplace Events
// ============================================================================

export interface ListingCreatedEvent extends BaseEvent {
  event_type: 'listing.created';
  event_category: 'marketplace';
  metadata: {
    listing_id: string;
    artwork_id: string;
    seller_person_id: string;
    price_usd: number;
    quantity_available: number;
    listing_type: 'fixed_price' | 'auction' | 'offer';
  };
}

export interface ListingPurchasedEvent extends BaseEvent {
  event_type: 'listing.purchased';
  event_category: 'marketplace';
  metadata: {
    listing_id: string;
    artwork_id: string;
    seller_person_id: string;
    buyer_person_id: string;
    transaction_id: string;
    price_usd: number;
    quantity: number;
  };
}

export interface ListingCancelledEvent extends BaseEvent {
  event_type: 'listing.cancelled';
  event_category: 'marketplace';
  metadata: {
    listing_id: string;
    artwork_id: string;
    seller_person_id: string;
    cancellation_reason: string;
  };
}

// ============================================================================
// Compliance Events
// ============================================================================

export interface CertificationRequestedEvent extends BaseEvent {
  event_type: 'certification.requested';
  event_category: 'compliance';
  metadata: {
    certification_id: string;
    artwork_id: string;
    artist_person_id: string;
    certification_type: 'authenticity' | 'provenance' | 'conservation';
    requested_by: string;
  };
}

export interface CertificationApprovedEvent extends BaseEvent {
  event_type: 'certification.approved';
  event_category: 'compliance';
  metadata: {
    certification_id: string;
    artwork_id: string;
    artist_person_id: string;
    approved_by: string;
    certificate_url?: string;
  };
}

export interface CertificationRejectedEvent extends BaseEvent {
  event_type: 'certification.rejected';
  event_category: 'compliance';
  metadata: {
    certification_id: string;
    artwork_id: string;
    artist_person_id: string;
    rejected_by: string;
    rejection_reason: string;
  };
}

// ============================================================================
// Admin Events
// ============================================================================

export interface AdminActionEvent extends BaseEvent {
  event_type: 'admin.action';
  event_category: 'admin';
  metadata: {
    action_type: string; // e.g., 'user.suspend', 'transaction.refund'
    resource_type: string;
    resource_id: string;
    admin_person_id: string;
    admin_email: string;
    action_success: boolean;
    action_details?: Record<string, any>;
  };
}

export interface AdminLoginEvent extends BaseEvent {
  event_type: 'admin.login';
  event_category: 'admin';
  metadata: {
    admin_person_id: string;
    admin_email: string;
    login_method: 'password' | 'mfa' | 'oauth';
    session_id: string;
  };
}

export interface AdminLogoutEvent extends BaseEvent {
  event_type: 'admin.logout';
  event_category: 'admin';
  metadata: {
    admin_person_id: string;
    admin_email: string;
    session_id: string;
    session_duration_minutes: number;
  };
}

// ============================================================================
// Union Type for All Events
// ============================================================================

export type PlatformEvent =
  // User events
  | UserCreatedEvent
  | UserVerifiedEvent
  | UserSuspendedEvent
  | UserReactivatedEvent
  | UserDeletedEvent
  | UserTierChangedEvent
  // Transaction events
  | TransactionCreatedEvent
  | TransactionCompletedEvent
  | TransactionFailedEvent
  | TransactionRefundedEvent
  // Artwork events
  | ArtworkCreatedEvent
  | ArtworkPublishedEvent
  | ArtworkPurchasedEvent
  | ArtworkDeletedEvent
  // NFT events
  | NftMintRequestedEvent
  | NftMintCompletedEvent
  | NftMintFailedEvent
  | NftTransferredEvent
  // Marketplace events
  | ListingCreatedEvent
  | ListingPurchasedEvent
  | ListingCancelledEvent
  // Compliance events
  | CertificationRequestedEvent
  | CertificationApprovedEvent
  | CertificationRejectedEvent
  // Admin events
  | AdminActionEvent
  | AdminLoginEvent
  | AdminLogoutEvent;

// ============================================================================
// Event Type Guards
// ============================================================================

export function isUserEvent(event: PlatformEvent): event is UserCreatedEvent | UserVerifiedEvent | UserSuspendedEvent | UserReactivatedEvent | UserDeletedEvent | UserTierChangedEvent {
  return event.event_category === 'user';
}

export function isTransactionEvent(event: PlatformEvent): event is TransactionCreatedEvent | TransactionCompletedEvent | TransactionFailedEvent | TransactionRefundedEvent {
  return event.event_category === 'transaction';
}

export function isArtworkEvent(event: PlatformEvent): event is ArtworkCreatedEvent | ArtworkPublishedEvent | ArtworkPurchasedEvent | ArtworkDeletedEvent {
  return event.event_category === 'artwork';
}

export function isNftEvent(event: PlatformEvent): event is NftMintRequestedEvent | NftMintCompletedEvent | NftMintFailedEvent | NftTransferredEvent {
  return event.event_category === 'nft';
}

export function isMarketplaceEvent(event: PlatformEvent): event is ListingCreatedEvent | ListingPurchasedEvent | ListingCancelledEvent {
  return event.event_category === 'marketplace';
}

export function isComplianceEvent(event: PlatformEvent): event is CertificationRequestedEvent | CertificationApprovedEvent | CertificationRejectedEvent {
  return event.event_category === 'compliance';
}

export function isAdminEvent(event: PlatformEvent): event is AdminActionEvent | AdminLoginEvent | AdminLogoutEvent {
  return event.event_category === 'admin';
}
