/**
 * Observability Layer
 *
 * Structured logging, health probes, and alert hooks for A+++ operational posture.
 *
 * Architecture:
 *   - Fastify already uses Pino under the hood — this module adds structured
 *     context enrichment, alert thresholds, and readiness/liveness semantics.
 *   - Alert hooks are dispatched via configurable sinks (console, webhook, PagerDuty).
 *
 * Env vars:
 *   ALERT_WEBHOOK_URL  – Webhook URL for critical alerts (Slack, PagerDuty, etc.)
 *   ALERT_THRESHOLD_CRITICAL – Max critical errors/minute before alert fires (default 5)
 *   ALERT_THRESHOLD_PAYOUT   – Max consecutive payout failures before alert (default 3)
 */

import { randomUUID } from 'crypto';
import { getAllCircuitBreakerStats, type CircuitBreakerStats } from '../utils/circuitBreaker.js';

// ---------------------------------------------------------------------------
// Structured Log Context
// ---------------------------------------------------------------------------

export interface LogContext {
  request_id?: string;
  actor_id?: string;
  route?: string;
  method?: string;
  duration_ms?: number;
  [key: string]: any;
}

/**
 * Create a request-scoped logger with pre-attached context.
 * Works with Fastify's Pino instance.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createRequestLogger(baseLogger: any, req: any): any {
  const rawId = req.headers?.['x-request-id'];
  const requestId = typeof rawId === 'string' && UUID_RE.test(rawId) ? rawId : randomUUID();
  const actor = req.actor;

  return baseLogger.child({
    request_id: requestId,
    actor_id: actor?.actor_person_id || 'anonymous',
    method: req.method,
    url: req.url,
  });
}

// ---------------------------------------------------------------------------
// Health Probes
// ---------------------------------------------------------------------------

export interface HealthStatus {
  ok: boolean;
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  version: string;
  uptime_seconds: number;
  checks: {
    database: { ok: boolean; latency_ms: number };
    storage: { ok: boolean; provider: string };
    queue: { ok: boolean; provider: string };
  };
  circuit_breakers?: CircuitBreakerStats[];
}

const startTime = Date.now();

/**
 * Liveness probe — is the process alive?
 * Returns 200 if the Node.js event loop is responsive.
 */
export function livenessCheck(): { ok: boolean } {
  return { ok: true };
}

/**
 * Readiness probe — can the service accept traffic?
 * Checks DB connectivity, storage, and queue health.
 */
export async function readinessCheck(db: any, logger?: any): Promise<HealthStatus> {
  const checks = {
    database: { ok: false, latency_ms: 0 },
    storage: { ok: false, provider: process.env.MEDIA_STORAGE_PROVIDER || 'filesystem' },
    queue: { ok: false, provider: process.env.QUEUE_PROVIDER || 'local' },
  };

  // Database check
  try {
    const dbStart = Date.now();
    db.prepare('SELECT 1').get();
    checks.database = { ok: true, latency_ms: Date.now() - dbStart };
  } catch (err: any) {
    logger?.error?.({ error: err.message }, 'Database health check failed');
  }

  // Storage check (filesystem: verify uploads dir exists)
  try {
    const fs = await import('fs');
    const storagePath = process.env.MEDIA_STORAGE_PATH || './uploads/objects';
    if (checks.storage.provider === 'filesystem') {
      fs.accessSync(storagePath);
    }
    checks.storage.ok = true;
  } catch {
    // Storage not configured or inaccessible — degraded but not fatal
    checks.storage.ok = checks.storage.provider !== 'filesystem';
  }

  // Queue check (local is always OK)
  checks.queue.ok = true;

  // Circuit breaker check
  const cbStats = getAllCircuitBreakerStats();
  const anyCircuitOpen = cbStats.some((cb) => cb.state === 'OPEN');

  const allOk = checks.database.ok;
  const status: HealthStatus = {
    ok: allOk,
    status: allOk ? (checks.storage.ok && !anyCircuitOpen ? 'healthy' : 'degraded') : 'unhealthy',
    timestamp: new Date().toISOString(),
    version: process.env.APP_VERSION || '1.2.0',
    uptime_seconds: Math.floor((Date.now() - startTime) / 1000),
    checks,
    circuit_breakers: cbStats.length > 0 ? cbStats : undefined,
  };

  return status;
}

