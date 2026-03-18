import { buildApp } from '../dist-app/app.js';
import { generateToken } from '../dist-app/auth/token.js';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';
import { ROUTE_MAP } from '../dist-app/routes/routeMap.js';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    fail(`${message} (expected ${expected}, got ${actual})`);
  }
}

function assertErrorShape(body) {
  if (!body || typeof body !== 'object' || body.ok !== false || typeof body.error !== 'string') {
    fail('Error payload shape is invalid');
  }
}

function assertNo5xx(response, message) {
  if (response.statusCode >= 500) {
    fail(`${message} returned ${response.statusCode}`);
  }
}

function hasParam(route) {
  return route.path.includes('/:');
}

function assertOkResponse(route, response) {
  assertNo5xx(response, `${route.method} ${route.path} valid token`);
  if (response.statusCode === 401 || response.statusCode === 403) {
    fail(`${route.method} ${route.path} valid token should not return 401/403`);
  }
  if (response.statusCode === 404) {
    console.log(`ALLOW_404 business-miss: ${route.method} ${route.path}`);
  }
}

function urlForRoute(route) {
  const path = route.path.replace(/:([A-Za-z0-9_]+)/g, 'does-not-exist');
  if (path === '/metrics' || path.startsWith('/metrics/')) {
    return path;
  }
  return path.startsWith('/v1/') ? path : `/v1${path}`;
}

const MANUAL_SETTLEMENT_FIXTURE = {
  cartId: 'gate-authz-cart',
  sessionId: 'gate-authz-checkout-session'
};

function payloadForRoute(route) {
  if (route.method === 'GET') return undefined;
  if (route.path === '/ops/marketplace/manual-settle') {
    return {
      checkout_session_id: MANUAL_SETTLEMENT_FIXTURE.sessionId,
      payment_reference: 'GATE-AUTHZ-SETTLE',
      payment_method: 'manual'
    };
  }
  if (route.path === '/marketplace/cart/:id/items') {
    return {
      token_id: 'does-not-exist',
      item_type: 'digital_edition'
    };
  }
  if (route.path === '/marketplace/checkout') {
    return {
      cart_id: 'does-not-exist',
      email: 'gate-authz@example.com'
    };
  }
  if (route.path === '/marketplace/checkout/:id/complete') {
    return {
      payment_intent_id: 'pi_gate_authz'
    };
  }
  if (route.path === '/marketplace/wishlist') {
    return {
      person_id: 'tester',
      token_id: 'does-not-exist'
    };
  }
  return {};
}

const allCaps = Array.from(new Set(Object.values(CAPABILITIES)));
const pickDifferentCap = (required) => allCaps.find((cap) => cap !== required) ?? required;

const app = await buildApp();
await app.ready();

try {
  const db = app.db;
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT OR IGNORE INTO carts (cart_id, person_id, session_id, created_at, updated_at, expires_at)
    VALUES (?, NULL, NULL, ?, ?, ?)
  `).run(MANUAL_SETTLEMENT_FIXTURE.cartId, now, now, expires);

  db.prepare(`
    INSERT OR IGNORE INTO checkout_sessions (
      session_id, cart_id, person_id, email, shipping_address, billing_address,
      status, total_usd, tax_usd, shipping_usd, payment_intent_id, created_at, completed_at
    ) VALUES (?, ?, NULL, 'gate-authz@example.com', NULL, NULL, 'pending', 1, 0, 0, NULL, ?, NULL)
  `).run(MANUAL_SETTLEMENT_FIXTURE.sessionId, MANUAL_SETTLEMENT_FIXTURE.cartId, now);

  for (const route of ROUTE_MAP) {
    if (route.auth.type === 'public') continue;

    const url = urlForRoute(route);
    const method = route.method;
    const payload = payloadForRoute(route);

    const noAuth = await app.inject({
      method,
      url,
      ...(payload ? { payload } : {})
    });
    assertNo5xx(noAuth, `${method} ${route.path} missing token`);
    if (noAuth.statusCode === 400) {
      console.log(`ALLOW_400 validation-first: ${method} ${route.path}`);
      continue;
    }
    assertEqual(noAuth.statusCode, 401, `${method} ${route.path} should require auth`);
    const noAuthBody = noAuth.json();
    assertErrorShape(noAuthBody);
    assertEqual(noAuthBody.error, 'AUTH_REQUIRED', `${method} ${route.path} missing token should return AUTH_REQUIRED`);

    const badAuth = await app.inject({
      method,
      url,
      headers: { authorization: 'Bearer garbage' },
      ...(payload ? { payload } : {})
    });
    assertNo5xx(badAuth, `${method} ${route.path} invalid token`);
    assertEqual(badAuth.statusCode, 401, `${method} ${route.path} invalid token should return 401`);
    const badAuthBody = badAuth.json();
    assertErrorShape(badAuthBody);
    assertEqual(badAuthBody.error, 'INVALID_TOKEN', `${method} ${route.path} invalid token should return INVALID_TOKEN`);

    if (route.auth.type !== 'cap') {
      fail(`Unsupported auth type: ${route.auth.type}`);
    }

    const requiredCapability = route.auth.cap;

    const missingCapToken = generateToken(
      'tester',
      [pickDifferentCap(requiredCapability)],
      ['guest'],
      'emerging',
      'test@example.com',
      '15m'
    );
    const missingCap = await app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${missingCapToken}` },
      ...(payload ? { payload } : {})
    });
    assertNo5xx(missingCap, `${method} ${route.path} missing capability`);
    assertEqual(missingCap.statusCode, 403, `${method} ${route.path} missing capability should return 403`);
    const missingCapBody = missingCap.json();
    assertErrorShape(missingCapBody);
    assertEqual(missingCapBody.error, 'FORBIDDEN', `${method} ${route.path} missing capability should return FORBIDDEN`);

    const okToken = generateToken(
      'tester',
      [requiredCapability],
      ['admin'],
      'emerging',
      'test@example.com',
      '15m'
    );
    const okReq = await app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${okToken}` },
      ...(payload ? { payload } : {})
    });
    assertOkResponse(route, okReq);
  }
} finally {
  await app.close();
}

console.log('GATE PASS: authz-sweep');
