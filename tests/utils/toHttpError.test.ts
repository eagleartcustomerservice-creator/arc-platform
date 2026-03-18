/**
 * toHttpError() — Unit tests for the error mapping utility.
 *
 * 8 tests covering:
 * - not-found → 404
 * - conflict/already exists → 409
 * - validation/invalid → 400
 * - generic unknown → 500
 * - custom fallback error code
 * - null/undefined input
 * - Error with statusCode property
 * - HttpError passthrough
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toHttpError, HttpError, ERROR_CODES } from '../../dist-app/utils/response.js';

describe('toHttpError()', () => {
  it('maps "not found" messages to 404 NOT_FOUND', () => {
    const err = new Error('License not found: abc-123');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 404);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.NOT_FOUND);
    assert.ok(httpErr.reason.includes('not found'));
  });

  it('maps "already exists" messages to 409 ALREADY_EXISTS', () => {
    const err = new Error('Client already exists');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 409);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.ALREADY_EXISTS);
  });

  it('maps conflict-like messages (exclusive, not active) to 409 CONFLICT', () => {
    const err = new Error('License is not active');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 409);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.CONFLICT);
  });

  it('maps validation/invalid messages to 400 INVALID_REQUEST', () => {
    const err = new Error('Invalid license type code');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 400);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.INVALID_REQUEST);
  });

  it('maps generic errors to 500 INTERNAL_ERROR', () => {
    const err = new Error('Something went terribly wrong');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 500);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.INTERNAL_ERROR);
  });

  it('accepts a custom fallback error code', () => {
    const err = new Error('Unexpected thing happened');
    const httpErr = toHttpError(err, 'CUSTOM_CODE');
    assert.strictEqual(httpErr.statusCode, 500);
    assert.strictEqual(httpErr.errorCode, 'CUSTOM_CODE');
  });

  it('handles null/undefined input gracefully', () => {
    const httpErr1 = toHttpError(null);
    assert.strictEqual(httpErr1.statusCode, 500);
    assert.ok(httpErr1.reason.includes('Unknown error'));

    const httpErr2 = toHttpError(undefined);
    assert.strictEqual(httpErr2.statusCode, 500);
    assert.ok(httpErr2.reason.includes('Unknown error'));
  });

  it('respects error.statusCode if already set', () => {
    const err: any = new Error('Payment gateway timeout');
    err.statusCode = 502;
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 502);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.INTERNAL_ERROR);
  });

  it('passes through HttpError instances unchanged', () => {
    const original = new HttpError(418, 'TEAPOT', 'I am a teapot');
    const result = toHttpError(original);
    assert.strictEqual(result, original);
    assert.strictEqual(result.statusCode, 418);
    assert.strictEqual(result.errorCode, 'TEAPOT');
  });

  it('maps budget/rate-limit messages to 429', () => {
    const err = new Error('AI budget exceeded for this period');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 429);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.RATE_LIMIT_EXCEEDED);
  });

  it('maps unauthorized messages to 401', () => {
    const err = new Error('Unauthorized access attempt');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 401);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.AUTH_REQUIRED);
  });

  it('maps forbidden/denied messages to 403', () => {
    const err = new Error('Access denied for this resource');
    const httpErr = toHttpError(err);
    assert.strictEqual(httpErr.statusCode, 403);
    assert.strictEqual(httpErr.errorCode, ERROR_CODES.FORBIDDEN);
  });
});
