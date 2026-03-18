/**
 * OpenAPI 3.1 Spec Generator — auto-generated from ROUTE_MAP.
 *
 * Reads every entry in the canonical route map and produces a complete
 * OpenAPI 3.1.0 JSON spec with proper tags, security schemes,
 * and path parameter detection.
 *
 * Zero external dependencies — just TypeScript + the existing route map.
 */

import { ROUTE_MAP, type RouteEntry } from '../routes/routeMap.js';
import {
  authTokenSchema,
  authBootstrapSchema,
  authRefreshSchema,
  authLogoutSchema,
  authPasswordRotateSchema,
  authWalletUpdateSchema,
  authMfaEnableSchema,
  authMfaVerifySetupSchema,
  authMfaVerifySchema,
  authMfaDisableSchema,
  authRevokeAllSessionsSchema,
} from '../schemas/auth.js';
import {
  labQcBodySchema,
  labCreateShipmentSchema,
  labReprintSchema,
  labFailSchema,
  labCancelIntentSchema,
} from '../schemas/lab.js';
import { blockchainMintSchema, blockchainRetrySchema, blockchainBurnSchema } from '../schemas/blockchain.js';
import {
  errorResponseSchema,
  healthResponseSchema,
  authTokenResponseSchema,
  authMfaChallengeResponseSchema,
  masterAssetResponseSchema,
  tokenResponseSchema,
  listingResponseSchema,
  paginatedResponseSchema,
  labQueueItemResponseSchema,
  mutationResponseSchema,
} from '../schemas/responses.js';
import {
  createMasterAssetSchema,
  certifyMasterAssetSchema,
  createTokenSchema,
  reserveTokenSchema,
  createListingSchema,
  createPrintOrderSchema,
  createCaptureSessionSchema,
  createQCCheckpointSchema,
  createMetadataSchema,
  createProvenanceEventSchema,
  issueCertificationSchema,
} from '../schemas/index.js';

// ── Tag definitions ─────────────────────────────────────────────────────────

