import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import authPlugin from '../../dist-app/auth/plugin.js';
import { ROUTE_MAP } from '../../dist-app/routes/routeMap.js';
import { generateToken } from '../../dist-app/auth/token.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';

type FastifyInstance = import('fastify').FastifyInstance;

type OpsRoute = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  auth: { type: 'cap'; cap: string };
};

// Routes intentionally unauthenticated (public webhooks / browser reports).
const OPS_PUBLIC_ALLOWLIST = new Set<string>([
  'POST /ops/security/csp-report',
  'POST /ops/kyc/webhooks/persona',
]);

function uniqueOpsRoutes(): OpsRoute[] {
  const unique = new Map<string, OpsRoute>();
  for (const route of ROUTE_MAP) {
    if (!route.path.startsWith('/ops/')) continue;
    if (route.auth.type !== 'cap') continue;
    const key = `${route.method} ${route.path}`;
    if (!unique.has(key)) {
      unique.set(key, route as OpsRoute);
    }
  }
  return Array.from(unique.values());
}

function concretePath(routePath: string): string {
  return routePath.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_token, name: string) => {
    switch (name) {
      case 'master_id':
        return 'master-test-1';
      case 'cert_id':
        return 'cert-test-1';
      case 'listing_id':
        return 'listing-test-1';
      case 'token_id':
        return 'token-test-1';
      case 'person_id':
      case 'artist_id':
      case 'id':
        return 'person-test-1';
      case 'partner_id':
        return 'partner-test-1';
      case 'order_id':
      case 'queue_id':
      case 'intent_id':
      case 'event_id':
      case 'key':
      case 'session_id':
        return `${name}-test-1`;
      case 'file_id':
        return 'file-test-1';
      default:
        return `${name}-value`;
    }
  });
}

describe('RBAC /ops route denial', () => {
  let app: FastifyInstance;

  const noOpsToken = generateToken(
    'rbac-viewer',
    [CAPABILITIES.AUTH_ME_READ],
    ['user'],
    'established',
    'rbac-viewer@example.org'
  );

  before(async () => {
    app = Fastify();
    await app.register(authPlugin);

    for (const route of uniqueOpsRoutes()) {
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

  it('requires capability auth for every /ops route in ROUTE_MAP', () => {
    const opsRoutes = ROUTE_MAP.filter((route) => route.path.startsWith('/ops/'));
    assert.ok(opsRoutes.length > 0, 'Expected /ops routes in ROUTE_MAP');

    for (const route of opsRoutes) {
      const routeKey = `${route.method} ${route.path}`;

      if (route.auth.type === 'public') {
        assert.ok(
          OPS_PUBLIC_ALLOWLIST.has(routeKey),
          `Unexpected public /ops route: ${routeKey}`,
        );
        continue;
      }

      assert.equal(route.auth.type, 'cap', `Expected capability auth for ${route.method} ${route.path}`);
    }

    for (const allowlistedRoute of OPS_PUBLIC_ALLOWLIST) {
      assert.ok(
        opsRoutes.some((route) => `${route.method} ${route.path}` === allowlistedRoute),
        `Allowlisted public /ops route missing from ROUTE_MAP: ${allowlistedRoute}`,
      );
    }
  });

  it('returns FORBIDDEN for actors missing required /ops capability', async () => {
    for (const route of uniqueOpsRoutes()) {
      const url = concretePath(route.path);
      const method = route.method;

      const response = await app.inject({
        method,
        url,
        headers: {
          authorization: `Bearer ${noOpsToken}`
        },
        payload: method === 'POST' || method === 'PATCH' || method === 'PUT' ? {} : undefined
      });

      assert.equal(
        response.statusCode,
        403,
        `Expected 403 for ${method} ${route.path}, got ${response.statusCode} (${response.body})`
      );

      const body = response.json() as Record<string, any>;
      assert.equal(body.error, 'FORBIDDEN', `Expected FORBIDDEN for ${method} ${route.path}`);
      assert.equal(body.reason, 'CAPABILITY_REQUIRED', `Expected CAPABILITY_REQUIRED for ${method} ${route.path}`);
      assert.deepEqual(body.required, [route.auth.cap], `Expected required cap to match ${method} ${route.path}`);
    }
  });
});
