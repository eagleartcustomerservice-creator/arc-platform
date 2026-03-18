/**
 * Consumer / Non-ops Route RBAC Denial Tests
 *
 * Systematically verifies that every non-public, non-ops route in
 * ROUTE_MAP rejects actors who lack the required capability.
 * Mirrors opsRbacDenial.test.ts for the remaining route surface.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import authPlugin from '../../dist-app/auth/plugin.js';
import { ROUTE_MAP } from '../../dist-app/routes/routeMap.js';
import { generateToken } from '../../dist-app/auth/token.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';

type FastifyInstance = import('fastify').FastifyInstance;

type CapRoute = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  auth: { type: 'cap'; cap: string };
};

/**
 * Collect all cap-protected routes that are NOT /ops/* (those are
 * covered by opsRbacDenial.test.ts) and NOT public.
 */
function nonOpsCapRoutes(): CapRoute[] {
  const unique = new Map<string, CapRoute>();
  for (const route of ROUTE_MAP) {
    if (route.auth.type !== 'cap') continue;
    if (route.path.startsWith('/ops/')) continue;
    const key = `${route.method} ${route.path}`;
    if (!unique.has(key)) {
      unique.set(key, route as CapRoute);
    }
  }
  return Array.from(unique.values());
}

function concretePath(routePath: string): string {
  return routePath.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_token, name: string) => {
    switch (name) {
      case 'master_id':
      case 'masterId':
        return 'master-test-1';
      case 'token_id':
        return 'token-test-1';
      case 'person_id':
      case 'artistId':
      case 'id':
      case 'clientId':
      case 'developerId':
        return 'person-test-1';
      case 'session_id':
        return 'session-test-1';
      case 'orderId':
      case 'order_id':
        return 'order-test-1';
      case 'payoutId':
        return 'payout-test-1';
      case 'accountCode':
        return '1000';
      case 'transactionId':
        return 'txn-test-1';
      case 'item_id':
        return 'item-test-1';
      case 'cert_id':
        return 'cert-test-1';
      case 'partner_id':
        return 'partner-test-1';
      case 'file_id':
        return 'file-test-1';
      case 'listing_id':
        return 'listing-test-1';
      case 'queue_id':
        return 'queue-test-1';
      case 'revisionId':
        return 'revision-test-1';
      case 'endpointId':
        return 'endpoint-test-1';
      case 'keyId':
        return 'key-test-1';
      case 'ticketId':
        return 'ticket-test-1';
      case 'planCode':
        return 'free';
      case 'subscriptionId':
        return 'sub-test-1';
      case 'agreementId':
        return 'agreement-test-1';
      case 'typeCode':
        return 'standard';
      case 'tier':
        return 'OE-D';
      case 'aggregate_type':
        return 'order';
      case 'aggregate_id':
        return 'agg-test-1';
      case 'correlation_id':
        return 'corr-test-1';
      case 'error_id':
      case 'alert_id':
        return 'err-test-1';
      case 'token':
        return 'tok-test-1';
      case 'year':
        return '2025';
      case 'month':
        return '01';
      default:
        return `${name}-value`;
    }
  });
}

describe('RBAC non-ops route denial', () => {
  let app: FastifyInstance;

  // Token with only AUTH_ME_READ — should be denied on all other cap-protected routes
  const viewerToken = generateToken(
    'rbac-consumer-viewer',
    [CAPABILITIES.AUTH_ME_READ],
    ['user'],
    'established',
    'consumer-viewer@example.org'
  );

  const routes = nonOpsCapRoutes();

  before(async () => {
    app = Fastify();
    await app.register(authPlugin);

    for (const route of routes) {
      app.route({
        method: route.method,
        url: route.path,
        handler: async () => ({ ok: true })
      });
    }

    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  it('ROUTE_MAP contains non-ops cap-protected routes', () => {
    assert.ok(routes.length > 0, `Expected non-ops cap routes, found ${routes.length}`);
  });

  it('every non-ops cap-protected route requires capability auth in ROUTE_MAP', () => {
    for (const route of routes) {
      assert.equal(route.auth.type, 'cap', `Expected capability auth for ${route.method} ${route.path}`);
      assert.ok(route.auth.cap, `Expected non-empty cap for ${route.method} ${route.path}`);
    }
  });

  it('returns FORBIDDEN for actors missing required non-ops capability', async () => {
    for (const route of routes) {
      // Skip routes where our test token legitimately has the required cap (AUTH_ME_READ)
      if (route.auth.cap === CAPABILITIES.AUTH_ME_READ) continue;

      const url = concretePath(route.path);
      const method = route.method;

      const response = await app.inject({
        method,
        url,
        headers: {
          authorization: `Bearer ${viewerToken}`
        },
        payload: method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE' ? {} : undefined
      });

      assert.equal(
        response.statusCode,
        403,
        `Expected 403 for ${method} ${route.path}, got ${response.statusCode}`
      );

      const body = response.json() as Record<string, any>;
      assert.equal(body.error, 'FORBIDDEN', `Expected FORBIDDEN for ${method} ${route.path}`);
      assert.equal(body.reason, 'CAPABILITY_REQUIRED', `Expected CAPABILITY_REQUIRED for ${method} ${route.path}`);
      assert.deepEqual(body.required, [route.auth.cap], `Expected required=[${route.auth.cap}] for ${method} ${route.path}`);
    }
  });

  it('no public route requires authentication', async () => {
    const publicRoutes = ROUTE_MAP.filter(r => r.auth.type === 'public');
    assert.ok(publicRoutes.length > 0, 'Expected public routes in ROUTE_MAP');

    for (const route of publicRoutes) {
      // Wildcard paths can't be tested via inject
      if (route.path.includes('*')) continue;
      // Webhooks require signature, not auth — skip
      if (route.path.includes('/webhooks/')) continue;

      const url = concretePath(route.path);

      const response = await app.inject({
        method: route.method,
        url,
        // No authorization header
      });

      assert.notEqual(
        response.statusCode,
        401,
        `Public route ${route.method} ${route.path} should not return 401, got ${response.statusCode}`
      );
    }
  });
});
