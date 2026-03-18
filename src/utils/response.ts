/**
 * API Response Envelope — Standardized response helpers.
 *
 * Provides consistent response structure across all endpoints:
 *
 *   Success: { ok: true, data: T, pagination?: Pagination, meta?: Record }
 *   Error:   { ok: false, error: string, reason: string, details?: any }
 *
 * Usage in routes:
 *   import { sendOk, sendError, sendPaginated, HttpError } from '../utils/response.js';
 *
 *   // Success
 *   sendOk(reply, { masters: [...] });
 *
 *   // Paginated list
 *   sendPaginated(reply, items, { total: 500, limit: 50, offset: 0 });
 *
 *   // Error (sets status code automatically)
 *   sendError(reply, 404, 'NOT_FOUND', 'Master not found');
 *
 *   // Throw from anywhere (caught by Fastify error handler)
 *   throw new HttpError(409, 'CONFLICT', 'Token already minted');
 */

import type { FastifyReply } from 'fastify';

// ── Pluggable Field Label Registry ──────────────────────────────
// Default: generic title-case fallback. EFOS wires its own label registry
// at startup via `setLabelResolver()`.

export type LabelEntry = { label_key: string; label: string };

type LabelResolver = (path: string) => LabelEntry;

function titleize(s: string): string {
  return s
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function defaultLabelResolver(path: string): LabelEntry {
  if (!path || path === '/') return { label_key: 'field.request', label: 'Request' };
  const last = path.split('/').filter(Boolean).pop() ?? 'field';
  return { label_key: `field.${last}`, label: titleize(last) };
}

let _labelResolver: LabelResolver = defaultLabelResolver;
let _labelVersion = 'labels.v1';

export function setLabelResolver(resolver: LabelResolver, version?: string): void {
  _labelResolver = resolver;
  if (version) _labelVersion = version;
}

function labelEntryForPath(path: string): LabelEntry {
  return _labelResolver(path);
}

// ── Types ───────────────────────────────────────────────────────

export interface SuccessResponse<T = any> {
  ok: true;
  data: T;
  pagination?: PaginationMeta;
  meta?: Record<string, any>;
}

export interface ErrorResponse {
  ok: false;
  error: string;
  reason: string;
  details?: any;
}

export interface PaginationMeta {
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export type ApiResponse<T = any> = SuccessResponse<T> | ErrorResponse;

// ── Error Codes ─────────────────────────────────────────────────

export const ERROR_CODES = {
  // 400 — Bad Request
  INVALID_REQUEST: 'INVALID_REQUEST',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  MISSING_FIELD: 'MISSING_FIELD',
  INVALID_FORMAT: 'INVALID_FORMAT',

  // 401 — Unauthorized
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',

  // 403 — Forbidden
  FORBIDDEN: 'FORBIDDEN',
  INSUFFICIENT_CAPABILITIES: 'INSUFFICIENT_CAPABILITIES',

  // 404 — Not Found
  NOT_FOUND: 'NOT_FOUND',

  // 409 — Conflict
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  INVALID_STATE: 'INVALID_STATE',
  CONFLICT: 'CONFLICT',

  // 429 — Rate Limited
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',

  // 500 — Internal
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

// ── HttpError ───────────────────────────────────────────────────

/**
 * Throwable HTTP error that Fastify's error handler can catch.
 * Includes structured error code and reason for the response envelope.
 */
export class HttpError extends Error {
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

// ── ApiError ─────────────────────────────────────────────────────

/**
 * Business / policy validation error with dot-notation code.
 * Caught by the global error handler and serialized into the EfosError envelope.
 *
 * Usage:
 *   throw new ApiError(400, 'color.missing_profile', 'source_profile is required when color is enabled');
 *   throw new ApiError(422, 'screening.invalid_lpi', 'LPI must be between 100 and 300', { min: 100, max: 300 });
 */
export class ApiError extends Error {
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

// ── Error Mapping ────────────────────────────────────────────────

/**
 * Convert an unknown caught error into a typed HttpError.
 *
 * Inspects the error message to infer the HTTP status code:
 *   - /not found/i          → 404  NOT_FOUND
 *   - /already|exists/i     → 409  ALREADY_EXISTS
 *   - /conflict|exclusive|not active|not due/i → 409  CONFLICT
 *   - /invalid|validation|required|format/i    → 400  INVALID_REQUEST
 *   - /unauthorized|auth/i  → 401  AUTH_REQUIRED
 *   - /forbidden|denied/i   → 403  FORBIDDEN
 *   - /budget|rate.?limit/i → 429  RATE_LIMIT_EXCEEDED
 *   - everything else       → 500  INTERNAL_ERROR (or custom fallback)
 *
 * If the error already has a numeric `statusCode` property, it is used directly.
 *
 * Usage:
 *   throw toHttpError(err);
 *   throw toHttpError(err, 'CUSTOM_CODE');
 */
export function toHttpError(err: unknown, fallbackCode?: string): HttpError {
  // Already an HttpError — pass through
  if (err instanceof HttpError) return err;

  const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');

  // If the error carries its own statusCode (e.g. from a downstream service), honour it
  const existingStatus = (err as any)?.statusCode;
  if (typeof existingStatus === 'number' && existingStatus >= 400 && existingStatus < 600) {
    const code = fallbackCode ?? inferErrorCode(existingStatus, message);
    return new HttpError(existingStatus, code, message);
  }

  // Infer from message patterns
  if (/not found/i.test(message)) {
    return new HttpError(404, fallbackCode ?? ERROR_CODES.NOT_FOUND, message);
  }
  if (/already|exists/i.test(message)) {
    return new HttpError(409, fallbackCode ?? ERROR_CODES.ALREADY_EXISTS, message);
  }
  if (/conflict|exclusive|not active|not due/i.test(message)) {
    return new HttpError(409, fallbackCode ?? ERROR_CODES.CONFLICT, message);
  }
  if (/invalid|validation|required|format/i.test(message)) {
    return new HttpError(400, fallbackCode ?? ERROR_CODES.INVALID_REQUEST, message);
  }
  if (/unauthorized|auth/i.test(message)) {
    return new HttpError(401, fallbackCode ?? ERROR_CODES.AUTH_REQUIRED, message);
  }
  if (/forbidden|denied/i.test(message)) {
    return new HttpError(403, fallbackCode ?? ERROR_CODES.FORBIDDEN, message);
  }
  if (/budget|rate.?limit/i.test(message)) {
    return new HttpError(429, fallbackCode ?? ERROR_CODES.RATE_LIMIT_EXCEEDED, message);
  }

  // Default — internal server error
  return new HttpError(500, fallbackCode ?? ERROR_CODES.INTERNAL_ERROR, message);
}

/** Map a numeric status code to a default error code string. */
function inferErrorCode(status: number, _message: string): string {
  switch (status) {
    case 400:
      return ERROR_CODES.INVALID_REQUEST;
    case 401:
      return ERROR_CODES.AUTH_REQUIRED;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 429:
      return ERROR_CODES.RATE_LIMIT_EXCEEDED;
    default:
      return status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.INVALID_REQUEST;
  }
}

// ── Response Helpers ────────────────────────────────────────────

/**
 * Send a success response with data.
 */
export function sendOk<T>(reply: FastifyReply, data: T, statusCode = 200): FastifyReply {
  return reply.code(statusCode).send({
    ok: true,
    data,
  } satisfies SuccessResponse<T>);
}

/**
 * Send a success response with a message (no data payload).
 */
export function sendMessage(reply: FastifyReply, message: string, statusCode = 200): FastifyReply {
  return reply.code(statusCode).send({
    ok: true,
    data: { message },
  } satisfies SuccessResponse<{ message: string }>);
}

/**
 * Send a paginated list response.
 */
export function sendPaginated<T>(
  reply: FastifyReply,
  items: T[],
  pagination: { total: number; limit: number; offset: number },
  statusCode = 200,
): FastifyReply {
  return reply.code(statusCode).send({
    ok: true,
    data: items,
    pagination: {
      total: pagination.total,
      limit: pagination.limit,
      offset: pagination.offset,
      has_more: pagination.offset + items.length < pagination.total,
    },
  } satisfies SuccessResponse<T[]>);
}

/**
 * Send an error response.
 */
export function sendError(
  reply: FastifyReply,
  statusCode: number,
  errorCode: string,
  reason: string,
  details?: any,
): FastifyReply {
  return reply.code(statusCode).send({
    ok: false,
    error: errorCode,
    reason,
    ...(details !== undefined ? { details } : {}),
  } satisfies ErrorResponse);
}

/**
 * Send a 201 Created response with data.
 */
export function sendCreated<T>(reply: FastifyReply, data: T): FastifyReply {
  return sendOk(reply, data, 201);
}

/**
 * Send a 204 No Content response.
 */
export function sendNoContent(reply: FastifyReply): FastifyReply {
  return reply.code(204).send();
}

// ── Convenience Error Senders ───────────────────────────────────

export function sendNotFound(reply: FastifyReply, reason = 'Resource not found'): FastifyReply {
  return sendError(reply, 404, ERROR_CODES.NOT_FOUND, reason);
}

export function sendBadRequest(reply: FastifyReply, reason: string, details?: any): FastifyReply {
  return sendError(reply, 400, ERROR_CODES.INVALID_REQUEST, reason, details);
}

export function sendUnauthorized(reply: FastifyReply, reason = 'Authentication required'): FastifyReply {
  return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, reason);
}

export function sendForbidden(reply: FastifyReply, reason = 'Access denied'): FastifyReply {
  return sendError(reply, 403, ERROR_CODES.FORBIDDEN, reason);
}

export function sendConflict(reply: FastifyReply, reason: string): FastifyReply {
  return sendError(reply, 409, ERROR_CODES.CONFLICT, reason);
}

// ── Ajv Validation Normalization ─────────────────────────────────

/**
 * Ajv error item shape (supports both Ajv v6 dataPath and v8 instancePath).
 */
type AjvErrorItem = {
  instancePath?: string;
  schemaPath?: string;
  keyword?: string;
  params?: any;
  message?: string;
  dataPath?: string;
};

/** Resolve the base pointer from either Ajv v8 or v6 error shape. */
function buildPointer(instancePath?: string, dataPath?: string): string {
  if (instancePath && instancePath.length) return instancePath;
  if (dataPath && dataPath.length) return dataPath;
  return '/';
}

/** Join JSON Pointer segments, handling trailing/leading slashes cleanly. */
function joinPointer(base: string, prop: string): string {
  const b = (!base || base === '/') ? '' : base.replace(/\/+$/g, '');
  const p = String(prop).replace(/^\/+/g, '');
  return `/${[b.replace(/^\/+/g, ''), p].filter(Boolean).join('/')}`;
}

/** Expand Ajv instancePath for required / additionalProperties keywords. */
function normalizePathForAjv(e: AjvErrorItem): string {
  const base = buildPointer(e.instancePath, e.dataPath);

  if (e.keyword === 'required' && e.params && typeof e.params.missingProperty === 'string') {
    return joinPointer(base, e.params.missingProperty);
  }
  if (e.keyword === 'additionalProperties' && e.params && typeof e.params.additionalProperty === 'string') {
    return joinPointer(base, e.params.additionalProperty);
  }
  return base;
}

// ── Keyword Humanizer ───────────────────────────────────────────

/** Format an array of allowed values for display. */
function fmtAllowedValues(values: any[]): string {
  return values.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(', ');
}

/**
 * Convert an Ajv keyword + params into a UI-grade message fragment.
 * Returns a fragment WITHOUT field name prefix — caller composes "<Label> <fragment>".
 */
function humanizeAjvFragment(e: AjvErrorItem): string {
  const k = e.keyword ?? '';
  const p = e.params ?? {};

  switch (k) {
    case 'required':
      return 'is required.';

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

    case 'pattern':
      return 'has invalid format.';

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
    case 'anyOf':
      return 'must match one of the allowed schemas.';

    default:
      return e.message ? `${e.message}.` : 'is invalid.';
  }
}

// ── Validation Summary ──────────────────────────────────────────

/** Push value into map array only if not already present. */
function uniquePushMap(map: Record<string, string[]>, key: string, msg: string): void {
  if (!map[key]) map[key] = [];
  if (!map[key].includes(msg)) map[key].push(msg);
}

/**
 * Normalized Ajv error item with friendly + raw messages.
 */
export interface NormalizedValidationError {
  path: string;
  keyword: string | null;
  message: string;
  raw_message: string | null;
  params: any;
  schemaPath: string | null;
  label_key: string;
  label: string;
}

/**
 * Normalize Ajv validation errors into:
 *   - items: array of { path, keyword, message (friendly), raw_message, params, schemaPath, label_key, label }
 *   - field_errors: deduplicated map of path → [friendly messages]
 *   - field_labels: map of path → { label_key, label } (only for paths present in field_errors)
 *   - label_version: version identifier for server-supplied labels
 *   - summary: top-level human-readable sentence
 *
 * Each friendly message is label-prefixed via EFOS label registry:
 *   "Source profile must be one of: adobe1998rgb, srgb, prophoto."
 */
function summarizeValidation(errors: AjvErrorItem[]): {
  summary: string;
  items: NormalizedValidationError[];
  field_errors: Record<string, string[]>;
  field_labels: Record<string, LabelEntry>;
  label_version: string;
} {
  const items: NormalizedValidationError[] = (errors ?? []).map((e) => {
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

  return { summary, items, field_errors, field_labels, label_version: _labelVersion };
}

// ── Fastify Error Handler (optional registration) ───────────────

/**
 * Global error handler that converts HttpError and generic errors
 * into the standard envelope format.
 *
 * Register in server.ts:
 *   import { errorHandler } from './utils/response.js';
 *   app.setErrorHandler(errorHandler);
 */
export function errorHandler(error: any, request: any, reply: FastifyReply): FastifyReply {
  // ApiError — business / policy errors with dot-notation code
  if (error instanceof ApiError) {
    return sendError(reply, error.statusCode, error.code, error.message, error.details);
  }

  // HttpError — structured error thrown by route handlers
  if (error instanceof HttpError) {
    return sendError(reply, error.statusCode, error.errorCode, error.reason, error.details);
  }

  // Fastify validation errors (AJV schema validation)
  if (error.validation) {
    const { summary, items, field_errors, field_labels, label_version } = summarizeValidation(error.validation);
    return sendError(reply, 400, 'validation.schema_failed', summary, {
      label_version,
      errors: items,
      field_errors,
      field_labels,
    });
  }

  // Rate limit errors (from @fastify/rate-limit)
  if (error.statusCode === 429) {
    return sendError(reply, 429, ERROR_CODES.RATE_LIMIT_EXCEEDED, error.message || 'Too many requests');
  }

  // Generic errors — log and return safe message
  const statusCode = error.statusCode || 500;

  if (statusCode >= 500) {
    request.log.error({ err: error }, 'Unhandled server error');
  }

  return sendError(
    reply,
    statusCode,
    statusCode >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.INVALID_REQUEST,
    statusCode >= 500 ? 'An internal error occurred' : error.message || 'Bad request',
  );
}
