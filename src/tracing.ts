/**
 * OpenTelemetry Tracing Initialization
 *
 * MUST be imported BEFORE any other application code to enable
 * automatic instrumentation of HTTP, Fastify, and DNS.
 *
 * Architecture:
 *   - Uses @opentelemetry/sdk-node for auto-instrumentation
 *   - Exports traces via OTLP/HTTP to Tempo, Jaeger, or any OTLP collector
 *   - Propagates W3C Trace Context (traceparent) across services
 *   - Enriches spans with service.name, service.version, deployment.environment
 *
 * Env vars:
 *   OTEL_ENABLED          — "true" to activate tracing (default: "false")
 *   OTEL_EXPORTER_OTLP_ENDPOINT — OTLP collector URL (default: http://localhost:4318)
 *   OTEL_SERVICE_NAME      — Service name (default: arc-api)
 *   OTEL_SERVICE_VERSION   — Service version (default: from APP_VERSION)
 *   OTEL_TRACES_SAMPLER    — Sampler type: "always_on", "parentbased_traceidratio" (default)
 *   OTEL_TRACES_SAMPLER_ARG — Sample rate 0.0-1.0 (default: 0.1 = 10% in prod)
 *   NODE_ENV               — Used to set deployment.environment resource attribute
 *
 * SOC2 Evidence:
 *   CC7.1 — System operations: distributed trace correlation across requests
 *   CC7.2 — Incident response: end-to-end latency visibility for root cause analysis
 */

const OTEL_ENABLED = process.env.OTEL_ENABLED === 'true';

let sdk: { shutdown: () => Promise<void> } | null = null;

if (OTEL_ENABLED) {
  // Lazy-load OTel modules only when enabled so normal dev/test startup
  // is not blocked by heavyweight instrumentation imports.
  void (async () => {
    try {
      const [
        apiMod,
        sdkNodeMod,
        exporterMod,
        resourcesMod,
        semConvMod,
        httpInstrMod,
        fastifyInstrMod,
        dnsInstrMod,
        sdkTraceMod,
        coreMod,
      ] = await Promise.all([
        import('@opentelemetry/api'),
        import('@opentelemetry/sdk-node'),
        import('@opentelemetry/exporter-trace-otlp-http'),
        import('@opentelemetry/resources'),
        import('@opentelemetry/semantic-conventions'),
        import('@opentelemetry/instrumentation-http'),
        import('@opentelemetry/instrumentation-fastify'),
        import('@opentelemetry/instrumentation-dns'),
        import('@opentelemetry/sdk-trace-node'),
        import('@opentelemetry/core'),
      ]);

      const { DiagConsoleLogger, DiagLogLevel, diag } = apiMod;
      const { NodeSDK } = sdkNodeMod;
      const { OTLPTraceExporter } = exporterMod;
      const { resourceFromAttributes } = resourcesMod;
      const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION, SEMRESATTRS_DEPLOYMENT_ENVIRONMENT } = semConvMod;
      const { HttpInstrumentation } = httpInstrMod;
      const { FastifyInstrumentation } = fastifyInstrMod;
      const { DnsInstrumentation } = dnsInstrMod;
      const { ParentBasedSampler, TraceIdRatioBasedSampler, AlwaysOnSampler, BatchSpanProcessor } = sdkTraceMod;
      const { W3CTraceContextPropagator } = coreMod;

      // Enable diagnostic logging at WARN level for OTel internals
      diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

      const serviceName = process.env.OTEL_SERVICE_NAME || 'arc-api';
      const serviceVersion = process.env.OTEL_SERVICE_VERSION || process.env.APP_VERSION || '1.2.0';
      const environment = process.env.NODE_ENV || 'development';
      const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318';

      // Configure sampler
      const samplerType = process.env.OTEL_TRACES_SAMPLER || 'parentbased_traceidratio';
      const samplerArg = parseFloat(process.env.OTEL_TRACES_SAMPLER_ARG || '0.1');

      let sampler;
      if (samplerType === 'always_on') {
        sampler = new AlwaysOnSampler();
      } else {
        // parentbased_traceidratio: respect parent span decision, sample new traces at configured rate
        sampler = new ParentBasedSampler({
          root: new TraceIdRatioBasedSampler(samplerArg),
        });
      }

      // Build resource attributes
      const resource = resourceFromAttributes({
        [ATTR_SERVICE_NAME]: serviceName,
        [ATTR_SERVICE_VERSION]: serviceVersion,
        [SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]: environment,
      });

      // OTLP exporter (HTTP/protobuf to /v1/traces)
      const traceExporter = new OTLPTraceExporter({
        url: `${endpoint}/v1/traces`,
        headers: process.env.OTEL_EXPORTER_OTLP_HEADERS
          ? Object.fromEntries(
              process.env.OTEL_EXPORTER_OTLP_HEADERS.split(',').map((h: string) => {
                const [k, ...v] = h.split('=');
                return [k.trim(), v.join('=').trim()];
              }),
            )
          : {},
      });

      const nodeSdk = new NodeSDK({
        resource,
        sampler,
        spanProcessors: [
          new BatchSpanProcessor(traceExporter, {
            maxQueueSize: 2048,
            maxExportBatchSize: 512,
            scheduledDelayMillis: 5000,
            exportTimeoutMillis: 30000,
          }),
        ],
        textMapPropagator: new W3CTraceContextPropagator(),
        instrumentations: [
          new HttpInstrumentation({
            // Ignore health probes and metrics scrapes to reduce noise
            ignoreIncomingRequestHook: (request) => {
              const url = request.url || '';
              return url.startsWith('/health') || url === '/metrics' || url === '/metrics/json';
            },
          }),
          new FastifyInstrumentation(),
          new DnsInstrumentation(),
        ],
      });

      sdk = nodeSdk;
      nodeSdk.start();

      // Graceful shutdown — flush pending spans
      const shutdown = async () => {
        try {
          await nodeSdk.shutdown();
        } catch (err) {
          console.error('[tracing] Error shutting down OTel SDK:', err);
        }
      };

      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);

      console.log(
        `[tracing] OpenTelemetry initialized: service=${serviceName} env=${environment} ` +
          `sampler=${samplerType}(${samplerArg}) endpoint=${endpoint}`,
      );
    } catch (err) {
      console.error('[tracing] Failed to initialize OpenTelemetry:', err);
    }
  })();
} else {
  console.log('[tracing] OpenTelemetry disabled (OTEL_ENABLED != true)');
}

export { sdk };
