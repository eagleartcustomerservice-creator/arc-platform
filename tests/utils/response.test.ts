import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * API Response Envelope — Tests
 *
 * Validates the response utility functions produce correct envelope
 * structures, HTTP status codes, and error formatting.
 */

// ── Mock FastifyReply ───────────────────────────────────────────

class MockReply {
  statusCode = 200;
  body: any = null;

  code(status: number) {
    this.statusCode = status;
    return this;
  }

  send(payload?: any) {
    this.body = payload;
    return this;
  }
}

// ── Import from source (inline to avoid TS compilation) ─────────
// We replicate the helper signatures here for pure-Node testing.

interface PaginationMeta {
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

function sendOk(reply: any, data: any, statusCode = 200) {
  return reply.code(statusCode).send({ ok: true, data });
}

function sendMessage(reply: any, message: string, statusCode = 200) {
  return reply.code(statusCode).send({ ok: true, data: { message } });
}

function sendPaginated(reply: any, items: any[], pagination: { total: number; limit: number; offset: number }, statusCode = 200) {
  return reply.code(statusCode).send({
    ok: true,
    data: items,
    pagination: {
      total: pagination.total,
      limit: pagination.limit,
      offset: pagination.offset,
      has_more: pagination.offset + items.length < pagination.total,
    },
  });
}

function sendError(reply: any, statusCode: number, errorCode: string, reason: string, details?: any) {
  return reply.code(statusCode).send({
    ok: false,
    error: errorCode,
    reason,
    ...(details !== undefined ? { details } : {}),
  });
}

function sendCreated(reply: any, data: any) {
  return sendOk(reply, data, 201);
}

function sendNoContent(reply: any) {
  return reply.code(204).send();
}

function sendNotFound(reply: any, reason = 'Resource not found') {
  return sendError(reply, 404, 'NOT_FOUND', reason);
}

function sendBadRequest(reply: any, reason: string, details?: any) {
  return sendError(reply, 400, 'INVALID_REQUEST', reason, details);
}

function sendUnauthorized(reply: any, reason = 'Authentication required') {
  return sendError(reply, 401, 'AUTH_REQUIRED', reason);
}

function sendForbidden(reply: any, reason = 'Access denied') {
  return sendError(reply, 403, 'FORBIDDEN', reason);
}

function sendConflict(reply: any, reason: string) {
  return sendError(reply, 409, 'CONFLICT', reason);
}

class HttpError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly reason: string;
  public readonly details?: any;

  constructor(statusCode: number, errorCode: string, reason: string, details?: any) {
    super(reason);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.reason = reason;
    this.details = details;
  }
}

// ── Tests ───────────────────────────────────────────────────────

describe('Response Envelope — Success Helpers', () => {
  it('sendOk wraps data in ok:true envelope', () => {
    const reply = new MockReply();
    sendOk(reply, { name: 'Test Master' });

    assert.equal(reply.statusCode, 200);
    assert.equal(reply.body.ok, true);
    assert.deepEqual(reply.body.data, { name: 'Test Master' });
  });

  it('sendOk supports custom status codes', () => {
    const reply = new MockReply();
    sendOk(reply, { id: '123' }, 202);

    assert.equal(reply.statusCode, 202);
    assert.equal(reply.body.ok, true);
  });

  it('sendCreated returns 201 with data', () => {
    const reply = new MockReply();
    sendCreated(reply, { id: 'new-id', name: 'Created' });

    assert.equal(reply.statusCode, 201);
    assert.equal(reply.body.ok, true);
    assert.equal(reply.body.data.id, 'new-id');
  });

  it('sendMessage wraps string in data.message', () => {
    const reply = new MockReply();
    sendMessage(reply, 'Operation completed');

    assert.equal(reply.statusCode, 200);
    assert.equal(reply.body.ok, true);
    assert.equal(reply.body.data.message, 'Operation completed');
  });

  it('sendNoContent returns 204 with no body', () => {
    const reply = new MockReply();
    sendNoContent(reply);

    assert.equal(reply.statusCode, 204);
    assert.equal(reply.body, undefined);
  });
});

