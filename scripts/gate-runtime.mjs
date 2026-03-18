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

function assert(condition, message) {
  if (!condition) {
    fail(message);
  }
}

function assertErrorShape(body) {
  assert(body && typeof body === 'object', 'Error payload should be an object');
  assert(body.ok === false, 'Error payload ok should be false');
  assert(typeof body.error === 'string', 'Error payload error should be string');
}

const app = await buildApp();
await app.ready();

try {
  // 1) Public route
  const health = await app.inject({ method: 'GET', url: '/health' });
  assertEqual(health.statusCode, 200, 'GET /health should be public');

  // 2) Protected route without Authorization
  const noAuth = await app.inject({ method: 'GET', url: '/v1/ops/_authz-check' });
  assertEqual(noAuth.statusCode, 401, 'GET /ops/_authz-check should require auth');
  const noAuthBody = noAuth.json();
  assertErrorShape(noAuthBody);
  assertEqual(noAuthBody.error, 'AUTH_REQUIRED', 'Missing token should return AUTH_REQUIRED');

  // 3) Protected route with garbage token
  const badAuth = await app.inject({
    method: 'GET',
    url: '/v1/ops/_authz-check',
    headers: { authorization: 'Bearer garbage' }
  });
  assertEqual(badAuth.statusCode, 401, 'Invalid token should return 401');
  const badAuthBody = badAuth.json();
  assertErrorShape(badAuthBody);
  assertEqual(badAuthBody.error, 'INVALID_TOKEN', 'Invalid token should return INVALID_TOKEN');

  // 4) Valid token -> not 401/403
  const requiredCap = ACTION_CAPABILITIES[ACTIONS.OPS_AUTHZ_CHECK];
  const okToken = generateToken('tester', [requiredCap], ['user'], 'emerging', 'test@example.com', '15m');
  const okReq = await app.inject({
    method: 'GET',
    url: '/v1/ops/_authz-check',
    headers: {
      authorization: `Bearer ${okToken}`
    }
  });
  assert(okReq.statusCode !== 401 && okReq.statusCode !== 403, 'Valid token should not return 401/403');
} finally {
  await app.close();
}

console.log('GATE PASS: runtime');
