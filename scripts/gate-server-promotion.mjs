import { buildKernel } from '../dist-app/kernel.js';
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

async function runKernelChecks() {
  const app = await buildKernel();
  await app.ready();
  try {
    const healthSlash = await app.inject({ method: 'GET', url: '/health/' });
    assertEqual(healthSlash.statusCode, 404, 'Kernel GET /health/ should be 404');

    const healthDouble = await app.inject({ method: 'GET', url: '//health' });
    assertEqual(healthDouble.statusCode, 404, 'Kernel GET //health should be 404');

    const ops = await app.inject({ method: 'GET', url: '/ops/master-assets' });
    assertEqual(ops.statusCode, 404, 'Kernel must not expose /ops/* routes');
  } finally {
    await app.close();
  }
}

async function runServerChecks() {
  const app = await buildServer();
  await app.ready();
  try {
    const healthSlash = await app.inject({ method: 'GET', url: '/health/' });
    assertEqual(healthSlash.statusCode, 404, 'Server GET /health/ should be 404');

    const healthDouble = await app.inject({ method: 'GET', url: '//health' });
    assertEqual(healthDouble.statusCode, 404, 'Server GET //health should be 404');

    const noAuth = await app.inject({ method: 'GET', url: '/v1/ops/master-assets' });
    assertEqual(noAuth.statusCode, 401, 'Server /ops/* should require auth');

    const badAuth = await app.inject({
      method: 'GET',
      url: '/v1/ops/master-assets',
      headers: { authorization: 'Bearer garbage' }
    });
    assertEqual(badAuth.statusCode, 401, 'Server /ops/* invalid token should return 401');

    const requirement = ACTION_CAPABILITIES[ACTIONS.OPS_MASTER_ASSETS_LIST];
    if (!requirement) {
      fail('Missing capability mapping for ops master assets list');
    }
    const okToken = generateToken(
      'tester',
      [requirement],
      ['admin'],
      'emerging',
      'test@example.com',
      '15m'
    );
    const okReq = await app.inject({
      method: 'GET',
      url: '/v1/ops/master-assets',
      headers: { authorization: `Bearer ${okToken}` }
    });
    if (okReq.statusCode === 401 || okReq.statusCode === 403) {
      fail('Server /ops/* valid token should not return 401/403');
    }
  } finally {
    await app.close();
  }
}

await runKernelChecks();
await runServerChecks();

console.log('GATE PASS: server-promotion');