describe('Response Envelope — Paginated Responses', () => {
  it('includes pagination metadata', () => {
    const reply = new MockReply();
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    sendPaginated(reply, items, { total: 100, limit: 3, offset: 0 });

    assert.equal(reply.statusCode, 200);
    assert.equal(reply.body.ok, true);
    assert.equal(reply.body.data.length, 3);
    assert.deepEqual(reply.body.pagination, {
      total: 100,
      limit: 3,
      offset: 0,
      has_more: true,
    });
  });

  it('has_more is false when at end of results', () => {
    const reply = new MockReply();
    const items = [{ id: 98 }, { id: 99 }, { id: 100 }];
    sendPaginated(reply, items, { total: 100, limit: 50, offset: 97 });

    assert.equal(reply.body.pagination.has_more, false);
  });

  it('has_more is false when items exactly fills remaining', () => {
    const reply = new MockReply();
    const items = [{ id: 1 }, { id: 2 }];
    sendPaginated(reply, items, { total: 2, limit: 50, offset: 0 });

    assert.equal(reply.body.pagination.has_more, false);
  });

  it('handles empty result set', () => {
    const reply = new MockReply();
    sendPaginated(reply, [], { total: 0, limit: 50, offset: 0 });

    assert.equal(reply.body.data.length, 0);
    assert.equal(reply.body.pagination.total, 0);
    assert.equal(reply.body.pagination.has_more, false);
  });
});

describe('Response Envelope — Error Helpers', () => {
  it('sendError wraps error in ok:false envelope', () => {
    const reply = new MockReply();
    sendError(reply, 400, 'INVALID_REQUEST', 'Missing required field');

    assert.equal(reply.statusCode, 400);
    assert.equal(reply.body.ok, false);
    assert.equal(reply.body.error, 'INVALID_REQUEST');
    assert.equal(reply.body.reason, 'Missing required field');
  });

  it('sendError includes details when provided', () => {
    const reply = new MockReply();
    sendError(reply, 400, 'VALIDATION_FAILED', 'Validation error', {
      issues: [{ field: 'email', message: 'Invalid email format' }],
    });

    assert.equal(reply.body.details.issues[0].field, 'email');
  });

  it('sendError omits details when not provided', () => {
    const reply = new MockReply();
    sendError(reply, 500, 'INTERNAL_ERROR', 'Something broke');

    assert.equal('details' in reply.body, false);
  });

  it('sendNotFound returns 404', () => {
    const reply = new MockReply();
    sendNotFound(reply, 'Master abc not found');

    assert.equal(reply.statusCode, 404);
    assert.equal(reply.body.error, 'NOT_FOUND');
  });

  it('sendNotFound uses default message', () => {
    const reply = new MockReply();
    sendNotFound(reply);

    assert.equal(reply.body.reason, 'Resource not found');
  });

  it('sendBadRequest returns 400', () => {
    const reply = new MockReply();
    sendBadRequest(reply, 'Invalid field value', { field: 'price' });

    assert.equal(reply.statusCode, 400);
    assert.equal(reply.body.error, 'INVALID_REQUEST');
    assert.equal(reply.body.details.field, 'price');
  });

  it('sendUnauthorized returns 401', () => {
    const reply = new MockReply();
    sendUnauthorized(reply);

    assert.equal(reply.statusCode, 401);
    assert.equal(reply.body.error, 'AUTH_REQUIRED');
  });

  it('sendForbidden returns 403', () => {
    const reply = new MockReply();
    sendForbidden(reply, 'Insufficient capabilities');

    assert.equal(reply.statusCode, 403);
    assert.equal(reply.body.error, 'FORBIDDEN');
  });

  it('sendConflict returns 409', () => {
    const reply = new MockReply();
    sendConflict(reply, 'Token already minted');

    assert.equal(reply.statusCode, 409);
    assert.equal(reply.body.error, 'CONFLICT');
  });
});