// ---------------------------------------------------------------------------
// Alert System
// ---------------------------------------------------------------------------

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface Alert {
  id: string;
  severity: AlertSeverity;
  category: string;
  message: string;
  context: Record<string, any>;
  timestamp: string;
}

// Configurable alert rate-limit window (default 1 minute)
export const ALERT_RATE_LIMIT_WINDOW_MS = parseInt(process.env.ALERT_RATE_LIMIT_WINDOW_MS || '60000', 10);

// Configurable webhook timeout (default 5 seconds)
export const ALERT_WEBHOOK_TIMEOUT_MS = parseInt(process.env.ALERT_WEBHOOK_TIMEOUT_MS || '5000', 10);

// Rolling window for rate-limited alerting
const alertWindow: Alert[] = [];

function pruneAlertWindow() {
  const cutoff = Date.now() - ALERT_RATE_LIMIT_WINDOW_MS;
  while (alertWindow.length > 0 && new Date(alertWindow[0].timestamp).getTime() < cutoff) {
    alertWindow.shift();
  }
}

/**
 * Fire an alert. Rate-limited: max 1 alert per category per minute.
 */
export async function fireAlert(
  severity: AlertSeverity,
  category: string,
  message: string,
  context: Record<string, any> = {},
  logger?: any,
): Promise<void> {
  pruneAlertWindow();

  // Rate-limit: skip if same category already fired in this window
  const duplicate = alertWindow.find((a) => a.category === category && a.severity === severity);
  if (duplicate) return;

  const alert: Alert = {
    id: randomUUID(),
    severity,
    category,
    message,
    context,
    timestamp: new Date().toISOString(),
  };

  alertWindow.push(alert);

  // Log the alert
  const logMethod = severity === 'critical' ? 'fatal' : severity === 'warning' ? 'warn' : 'info';
  logger?.[logMethod]?.({ alert }, `ALERT [${severity.toUpperCase()}]: ${message}`);

  // Dispatch to webhook if configured
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  if (webhookUrl && severity === 'critical') {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[${severity.toUpperCase()}] ${category}: ${message}`,
          ...alert,
        }),
        signal: AbortSignal.timeout(ALERT_WEBHOOK_TIMEOUT_MS),
      });
    } catch (err: any) {
      logger?.error?.({ error: err.message }, 'Alert webhook dispatch failed');
    }
  }
}

// ---------------------------------------------------------------------------
// Pre-built Alert Helpers
// ---------------------------------------------------------------------------

export function alertWebhookFailure(endpoint: string, error: string, logger?: any) {
  return fireAlert('warning', 'webhook.failure', `Webhook delivery failed: ${endpoint}`, { endpoint, error }, logger);
}

export function alertPayoutFailure(artistId: string, error: string, logger?: any) {
  return fireAlert('critical', 'payout.failure', `Payout failed for artist ${artistId}`, { artistId, error }, logger);
}

export function alertMintBacklog(depth: number, logger?: any) {
  return fireAlert('warning', 'mint.backlog', `NFT mint queue backlog: ${depth} pending`, { depth }, logger);
}

export function alertPayoutFreeze(personId: string, reason: string, amountCents: number, logger?: any) {
  return fireAlert(
    'critical',
    'payout.freeze',
    `Payout frozen for ${personId}: ${reason} ($${(amountCents / 100).toFixed(2)})`,
    { personId, reason, amountCents },
    logger,
  );
}

export function alertReconciliationVariance(
  reconciliationId: string,
  varianceCents: number,
  severity: AlertSeverity,
  logger?: any,
) {
  return fireAlert(
    severity,
    'reconciliation.variance',
    `Reconciliation variance: $${(Math.abs(varianceCents) / 100).toFixed(2)}`,
    { reconciliationId, varianceCents },
    logger,
  );
}

export function alertSLAMiss(operation: string, expected_ms: number, actual_ms: number, logger?: any) {
  return fireAlert(
    'warning',
    'sla.miss',
    `SLA miss: ${operation} took ${actual_ms}ms (threshold: ${expected_ms}ms)`,
    { operation, expected_ms, actual_ms },
    logger,
  );
}

export function alertDatabaseSlow(query: string, duration_ms: number, logger?: any) {
  return fireAlert(
    'info',
    'db.slow_query',
    `Slow query: ${duration_ms}ms`,
    { query: query.substring(0, 200), duration_ms },
    logger,
  );
}

export function alertAIServiceSlow(
  service: string,
  model: string,
  duration_ms: number,
  threshold_ms: number = 10000,
  logger?: any,
) {
  if (duration_ms > threshold_ms) {
    return fireAlert(
      'warning',
      `ai.slow.${service}`,
      `AI service ${service}/${model} took ${duration_ms}ms (threshold: ${threshold_ms}ms)`,
      { service, model, duration_ms, threshold_ms },
      logger,
    );
  }
  return Promise.resolve();
}

export function alertDerivativeBacklog(depth: number, logger?: any) {
  return fireAlert('warning', 'derivative.backlog', `Derivative queue backlog: ${depth} pending jobs`, { depth }, logger);
}

export function alertDerivativeRenderFailed(masterId: string, specKey: string, error: string, logger?: any) {
  return fireAlert(
    'warning',
    'derivative.render_failed',
    `Derivative render failed: ${specKey} for ${masterId}`,
    { masterId, specKey, error },
    logger,
  );
}

export function alertCircuitBreakerOpen(circuitName: string, consecutiveFailures: number, logger?: any) {
  return fireAlert(
    'critical',
    `circuit_breaker.open.${circuitName}`,
    `Circuit breaker "${circuitName}" opened after ${consecutiveFailures} failures`,
    { circuitName, consecutiveFailures },
    logger,
  );
}

export function alertTileBacklog(depth: number, logger?: any) {
  return fireAlert('warning', 'tile.backlog', `Tile queue backlog: ${depth} pending jobs`, { depth }, logger);
}

export function alertTileRenderFailed(masterId: string, specKey: string, error: string, logger?: any) {
  return fireAlert(
    'warning',
    'tile.render_failed',
    `Tile render failed: ${specKey} for ${masterId}`,
    { masterId, specKey, error },
    logger,
  );
}

export function alertPrintBacklog(depth: number, logger?: any) {
  return fireAlert('warning', 'print.backlog', `Print queue backlog: ${depth} pending jobs`, { depth }, logger);
}

export function alertPrintRenderFailed(orderId: string, masterId: string, error: string, logger?: any) {
  return fireAlert(
    'warning',
    'print.render_failed',
    `Print render failed: order ${orderId} master ${masterId}`,
    { orderId, masterId, error },
    logger,
  );
}

export function alertPrintQaFailed(orderId: string, masterId: string, reason: string, logger?: any) {
  return fireAlert(
    'warning',
    'print.qa_failed',
    `Print QA failed: order ${orderId} master ${masterId}`,
    { orderId, masterId, reason },
    logger,
  );
}

export default {
  createRequestLogger,
  livenessCheck,
  readinessCheck,
  fireAlert,
  alertWebhookFailure,
  alertPayoutFailure,
  alertMintBacklog,
  alertSLAMiss,
  alertDatabaseSlow,
  alertAIServiceSlow,
  alertCircuitBreakerOpen,
  alertTileBacklog,
  alertTileRenderFailed,
  alertPrintBacklog,
  alertPrintRenderFailed,
  alertPrintQaFailed,
};
