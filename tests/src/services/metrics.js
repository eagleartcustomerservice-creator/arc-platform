const metrics = {
    requests: {
        total: 0,
        byMethod: {},
        byRoute: {},
        byStatusCode: {},
        byStatusClass: {},
        errors: 0,
        clientErrors: 0,
        serverErrors: 0
    },
    mutations: {
        total: 0,
        byObjectType: {},
        byAction: {}
    },
    startTime: Date.now()
};
/**
 * Track a request
 */
export function trackRequest(method, route, isError = false, statusCode) {
    metrics.requests.total++;
    metrics.requests.byMethod[method] = (metrics.requests.byMethod[method] || 0) + 1;
    metrics.requests.byRoute[route] = (metrics.requests.byRoute[route] || 0) + 1;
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
        }
        else if (statusCode >= 400) {
            metrics.requests.clientErrors++;
        }
    }
}
/**
 * Track a mutation
 */
export function trackMutation(objectType, action) {
    metrics.mutations.total++;
    metrics.mutations.byObjectType[objectType] = (metrics.mutations.byObjectType[objectType] || 0) + 1;
    metrics.mutations.byAction[action] = (metrics.mutations.byAction[action] || 0) + 1;
}
/**
 * Get current metrics
 */
export function getMetrics() {
    return {
        ...metrics,
        uptime: Date.now() - metrics.startTime
    };
}
/**
 * Metrics route plugin
 */
const metricsRoutes = async (fastify) => {
    // Install request tracking hook
    fastify.addHook('onResponse', (request, reply, done) => {
        const statusCode = reply.statusCode;
        const isError = statusCode >= 400;
        trackRequest(request.method, request.routeOptions.url || request.url, isError, statusCode);
        done();
    });
    // GET /metrics - Prometheus-style metrics endpoint
    fastify.get('/metrics', async (request, reply) => {
        const currentMetrics = getMetrics();
        // Simple text format for now (can be extended to Prometheus format)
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
        for (const [statusClass, count] of Object.entries(currentMetrics.requests.byStatusClass)) {
            output += `arc_requests_by_status_class{status_class="${statusClass}"} ${count}\n`;
        }
        output += '\n';
        for (const [statusCodeValue, count] of Object.entries(currentMetrics.requests.byStatusCode)) {
            output += `arc_requests_by_status_code{status_code="${statusCodeValue}"} ${count}\n`;
        }
        output += '\n';
        // By object type
        for (const [type, count] of Object.entries(currentMetrics.mutations.byObjectType)) {
            output += `arc_mutations_by_type{object_type="${type}"} ${count}\n`;
        }
        return reply
            .header('Content-Type', 'text/plain; version=0.0.4')
            .send(output);
    });
    // GET /metrics/json - JSON format for easier debugging
    fastify.get('/metrics/json', async (request, reply) => {
        const currentMetrics = getMetrics();
        return reply.send({
            ok: true,
            metrics: currentMetrics
        });
    });
};
export default metricsRoutes;
