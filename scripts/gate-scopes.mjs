import jwt from 'jsonwebtoken';
import { buildServer } from '../dist-app/server.js';
import { ACTIONS, ACTION_CAPABILITIES } from '../dist-app/auth/actions.js';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) {
    fail(message);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    fail(`${message} (expected ${expected}, got ${actual})`);
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'arc-core-dev-secret-change-in-production';
const JWT_ALGORITHM = 'HS256';

const targetAction = ACTIONS.OPS_MASTER_ASSETS_CREATE;
const requiredCapability = ACTION_CAPABILITIES[targetAction];
if (!requiredCapability) {
  fail(`Capability map missing requirement for ${targetAction}`);
}

const app = await buildServer();
await app.ready();

// Use a valid-enough payload to pass schema validation so authz is the deciding factor
const validPayload = {
  master_id: 'gate-scope-' + Date.now(),
  title: 'Gate Scope Test',
  creator_person_id: 'gate-tester',
  era_id: 'gate-era',
  asset_kind: 'master_capture'
};

try {
  // Role mismatch should not override caps
  const capsOverrideToken = jwt.sign(
    { sub: 'tester', roles: ['guest'], caps: [requiredCapability] },
    JWT_SECRET,
    { algorithm: JWT_ALGORITHM, expiresIn: '15m' }
  );
  const capsOverride = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${capsOverrideToken}` },
    payload: validPayload
  });
  assert(
    capsOverride.statusCode !== 401 && capsOverride.statusCode !== 403,
    'Caps should authorize even if roles are restrictive'
  );

  // Empty caps should be invalid even with elevated role
  const emptyCapsToken = jwt.sign(
    { sub: 'tester', roles: ['admin'], caps: [] },
    JWT_SECRET,
    { algorithm: JWT_ALGORITHM, expiresIn: '15m' }
  );
  const emptyCaps = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${emptyCapsToken}` },
    payload: validPayload
  });
  assertEqual(emptyCaps.statusCode, 401, 'Empty caps should return 401');

  // Missing caps claim should be invalid
  const missingCapsToken = jwt.sign(
    { sub: 'tester', roles: ['admin'] },
    JWT_SECRET,
    { algorithm: JWT_ALGORITHM, expiresIn: '15m' }
  );
  const missingCaps = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${missingCapsToken}` },
    payload: validPayload
  });
  assertEqual(missingCaps.statusCode, 401, 'Missing caps should return 401');
} finally {
  await app.close();
}

console.log('GATE PASS: scopes');
