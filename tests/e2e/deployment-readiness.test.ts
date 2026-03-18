import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { readinessCheck, livenessCheck } from '../../dist-app/services/observability.js';
import { ROUTE_MAP } from '../../dist-app/routes/routeMap.js';

describe('Deployment Readiness', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('should pass liveness check', () => {
    const result = livenessCheck();
    assert.ok(result, 'livenessCheck should return a result');
    assert.equal(result.ok, true, 'liveness check should return ok: true');
  });

  it('should pass readiness check with database', async () => {
    const result = await readinessCheck(db);
    assert.ok(result, 'readinessCheck should return a result');
    assert.equal(result.ok, true, 'readiness check should return ok: true');
    assert.equal(result.checks.database.ok, true, 'database check should pass');
    assert.ok(result.checks.database.latency_ms >= 0, 'database latency should be >= 0');
    assert.ok(result.timestamp, 'should include a timestamp');
    assert.ok(result.uptime_seconds >= 0, 'uptime should be >= 0');
  });

  it('should have a comprehensive route map', () => {
    assert.ok(Array.isArray(ROUTE_MAP), 'ROUTE_MAP should be an array');
    assert.ok(ROUTE_MAP.length >= 20, 'Expected at least 20 routes in ROUTE_MAP, got ' + ROUTE_MAP.length);

    for (const route of ROUTE_MAP) {
      assert.ok(route.method, 'route should have a method');
      assert.ok(route.path, 'route should have a path');
      assert.ok(route.auth, 'route should have auth config');
      assert.ok(['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(route.method),
        'route method should be valid HTTP method: ' + route.method);
    }
  });

  it('should include critical routes in the route map', () => {
    const paths = ROUTE_MAP.map((r: any) => r.path);

    assert.ok(paths.includes('/health'), 'route map should include /health');
    assert.ok(paths.some((p: string) => p.startsWith('/auth/')), 'route map should include auth routes');
    assert.ok(paths.some((p: string) => p.startsWith('/marketplace')), 'route map should include marketplace routes');
    assert.ok(paths.some((p: string) => p.startsWith('/ops/')), 'route map should include ops routes');
  });

  it('should have no duplicate routes in the route map', () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];

    for (const route of ROUTE_MAP) {
      const key = route.method + ' ' + route.path;
      if (seen.has(key)) {
        duplicates.push(key);
      }
      seen.add(key);
    }

    assert.equal(duplicates.length, 0,
      'Found duplicate routes: ' + duplicates.join(', '));
  });
});