const TAG_MAP: Record<string, { name: string; description: string }> = {
  '/health': { name: 'Health', description: 'Liveness, readiness, and health probes' },
  '/auth': { name: 'Authentication', description: 'Token generation, sessions, password management' },
  '/ops/master-assets': { name: 'Master Assets', description: 'Artwork master asset lifecycle management' },
  '/ops/capture': { name: 'Capture Sessions', description: 'Photography capture session workflow' },
  '/ops/certifications': { name: 'Certifications', description: 'Optical authentication certificate management' },
  '/ops/media': { name: 'Media', description: 'File upload, derivatives, and signed URLs' },
  '/ops/tokens': { name: 'Tokens', description: 'NFT token management and batch operations' },
  '/ops/listings': { name: 'Listings', description: 'Marketplace listing management' },
  '/ops/print-orders': { name: 'Print Orders', description: 'Print order lifecycle and fulfillment' },
  '/ops/print-partners': { name: 'Print Partners', description: 'Print partner network management' },
  '/ops/print': { name: 'Print COGS', description: 'Print cost of goods and pricing matrix' },
  '/ops/marketplace': { name: 'Marketplace Ops', description: 'Settlement, pricing, and catalog management' },
  '/ops/digital': { name: 'Digital Pricing', description: 'NFT/digital token pricing and revenue' },
  '/ops/time': { name: 'Time Utility', description: 'Time-based utility holds and transfers' },
  '/ops/revenue': { name: 'Revenue', description: 'Revenue split configuration' },
  '/ops/financials': { name: 'Financials', description: 'Transaction history, earnings, and payouts' },
  '/ops/metadata': { name: 'Metadata', description: 'Artwork metadata management' },
  '/ops/arc-meta': { name: 'ARC-META', description: 'ARC metadata standard generation' },
  '/ops/provenance': { name: 'Provenance', description: 'Provenance chain and event history' },
  '/ops/performance': { name: 'Performance', description: 'Query performance monitoring' },
  '/ops/metrics': { name: 'Business Metrics', description: 'GMV, conversion, revenue metrics' },
  '/ops/errors': { name: 'Error Tracking', description: 'Error monitoring and resolution' },
  '/ops/alerts': { name: 'Alerts', description: 'Active alert management' },
  '/ops/payouts': { name: 'Payout Monitoring', description: 'Payout health, velocity, and anomalies' },
  '/ops/ledger': { name: 'Ledger', description: 'Ledger reconciliation' },
  '/ops/financial': { name: 'Financial Health', description: 'Financial system health' },
  '/ops/dashboard': { name: 'Dashboard', description: 'Operational dashboard and health' },
  '/ops/control-tower': { name: 'Control Tower', description: 'Platform-wide summary' },
  '/ops/_authz': { name: 'Diagnostics', description: 'Authorization diagnostics' },
  '/lab': { name: 'Lab Queue', description: 'Print lab fulfillment queue workflow' },
  '/marketplace': { name: 'Marketplace', description: 'Consumer marketplace, cart, checkout' },
  '/blockchain': { name: 'Blockchain', description: 'NFT minting and blockchain status' },
  '/analytics': { name: 'Analytics', description: 'Funnel, SLA, revenue, and event analytics' },
  '/payments': { name: 'Payments', description: 'Stripe Connect, payouts, ledger, disputes' },
  '/payouts': { name: 'Artist Payouts', description: 'Artist payout onboarding and earnings' },
  '/metrics': { name: 'Prometheus', description: 'Prometheus metrics export' },
  '/webhooks': { name: 'Webhooks', description: 'Inbound webhooks (Stripe, print partners)' },
  '/public': { name: 'Public', description: 'Public assets, media, certificate verification' },
  '/provider': { name: 'Provider API', description: 'Print provider integration API' },
  '/admin': { name: 'Admin', description: 'Admin dashboard and order management' },
  '/ai-metadata': {
    name: 'CMS',
    description: 'Chroma Master Studio (legacy ai-metadata path): derivatives, vision, OCR, embeddings',
  },
  '/cms': {
    name: 'CMS',
    description: 'Chroma Master Studio sessions, deterministic edit graphs, preview/export queue, manifests',
  },
  '/chroma/raw-assets': {
    name: 'Chroma Develop',
    description: 'RAW ingest sessions and immutable RAW asset records for EditRecipe v1',
  },
  '/chroma/edit-recipes': {
    name: 'Chroma Develop',
    description: 'Deterministic non-destructive edit recipes (draft/locked/archived)',
  },
  '/chroma/renders': {
    name: 'Chroma Develop',
    description: 'Preview/proof/master render queue with deterministic recipe/raw hashes',
  },
  '/chroma/render-jobs': {
    name: 'Chroma Develop',
    description: 'Render job queue state and failure diagnostics',
  },
  '/admin/cms': {
    name: 'CMS Admin',
    description: 'CMS governance views for session lifecycle, graphs, renders, and manifests',
  },
  '/ml': { name: 'ML Modules', description: 'Machine learning: risk scoring, defect detection, recommendations' },
  '/api/enterprise': { name: 'Enterprise', description: 'Enterprise licensing, clients, subscriptions' },
  '/api/developers': { name: 'Developer Portal', description: 'Developer accounts, API keys, webhooks, tickets' },
  '/api/auth': { name: 'Developer Auth', description: 'API key verification' },
  '/api/webhooks': { name: 'Developer Webhooks', description: 'Webhook endpoint management' },
  '/api/plans': { name: 'Plans', description: 'Subscription plan catalog' },
  '/api/internal': { name: 'Internal', description: 'Internal logging and diagnostics' },
  '/api/tickets': { name: 'Support Tickets', description: 'Developer support ticket management' },
};

// ── Schema Lookup — maps route patterns to request/response schemas ────────