describe('Response Envelope — HttpError', () => {
  it('creates throwable error with all properties', () => {
    const err = new HttpError(404, 'NOT_FOUND', 'Master not found');

    assert.equal(err.statusCode, 404);
    assert.equal(err.errorCode, 'NOT_FOUND');
    assert.equal(err.reason, 'Master not found');
    assert.equal(err.message, 'Master not found');
    assert.equal(err.name, 'HttpError');
    assert.ok(err instanceof Error);
  });

  it('supports optional details', () => {
    const err = new HttpError(400, 'VALIDATION_FAILED', 'Bad input', { field: 'email' });

    assert.deepEqual(err.details, { field: 'email' });
  });

  it('has no details when not provided', () => {
    const err = new HttpError(500, 'INTERNAL_ERROR', 'Boom');

    assert.equal(err.details, undefined);
  });
});

describe('Response Envelope — Structure Invariants', () => {
  it('success responses always have ok:true', () => {
    for (const fn of [
      () => { const r = new MockReply(); sendOk(r, {}); return r; },
      () => { const r = new MockReply(); sendCreated(r, {}); return r; },
      () => { const r = new MockReply(); sendMessage(r, 'test'); return r; },
      () => { const r = new MockReply(); sendPaginated(r, [], { total: 0, limit: 10, offset: 0 }); return r; },
    ]) {
      const reply = fn();
      assert.equal(reply.body.ok, true, 'All success responses must have ok:true');
    }
  });

  it('error responses always have ok:false + error + reason', () => {
    for (const fn of [
      () => { const r = new MockReply(); sendNotFound(r); return r; },
      () => { const r = new MockReply(); sendBadRequest(r, 'bad'); return r; },
      () => { const r = new MockReply(); sendUnauthorized(r); return r; },
      () => { const r = new MockReply(); sendForbidden(r); return r; },
      () => { const r = new MockReply(); sendConflict(r, 'conflict'); return r; },
    ]) {
      const reply = fn();
      assert.equal(reply.body.ok, false, 'All error responses must have ok:false');
      assert.ok(reply.body.error, 'All error responses must have error code');
      assert.ok(reply.body.reason, 'All error responses must have reason');
    }
  });
});

// ── Ajv Humanization + Label-Prefixed Errors + ApiError ─────────

// Replicate field label registry (mirrors src/lib/fieldLabels.ts)
type LabelEntry = { label_key: string; label: string };

const EFOS_LABEL_VERSION = 'efos.labels.v1' as const;

const LABEL_ENTRIES: Record<string, LabelEntry> = {
  '/transport_profile_id': { label_key: 'efos.transport.profile_id', label: 'Transport profile' },
  '/input/uri': { label_key: 'efos.input.uri', label: 'Input URI' },
  '/color/source_profile': { label_key: 'efos.color.source_profile', label: 'Source profile' },
  '/color/stage_mode': { label_key: 'efos.color.stage_mode', label: 'Color stage mode' },
  '/screening/dither_mode': { label_key: 'efos.screening.dither_mode', label: 'Dither mode' },
  '/screening/params': { label_key: 'efos.screening.params', label: 'Screening params' },
  '/screening/params/matrix': { label_key: 'efos.screening.params.matrix', label: 'Screening matrix' },
  '/screening/params/strength': { label_key: 'efos.screening.params.strength', label: 'Dither strength' },
  '/target/dpi': { label_key: 'efos.target.dpi', label: 'Print DPI' },
};

function titleize(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function labelEntryForPath(path: string): LabelEntry {
  if (!path || path === '/') return { label_key: 'efos.request', label: 'Request' };
  if (LABEL_ENTRIES[path]) return LABEL_ENTRIES[path];
  if (path.startsWith('/screening/params/')) {
    const key = path.split('/').filter(Boolean).pop() ?? 'param';
    return { label_key: `efos.screening.params.${key}`, label: `Screening param: ${titleize(key)}` };
  }
  const parts = path.split('/').filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const parent = '/' + parts.join('/');
    if (LABEL_ENTRIES[parent]) return LABEL_ENTRIES[parent];
  }
  const last = path.split('/').filter(Boolean).pop() ?? 'field';
  return { label_key: `efos.field.${last}`, label: titleize(last) };
}

