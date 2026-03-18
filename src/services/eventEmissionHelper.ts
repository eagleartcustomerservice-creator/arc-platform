/**
 * Event Emission Helper
 *
 * Provides simple helper functions for emitting events to the data lake from any service.
 * Non-blocking - errors are logged but don't fail the request.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DataLakeWriter } from './dataLakeWriter.js';
import { createEvent } from './dataLakeWriter.js';
import type {
  UserCreatedEvent,
  UserVerifiedEvent,
  UserSuspendedEvent,
  TransactionCompletedEvent,
  TransactionFailedEvent,
  TransactionRefundedEvent,
  ArtworkCreatedEvent,
  ArtworkPublishedEvent,
  ArtworkPurchasedEvent,
  NftMintRequestedEvent,
  NftMintCompletedEvent,
  NftMintFailedEvent,
  ListingCreatedEvent,
  ListingCancelledEvent,
  CertificationRequestedEvent,
  CertificationApprovedEvent,
  AdminActionEvent,
} from '../types/events.js';

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get the data lake writer from Fastify instance
 */
function getLakeWriter(fastify: FastifyInstance): DataLakeWriter {
  return (fastify as any).dataLakeWriter as DataLakeWriter;
}

/**
 * Extract actor info from Fastify request
 */
function getActorFromRequest(request: FastifyRequest): {
  person_id?: string;
  role?: string;
  session_id?: string;
  ip_address?: string;
  user_agent?: string;
} {
  const actor = (request as any).actor;

  return {
    person_id: actor?.actor_person_id,
    role: actor?.roles?.[0] || actor?.role,
    session_id: actor?.jti,
    ip_address: actor?.ip_ref || request.ip,
    user_agent: request.headers['user-agent'],
  };
}

/**
 * Emit event to data lake (non-blocking, logs errors)
 */
async function emitEvent(
  fastify: FastifyInstance,
  event: UserCreatedEvent | UserVerifiedEvent | TransactionCompletedEvent | NftMintCompletedEvent | AdminActionEvent | any
): Promise<void> {
  try {
    const lakeWriter = getLakeWriter(fastify);
    await lakeWriter.writeEvent(event);
  } catch (err) {
    fastify.log.warn({ err, event_type: event.event_type }, 'Failed to emit event to data lake');
  }
}

// ============================================================================
// User Events
// ============================================================================

