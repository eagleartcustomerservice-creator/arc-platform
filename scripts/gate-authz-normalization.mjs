import { buildApp } from '../dist-app/app.js';
import { generateToken } from '../dist-app/auth/token.js';
import { ACTIONS, ACTION_CAPABILITIES } from '../dist-app/auth/actions.js';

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

const protectedRoutes = [
  { url: '/v1/ops/master-assets', action: ACTIONS.OPS_MASTER_ASSETS_LIST },
  { url: '/v1/ops/print-orders', action: ACTIONS.OPS_PRINT_ORDERS_LIST },
  { url: '/v1/ops/tokens', action: ACTIONS.OPS_TOKENS_LIST },
  { url: '/v1/ops/_authz-check', action: ACTIONS.OPS_AUTHZ_CHECK }
];

const app = await buildApp();
await app.ready();

try {
  for (const route of protectedRoutes) {
    const { url, action } = route;
    const requiredCapability = ACTION_CAPABILITIES[action];
    if (!requiredCapability) {
      fail(`${url} missing capability mapping`);
    }
    const noAuth = await app.inject({ method: 'GET', url });
    assertEqual(noAuth.statusCode, 401, `${url} should require auth`);
    const noAuthBody = noAuth.json();
    assertErrorShape(noAuthBody);
    assertEqual(noAuthBody.error, 'AUTH_REQUIRED', `${url} missing token should return AUTH_REQUIRED`);

    const badAuth = await app.inject({
      method: 'GET',
      url,
      headers: { authorization: 'Bearer garbage' }
    });
    assertEqual(badAuth.statusCode, 401, `${url} invalid token should return 401`);
    const badAuthBody = badAuth.json();
    assertErrorShape(badAuthBody);
    assertEqual(badAuthBody.error, 'INVALID_TOKEN', `${url} invalid token should return INVALID_TOKEN`);

    const okToken = generateToken(
      'tester',
      [requiredCapability],
      ['user'],
      'emerging',
      'test@example.com',
      '15m'
    );
    const okReq = await app.inject({
      method: 'GET',
      url,
      headers: { authorization: `Bearer ${okToken}` }
    });
    assertEqual(okReq.statusCode !== 401 && okReq.statusCode !== 403, true, `${url} valid token should not return 401/403`);
  }

} finally {
  await app.close();
}

console.log('GATE PASS: authz-normalization');