// Replicate pointer + path normalization (mirrors src/utils/response.ts)
function buildPointer(instancePath?: string, dataPath?: string): string {
  if (instancePath && instancePath.length) return instancePath;
  if (dataPath && dataPath.length) return dataPath;
  return '/';
}

function joinPointer(base: string, prop: string): string {
  const b = (!base || base === '/') ? '' : base.replace(/\/+$/g, '');
  const p = String(prop).replace(/^\/+/g, '');
  return `/${[b.replace(/^\/+/g, ''), p].filter(Boolean).join('/')}`;
}

function normalizePathForAjv(e: any): string {
  const base = buildPointer(e.instancePath, (e as any).dataPath);
  if (e.keyword === 'required' && e.params && typeof e.params.missingProperty === 'string') {
    return joinPointer(base, e.params.missingProperty);
  }
  if (e.keyword === 'additionalProperties' && e.params && typeof e.params.additionalProperty === 'string') {
    return joinPointer(base, e.params.additionalProperty);
  }
  return base;
}

// Replicate humanizer (mirrors src/utils/response.ts)
function fmtAllowedValues(values: any[]): string {
  return values.map((v: any) => (typeof v === 'string' ? v : JSON.stringify(v))).join(', ');
}

function humanizeAjvFragment(e: any): string {
  const k = e.keyword ?? '';
  const p = e.params ?? {};
  switch (k) {
    case 'required': return 'is required.';
    case 'type': {
      const t = Array.isArray(p.type) ? p.type.join(' | ') : String(p.type ?? 'unknown');
      return `must be a ${t}.`;
    }
    case 'enum': {
      const allowed = Array.isArray(p.allowedValues) ? fmtAllowedValues(p.allowedValues) : 'a valid value';
      return `must be one of: ${allowed}.`;
    }
    case 'const': {
      const allowed = 'allowedValue' in p ? JSON.stringify(p.allowedValue) : 'the required constant value';
      return `must be exactly: ${allowed}.`;
    }
    case 'pattern': return 'has invalid format.';
    case 'format': {
      const fmt = p.format ? String(p.format) : 'required format';
      return `must match format: ${fmt}.`;
    }
    case 'minimum': return `must be \u2265 ${p.limit}.`;
    case 'exclusiveMinimum': return `must be > ${p.limit}.`;
    case 'maximum': return `must be \u2264 ${p.limit}.`;
    case 'exclusiveMaximum': return `must be < ${p.limit}.`;
    case 'minLength': return `must be at least ${p.limit} characters.`;
    case 'maxLength': return `must be at most ${p.limit} characters.`;
    case 'minProperties': return `must include at least ${p.limit} properties.`;
    case 'maxProperties': return `must include at most ${p.limit} properties.`;
    case 'additionalProperties': {
      const ap = typeof p.additionalProperty === 'string' ? p.additionalProperty : 'unknown';
      return `is not allowed (unexpected property: ${ap}).`;
    }
    case 'oneOf':
    case 'anyOf': return 'must match one of the allowed schemas.';
    default: return e.message ? `${e.message}.` : 'is invalid.';
  }
}

function uniquePushMap(map: Record<string, string[]>, key: string, msg: string): void {
  if (!map[key]) map[key] = [];
  if (!map[key].includes(msg)) map[key].push(msg);
}

