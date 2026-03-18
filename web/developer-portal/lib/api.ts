/**
 * Developer Portal API Client
 *
 * Wraps the shared `request()` helper to handle the developer portal's
 * `{ success, data }` envelope (differs from the standard `{ ok, data }`
 * used elsewhere in the ARC platform).
 *
 * All developer portal endpoints live under `/v1/api/developers/...`.
 * The shared `request()` already prepends `<baseUrl>/v1`, so paths
 * passed here start with `/api/...`.
 */

import { request } from '@arc/shared/lib/api-client';
import type {
  DevResponse,
  DeveloperAccount,
  DeveloperStats,
  OnboardingProgress,
  DeveloperDashboard,
  ApiKey,
  ApiKeyWithSecret,
  ApiUsageMonthly,
  RateLimitInfo,
  WebhookEndpoint,
  WebhookEventType,
  SubscriptionPlan,
  DeveloperSubscription,
  SupportTicket,
  CreateDeveloperRequest,
  CreateApiKeyRequest,
  CreateWebhookRequest,
  CreateTicketRequest,
  CreateSubscriptionRequest,
  TierCode,
  TicketStatus,
} from './types';

// ---------------------------------------------------------------------------
// Core wrapper
// ---------------------------------------------------------------------------

/**
 * Sends a request to a developer portal endpoint and normalises the
 * `{ success, data }` envelope into a plain `T` value.
 *
 * Also handles Fastify schema validation errors which arrive as
 * `{ statusCode: 400, error: 'Bad Request', message: '...' }` without
 * the `success` field.
 */
async function devRequest<T>(
  path: string,
  opts: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await request<
    DevResponse<T> & { statusCode?: number; error?: string; message?: string }
  >(`/api${path}`, {
    ...opts,
    unwrapData: false,
  });

  // Fastify schema validation or HTTP-level error
  if ('statusCode' in res && res.statusCode && res.statusCode >= 400) {
    throw new Error(res.message || res.error || 'Request failed');
  }

  // Application-level failure from the developer portal envelope
  if (res.success === false) {
    throw new Error(res.error || 'Request failed');
  }

  return res.data;
}

// ---------------------------------------------------------------------------
// Typed API surface
// ---------------------------------------------------------------------------

