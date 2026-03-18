/**
 * Developer Portal API Routes
 * Endpoints for API keys, usage tracking, webhooks, subscriptions
 */

import type { FastifyPluginAsync } from 'fastify';
import { DeveloperPortalService } from '../services/developerPortal.js';
import {
  createDeveloperSchema,
  updateDeveloperTierSchema,
  createApiKeySchema,
  verifyApiKeySchema,
  createWebhookSchema,
  createDevSubscriptionSchema,
  createTicketSchema,
  updateTicketStatusSchema,
} from '../schemas/developer.js';

const developerPortalRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const service = new DeveloperPortalService(db);

  // ===========================================================================
  // DEVELOPER ACCOUNTS
  // ===========================================================================

  // Create developer account
  fastify.post('/api/developers', { schema: { body: createDeveloperSchema } }, async (request, reply) => {
    try {
      const developerId = service.createDeveloper(request.body as any);
      const developer = service.getDeveloper(developerId);
      return reply.status(201).send({
        success: true,
        data: developer,
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        error: error.message,
      });
    }
  });

  // Get developer account
  fastify.get('/api/developers/:developerId', async (request, reply) => {
    const { developerId } = request.params as any;
    const developer = service.getDeveloper(developerId);

    if (!developer) {
      return reply.status(404).send({
        success: false,
        error: 'Developer not found',
      });
    }

    return reply.send({
      success: true,
      data: developer,
    });
  });

  // Update developer tier
  fastify.patch(
    '/api/developers/:developerId/tier',
    { schema: { body: updateDeveloperTierSchema } },
    async (request, reply) => {
      const { developerId } = request.params as any;
      const { tier } = request.body as any;

      try {
        service.updateDeveloperTier(developerId, tier);
        const updated = service.getDeveloper(developerId);
        return reply.send({
          success: true,
          data: updated,
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // Suspend developer account
  fastify.post('/api/developers/:developerId/suspend', async (request, reply) => {
    const { developerId } = request.params as any;

    try {
      service.suspendDeveloper(developerId);
      return reply.send({
        success: true,
        message: 'Developer account suspended',
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        error: error.message,
      });
    }
  });

  // Get developer statistics
  fastify.get('/api/developers/:developerId/stats', async (request, reply) => {
    const { developerId } = request.params as any;
    const stats = service.getDeveloperStats(developerId);

    return reply.send({
      success: true,
      data: stats,
    });
  });

  // Get onboarding progress
  fastify.get('/api/developers/:developerId/onboarding', async (request, reply) => {
    const { developerId } = request.params as any;
    const progress = service.getOnboardingProgress(developerId);

    return reply.send({
      success: true,
      data: progress,
    });
  });

  // ===========================================================================
  // API KEYS
  // ===========================================================================

  // Create API key
  fastify.post(
    '/api/developers/:developerId/keys',
    { schema: { body: createApiKeySchema } },
    async (request, reply) => {
      const { developerId } = request.params as any;

      try {
        const apiKey = service.createApiKey({
          developer_id: developerId,
          ...(request.body as any),
        });

        return reply.status(201).send({
          success: true,
          data: apiKey,
          message: 'Save this API key securely. It will not be shown again.',
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // List API keys
  fastify.get('/api/developers/:developerId/keys', async (request, reply) => {
    const { developerId } = request.params as any;
    const keys = service.listApiKeys(developerId);

    // Remove sensitive data
    const sanitized = keys.map((key) => ({
      key_id: key.key_id,
      key_prefix: key.key_prefix,
      key_name: key.key_name,
      key_type: key.key_type,
      is_active: key.is_active,
      last_used_at: key.last_used_at,
      created_at: key.created_at,
    }));

    return reply.send({
      success: true,
      data: sanitized,
    });
  });

  // Verify API key (internal use)
  fastify.post('/api/auth/verify-key', { schema: { body: verifyApiKeySchema } }, async (request, reply) => {
    const { api_key } = request.body as any;

    const key = service.verifyApiKey(api_key);

    if (!key) {
      return reply.status(401).send({
        success: false,
        error: 'Invalid or expired API key',
      });
    }

    // Check rate limit
    const rateLimit = service.checkRateLimit(key.developer_id);

    if (!rateLimit.allowed) {
      return reply.status(429).send({
        success: false,
        error: 'Rate limit exceeded',
        quota_remaining: rateLimit.quotaRemaining,
      });
    }

    return reply.send({
      success: true,
      data: {
        developer_id: key.developer_id,
        key_id: key.key_id,
        scopes: key.scopes ? JSON.parse(key.scopes) : [],
        quota_remaining: rateLimit.quotaRemaining,
      },
    });
  });

  // Revoke API key
  fastify.delete('/api/developers/:developerId/keys/:keyId', async (request, reply) => {
    const { keyId } = request.params as any;

    try {
      service.revokeApiKey(keyId);
      return reply.send({
        success: true,
        message: 'API key revoked',
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        error: error.message,
      });
    }
  });

  // ===========================================================================
  // USAGE TRACKING
  // ===========================================================================

  // Get current month usage
  fastify.get('/api/developers/:developerId/usage/current', async (request, reply) => {
    const { developerId } = request.params as any;
    const usage = service.getCurrentMonthUsage(developerId);

    if (!usage) {
      return reply.send({
        success: true,
        data: {
          total_requests: 0,
          quota_remaining: 0,
          message: 'No usage data for current month',
        },
      });
    }

    return reply.send({
      success: true,
      data: usage,
    });
  });

  // Get usage for specific month
  fastify.get('/api/developers/:developerId/usage/:year/:month', async (request, reply) => {
    const { developerId, year, month } = request.params as any;
    const usage = service.getMonthlyUsage(developerId, parseInt(year), parseInt(month));

    if (!usage) {
      return reply.status(404).send({
        success: false,
        error: 'No usage data found',
      });
    }

    return reply.send({
      success: true,
      data: usage,
    });
  });

  // Log API request (internal use)
  fastify.post('/api/internal/log-request', async (request, reply) => {
    try {
      service.logApiRequest(request.body as any);
      return reply.send({
        success: true,
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        error: error.message,
      });
    }
  });

  // Check rate limit
  fastify.get('/api/developers/:developerId/rate-limit', async (request, reply) => {
    const { developerId } = request.params as any;
    const rateLimit = service.checkRateLimit(developerId);

    return reply.send({
      success: true,
      data: rateLimit,
    });
  });

  // ===========================================================================
  // WEBHOOKS
  // ===========================================================================

  // Create webhook endpoint
  fastify.post(
    '/api/developers/:developerId/webhooks',
    { schema: { body: createWebhookSchema } },
    async (request, reply) => {
      const { developerId } = request.params as any;

      try {
        const endpointId = service.createWebhook({
          developer_id: developerId,
          ...(request.body as any),
        });

        const webhook = service.getWebhook(endpointId);

        return reply.status(201).send({
          success: true,
          data: webhook,
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // List webhooks
  fastify.get('/api/developers/:developerId/webhooks', async (request, reply) => {
    const { developerId } = request.params as any;
    const webhooks = service.listWebhooks(developerId);

    // Remove secrets from response
    const sanitized = webhooks.map((wh) => {
      const { secret: _secret, ...rest } = wh;
      return rest;
    });

    return reply.send({
      success: true,
      data: sanitized,
    });
  });

  // Get webhook endpoint
  fastify.get('/api/webhooks/:endpointId', async (request, reply) => {
    const { endpointId } = request.params as any;
    const webhook = service.getWebhook(endpointId);

    if (!webhook) {
      return reply.status(404).send({
        success: false,
        error: 'Webhook not found',
      });
    }

    // Remove secret from response
    const { secret: _secret, ...sanitized } = webhook;

    return reply.send({
      success: true,
      data: sanitized,
    });
  });

  // Delete webhook endpoint
  fastify.delete('/api/webhooks/:endpointId', async (request, reply) => {
    const { endpointId } = request.params as any;

    try {
      service.deleteWebhook(endpointId);
      return reply.send({
        success: true,
        message: 'Webhook deleted',
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        error: error.message,
      });
    }
  });

  // List available webhook event types
  fastify.get('/api/webhooks/events/types', async (request, reply) => {
    const eventTypes = db
      .prepare(
        `SELECT event_type, category, description
         FROM webhook_event_types
         WHERE is_available = TRUE
         ORDER BY category, event_type`,
      )
      .all();

    return reply.send({
      success: true,
      data: eventTypes,
    });
  });

  // ===========================================================================
  // SUBSCRIPTIONS & PLANS
  // ===========================================================================

  // Get all subscription plans
  fastify.get('/api/plans', async (request, reply) => {
    const plans = service.getAllPlans();

    return reply.send({
      success: true,
      data: plans,
    });
  });

  // Get specific plan
  fastify.get('/api/plans/:planCode', async (request, reply) => {
    const { planCode } = request.params as any;
    const plan = service.getPlan(planCode);

    if (!plan) {
      return reply.status(404).send({
        success: false,
        error: 'Plan not found',
      });
    }

    return reply.send({
      success: true,
      data: plan,
    });
  });

  // Create subscription
  fastify.post(
    '/api/developers/:developerId/subscription',
    { schema: { body: createDevSubscriptionSchema } },
    async (request, reply) => {
      const { developerId } = request.params as any;
      const { plan_code, billing_interval } = request.body as any;

      try {
        const _subscriptionId = service.createSubscription(developerId, plan_code, billing_interval || 'monthly');

        const subscription = service.getSubscription(developerId);

        return reply.status(201).send({
          success: true,
          data: subscription,
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // Get current subscription
  fastify.get('/api/developers/:developerId/subscription', async (request, reply) => {
    const { developerId } = request.params as any;
    const subscription = service.getSubscription(developerId);

    if (!subscription) {
      return reply.send({
        success: true,
        data: null,
        message: 'No active subscription',
      });
    }

    return reply.send({
      success: true,
      data: subscription,
    });
  });

  // ===========================================================================
  // SUPPORT TICKETS
  // ===========================================================================

  // Create support ticket
  fastify.post(
    '/api/developers/:developerId/tickets',
    { schema: { body: createTicketSchema } },
    async (request, reply) => {
      const { developerId } = request.params as any;

      try {
        const ticketId = service.createTicket({
          developer_id: developerId,
          ...(request.body as any),
        });

        const ticket = service.getTicket(ticketId);

        return reply.status(201).send({
          success: true,
          data: ticket,
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // List support tickets
  fastify.get('/api/developers/:developerId/tickets', async (request, reply) => {
    const { developerId } = request.params as any;
    const { status } = request.query as any;

    const tickets = service.listTickets(developerId, status);

    return reply.send({
      success: true,
      data: tickets,
    });
  });

  // Get support ticket
  fastify.get('/api/tickets/:ticketId', async (request, reply) => {
    const { ticketId } = request.params as any;
    const ticket = service.getTicket(ticketId);

    if (!ticket) {
      return reply.status(404).send({
        success: false,
        error: 'Ticket not found',
      });
    }

    return reply.send({
      success: true,
      data: ticket,
    });
  });

  // Update ticket status
  fastify.patch(
    '/api/tickets/:ticketId/status',
    { schema: { body: updateTicketStatusSchema } },
    async (request, reply) => {
      const { ticketId } = request.params as any;
      const { status } = request.body as any;

      try {
        service.updateTicketStatus(ticketId, status);
        const ticket = service.getTicket(ticketId);

        return reply.send({
          success: true,
          data: ticket,
        });
      } catch (error: any) {
        return reply.status(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // DEVELOPER PORTAL DASHBOARD
  // ===========================================================================

  // Get complete dashboard data
  fastify.get('/api/developers/:developerId/dashboard', async (request, reply) => {
    const { developerId } = request.params as any;

    const developer = service.getDeveloper(developerId);
    if (!developer) {
      return reply.status(404).send({
        success: false,
        error: 'Developer not found',
      });
    }

    const stats = service.getDeveloperStats(developerId);
    const usage = service.getCurrentMonthUsage(developerId);
    const subscription = service.getSubscription(developerId);
    const onboarding = service.getOnboardingProgress(developerId);
    const rateLimit = service.checkRateLimit(developerId);

    return reply.send({
      success: true,
      data: {
        developer,
        stats,
        usage,
        subscription,
        onboarding,
        rate_limit: rateLimit,
      },
    });
  });
};

export default developerPortalRoutes;
