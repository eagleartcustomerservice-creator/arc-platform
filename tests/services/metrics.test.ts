/**
 * Metrics Service Tests (Sprint P11)
 *
 * Tests the request and mutation tracking functions exported from
 * src/services/metrics.ts.  These are module-level singletons so
 * tests exercise the incremental counters.
 *
 * 10 tests across 2 describe blocks.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { trackRequest, trackMutation, getMetrics } from '../../dist-app/services/metrics.js';

// ============================================================
// Snapshot baseline – previous tests in the same run may have
// already called these functions, so capture the starting value.
// ============================================================

const baseline = getMetrics();

// ============================================================
// TESTS
// ============================================================

describe('trackRequest', () => {
  it('increments total request counter', () => {
    const before = getMetrics().requests.total;
    trackRequest('GET', '/api/test');
    const after = getMetrics().requests.total;
    assert.equal(after, before + 1);
  });

  it('tracks requests by HTTP method', () => {
    const tag = `METHOD_${Date.now()}`;
    trackRequest(tag, '/any');
    const m = getMetrics();
    assert.equal(m.requests.byMethod[tag], 1);
  });

  it('tracks requests by route (normalized)', () => {
    // Routes with numeric segments are normalized to :id for cardinality control
    const route = `/route/${Date.now()}`;
    trackRequest('GET', route);
    trackRequest('POST', route);
    const m = getMetrics();
    // Numeric path segments become :id
    assert.equal(m.requests.byRoute['/route/:id'], (m.requests.byRoute['/route/:id'] || 0));
    assert.ok((m.requests.byRoute['/route/:id'] || 0) >= 2, 'should have at least 2 requests for normalized route');
  });

  it('increments error counter when isError = true', () => {
    const before = getMetrics().requests.errors;
    trackRequest('GET', '/fail', true);
    const after = getMetrics().requests.errors;
    assert.equal(after, before + 1);
  });

  it('does not increment error counter when isError = false', () => {
    const before = getMetrics().requests.errors;
    trackRequest('GET', '/ok', false);
    const after = getMetrics().requests.errors;
    assert.equal(after, before);
  });

  it('tracks status class + server error counters for 5xx responses', () => {
    const beforeServerErrors = getMetrics().requests.serverErrors;
    const before5xx = getMetrics().requests.byStatusClass['5xx'] || 0;

    trackRequest('GET', '/boom', true, 500);

    const after = getMetrics();
    assert.equal(after.requests.serverErrors, beforeServerErrors + 1);
    assert.equal(after.requests.byStatusClass['5xx'], before5xx + 1);
  });

  it('tracks status class + client error counters for 4xx responses', () => {
    const beforeClientErrors = getMetrics().requests.clientErrors;
    const before4xx = getMetrics().requests.byStatusClass['4xx'] || 0;

    trackRequest('GET', '/forbidden', true, 403);

    const after = getMetrics();
    assert.equal(after.requests.clientErrors, beforeClientErrors + 1);
    assert.equal(after.requests.byStatusClass['4xx'], before4xx + 1);
  });
});

describe('trackMutation', () => {
  it('increments total mutation counter', () => {
    const before = getMetrics().mutations.total;
    trackMutation('token', 'create');
    const after = getMetrics().mutations.total;
    assert.equal(after, before + 1);
  });

  it('tracks mutations by object type', () => {
    const objectType = `obj_${Date.now()}`;
    trackMutation(objectType, 'create');
    trackMutation(objectType, 'update');
    const m = getMetrics();
    assert.equal(m.mutations.byObjectType[objectType], 2);
  });

  it('tracks mutations by action', () => {
    const action = `action_${Date.now()}`;
    trackMutation('asset', action);
    const m = getMetrics();
    assert.equal(m.mutations.byAction[action], 1);
  });

  it('getMetrics returns uptime > 0', () => {
    const m = getMetrics();
    assert.ok(m.uptime > 0, 'uptime should be positive');
  });

  it('getMetrics includes all expected sections', () => {
    const m = getMetrics();
    assert.ok('requests' in m);
    assert.ok('mutations' in m);
    assert.ok('uptime' in m);
    assert.ok('startTime' in m);
    assert.ok('total' in m.requests);
    assert.ok('byMethod' in m.requests);
    assert.ok('byRoute' in m.requests);
    assert.ok('byStatusCode' in m.requests);
    assert.ok('byStatusClass' in m.requests);
    assert.ok('errors' in m.requests);
    assert.ok('clientErrors' in m.requests);
    assert.ok('serverErrors' in m.requests);
    assert.ok('total' in m.mutations);
    assert.ok('byObjectType' in m.mutations);
    assert.ok('byAction' in m.mutations);
  });
});