function summarizeValidation(errors: any[]): {
  summary: string;
  items: any[];
  field_errors: Record<string, string[]>;
  field_labels: Record<string, LabelEntry>;
  label_version: string;
} {
  const items = (errors ?? []).map((e: any) => {
    const path = normalizePathForAjv(e);
    const entry = labelEntryForPath(path);
    const fragment = humanizeAjvFragment(e);
    const friendly = `${entry.label} ${fragment}`;
    return {
      path,
      keyword: e.keyword ?? null,
      message: friendly,
      raw_message: e.message ?? null,
      params: e.params ?? null,
      schemaPath: e.schemaPath ?? null,
      label_key: entry.label_key,
      label: entry.label,
    };
  });
  const field_errors: Record<string, string[]> = {};
  const field_labels: Record<string, LabelEntry> = {};
  for (const it of items) {
    const path = it.path || '/';
    uniquePushMap(field_errors, path, it.message);
    if (!field_labels[path]) {
      field_labels[path] = { label_key: it.label_key, label: it.label };
    }
  }
  const first = items[0];
  const summary = first
    ? `Request validation failed: ${first.message}`
    : 'Request validation failed.';
  return { summary, items, field_errors, field_labels, label_version: EFOS_LABEL_VERSION };
}

class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(statusCode: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function errorHandler(error: any, _request: any, reply: any): any {
  if (error instanceof ApiError) {
    return sendError(reply, error.statusCode, error.code, error.message, error.details);
  }
  if (error instanceof HttpError) {
    return sendError(reply, error.statusCode, error.errorCode, error.reason, error.details);
  }
  if (error.validation) {
    const { summary, items, field_errors, field_labels, label_version } = summarizeValidation(error.validation);
    return sendError(reply, 400, 'validation.schema_failed', summary, {
      label_version,
      errors: items,
      field_errors,
      field_labels,
    });
  }
  if (error.statusCode === 429) {
    return sendError(reply, 429, 'RATE_LIMIT_EXCEEDED', error.message || 'Too many requests');
  }
  const statusCode = error.statusCode || 500;
  return sendError(
    reply,
    statusCode,
    statusCode >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
    statusCode >= 500 ? 'An internal error occurred' : error.message || 'Bad request',
  );
}

const mockRequest = { log: { error: () => {} } };

// ── Ajv Humanization Tests ──────────────────────────────────────

describe('errorHandler — Ajv Humanization + Labels', () => {
  it('returns validation.schema_failed with errors, field_errors, field_labels, and label_version', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { instancePath: '/name', message: 'must be string', keyword: 'type', params: { type: 'string' } },
      ],
    };
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 400);
    assert.equal(reply.body.error, 'validation.schema_failed');
    assert.ok(Array.isArray(reply.body.details.errors), 'details.errors should be an array');
    assert.ok(reply.body.details.field_errors, 'details.field_errors should exist');
    assert.ok(reply.body.details.field_labels, 'details.field_labels should exist');
    assert.equal(reply.body.details.label_version, 'efos.labels.v1');
  });

  it('errors items have path, keyword, message, raw_message, params, schemaPath, label_key, label', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { instancePath: '/name', message: 'must be string', keyword: 'type', params: { type: 'string' }, schemaPath: '#/properties/name/type' },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const item = reply.body.details.errors[0];
    assert.equal(item.path, '/name');
    assert.equal(item.keyword, 'type');
    assert.equal(item.message, 'Name must be a string.');
    assert.equal(item.raw_message, 'must be string');
    assert.deepEqual(item.params, { type: 'string' });
    assert.equal(item.schemaPath, '#/properties/name/type');
    assert.equal(item.label_key, 'efos.field.name');
    assert.equal(item.label, 'Name');
  });

  it('label-prefixes registered fields (Source profile) with field_labels', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/color/source_profile',
          message: 'must be equal to one of the allowed values',
          keyword: 'enum',
          params: { allowedValues: ['adobe1998rgb', 'srgb', 'prophoto'] },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/color/source_profile']);
    assert.equal(fe['/color/source_profile'][0], 'Source profile must be one of: adobe1998rgb, srgb, prophoto.');

    // field_labels map
    const fl = reply.body.details.field_labels;
    assert.ok(fl['/color/source_profile']);
    assert.equal(fl['/color/source_profile'].label_key, 'efos.color.source_profile');
    assert.equal(fl['/color/source_profile'].label, 'Source profile');

    // per-item label metadata
    const item = reply.body.details.errors[0];
    assert.equal(item.label_key, 'efos.color.source_profile');
    assert.equal(item.label, 'Source profile');
  });

  it('expands required keyword path with label prefix and field_labels entry', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/color',
          keyword: 'required',
          message: "must have required property 'source_profile'",
          params: { missingProperty: 'source_profile' },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/color/source_profile'], 'should expand to /color/source_profile');
    assert.equal(fe['/color/source_profile'][0], 'Source profile is required.');
    assert.equal(fe['/color'], undefined, 'should not have unexpanded /color key');

    const fl = reply.body.details.field_labels;
    assert.deepEqual(fl['/color/source_profile'], { label_key: 'efos.color.source_profile', label: 'Source profile' });
  });

  it('expands additionalProperties keyword path with label prefix', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/color',
          keyword: 'additionalProperties',
          message: 'must NOT have additional properties',
          params: { additionalProperty: 'bogus_field' },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/color/bogus_field'], 'should expand to /color/bogus_field');
    assert.ok(fe['/color/bogus_field'][0].includes('is not allowed'));
  });

  it('deduplicates identical messages for same field', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { instancePath: '/email', message: 'must be string', keyword: 'type', params: { type: 'string' } },
        { instancePath: '/email', message: 'must be string', keyword: 'type', params: { type: 'string' } },
        { instancePath: '/email', message: 'must match format "email"', keyword: 'format', params: { format: 'email' } },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.equal(fe['/email'].length, 2, 'should deduplicate identical messages');
  });

  it('handles root-level required (empty instancePath)', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '',
          keyword: 'required',
          message: "must have required property 'name'",
          params: { missingProperty: 'name' },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/name'], 'should expand empty base + missingProperty to /name');
    assert.equal(fe['/name'][0], 'Name is required.');
  });

  it('summary uses label-prefixed first error', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { instancePath: '/target/dpi', message: 'must be >= 72', keyword: 'minimum', params: { limit: 72 } },
      ],
    };
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.body.reason, 'Request validation failed: Print DPI must be \u2265 72.');
  });

  it('falls back to "/" for errors with no instancePath and no keyword expansion', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { message: 'must match oneOf', keyword: 'oneOf', params: {} },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/'], 'should use / as fallback path');
    assert.equal(fe['/'][0], 'Request must match one of the allowed schemas.');

    const fl = reply.body.details.field_labels;
    assert.deepEqual(fl['/'], { label_key: 'efos.request', label: 'Request' });
  });

  it('raw_message preserves original Ajv message', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        { instancePath: '/color/source_profile', message: 'must be equal to one of the allowed values', keyword: 'enum', params: { allowedValues: ['srgb'] } },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const item = reply.body.details.errors[0];
    assert.equal(item.raw_message, 'must be equal to one of the allowed values');
    assert.equal(item.message, 'Source profile must be one of: srgb.');
  });
});