export async function emitUserCreated(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    person_id: string;
    email: string;
    identity_type: 'artist' | 'collector' | 'institutional' | 'lab_technician' | 'curator';
    tier: string;
    verified: boolean;
  }
): Promise<void> {
  const event = createEvent<UserCreatedEvent>(
    'user.created',
    'user',
    {
      person_id: params.person_id,
      email: params.email,
      identity_type: params.identity_type,
      tier: params.tier,
      verified: params.verified,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitUserVerified(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    person_id: string;
    email: string;
    verification_method: 'email' | 'manual' | 'oauth';
  }
): Promise<void> {
  const event = createEvent<UserVerifiedEvent>(
    'user.verified',
    'user',
    {
      person_id: params.person_id,
      email: params.email,
      verification_method: params.verification_method,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitUserSuspended(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    person_id: string;
    email: string;
    reason: string;
    suspended_by: string;
  }
): Promise<void> {
  const event = createEvent<UserSuspendedEvent>(
    'user.suspended',
    'user',
    {
      person_id: params.person_id,
      email: params.email,
      reason: params.reason,
      suspended_by: params.suspended_by,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// Transaction Events
// ============================================================================

export async function emitTransactionCompleted(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    transaction_id: string;
    transaction_type: string;
    amount_usd: number;
    from_person_id?: string;
    to_person_id?: string;
    processing_time_ms: number;
    payment_provider?: string;
  }
): Promise<void> {
  const event = createEvent<TransactionCompletedEvent>(
    'transaction.completed',
    'transaction',
    {
      transaction_id: params.transaction_id,
      transaction_type: params.transaction_type,
      amount_usd: params.amount_usd,
      from_person_id: params.from_person_id,
      to_person_id: params.to_person_id,
      processing_time_ms: params.processing_time_ms,
      payment_provider: params.payment_provider,
    },
    getActorFromRequest(request)
  );

  // Track processing time in Prometheus histogram
  try {
    const { observeProcessingTime } = await import('./prometheusExporter.js');
    observeProcessingTime(params.transaction_type, params.processing_time_ms);
  } catch (_) {
    // Prometheus metrics optional
  }

  await emitEvent(fastify, event);
}

export async function emitTransactionFailed(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    transaction_id: string;
    transaction_type: string;
    amount_usd: number;
    from_person_id?: string;
    to_person_id?: string;
    failure_reason: string;
    error_code?: string;
  }
): Promise<void> {
  const event = createEvent<TransactionFailedEvent>(
    'transaction.failed',
    'transaction',
    {
      transaction_id: params.transaction_id,
      transaction_type: params.transaction_type,
      amount_usd: params.amount_usd,
      from_person_id: params.from_person_id,
      to_person_id: params.to_person_id,
      failure_reason: params.failure_reason,
      error_code: params.error_code,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitTransactionRefunded(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    transaction_id: string;
    original_transaction_id: string;
    amount_usd: number;
    refund_reason: string;
    refunded_by: string;
    partial_refund: boolean;
  }
): Promise<void> {
  const event = createEvent<TransactionRefundedEvent>(
    'transaction.refunded',
    'transaction',
    {
      transaction_id: params.transaction_id,
      original_transaction_id: params.original_transaction_id,
      amount_usd: params.amount_usd,
      refund_reason: params.refund_reason,
      refunded_by: params.refunded_by,
      partial_refund: params.partial_refund,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// Artwork Events
// ============================================================================

export async function emitArtworkCreated(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    artwork_id: string;
    artist_person_id: string;
    title: string;
    medium: string;
    price_usd?: number;
    visibility: 'public' | 'private' | 'unlisted';
  }
): Promise<void> {
  const event = createEvent<ArtworkCreatedEvent>(
    'artwork.created',
    'artwork',
    {
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      title: params.title,
      medium: params.medium,
      price_usd: params.price_usd,
      visibility: params.visibility,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitArtworkPurchased(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id: string;
    transaction_id: string;
    price_usd: number;
    edition_number?: number;
    total_editions?: number;
  }
): Promise<void> {
  const event = createEvent<ArtworkPurchasedEvent>(
    'artwork.purchased',
    'artwork',
    {
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      buyer_person_id: params.buyer_person_id,
      transaction_id: params.transaction_id,
      price_usd: params.price_usd,
      edition_number: params.edition_number,
      total_editions: params.total_editions,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitArtworkPublished(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    artwork_id: string;
    artist_person_id: string;
    published_by: string;
    title: string;
    visibility: string;
    price_usd?: number;
  }
): Promise<void> {
  const event = createEvent<ArtworkPublishedEvent>(
    'artwork.published',
    'artwork',
    {
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      title: params.title,
      price_usd: params.price_usd,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// NFT Events
// ============================================================================

export async function emitNftMintRequested(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id?: string;
    token_standard?: 'ERC721' | 'ERC1155';
    quantity?: number;
  }
): Promise<void> {
  const event = createEvent<NftMintRequestedEvent>(
    'nft.mint_requested',
    'nft',
    {
      mint_id: params.mint_id,
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      buyer_person_id: params.buyer_person_id,
      token_standard: params.token_standard || 'ERC721',
      quantity: params.quantity || 1,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitNftMintCompleted(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    buyer_person_id?: string;
    token_id: string;
    contract_address: string;
    blockchain_tx_hash: string;
    gas_used: number;
    gas_price_gwei: number;
  }
): Promise<void> {
  const event = createEvent<NftMintCompletedEvent>(
    'nft.mint_completed',
    'nft',
    {
      mint_id: params.mint_id,
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      buyer_person_id: params.buyer_person_id,
      token_id: params.token_id,
      contract_address: params.contract_address,
      blockchain_tx_hash: params.blockchain_tx_hash,
      gas_used: params.gas_used,
      gas_price_gwei: params.gas_price_gwei,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitNftMintFailed(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    mint_id: string;
    artwork_id: string;
    artist_person_id: string;
    failure_reason: string;
    error_code?: string;
    retry_count: number;
  }
): Promise<void> {
  const event = createEvent<NftMintFailedEvent>(
    'nft.mint_failed',
    'nft',
    {
      mint_id: params.mint_id,
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      failure_reason: params.failure_reason,
      error_code: params.error_code,
      retry_count: params.retry_count,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// Marketplace Events
// ============================================================================

export async function emitListingCreated(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    listing_id: string;
    artwork_id: string;
    seller_person_id: string;
    price_usd: number;
    quantity_available?: number;
    listing_type?: 'fixed_price' | 'auction' | 'offer';
  }
): Promise<void> {
  const event = createEvent<ListingCreatedEvent>(
    'listing.created',
    'marketplace',
    {
      listing_id: params.listing_id,
      artwork_id: params.artwork_id,
      seller_person_id: params.seller_person_id,
      price_usd: params.price_usd,
      quantity_available: params.quantity_available || 1,
      listing_type: params.listing_type || 'fixed_price',
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitListingCancelled(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    listing_id: string;
    artwork_id: string;
    seller_person_id: string;
    cancellation_reason: string;
  }
): Promise<void> {
  const event = createEvent<ListingCancelledEvent>(
    'listing.cancelled',
    'marketplace',
    {
      listing_id: params.listing_id,
      artwork_id: params.artwork_id,
      seller_person_id: params.seller_person_id,
      cancellation_reason: params.cancellation_reason,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// Compliance Events
// ============================================================================

export async function emitCertificationRequested(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    certification_id: string;
    artwork_id: string;
    artist_person_id: string;
    certification_type?: 'authenticity' | 'provenance' | 'conservation';
    requested_by: string;
  }
): Promise<void> {
  const event = createEvent<CertificationRequestedEvent>(
    'certification.requested',
    'compliance',
    {
      certification_id: params.certification_id,
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      certification_type: params.certification_type || 'authenticity',
      requested_by: params.requested_by,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

export async function emitCertificationApproved(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    certification_id: string;
    artwork_id: string;
    artist_person_id: string;
    approved_by: string;
    certificate_url?: string;
  }
): Promise<void> {
  const event = createEvent<CertificationApprovedEvent>(
    'certification.approved',
    'compliance',
    {
      certification_id: params.certification_id,
      artwork_id: params.artwork_id,
      artist_person_id: params.artist_person_id,
      approved_by: params.approved_by,
      certificate_url: params.certificate_url,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}

// ============================================================================
// Admin Events
// ============================================================================

export async function emitAdminAction(
  fastify: FastifyInstance,
  request: FastifyRequest,
  params: {
    action_type: string;
    resource_type: string;
    resource_id: string;
    admin_person_id: string;
    admin_email: string;
    action_success: boolean;
    action_details?: Record<string, any>;
  }
): Promise<void> {
  const event = createEvent<AdminActionEvent>(
    'admin.action',
    'admin',
    {
      action_type: params.action_type,
      resource_type: params.resource_type,
      resource_id: params.resource_id,
      admin_person_id: params.admin_person_id,
      admin_email: params.admin_email,
      action_success: params.action_success,
      action_details: params.action_details,
    },
    getActorFromRequest(request)
  );

  await emitEvent(fastify, event);
}
