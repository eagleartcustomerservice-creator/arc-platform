import { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import { timingSafeEqual } from 'crypto';

interface Metrics {
  requests: {
    total: number;
    byMethod: Record<string, number>;
    byRoute: Record<string, number>;
    byStatusCode: Record<string, number>;
    byStatusClass: Record<string, number>;
    errors: number;
    clientErrors: number;
    serverErrors: number;
  };
  mutations: {
    total: number;
    byObjectType: Record<string, number>;
    byAction: Record<string, number>;
  };
  startTime: number;
}

const metrics: Metrics = {
  requests: {
    total: 0,
    byMethod: {},
    byRoute: {},
    byStatusCode: {},
    byStatusClass: {},
    errors: 0,
    clientErrors: 0,
    serverErrors: 0,
  },
  mutations: {
    total: 0,
    byObjectType: {},
    byAction: {},
  },
  startTime: Date.now(),
};

/**
 * Normalize a URL path for metrics labeling.
 * Replaces UUIDs, numeric IDs, and other high-cardinality path segments
 * with `:id` to prevent Prometheus cardinality explosion.
 *
 * Examples:
 *   /v1/users/550e8400-e29b-41d4-a716-446655440000 → /v1/users/:id
 *   /v1/orders/12345/items                          → /v1/orders/:id/items
 *   /v1/tokens/0x1234abcd.../transfer               → /v1/tokens/:id/transfer
 */
function normalizeRoute(route: string): string {
  return route
    // UUIDs (with or without dashes)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    // Hex strings (32+ chars, e.g. Ethereum addresses, hashes)
    .replace(/\b0x[0-9a-f]{40,}\b/gi, ':id')
    // Pure numeric path segments
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    // Remaining long hex-like segments (base64url tokens, etc.)
    .replace(/\/[0-9a-f]{24,}(?=\/|$)/gi, '/:id');
}

/**
 * Track a request
 */
export function trackRequest(method: string, route: string, isError: boolean = false, statusCode?: number) {
  const normalizedRoute = normalizeRoute(route);

  metrics.requests.total++;
  metrics.requests.byMethod[method] = (metrics.requests.byMethod[method] || 0) + 1;
  metrics.requests.byRoute[normalizedRoute] = (metrics.requests.byRoute[normalizedRoute] || 0) + 1;

  if (isError) {
    metrics.requests.errors++;
  }

  if (typeof statusCode === 'number') {
    const statusCodeLabel = String(statusCode);
    const statusClassLabel = `${Math.floor(statusCode / 100)}xx`;
    metrics.requests.byStatusCode[statusCodeLabel] = (metrics.requests.byStatusCode[statusCodeLabel] || 0) + 1;
    metrics.requests.byStatusClass[statusClassLabel] = (metrics.requests.byStatusClass[statusClassLabel] || 0) + 1;

    if (statusCode >= 500) {
      metrics.requests.serverErrors++;
    } else if (statusCode >= 400) {
      metrics.requests.clientErrors++;
    }
  }
}

/**
 * Track a mutation
 */
export function trackMutation(objectType: string, action: string) {
  metrics.mutations.total++;
  metrics.mutations.byObjectType[objectType] = (metrics.mutations.byObjectType[objectType] || 0) + 1;
  metrics.mutations.byAction[action] = (metrics.mutations.byAction[action] || 0) + 1;
}

/**
 * Get current metrics
 */
export function getMetrics(): Metrics & { uptime: number } {
  return {
    ...metrics,
    uptime: Date.now() - metrics.startTime,
  };
}

/**
 * Verify Prometheus scrape bearer token.
 * Returns true if auth is valid or if METRICS_SCRAPE_TOKEN is not configured.
 */
function verifyMetricsAuth(authHeader: string | undefined): boolean {
  const token = process.env.METRICS_SCRAPE_TOKEN;
  // If no token configured, allow unauthenticated access (dev/test)
  if (!token) return true;
  if (!authHeader) return false;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return false;
  // Constant-time comparison to prevent timing attacks
  const provided = Buffer.from(parts[1]);
  const expected = Buffer.from(token);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/**
 * Metrics route plugin
 */
const metricsRoutes: FastifyPluginAsync = async (fastify) => {
  // Install request tracking hook
  fastify.addHook('onResponse', (request, reply, done) => {
    const statusCode = reply.statusCode;
    const isError = statusCode >= 400;
    trackRequest(request.method, request.routeOptions.url || request.url, isError, statusCode);
    done();
  });

  // GET /metrics - Prometheus-style metrics endpoint
  // Auth handled by auth plugin (capability check or METRICS_SCRAPE_TOKEN)
  fastify.get('/metrics', async (request, reply) => {
    const currentMetrics = getMetrics();

    let output = '# HELP arc_requests_total Total number of HTTP requests\n';
    output += '# TYPE arc_requests_total counter\n';
    output += `arc_requests_total ${currentMetrics.requests.total}\n\n`;

    output += '# HELP arc_requests_errors_total Total number of HTTP errors\n';
    output += '# TYPE arc_requests_errors_total counter\n';
    output += `arc_requests_errors_total ${currentMetrics.requests.errors}\n\n`;

    output += '# HELP arc_requests_client_errors_total Total number of HTTP 4xx responses\n';
    output += '# TYPE arc_requests_client_errors_total counter\n';
    output += `arc_requests_client_errors_total ${currentMetrics.requests.clientErrors}\n\n`;

    output += '# HELP arc_requests_server_errors_total Total number of HTTP 5xx responses\n';
    output += '# TYPE arc_requests_server_errors_total counter\n';
    output += `arc_requests_server_errors_total ${currentMetrics.requests.serverErrors}\n\n`;

    output += '# HELP arc_mutations_total Total number of mutations\n';
    output += '# TYPE arc_mutations_total counter\n';
    output += `arc_mutations_total ${currentMetrics.mutations.total}\n\n`;

    output += '# HELP arc_uptime_seconds Server uptime in seconds\n';
    output += '# TYPE arc_uptime_seconds gauge\n';
    output += `arc_uptime_seconds ${Math.floor(currentMetrics.uptime / 1000)}\n\n`;

    // By method
    for (const [method, count] of Object.entries(currentMetrics.requests.byMethod)) {
      output += `arc_requests_by_method{method="${method}"} ${count}\n`;
    }
    output += '\n';

    // By status class (2xx, 4xx, 5xx)
    for (const [statusClass, count] of Object.entries(currentMetrics.requests.byStatusClass)) {
      output += `arc_requests_by_status_class{status_class="${statusClass}"} ${count}\n`;
    }
    output += '\n';

    // By status code (200, 401, 500, ...)
    for (const [statusCode, count] of Object.entries(currentMetrics.requests.byStatusCode)) {
      output += `arc_requests_by_status_code{status_code="${statusCode}"} ${count}\n`;
    }
    output += '\n';

    // By route (normalized — UUIDs/IDs replaced with :id)
    for (const [route, count] of Object.entries(currentMetrics.requests.byRoute)) {
      output += `arc_requests_by_route{route="${route}"} ${count}\n`;
    }
    output += '\n';

    // By object type
    for (const [type, count] of Object.entries(currentMetrics.mutations.byObjectType)) {
      output += `arc_mutations_by_type{object_type="${type}"} ${count}\n`;
    }

    // Include Data Lake metrics from Prometheus exporter
    try {
      const { getMetrics } = await import('./prometheusExporter.js');
      const dataLakeMetrics = await getMetrics();
      output += '\n';
      output += dataLakeMetrics;
    } catch (err) {
      // Prometheus exporter may not be initialized - continue without Data Lake metrics
      fastify.log.debug({ err }, 'Failed to include Data Lake metrics in /metrics endpoint');
    }

    return reply.header('Content-Type', 'text/plain; version=0.0.4').send(output);
  });

  // GET /metrics/json - JSON format for easier debugging
  // Auth handled by auth plugin (capability check or METRICS_SCRAPE_TOKEN)
  fastify.get('/metrics/json', async (request, reply) => {
    const currentMetrics = getMetrics();
    return reply.send({
      ok: true,
      metrics: currentMetrics,
    });
  });
};

export default fp(metricsRoutes, { name: 'metrics-plugin' });