// ── Keyword Humanizer Coverage ──────────────────────────────────

describe('humanizeAjvFragment — keyword coverage', () => {
  function humanize(keyword: string, params: any = {}, message?: string) {
    const reply = new MockReply();
    errorHandler({
      validation: [{ instancePath: '/test_field', keyword, params, message: message ?? '' }],
    }, mockRequest, reply);
    return reply.body.details.errors[0].message;
  }

  it('type keyword', () => {
    assert.equal(humanize('type', { type: 'string' }), 'Test Field must be a string.');
  });

  it('enum keyword', () => {
    assert.equal(humanize('enum', { allowedValues: ['a', 'b'] }), 'Test Field must be one of: a, b.');
  });

  it('const keyword', () => {
    assert.equal(humanize('const', { allowedValue: true }), 'Test Field must be exactly: true.');
  });

  it('pattern keyword', () => {
    assert.equal(humanize('pattern', {}), 'Test Field has invalid format.');
  });

  it('format keyword', () => {
    assert.equal(humanize('format', { format: 'date-time' }), 'Test Field must match format: date-time.');
  });

  it('minimum keyword', () => {
    assert.equal(humanize('minimum', { limit: 0 }), 'Test Field must be \u2265 0.');
  });

  it('maximum keyword', () => {
    assert.equal(humanize('maximum', { limit: 100 }), 'Test Field must be \u2264 100.');
  });

  it('exclusiveMinimum keyword', () => {
    assert.equal(humanize('exclusiveMinimum', { limit: 0 }), 'Test Field must be > 0.');
  });

  it('exclusiveMaximum keyword', () => {
    assert.equal(humanize('exclusiveMaximum', { limit: 100 }), 'Test Field must be < 100.');
  });

  it('minLength keyword', () => {
    assert.equal(humanize('minLength', { limit: 3 }), 'Test Field must be at least 3 characters.');
  });

  it('maxLength keyword', () => {
    assert.equal(humanize('maxLength', { limit: 255 }), 'Test Field must be at most 255 characters.');
  });

  it('minProperties keyword', () => {
    assert.equal(humanize('minProperties', { limit: 1 }), 'Test Field must include at least 1 properties.');
  });

  it('maxProperties keyword', () => {
    assert.equal(humanize('maxProperties', { limit: 5 }), 'Test Field must include at most 5 properties.');
  });

  it('oneOf keyword', () => {
    assert.equal(humanize('oneOf', {}), 'Test Field must match one of the allowed schemas.');
  });

  it('anyOf keyword', () => {
    assert.equal(humanize('anyOf', {}), 'Test Field must match one of the allowed schemas.');
  });

  it('unknown keyword falls back to raw message', () => {
    assert.equal(humanize('customKeyword', {}, 'some custom error'), 'Test Field some custom error.');
  });
});