type SchemaEntry = { request?: Record<string, any>; response?: Record<string, any> };

const SCHEMA_MAP: Record<string, Record<string, SchemaEntry>> = {
  // Auth
  '/auth/token': { POST: { request: authTokenSchema, response: authTokenResponseSchema } },
  '/auth/password/bootstrap': { POST: { request: authBootstrapSchema } },
  '/auth/refresh': { POST: { request: authRefreshSchema, response: authTokenResponseSchema } },
  '/auth/logout': { POST: { request: authLogoutSchema } },
  '/auth/password/rotate': { POST: { request: authPasswordRotateSchema } },
  '/auth/me/wallet': { PATCH: { request: authWalletUpdateSchema } },
  '/auth/mfa/enable': { POST: { request: authMfaEnableSchema } },
  '/auth/mfa/verify-setup': { POST: { request: authMfaVerifySetupSchema } },
  '/auth/mfa/verify': { POST: { request: authMfaVerifySchema, response: authTokenResponseSchema } },
  '/auth/mfa/disable': { POST: { request: authMfaDisableSchema } },
  '/auth/sessions/revoke-all': { POST: { request: authRevokeAllSessionsSchema } },

  // Lab
  '/lab/queue/:queue_id/qc-pass': { POST: { request: labQcBodySchema, response: mutationResponseSchema } },
  '/lab/queue/:queue_id/qc-fail': { POST: { request: labQcBodySchema, response: mutationResponseSchema } },
  '/lab/queue/:queue_id/create-shipment': {
    POST: { request: labCreateShipmentSchema, response: mutationResponseSchema },
  },
  '/lab/queue/:queue_id/reprint': { POST: { request: labReprintSchema, response: mutationResponseSchema } },
  '/lab/queue/:queue_id/fail': { POST: { request: labFailSchema, response: mutationResponseSchema } },
  '/lab/fulfillment-queue/:intent_id/cancel': {
    POST: { request: labCancelIntentSchema, response: mutationResponseSchema },
  },
  '/lab/queue/:queue_id/claim': { POST: { response: mutationResponseSchema } },
  '/lab/queue/:queue_id/start-printing': { POST: { response: mutationResponseSchema } },
  '/lab/queue/:queue_id/mark-printed': { POST: { response: mutationResponseSchema } },
  '/lab/queue/:queue_id/pack': { POST: { response: mutationResponseSchema } },
  '/lab/queue/:queue_id/mark-shipped': { POST: { response: mutationResponseSchema } },
  '/lab/queue/:queue_id/complete': { POST: { response: mutationResponseSchema } },

  // Blockchain
  '/blockchain/mint': { POST: { request: blockchainMintSchema, response: mutationResponseSchema } },
  '/blockchain/retry': { POST: { request: blockchainRetrySchema, response: mutationResponseSchema } },

  // Master Assets
  '/ops/master-assets': { POST: { request: createMasterAssetSchema, response: masterAssetResponseSchema } },
  '/ops/master-assets/:master_id/certify': { PATCH: { request: certifyMasterAssetSchema } },

  // Tokens
  '/ops/tokens': { POST: { request: createTokenSchema, response: tokenResponseSchema } },
  '/ops/tokens/:token_id/status': { PATCH: { request: reserveTokenSchema } },

  // Listings
  '/ops/listings': { POST: { request: createListingSchema, response: listingResponseSchema } },

  // Print
  '/ops/print-orders': { POST: { request: createPrintOrderSchema } },

  // Capture
  '/ops/capture': { POST: { request: createCaptureSessionSchema } },

  // Certifications
  '/ops/certifications': { POST: { request: issueCertificationSchema } },

  // Metadata
  '/ops/metadata/:master_id': { POST: { request: createMetadataSchema } },

  // Provenance
  '/ops/provenance/:master_id': { POST: { request: createProvenanceEventSchema } },

  // Health
  '/health': { GET: { response: healthResponseSchema } },
  '/health/live': { GET: { response: healthResponseSchema } },
  '/health/ready': { GET: { response: healthResponseSchema } },
};

