import { buildKernel } from '../dist-app/kernel.js';

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    fail(`${message} (expected ${expected}, got ${actual})`);
  }
}

const app = await buildKernel();
await app.ready();

try {
  const health = await app.inject({ method: 'GET', url: '/health' });
  assertEqual(health.statusCode, 200, 'GET /health should be public');

  const healthSlash = await app.inject({ method: 'GET', url: '/health/' });
  assertEqual(healthSlash.statusCode, 404, 'GET /health/ should be 404');

  const healthDouble = await app.inject({ method: 'GET', url: '//health' });
  assertEqual(healthDouble.statusCode, 404, 'GET //health should be 404');

  const token = await app.inject({ method: 'POST', url: '/auth/token' });
  assertEqual(token.statusCode, 400, 'POST /auth/token should exist');

  const opsList = await app.inject({ method: 'GET', url: '/ops/master-assets' });
  assertEqual(opsList.statusCode, 404, 'Kernel must not expose /ops/* routes');

  const opsCheck = await app.inject({ method: 'GET', url: '/ops/_authz-check' });
  assertEqual(opsCheck.statusCode, 404, 'Kernel must not expose /ops/_authz-check');
} finally {
  await app.close();
}

console.log('GATE PASS: kernel');