// ── Field Label Registry ────────────────────────────────────────

describe('labelEntryForPath — field label registry', () => {
  it('exact match for registered path returns LabelEntry', () => {
    const entry = labelEntryForPath('/color/source_profile');
    assert.equal(entry.label_key, 'efos.color.source_profile');
    assert.equal(entry.label, 'Source profile');
  });

  it('screening params exact match returns LabelEntry', () => {
    const m = labelEntryForPath('/screening/params/matrix');
    assert.equal(m.label_key, 'efos.screening.params.matrix');
    assert.equal(m.label, 'Screening matrix');

    const s = labelEntryForPath('/screening/params/strength');
    assert.equal(s.label_key, 'efos.screening.params.strength');
    assert.equal(s.label, 'Dither strength');
  });

  it('screening params special-case fallback for unknown keys', () => {
    const entry = labelEntryForPath('/screening/params/foo_bar');
    assert.equal(entry.label_key, 'efos.screening.params.foo_bar');
    assert.equal(entry.label, 'Screening param: Foo Bar');
  });

  it('parent fallback', () => {
    // /color/unknown_child → parent /color not registered → falls to titleize
    const entry = labelEntryForPath('/color/unknown_child');
    assert.equal(entry.label_key, 'efos.field.unknown_child');
    assert.equal(entry.label, 'Unknown Child');
  });

  it('last token titleize fallback', () => {
    const entry = labelEntryForPath('/some/deep/nested_field');
    assert.equal(entry.label_key, 'efos.field.nested_field');
    assert.equal(entry.label, 'Nested Field');
  });

  it('root path returns Request entry', () => {
    const r1 = labelEntryForPath('/');
    assert.equal(r1.label_key, 'efos.request');
    assert.equal(r1.label, 'Request');

    const r2 = labelEntryForPath('');
    assert.equal(r2.label_key, 'efos.request');
    assert.equal(r2.label, 'Request');
  });
});

// ── Nested Screening Params — Required Expansion ────────────────