function lookupSchemas(path: string, method: string): SchemaEntry | undefined {
  const entry = SCHEMA_MAP[path];
  if (!entry) return undefined;
  return entry[method];
}

// ── Collect all schemas for components section ────────────────────────────

function collectComponentSchemas(): Record<string, any> {
  const allSchemas = [
    // Request schemas
    authTokenSchema,
    authBootstrapSchema,
    authRefreshSchema,
    authLogoutSchema,
    authPasswordRotateSchema,
    authWalletUpdateSchema,
    authMfaEnableSchema,
    authMfaVerifySetupSchema,
    authMfaVerifySchema,
    authMfaDisableSchema,
    authRevokeAllSessionsSchema,
    labQcBodySchema,
    labCreateShipmentSchema,
    labReprintSchema,
    labFailSchema,
    labCancelIntentSchema,
    blockchainMintSchema,
    blockchainRetrySchema,
    blockchainBurnSchema,
    createMasterAssetSchema,
    certifyMasterAssetSchema,
    createTokenSchema,
    reserveTokenSchema,
    createListingSchema,
    createPrintOrderSchema,
    createCaptureSessionSchema,
    createQCCheckpointSchema,
    createMetadataSchema,
    createProvenanceEventSchema,
    issueCertificationSchema,
    // Response schemas
    errorResponseSchema,
    healthResponseSchema,
    authTokenResponseSchema,
    authMfaChallengeResponseSchema,
    masterAssetResponseSchema,
    tokenResponseSchema,
    listingResponseSchema,
    paginatedResponseSchema,
    labQueueItemResponseSchema,
    mutationResponseSchema,
  ];

  const schemas: Record<string, any> = {};
  for (const s of allSchemas) {
    if (s.$id) {
      const { $id, ...rest } = s;
      schemas[$id] = rest;
    }
  }
  return schemas;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function resolveTag(path: string): string {
  // Sort by longest match first
  const keys = Object.keys(TAG_MAP).sort((a, b) => b.length - a.length);
  for (const prefix of keys) {
    if (path.startsWith(prefix)) return TAG_MAP[prefix].name;
  }
  return 'Other';
}

function fastifyPathToOpenApi(path: string): string {
  // Convert Fastify :param to OpenAPI {param}
  return path.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, '{$1}');
}

function extractPathParams(path: string): string[] {
  const matches = path.match(/:([a-zA-Z_][a-zA-Z0-9_]*)/g);
  return matches ? matches.map((m) => m.slice(1)) : [];
}

function generateOperationId(method: string, path: string): string {
  // /ops/master-assets/:master_id/certify → ops_masterAssets_byMasterId_certify
  const segments = path
    .replace(/^\//, '')
    .split('/')
    .filter((s) => s !== '*')
    .map((s) => {
      if (s.startsWith(':')) {
        // :master_id → byMasterId
        const name = s.slice(1).replace(/_([a-z])/g, (_, c) => c.toUpperCase());
        return 'by' + name.charAt(0).toUpperCase() + name.slice(1);
      }
      return s;
    });

  const camelParts = segments.map((seg, i) => {
    if (i === 0) return seg.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    return seg.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase());
  });

  return `${method.toLowerCase()}_${camelParts.join('_')}`;
}

