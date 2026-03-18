/**
 * Enterprise & Museum Licensing API Routes
 *
 * Endpoints for institutional licensing management:
 * - License type catalog
 * - Client management and verification
 * - License agreement creation and management
 * - Subscription plans and billing
 * - Usage tracking and reporting
 */

import { FastifyPluginAsync } from 'fastify';
import { EnterpriseLicensingService } from '../services/enterpriseLicensing.js';
import { sendOk, sendCreated, sendNotFound, sendMessage, toHttpError } from '../utils/response.js';
import {
  createEnterpriseClientSchema,
  verifyClientSchema,
  calculateLicenseFeeSchema,
  createLicenseSchema,
  activateLicenseSchema,
  terminateLicenseSchema,
  trackUsageSchema,
  createEnterpriseSubscriptionSchema,
} from '../schemas/enterprise.js';

const enterpriseLicensingRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const service = new EnterpriseLicensingService(db);

  // ============================================================
  // LICENSE TYPES
  // ============================================================

  fastify.get('/api/enterprise/license-types', async (_request, reply) => {
    const licenseTypes = service.getLicenseTypes();
    return sendOk(reply, licenseTypes);
  });

  fastify.get<{
    Params: { typeCode: string };
  }>('/api/enterprise/license-types/:typeCode', async (request, reply) => {
    const { typeCode } = request.params;
    const licenseType = service.getLicenseType(typeCode as any);

    if (!licenseType) {
      return sendNotFound(reply, `License type not found: ${typeCode}`);
    }

    return sendOk(reply, licenseType);
  });

  // ============================================================
  // CLIENTS
  // ============================================================

  fastify.post<{
    Body: {
      organization_name: string;
      organization_type: string;
      contact_name: string;
      contact_email: string;
      contact_phone?: string;
      billing_address?: string;
      tax_id?: string;
    };
  }>('/api/enterprise/clients', { schema: { body: createEnterpriseClientSchema } }, async (request, reply) => {
    const clientId = service.createClient(request.body as any);
    const client = service.getClient(clientId);
    return sendCreated(reply, client);
  });

  fastify.get<{
    Params: { clientId: string };
  }>('/api/enterprise/clients/:clientId', async (request, reply) => {
    const { clientId } = request.params;
    const client = service.getClient(clientId);

    if (!client) {
      return sendNotFound(reply, `Client not found: ${clientId}`);
    }

    return sendOk(reply, client);
  });

  fastify.get<{
    Querystring: {
      organization_type?: string;
      is_verified?: string;
    };
  }>('/api/enterprise/clients', async (request, reply) => {
    const filters: any = {};

    if (request.query.organization_type) {
      filters.organization_type = request.query.organization_type;
    }

    if (request.query.is_verified !== undefined) {
      filters.is_verified = request.query.is_verified === 'true';
    }

    const clients = service.listClients(filters);
    return sendOk(reply, clients);
  });

  fastify.post<{
    Params: { clientId: string };
    Body: {
      master_agreement_url?: string;
    };
  }>('/api/enterprise/clients/:clientId/verify', { schema: { body: verifyClientSchema } }, async (request, reply) => {
    const { clientId } = request.params;
    const existing = service.getClient(clientId);
    if (!existing) {
      return sendNotFound(reply, `Client not found: ${clientId}`);
    }

    service.verifyClient(clientId, request.body.master_agreement_url);
    const client = service.getClient(clientId);
    return sendOk(reply, client);
  });

  // ============================================================
  // LICENSE FEE CALCULATION
  // ============================================================

  fastify.post<{
    Body: {
      license_type_code: string;
      client_type: string;
      is_exclusive?: boolean;
      duration_days?: number;
      territory?: string;
    };
  }>('/api/enterprise/calculate-fee', { schema: { body: calculateLicenseFeeSchema } }, async (request, reply) => {
    const { license_type_code, client_type, ...options } = request.body;

    try {
      const feeCalculation = service.calculateLicenseFee(license_type_code as any, client_type as any, options);
      return sendOk(reply, feeCalculation);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ============================================================
  // LICENSE AGREEMENTS
  // ============================================================

  fastify.post<{
    Body: {
      master_id: string;
      client_id: string;
      license_type_code: string;
      is_exclusive?: boolean;
      territory?: string;
      duration_days?: number;
      usage_limit?: number;
      custom_terms?: string;
    };
  }>('/api/enterprise/licenses', { schema: { body: createLicenseSchema } }, async (request, reply) => {
    try {
      const agreementId = service.createLicense(request.body as any);
      const license = service.getLicense(agreementId);
      return sendCreated(reply, license);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get<{
    Params: { agreementId: string };
  }>('/api/enterprise/licenses/:agreementId', async (request, reply) => {
    const { agreementId } = request.params;
    const license = service.getLicense(agreementId);

    if (!license) {
      return sendNotFound(reply, `License not found: ${agreementId}`);
    }

    return sendOk(reply, license);
  });

  fastify.get<{
    Querystring: {
      master_id?: string;
      client_id?: string;
      status?: string;
      license_type_code?: string;
    };
  }>('/api/enterprise/licenses', async (request, reply) => {
    const filters: any = {};

    if (request.query.master_id) {
      filters.master_id = request.query.master_id;
    }

    if (request.query.client_id) {
      filters.client_id = request.query.client_id;
    }

    if (request.query.status) {
      filters.status = request.query.status;
    }

    if (request.query.license_type_code) {
      filters.license_type_code = request.query.license_type_code;
    }

    const licenses = service.listLicenses(filters);
    return sendOk(reply, licenses);
  });

  fastify.post<{
    Params: { agreementId: string };
    Body: {
      contract_url?: string;
    };
  }>(
    '/api/enterprise/licenses/:agreementId/activate',
    { schema: { body: activateLicenseSchema } },
    async (request, reply) => {
      const { agreementId } = request.params;
      try {
        service.activateLicense(agreementId, request.body.contract_url);
      } catch (err) {
        throw toHttpError(err);
      }
      const license = service.getLicense(agreementId);
      return sendOk(reply, license);
    },
  );

  fastify.post<{
    Params: { agreementId: string };
    Body: {
      reason?: string;
    };
  }>(
    '/api/enterprise/licenses/:agreementId/terminate',
    { schema: { body: terminateLicenseSchema } },
    async (request, reply) => {
      const { agreementId } = request.params;
      try {
        service.terminateLicense(agreementId, request.body.reason);
      } catch (err) {
        throw toHttpError(err);
      }
      const license = service.getLicense(agreementId);
      return sendOk(reply, license);
    },
  );

  // ============================================================
  // USAGE TRACKING
  // ============================================================

  fastify.post<{
    Body: {
      agreement_id: string;
      usage_type: string;
      usage_metadata?: Record<string, any>;
    };
  }>('/api/enterprise/usage/track', { schema: { body: trackUsageSchema } }, async (request, reply) => {
    try {
      const trackingId = service.trackUsage(request.body);
      return sendCreated(reply, { tracking_id: trackingId });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get<{
    Params: { agreementId: string };
  }>('/api/enterprise/usage/:agreementId/stats', async (request, reply) => {
    const { agreementId } = request.params;
    try {
      const stats = service.getUsageStats(agreementId);
      return sendOk(reply, stats);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ============================================================
  // SUBSCRIPTIONS
  // ============================================================

  fastify.get('/api/enterprise/subscription-plans', async (_request, reply) => {
    const plans = service.getSubscriptionPlans();
    return sendOk(reply, plans);
  });

  fastify.post<{
    Body: {
      client_id: string;
      plan_code: string;
      start_date?: string;
    };
  }>(
    '/api/enterprise/subscriptions',
    { schema: { body: createEnterpriseSubscriptionSchema } },
    async (request, reply) => {
      try {
        const subscriptionId = service.createSubscription(request.body);
        return sendCreated(reply, { subscription_id: subscriptionId });
      } catch (err) {
        throw toHttpError(err);
      }
    },
  );

  fastify.post<{
    Params: { subscriptionId: string };
  }>('/api/enterprise/subscriptions/:subscriptionId/process-billing', async (request, reply) => {
    const { subscriptionId } = request.params;
    try {
      service.processSubscriptionBilling(subscriptionId);
      return sendMessage(reply, 'Billing processed successfully');
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post<{
    Params: { subscriptionId: string };
  }>('/api/enterprise/subscriptions/:subscriptionId/cancel', async (request, reply) => {
    const { subscriptionId } = request.params;
    try {
      service.cancelSubscription(subscriptionId);
      return sendMessage(reply, 'Subscription cancelled');
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ============================================================
  // REPORTING & ANALYTICS
  // ============================================================

  fastify.get<{
    Querystring: {
      start_date?: string;
      end_date?: string;
      client_id?: string;
    };
  }>('/api/enterprise/reports/revenue-summary', async (request, reply) => {
    const filters: any = {};

    if (request.query.start_date) {
      filters.start_date = request.query.start_date;
    }

    if (request.query.end_date) {
      filters.end_date = request.query.end_date;
    }

    if (request.query.client_id) {
      filters.client_id = request.query.client_id;
    }

    const summary = service.getLicenseRevenueSummary(filters);
    return sendOk(reply, summary);
  });
};

export default enterpriseLicensingRoutes;