describe('errorHandler — nested screening params', () => {
  it('required expansion: /screening/params + missingProperty=matrix → Screening matrix is required.', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/screening/params',
          keyword: 'required',
          message: "must have required property 'matrix'",
          params: { missingProperty: 'matrix' },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/screening/params/matrix']);
    assert.equal(fe['/screening/params/matrix'][0], 'Screening matrix is required.');

    const fl = reply.body.details.field_labels;
    assert.deepEqual(fl['/screening/params/matrix'], { label_key: 'efos.screening.params.matrix', label: 'Screening matrix' });
  });

  it('enum on dither_mode produces label-prefixed message with field_labels', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/screening/dither_mode',
          keyword: 'enum',
          message: 'must be equal to one of the allowed values',
          params: { allowedValues: ['none', 'ordered_bayer_8x8', 'error_diffusion_fs', 'blue_noise'] },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.equal(fe['/screening/dither_mode'][0],
      'Dither mode must be one of: none, ordered_bayer_8x8, error_diffusion_fs, blue_noise.');

    const fl = reply.body.details.field_labels;
    assert.equal(fl['/screening/dither_mode'].label_key, 'efos.screening.dither_mode');
  });

  it('unknown screening params key uses special-case fallback with dynamic label_key', () => {
    const reply = new MockReply();
    const error = {
      validation: [
        {
          instancePath: '/screening/params',
          keyword: 'required',
          message: "must have required property 'custom_thing'",
          params: { missingProperty: 'custom_thing' },
        },
      ],
    };
    errorHandler(error, mockRequest, reply);
    const fe = reply.body.details.field_errors;
    assert.ok(fe['/screening/params/custom_thing']);
    assert.equal(fe['/screening/params/custom_thing'][0], 'Screening param: Custom Thing is required.');

    const fl = reply.body.details.field_labels;
    assert.deepEqual(fl['/screening/params/custom_thing'], {
      label_key: 'efos.screening.params.custom_thing',
      label: 'Screening param: Custom Thing',
    });
  });
});

// ── ApiError ────────────────────────────────────────────────────

describe('errorHandler — ApiError', () => {
  it('handles ApiError with dot-notation code', () => {
    const reply = new MockReply();
    const error = new ApiError(400, 'color.missing_profile', 'source_profile is required');
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 400);
    assert.equal(reply.body.error, 'color.missing_profile');
    assert.equal(reply.body.reason, 'source_profile is required');
  });

  it('handles ApiError with details', () => {
    const reply = new MockReply();
    const error = new ApiError(422, 'screening.invalid_lpi', 'LPI out of range', { min: 100, max: 300 });
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 422);
    assert.equal(reply.body.error, 'screening.invalid_lpi');
    assert.deepEqual(reply.body.details, { min: 100, max: 300 });
  });

  it('ApiError is instanceof Error', () => {
    const err = new ApiError(400, 'test.code', 'test message');
    assert.ok(err instanceof Error);
    assert.equal(err.name, 'ApiError');
  });
});

// ── Backwards Compatibility ─────────────────────────────────────

describe('errorHandler — Backwards Compatibility', () => {
  it('still handles HttpError correctly', () => {
    const reply = new MockReply();
    const error = new HttpError(404, 'NOT_FOUND', 'Master not found');
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 404);
    assert.equal(reply.body.error, 'NOT_FOUND');
    assert.equal(reply.body.reason, 'Master not found');
  });

  it('still handles rate limit errors', () => {
    const reply = new MockReply();
    const error = { statusCode: 429, message: 'Too many requests' };
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 429);
    assert.equal(reply.body.error, 'RATE_LIMIT_EXCEEDED');
  });

  it('still handles generic 500 errors', () => {
    const reply = new MockReply();
    const error = new Error('Something exploded');
    errorHandler(error, mockRequest, reply);
    assert.equal(reply.statusCode, 500);
    assert.equal(reply.body.error, 'INTERNAL_ERROR');
    assert.equal(reply.body.reason, 'An internal error occurred');
  });
});