function buildPathItem(entry: RouteEntry): Record<string, any> {
  const tag = resolveTag(entry.path);
  const params = extractPathParams(entry.path);
  const operationId = generateOperationId(entry.method, entry.path);
  const schemas = lookupSchemas(entry.path, entry.method);

  // Build response schema — use typed schema if available, otherwise generic
  const responseSchema = schemas?.response?.$id
    ? { $ref: `#/components/schemas/${schemas.response.$id}` }
    : { type: 'object' };

  const operation: Record<string, any> = {
    operationId,
    tags: [tag],
    summary: buildSummary(entry),
    responses: {
      '200': { description: 'Successful response', content: { 'application/json': { schema: responseSchema } } },
      '401': {
        description: 'Unauthorized',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      '403': {
        description: 'Forbidden — insufficient capabilities',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      '500': {
        description: 'Internal server error',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
    },
  };

  // Add security
  if (entry.auth.type === 'cap') {
    operation.security = [{ BearerAuth: [] }];
    operation['x-capability'] = entry.auth.cap;
  } else {
    operation.security = [];
  }

  // Add path parameters
  if (params.length > 0) {
    operation.parameters = params.map((name) => ({
      name,
      in: 'path',
      required: true,
      schema: { type: 'string' },
      description: `The ${name.replace(/_/g, ' ')} identifier`,
    }));
  }

  // Add request body for POST/PUT/PATCH — use typed schema if available
  if (['POST', 'PUT', 'PATCH'].includes(entry.method)) {
    const requestSchema = schemas?.request?.$id
      ? { $ref: `#/components/schemas/${schemas.request.$id}` }
      : { type: 'object' };

    operation.requestBody = {
      content: {
        'application/json': {
          schema: requestSchema,
        },
      },
    };
  }

  return { [entry.method.toLowerCase()]: operation };
}

function buildSummary(entry: RouteEntry): string {
  // Human-readable summary from path
  const segments = entry.path
    .replace(/^\//, '')
    .split('/')
    .filter((s) => !s.startsWith(':') && s !== '*');

  const action =
    entry.method === 'GET'
      ? 'Get'
      : entry.method === 'POST'
        ? 'Create'
        : entry.method === 'PATCH'
          ? 'Update'
          : entry.method === 'PUT'
            ? 'Set'
            : entry.method === 'DELETE'
              ? 'Delete'
              : entry.method;

  const resource =
    segments
      .slice(-1)[0]
      ?.replace(/-/g, ' ')
      .replace(/\b[a-z]/g, (c) => c.toUpperCase()) || 'Resource';

  return `${action} ${resource}`;
}

// ── Main Spec Builder ───────────────────────────────────────────────────────

export function generateOpenApiSpec(): Record<string, any> {
  const paths: Record<string, any> = {};

  for (const entry of ROUTE_MAP) {
    const oaPath = fastifyPathToOpenApi(entry.path);

    if (!paths[oaPath]) paths[oaPath] = {};
    Object.assign(paths[oaPath], buildPathItem(entry));
  }

  // Collect unique tags in order
  const usedTags = new Set<string>();
  for (const entry of ROUTE_MAP) {
    usedTags.add(resolveTag(entry.path));
  }

  const tags = [...usedTags].map((name) => {
    const def = Object.values(TAG_MAP).find((t) => t.name === name);
    return def || { name, description: '' };
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'ARC Platform API',
      version: '1.0.0',
      description: [
        'The ARC Platform API provides comprehensive endpoints for managing',
        'fine art authentication, NFT minting, print fulfillment, marketplace operations,',
        'enterprise licensing, and AI-powered metadata processing.',
        '',
        '**Authentication:** Bearer JWT token with capability-based authorization.',
        'Use `POST /auth/token` to obtain tokens.',
        '',
        `**Total Endpoints:** ${ROUTE_MAP.length}`,
      ].join('\n'),
      contact: {
        name: 'ARC Platform Engineering',
        email: 'engineering@efa-arc.com',
      },
      license: {
        name: 'Proprietary',
      },
    },
    servers: [
      { url: 'http://localhost:3000/v1', description: 'Local development' },
      { url: 'https://api.efa-arc.com/v1', description: 'Production' },
    ],
    tags,
    paths,
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT access token from POST /auth/token. Include capability claims for route authorization.',
        },
      },
      schemas: collectComponentSchemas(),
    },
  };
}
