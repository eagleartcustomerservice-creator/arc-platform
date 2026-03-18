import jwt from 'jsonwebtoken';
import { buildServer } from '../dist-app/server.js';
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

const targetAction = ACTIONS.OPS_MASTER_ASSETS_CREATE;
const requirement = ACTION_CAPABILITIES[targetAction];
if (!requirement) {
  fail(`Capability map missing requirement for ${targetAction}`);
}
const requiredCapability = requirement;
const allCaps = Array.from(new Set(Object.values(ACTION_CAPABILITIES)));
const pickDifferentCap = (required) => allCaps.find((cap) => cap !== required) ?? required;

const app = await buildServer();
await app.ready();

try {
  // Missing capability -> 403
  const missingCapToken = generateToken(
    'tester',
    [pickDifferentCap(requiredCapability)],
    ['guest'],
    'emerging',
    'test@example.com',
    '15m'
  );
  // Use a valid-enough payload to pass schema validation so authz is the deciding factor
  const validPayload = {
    master_id: 'gate-test-' + Date.now(),
    title: 'Gate Test Asset',
    creator_person_id: 'gate-tester',
    era_id: 'gate-era',
    asset_kind: 'master_capture'
  };

  const missingCap = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${missingCapToken}` },
    payload: validPayload
  });
  assertEqual(missingCap.statusCode, 403, 'Missing capability should return 403');
  const missingCapBody = missingCap.json();
  assertErrorShape(missingCapBody);
  assertEqual(missingCapBody.error, 'FORBIDDEN', 'Missing capability should return FORBIDDEN');

  // Extra capabilities -> allowed (not 401/403)
  const extraCapsToken = generateToken(
    'tester',
    [requiredCapability],
    ['admin'],
    'emerging',
    'test@example.com',
    '15m'
  );
  const extraCaps = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${extraCapsToken}` },
    payload: validPayload
  });
  if (extraCaps.statusCode === 401 || extraCaps.statusCode === 403) {
    fail('Extra capabilities should not be rejected by authz');
  }

  // Token missing caps -> 401
  const JWT_SECRET = process.env.JWT_SECRET || 'arc-core-dev-secret-change-in-production';
  const JWT_ALGORITHM = 'HS256';
  const noCapsToken = jwt.sign(
    { sub: 'tester', roles: ['admin'] },
    JWT_SECRET,
    { algorithm: JWT_ALGORITHM, expiresIn: '15m' }
  );
  const noCaps = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: { authorization: `Bearer ${noCapsToken}` },
    payload: validPayload
  });
  assertEqual(noCaps.statusCode, 401, 'Token without caps should return 401');
  const noCapsBody = noCaps.json();
  assertErrorShape(noCapsBody);
  assertEqual(noCapsBody.error, 'INVALID_TOKEN', 'Token without caps should return INVALID_TOKEN');
} finally {
  await app.close();
}

console.log('GATE PASS: capabilities');