export const devApi = {
  // =========================================================================
  // Developer Accounts
  // =========================================================================

  /** Register a new developer account. Returns the full account object. */
  createDeveloper(body: CreateDeveloperRequest): Promise<DeveloperAccount> {
    return devRequest<DeveloperAccount>('/developers', {
      method: 'POST',
      body,
    });
  },

  /** Fetch a developer account by ID. */
  getDeveloper(developerId: string): Promise<DeveloperAccount> {
    return devRequest<DeveloperAccount>(`/developers/${developerId}`);
  },

  /** Change the tier for a developer account. */
  updateTier(developerId: string, tier: TierCode): Promise<DeveloperAccount> {
    return devRequest<DeveloperAccount>(`/developers/${developerId}/tier`, {
      method: 'PATCH',
      body: { tier },
    });
  },

  /** Get aggregate stats for the current billing period. */
  getStats(developerId: string): Promise<DeveloperStats> {
    return devRequest<DeveloperStats>(`/developers/${developerId}/stats`);
  },

  /** Get onboarding checklist progress. */
  getOnboarding(developerId: string): Promise<OnboardingProgress> {
    return devRequest<OnboardingProgress>(
      `/developers/${developerId}/onboarding`,
    );
  },

  /** Get the complete dashboard payload (account + stats + usage + subscription + onboarding + rate limit). */
  getDashboard(developerId: string): Promise<DeveloperDashboard> {
    return devRequest<DeveloperDashboard>(
      `/developers/${developerId}/dashboard`,
    );
  },

  // =========================================================================
  // API Keys
  // =========================================================================

  /** Create a new API key. The full secret is only returned once. */
  createKey(
    developerId: string,
    body: CreateApiKeyRequest,
  ): Promise<ApiKeyWithSecret> {
    return devRequest<ApiKeyWithSecret>(`/developers/${developerId}/keys`, {
      method: 'POST',
      body,
    });
  },

  /** List all API keys for a developer (secrets are redacted). */
  listKeys(developerId: string): Promise<ApiKey[]> {
    return devRequest<ApiKey[]>(`/developers/${developerId}/keys`);
  },

  /** Revoke (deactivate) an API key. */
  revokeKey(developerId: string, keyId: string): Promise<void> {
    return devRequest<void>(`/developers/${developerId}/keys/${keyId}`, {
      method: 'DELETE',
    });
  },

  // =========================================================================
  // Usage
  // =========================================================================

  /** Get usage data for the current calendar month. */
  getCurrentUsage(developerId: string): Promise<ApiUsageMonthly | null> {
    return devRequest<ApiUsageMonthly | null>(
      `/developers/${developerId}/usage/current`,
    );
  },

  /** Get usage data for a specific year/month. */
  getMonthlyUsage(
    developerId: string,
    year: number,
    month: number,
  ): Promise<ApiUsageMonthly> {
    return devRequest<ApiUsageMonthly>(
      `/developers/${developerId}/usage/${year}/${month}`,
    );
  },

  /** Check current rate limit status. */
  getRateLimit(developerId: string): Promise<RateLimitInfo> {
    return devRequest<RateLimitInfo>(
      `/developers/${developerId}/rate-limit`,
    );
  },

  // =========================================================================
  // Webhooks
  // =========================================================================

  /** Register a new webhook endpoint. */
  createWebhook(
    developerId: string,
    body: CreateWebhookRequest,
  ): Promise<WebhookEndpoint> {
    return devRequest<WebhookEndpoint>(
      `/developers/${developerId}/webhooks`,
      { method: 'POST', body },
    );
  },

  /** List all webhook endpoints for a developer. */
  listWebhooks(developerId: string): Promise<WebhookEndpoint[]> {
    return devRequest<WebhookEndpoint[]>(
      `/developers/${developerId}/webhooks`,
    );
  },

  /** Get a single webhook endpoint by ID. */
  getWebhook(endpointId: string): Promise<WebhookEndpoint> {
    return devRequest<WebhookEndpoint>(`/webhooks/${endpointId}`);
  },

  /** Delete a webhook endpoint. */
  deleteWebhook(endpointId: string): Promise<void> {
    return devRequest<void>(`/webhooks/${endpointId}`, {
      method: 'DELETE',
    });
  },

  /** List all available webhook event types. */
  getEventTypes(): Promise<WebhookEventType[]> {
    return devRequest<WebhookEventType[]>('/webhooks/events/types');
  },

  // =========================================================================
  // Subscription Plans
  // =========================================================================

  /** List all available subscription plans. */
  getPlans(): Promise<SubscriptionPlan[]> {
    return devRequest<SubscriptionPlan[]>('/plans');
  },

  /** Create a new subscription for a developer. */
  createSubscription(
    developerId: string,
    body: CreateSubscriptionRequest,
  ): Promise<DeveloperSubscription> {
    return devRequest<DeveloperSubscription>(
      `/developers/${developerId}/subscription`,
      { method: 'POST', body },
    );
  },

  /** Get the current active subscription for a developer. */
  getSubscription(
    developerId: string,
  ): Promise<DeveloperSubscription | null> {
    return devRequest<DeveloperSubscription | null>(
      `/developers/${developerId}/subscription`,
    );
  },

  // =========================================================================
  // Support Tickets
  // =========================================================================

  /** Create a support ticket. */
  createTicket(
    developerId: string,
    body: CreateTicketRequest,
  ): Promise<SupportTicket> {
    return devRequest<SupportTicket>(
      `/developers/${developerId}/tickets`,
      { method: 'POST', body },
    );
  },

  /** List support tickets, optionally filtered by status. */
  listTickets(
    developerId: string,
    status?: TicketStatus,
  ): Promise<SupportTicket[]> {
    const query = status ? `?status=${status}` : '';
    return devRequest<SupportTicket[]>(
      `/developers/${developerId}/tickets${query}`,
    );
  },

  /** Get a single support ticket by ID. */
  getTicket(ticketId: string): Promise<SupportTicket> {
    return devRequest<SupportTicket>(`/tickets/${ticketId}`);
  },

  /** Update the status of a support ticket. */
  updateTicketStatus(
    ticketId: string,
    status: TicketStatus,
  ): Promise<SupportTicket> {
    return devRequest<SupportTicket>(`/tickets/${ticketId}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },
} as const;

export { devRequest };
