// Load .env before anything else so all modules see environment variables.
import 'dotenv/config';

// OpenTelemetry MUST be imported before any other modules to enable
// automatic instrumentation of HTTP, Fastify, and DNS.
import './tracing.js';

import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCompress from '@fastify/compress';
import fastifyCookie from '@fastify/cookie';
import { migrate } from './db/migrate.js';
import { startHolderRewardCron } from './jobs/holderRewardUnlock.js';
import authPlugin from './auth/plugin.js';
import securityPlugin from './middleware/security.js';
import { ensureValidEnvironment } from './config/validate.js';
import { errorHandler, setLabelResolver } from './utils/response.js';
import { labelEntryForPath, EFOS_LABEL_VERSION } from '../packages/efos/src/lib/fieldLabels.js';

// Wire EFOS field-label resolver into the shared response envelope
setLabelResolver(labelEntryForPath, EFOS_LABEL_VERSION);
import ObjectStorageService from './services/objectStorage.js';

// Import new ARC domain routes
import masterAssetsRoutes from './routes/masterAssets.js';
import tokensRoutes from './routes/tokens.js';
import printOrdersRoutes from './routes/printOrders.js';
import printPartnersRoutes from './routes/printPartners.js';
import labRoutes from './routes/lab.js';
import captureRoutes from './routes/capture.js';
import metadataRoutes from './routes/metadata.js';
import certificationRoutes from './routes/certification.js';
import collectorDashboardRoutes from './routes/collectorDashboard.js';
import blockchainRoutes from './routes/blockchain.js';
import metricsRoutes from './services/metrics.js';
import authRoutes from './routes/auth.js';
import controlTowerRoutes from './routes/controlTower.js';
import opsDiagnosticsRoutes from './routes/opsDiagnostics.js';
import mediaRoutes from './routes/media.js';
import archiveRoutes from './routes/archive.js';

// Import Sprint 7 monitoring routes
import businessMetricsRoutes from './routes/businessMetrics.js';
import errorTrackingRoutes from './routes/errorTracking.js';
import dashboardRoutes from './routes/dashboards.js';
import timeBasedUtilityRoutes from './routes/timeBasedUtility.js';
import enterpriseLicensingRoutes from './routes/enterpriseLicensing.js';
import developerPortalRoutes from './routes/developerPortal.js';

// Import Provider API routes
import providerWebhookRoutes from './routes/providerWebhooks.js';
import providerApiRoutes from './routes/providerApi.js';

// Import additional route files
import adminRoutes from './routes/admin.js';
import adminApiRoutes from './routes/adminApi.js';
import adminProfilesRoutes from './routes/adminProfiles.js';
import adminCpcRoutes from './routes/adminCpc.js';
import adminScopeActionsRoutes from './routes/adminScopeActions.js';
import analyticsRoutes from './routes/analytics.js';
import dataLakeAnalyticsRoutes from './routes/dataLakeAnalytics.js';
import performanceRoutes from './routes/performance.js';
import aiMetadataRoutes from './routes/ai-metadata.js';
import mlModulesRoutes from './routes/mlModules.js';
import fraudDetectionRoutes from './routes/fraudDetection.js';
import exhibitionLoansRoutes from './routes/exhibitionLoans.js';
import fraudDetectionStatsRoutes from './routes/fraudDetectionStats.js';
import exhibitionLoanStatsRoutes from './routes/exhibitionLoanStats.js';
import kycVerificationRoutes from './routes/kycVerification.js';
import qualityScoringRoutes from './routes/qualityScoring.js';
import chromaIntakeRoutes from './routes/chromaIntake.js';
import chromaMasterStudioRoutes from './routes/chromaMasterStudio.js';
import chromaMasterArtistRoutes from './routes/chromaMasterArtist.js';
import chromaMasterArtistLayerRoutes from './routes/chromaMasterArtistLayers.js';
import { chromaMasterArtistAssetsRoutes } from './routes/chromaMasterArtistAssets.js';
import { chromaMasterArtistBrushPresetRoutes } from './routes/chromaMasterArtistBrushPresets.js';
import { chromaMasterArtistPaletteRoutes } from './routes/chromaMasterArtistPalettes.js';
import { CmaAssetService } from './services/cmaAssetService.js';
import { CmaBrushPresetService } from './services/cmaBrushPresetService.js';
import { CmaPaletteService } from './services/cmaPaletteService.js';
import { CmaDocumentService } from './services/cmaDocumentService.js';
import segmentationRoutes from './routes/segmentation.js';
import chromaDevelopRoutes from './routes/chromaDevelop.js';
import chromaBookingRoutes from './routes/chromaBooking.js';
import chromaMasterUploadRoutes from './routes/chromaMasterUpload.js';
import { ChromaRenderWorker } from './chroma/workers/renderWorker.js';
import aiChatRoutes from './routes/aiChat.js';
import cortexRoutes from './routes/cortex.js';
import musicControlRoutes from './routes/musicControl.js';
import cortexPlugin from './cortex/index.js';
import hubCommunityRoutes from './routes/hubCommunity.js';
import hubRoutes from './routes/hub.js';

// Compliance export routes
import complianceRoutes from './routes/compliance.js';

// Creator auth routes (cookie-based session auth for artist portal)
import creatorAuthRoutes from './routes/creatorAuth.js';

// Security admin routes (IP blocklist, abuse events)
import securityAdminRoutes from './routes/security.js';

// Observability routes (request logging, performance metrics)
import observabilityRoutes from './routes/observability.js';

// Internal provenance route (authorship verification)
import provenanceInternalRoutes from './routes/internal/provenance.js';

// Internal CMS routes (ICC LUT generation + calibration solver)
import iccLutRoutes from './routes/internal/iccLut.js';
import calibrationRoutes from './routes/internal/calibration.js';

// Verification Network routes (public truth oracle + admin passport ops)
import verificationRoutes from './routes/verification.js';
import adminPassportsRoutes from './routes/adminPassports.js';
import adminEvidenceRoutes from './routes/adminEvidence.js';
import adminPartnerKeysRoutes from './routes/adminPartnerKeys.js';

// ETL Control Plane admin routes (Sprint 7)
import adminEtlRoutes from './routes/adminEtl.js';

// EFOS + Eagle Plugin (consolidated from packages/efos/)
import efosRoutesPlugin, { eagleRoutesPlugin, startEfosWorkers } from '../packages/efos/src/plugin.js';

// ARC Trust Gate + Derivative Factory + Rights Ledger
import arcTrustGateRoutes from './routes/arcTrustGate.js';
import arcDerivativeFactoryRoutes from './routes/arcDerivativeFactory.js';
import arcRightsLedgerRoutes from './routes/arcRightsLedger.js';

// ARC Asset Passport + Utility Schedule
import arcAssetPassportRoutes from './routes/arcAssetPassport.js';

// ARC Licensing Deal Room
import arcLicensingDealsRoutes from './routes/arcLicensingDeals.js';

// ARC Contract Management
import arcContractsRoutes from './routes/arcContracts.js';

// ARC E-Sign + Contract→Rights Reducer
import arcSignaturesRoutes from './routes/arcSignatures.js';

import assetDerivativesRoutes from './routes/assetDerivatives.js';
import backfillRoutes from './routes/backfill.js';
import adminDerivativeGovernanceRoutes from './routes/adminDerivativeGovernance.js';

// Public Portal routes (unauthenticated + authenticated licensing hub)
import portalPublicRoutes from './routes/portalPublic.js';
import portalLicensingRoutes from './routes/portalLicensing.js';

// Marketplace community overview (lightweight, no commerce dependency)
import marketplaceCommunityRoutes from './routes/marketplaceCommunity.js';

// ARC Trust Protocol (ATP) — external verification API + admin
import atpRoutes, { atpAdminRoutes } from './routes/atp.js';

// Phase 6 — Fingerprint Stack, Artist Identity, Ownership Wallet
import fingerprintStackRoutes from './routes/fingerprintStack.js';
import artistIdentityRoutes from './routes/artistIdentity.js';
import ownershipWalletRoutes from './routes/ownershipWallet.js';

// OpenAPI / Swagger docs
import swaggerRoute from './openapi/swaggerRoute.js';

export async function buildServer() {
  // 0) Validate environment configuration
  ensureValidEnvironment();

  // 1) DB migrations - returns database instance
  const db = migrate();

  // 2) Server
  const app = Fastify({
    logger: true,
    bodyLimit: 1_048_576, // 1MB — explicit for security audit (multipart routes override per-route)
    http: { maxHeaderSize: 32_768 }, // Admin JWT is ~17KB (168+ capabilities)
    // Accept client-provided correlation ID or generate a new UUID
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  // ── CORS: handle preflight + set headers on all responses ────────────────
  // Registered as the very first hook so OPTIONS preflights are answered
  // before auth, rate-limiting, or any other middleware can reject them.
  {
    const rawOrigins = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
    const allowAll = rawOrigins.includes('*');
    const allowList = rawOrigins.filter(o => o !== '*');

    function isOriginAllowed(origin: string | undefined): string | false {
      if (!origin) return false;
      if (allowAll) return origin;
      if (allowList.length === 0) {
        // No explicit list: allow all in dev, deny in production
        return process.env.NODE_ENV === 'production' ? false : origin;
      }
      return allowList.includes(origin) ? origin : false;
    }

    const CORS_METHODS = 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS';
    const CORS_HEADERS = 'Content-Type,Authorization,X-Request-Id,X-CSRF-Token';
    const CORS_MAX_AGE = '86400';

    app.addHook('onRequest', async (request, reply) => {
      const origin = request.headers.origin;
      const allowed = isOriginAllowed(origin);
      if (request.method === 'OPTIONS') {
        // Preflight: hijack the raw response to bypass Fastify lifecycle
        reply.hijack();
        const res = reply.raw;
        if (allowed) {
          res.setHeader('Access-Control-Allow-Origin', allowed);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Methods', CORS_METHODS);
          res.setHeader('Access-Control-Allow-Headers', CORS_HEADERS);
          res.setHeader('Access-Control-Max-Age', CORS_MAX_AGE);
          res.setHeader('Vary', 'Origin');
        }
        res.writeHead(204);
        res.end();
        return;
      }
      // Non-OPTIONS: set CORS headers for the onSend hook to preserve
      if (allowed) {
        reply.header('Access-Control-Allow-Origin', allowed);
        reply.header('Access-Control-Allow-Credentials', 'true');
        reply.header('Vary', 'Origin');
      }
    });
  }

  // Global error envelope policy (ok:false + error + reason).
  app.setErrorHandler(errorHandler);

  // Decorate with database instance for routes to access
  app.decorate('db', db);

  // Decorate with IP Blocklist service at root scope (used by security middleware + admin routes)
  const { IpBlocklistService } = await import('./services/ipBlocklist.js');
  const ipBlocklist = new IpBlocklistService(db);
  app.decorate('ipBlocklist', ipBlocklist);

  // Decorate with Token Blacklist service at root scope (used by auth plugin for revocation)
  const { TokenBlacklistService } = await import('./services/tokenBlacklist.js');
  const tokenBlacklist = new TokenBlacklistService(db);
  app.decorate('tokenBlacklist', tokenBlacklist);

  // Decorate with Request Logger service at root scope (used by onResponse hook + observability routes)
  const { RequestLoggerService } = await import('./services/requestLogger.js');
  const requestLogger = new RequestLoggerService(db);
  requestLogger.start();
  app.decorate('requestLogger', requestLogger);

  // Decorate with Admin Audit Log service at root scope (used by admin API routes + audit plugin)
  const { createAdminAuditLogService } = await import('./services/adminAuditLog.js');
  const adminAuditLog = createAdminAuditLogService(db);
  app.decorate('adminAuditLog', adminAuditLog);

  // Audit log S3 exporter (SOC2 CC6.1/CC7.1/PI1.3 — tamper-evident external archive)
  // Ships audit entries to append-only S3 (WORM) for immutable compliance trail
  let auditLogExporter: { stop: () => Promise<void> } | null = null;
  if (process.env.AUDIT_LOG_S3_ENABLED === 'true') {
    const { createAuditLogExporter } = await import('./services/auditLogExporter.js');
    const exporter = createAuditLogExporter(db, app.log);
    exporter.start();
    auditLogExporter = exporter;
    app.decorate('auditLogExporter', exporter);
  }

  // Decorate with Admin IP Whitelist service at root scope (used by IP whitelist plugin)
  const { createAdminIpWhitelistService } = await import('./services/adminIpWhitelist.js');
  const adminIpWhitelist = createAdminIpWhitelistService(db);
  app.decorate('adminIpWhitelist', adminIpWhitelist);

  // Decorate with Admin Session Manager service at root scope (used by session plugin)
  const { createAdminSessionManager } = await import('./services/adminSessionManager.js');
  const adminSessionManager = createAdminSessionManager(db);
  app.decorate('adminSessionManager', adminSessionManager);

  // Decorate with Creator Session Manager service at root scope (used by creator auth + session plugin)
  const { createCreatorSessionManager } = await import('./services/creatorSessionManager.js');
  const creatorSessionManager = createCreatorSessionManager(db);
  app.decorate('creatorSessionManager', creatorSessionManager);

  // Decorate with Data Lake Writer service at root scope (used by event emitters across all services)
  const { createDataLakeWriter } = await import('./services/dataLakeWriter.js');
  const dataLakeWriter = createDataLakeWriter();
  app.decorate('dataLakeWriter', dataLakeWriter);

  // Decorate with Data Lake Query service at root scope (used by analytics routes)
  const { createDataLakeQuery } = await import('./services/dataLakeQuery.js');
  const dataLakeQuery = await createDataLakeQuery();
  app.decorate('dataLakeQuery', dataLakeQuery);

  // Setup Prometheus metrics exporter (reads from Data Lake periodically)
  const { setupPrometheusMetrics } = await import('./services/prometheusExporter.js');
  setupPrometheusMetrics(app.log);

  // Decorate with Email service (real or stub depending on config).
  const { EmailService: EmailServiceClass } = await import('./services/emailService.js');
  const emailService = new EmailServiceClass(db, app.log);
  app.decorate('email', emailService);

  // Decorate with AI Metadata services (vision, quality, metadata extraction)
  const { VisionAnalysisService } = await import('./services/visionAnalysis.js');
  const { QualityScoringService } = await import('./services/qualityScoring.js');
  const { MetadataExtractorService } = await import('./services/metadataExtractor.js');
  const { MetadataRevisionService } = await import('./services/metadataRevision.js');
  const { AIMetadataService } = await import('./services/aiMetadataService.js');

  const openaiApiKey = process.env.OPENAI_API_KEY || '';
  const visionService = new VisionAnalysisService(db, openaiApiKey, app.log);
  const qualityScoring = new QualityScoringService(db, app.log);
  const revisionService = new MetadataRevisionService(db, app.log);
  const metadataExtractor = new MetadataExtractorService(db, visionService, revisionService, app.log);
  const aiMetadataService = new AIMetadataService(
    db,
    visionService,
    qualityScoring,
    metadataExtractor,
    app.log,
  );

  app.decorate('visionService', visionService);
  app.decorate('qualityScoring', qualityScoring);
  app.decorate('metadataExtractor', metadataExtractor);
  app.decorate('aiMetadataService', aiMetadataService);

  // AI Chat service (LLM-backed assistant with tool calling)
  const { AIChatService } = await import('./services/aiChat.js');
  const aiChatService = new AIChatService(db, openaiApiKey, app.log);
  app.decorate('aiChatService', aiChatService);

  // Cortex runtime service (command catalog + policy gates + receipts)
  const { CortexRuntimeService } = await import('./services/cortexRuntime.js');
  const cortexService = new CortexRuntimeService(db, app.log);
  app.decorate('cortexService', cortexService);

  // Eagle Print Orchestrator service (root-scoped for cross-plugin visibility)
  const { EaglePrintJobService } = await import('../packages/efos/src/services/eaglePrintJob.js');
  app.decorate('eaglePrintJobService', new EaglePrintJobService(db, app.log));

  // Eagle EFOS config + package determinism service
  const { EagleEfosService } = await import('../packages/efos/src/services/eagleEfos.js');
  app.decorate('eagleEfosService', new EagleEfosService(db, app.log));

  // Eagle Customer Portal service (self-serve + commercial lanes)
  const { EagleCustomerPortalService } = await import('../packages/efos/src/services/eagleCustomerPortal.js');
  app.decorate('eagleCustomerPortalService', new EagleCustomerPortalService(db, app.log));

  // ARC Trust Gate service (root-scoped for cross-plugin visibility)
  const { TrustGateService } = await import('./services/trustGate.js');
  app.decorate('trustGateService', new TrustGateService(db, app.log));

  // Derivative Rendering Engine (root-scoped for cross-plugin visibility)
  const { DerivativeRenderingEngine } = await import('./services/derivativeRenderingEngine.js');
  const derivativeStorage = ObjectStorageService.fromEnv();
  app.decorate('derivativeEngine', new DerivativeRenderingEngine(db, derivativeStorage, app.log));

  // ARC Derivative Factory service (root-scoped for cross-plugin visibility)
  const { ArcDerivativeFactoryService } = await import('./services/arcDerivativeFactory.js');
  app.decorate('arcDerivativeFactory', new ArcDerivativeFactoryService(db, app.log));

  // ARC Rights Ledger service (root-scoped for cross-plugin visibility)
  const { RightsLedgerService } = await import('./services/rightsLedger.js');
  app.decorate('rightsLedger', new RightsLedgerService(db, app.log));

  // ARC Utility Schedule + Asset Passport services (root-scoped for cross-plugin visibility)
  const { UtilityScheduleService } = await import('./services/utilitySchedule.js');
  app.decorate('utilityScheduleService', new UtilityScheduleService(db, app.log));

  const { AssetPassportService } = await import('./services/assetPassport.js');
  app.decorate('assetPassportService', new AssetPassportService(db, app.log));

  // ARC Licensing Deal Room service (root-scoped for cross-plugin visibility)
  const { LicensingDealRoomService } = await import('./services/licensingDealRoom.js');
  app.decorate('licensingDealRoomService', new LicensingDealRoomService(db, app.log));

  // ARC Contract Management service (root-scoped)
  const { ContractManagementService } = await import('./services/contractManagement.js');
  app.decorate('contractManagementService', new ContractManagementService(db, app.log));

  // ARC Contract Signatures + Rights Reducer (root-scoped)
  const { ContractSignaturesService } = await import('./services/contractSignatures.js');
  app.decorate('contractSignaturesService', new ContractSignaturesService(db, app.log));

  const { ContractToRightsReducer } = await import('./services/contractToRightsReducer.js');
  app.decorate('contractToRightsReducer', new ContractToRightsReducer(db, app.log));

  // CMA Asset + Document services (textures, ICC profiles, color profile patch)
  app.decorate('cmaAssetService', new CmaAssetService(db));
  app.decorate('cmaBrushPresetService', new CmaBrushPresetService(db));
  app.decorate('cmaPaletteService', new CmaPaletteService(db));
  app.decorate('cmaDocumentService', new CmaDocumentService(db, app.log));

  // Chroma Booking services (root-scoped for cross-plugin visibility)
  const { ChromaAvailabilityService } = await import('./services/chromaAvailability.js');
  app.decorate('chromaAvailabilityService', new ChromaAvailabilityService(db, app.log));

  const { ChromaHoldService } = await import('./services/chromaHold.js');
  const chromaHoldService = new ChromaHoldService(db, app.log);
  app.decorate('chromaHoldService', chromaHoldService);

  // ── Service Registry ────────────────────────────────────────────────────
  // Central typed registry of all ARC services — provides discovery,
  // domain-based lookup, and capability metadata for Cortex tool routing.
  const { ServiceRegistry } = await import('./core/services/serviceRegistry.js');
  const { registerCoreServices } = await import('./core/services/registerServices.js');
  const serviceRegistry = new ServiceRegistry();
  registerCoreServices(serviceRegistry, {
    aiMetadataService,
    metadataExtractor,
    assetPassportService: (app as any).assetPassportService,
    arcDerivativeFactory: (app as any).arcDerivativeFactory,
    derivativeEngine: (app as any).derivativeEngine,
    rightsLedger: (app as any).rightsLedger,
    contractManagementService: (app as any).contractManagementService,
    licensingDealRoomService: (app as any).licensingDealRoomService,
    eaglePrintJobService: (app as any).eaglePrintJobService,
    visionService,
    qualityScoring,
    aiChatService,
    requestLogger,
  });
  app.decorate('serviceRegistry', serviceRegistry);

  // ── Event Bus ───────────────────────────────────────────────────────────
  // Central pub/sub for system-wide events — enables Cortex real-time
  // observation and autonomous workflow triggering.
  const { EventBus } = await import('./core/events/eventBus.js');
  const eventBus = new EventBus(app.log);
  app.decorate('eventBus', eventBus);

  // ── Tool Registry ──────────────────────────────────────────────────────
  // AI-operable tool layer — Cortex executes tools (never raw services).
  // Tools enforce capabilities, log execution, and emit audit events.
  const { ToolRegistry } = await import('./core/tools/toolRegistry.js');
  const { registerCoreTools } = await import('./core/tools/registerTools.js');
  const toolRegistry = new ToolRegistry({ logger: app.log, eventBus });
  registerCoreTools(toolRegistry, serviceRegistry);
  app.decorate('toolRegistry', toolRegistry);

  app.register(fastifyStatic, {
    root: path.join(process.cwd(), 'public'),
    prefix: '/public/',
  });

  // Register Sentry error tracking (conditional on SENTRY_DSN)
  const { sentryPlugin } = await import('./services/sentry.js');
  await app.register(sentryPlugin);

  // Register security middleware (Helmet, rate-limit) before auth
  await app.register(securityPlugin);

  // Cookie parsing (for creator portal server-managed sessions)
  const cookieSecret = process.env.COOKIE_SECRET || process.env.JWT_SECRET;
  if (!cookieSecret && process.env.NODE_ENV === 'production') {
    throw new Error('COOKIE_SECRET or JWT_SECRET must be set in production');
  }
  await app.register(fastifyCookie, {
    secret: cookieSecret || 'dev-cookie-secret-not-for-production',
    parseOptions: {},
  });

  // Response compression (gzip/brotli) — registered before auth to compress all responses
  await app.register(fastifyCompress, {
    global: true,
    threshold: 1024, // Only compress >1KB
    encodings: ['br', 'gzip', 'deflate'], // Prefer brotli
  });

  // CDN cache headers plugin (applies Cache-Control/ETag to media paths)
  const { default: cdnCachePlugin } = await import('./plugins/cdnCachePlugin.js');
  await app.register(cdnCachePlugin);

  // In-memory query cache for frequently accessed, rarely changed data
  const { QueryCache } = await import('./services/queryCache.js');
  const queryCache = new QueryCache(1000);
  app.decorate('queryCache', queryCache);

  // Register canonical auth plugin (caps-based enforcement via ROUTE_MAP)
  await app.register(authPlugin);

  // Register admin audit plugin (automatic logging of admin actions)
  const adminAuditPlugin = await import('./plugins/adminAuditPlugin.js');
  await app.register(adminAuditPlugin.default);

  // Register admin IP whitelist plugin (restrict admin access to whitelisted IPs)
  const adminIpWhitelistPlugin = await import('./plugins/adminIpWhitelistPlugin.js');
  await app.register(adminIpWhitelistPlugin.default);

  // Register admin session plugin (enforce session timeout and concurrency limits)
  const adminSessionPlugin = await import('./plugins/adminSessionPlugin.js');
  await app.register(adminSessionPlugin.default);

  // Register creator session plugin (cookie-based session validation for artist portal)
  const creatorSessionPlugin = await import('./plugins/creatorSessionPlugin.js');
  await app.register(creatorSessionPlugin.default);

  // Register rights enforcer plugin (requireRight() decorator for route preHandlers)
  const rightsEnforcerPlugin = await import('./plugins/rightsEnforcerPlugin.js');
  await app.register(rightsEnforcerPlugin.default);

  // ── Response Headers ─────────────────────────────────────────────────────
  // Adds X-API-Version and correlation ID to every response
  const configuredCorsOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  const allowAllCorsOrigins =
    configuredCorsOrigins.length === 0 || configuredCorsOrigins.includes('*');
  const allowedCorsOrigins = configuredCorsOrigins.filter((origin) => origin !== '*');

  function appendVaryHeader(existing: string | undefined, value: string): string {
    if (!existing) return value;
    const values = existing
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (!values.includes(value)) values.push(value);
    return values.join(', ');
  }

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-API-Version', 'v1');
    reply.header('x-request-id', request.id);

    const origin = request.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      const isAllowedOrigin = allowAllCorsOrigins || allowedCorsOrigins.includes(origin);
      if (isAllowedOrigin) {
        reply.header('Access-Control-Allow-Origin', origin);
        reply.header('Access-Control-Allow-Credentials', 'true');
        reply.header(
          'Vary',
          appendVaryHeader(reply.getHeader('Vary') as string | undefined, 'Origin'),
        );
      }
    }

    return payload;
  });

  // Wire request-scoped structured logging with correlation IDs + OTel span enrichment
  app.addHook('onRequest', async (request) => {
    try {
      const { createRequestLogger } = await import('./services/observability.js');
      (request as any).log = createRequestLogger(app.log, request);
    } catch {
      // Observability module may fail — non-blocking
    }

    // Enrich active OTel span with correlation ID for log↔trace correlation
    try {
      const { trace } = await import('@opentelemetry/api');
      const span = trace.getActiveSpan();
      if (span) {
        span.setAttribute('arc.request_id', request.id);
        span.setAttribute('http.route', request.routeOptions?.url || request.url);
      }
    } catch {
      // OTel not available — non-blocking
    }
  });

  // ── Request Logger onResponse hook ─────────────────────────────────────────
  // Feeds every completed request into the buffered request logger
  app.addHook('onResponse', async (request, reply) => {
    try {
      const rl = (request.server as any).requestLogger;
      if (!rl) return;
      rl.log({
        timestamp: new Date()
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d{3}Z$/, ''),
        method: request.method,
        path: request.url,
        status_code: reply.statusCode,
        response_time_ms: Math.round(reply.elapsedTime ?? 0),
        ip_address: request.ip || null,
        actor_id: (request as any).actor?.personId || null,
        user_agent: request.headers['user-agent'] || null,
        error_code: reply.statusCode >= 400 ? reply.statusCode.toString() : null,
        correlation_id: request.id || null,
      });
    } catch {
      // Non-blocking — never let logging break a request
    }
  });

  // Register metrics early so hooks observe all subsequent routes (Fastify encapsulation).
  await app.register(metricsRoutes);

  // ── Root-level routes (no /v1 prefix) ──────────────────────────────────────

  // Root "/" serves the health dashboard UI
  app.get('/', async (_request, reply) => {
    const htmlPath = path.join(process.cwd(), 'src', 'views', 'healthDashboard.html');
    try {
      const html = fs.readFileSync(htmlPath, 'utf8');
      return reply.type('text/html').send(html);
    } catch {
      return reply.redirect('/health');
    }
  });

  // Health probes stay at root for K8s / load-balancer compatibility

  app.get('/health', async (request, reply) => {
    const { readinessCheck } = await import('./services/observability.js');
    const status = await readinessCheck(db, app.log);
    return reply.code(status.ok ? 200 : 503).send(status);
  });

  app.get('/health/live', async () => {
    return { ok: true };
  });

  app.get('/health/ready', async (request, reply) => {
    const { readinessCheck } = await import('./services/observability.js');
    const status = await readinessCheck(db, app.log);
    return reply.code(status.ok ? 200 : 503).send(status);
  });

  app.get('/health/backup', async (request, reply) => {
    const { checkBackupStatus } = await import('./services/backupMonitor.js');
    const status = checkBackupStatus(db, app.log);
    return reply.code(status.ok ? 200 : 503).send(status);
  });

  // Internal provenance endpoint (root-level, admin-gated)
  await app.register(provenanceInternalRoutes);

  // Internal CMS endpoints (ICC LUT + calibration)
  await app.register(iccLutRoutes);
  await app.register(calibrationRoutes);

  // Webhooks stay at root (external services POST to these fixed URLs)
  await app.register(providerWebhookRoutes);

  // Public Portal routes (unauthenticated — verification, stats, lead capture)
  await app.register(portalPublicRoutes);

  // ARC Trust Protocol (ATP) — external verification API (partner-key auth)
  await app.register(atpRoutes);

  // ── /v1 versioned API routes ───────────────────────────────────────────────
  // All domain routes are grouped under /v1 prefix for API versioning.
  // Individual route plugins define their own sub-paths
  // (e.g. /auth/token becomes /v1/auth/token).
  await app.register(
    async function v1Routes(v1) {
      // Auth routes (no authz required for token generation)
      await v1.register(authRoutes);
      await v1.register(creatorAuthRoutes);

      // Ops diagnostics routes (authz required)
      await v1.register(opsDiagnosticsRoutes);

      // Provider API routes
      await v1.register(providerApiRoutes);

      // ARC domain routes (authz required)
      await v1.register(masterAssetsRoutes);
      await v1.register(tokensRoutes);
      await v1.register(printOrdersRoutes);
      await v1.register(printPartnersRoutes);
      await v1.register(labRoutes);
      await v1.register(captureRoutes);
      await v1.register(metadataRoutes);
      await v1.register(certificationRoutes);
      await v1.register(mediaRoutes);
      await v1.register(archiveRoutes);
      await v1.register(collectorDashboardRoutes);
      await v1.register(blockchainRoutes);
      await v1.register(controlTowerRoutes);

      // Sprint 7 monitoring routes
      await v1.register(businessMetricsRoutes);
      await v1.register(errorTrackingRoutes);
      await v1.register(dashboardRoutes);

      // Print Network routes
      await v1.register(timeBasedUtilityRoutes);
      await v1.register(enterpriseLicensingRoutes);
      await v1.register(developerPortalRoutes);

      // Admin, analytics, performance, and AI metadata routes
      await v1.register(adminRoutes);
      await v1.register(adminApiRoutes);
      await v1.register(adminProfilesRoutes);
      await v1.register(adminCpcRoutes);
      await v1.register(adminScopeActionsRoutes);
      await v1.register(analyticsRoutes);
      await v1.register(dataLakeAnalyticsRoutes);
      await v1.register(performanceRoutes);
      await v1.register(aiMetadataRoutes);
      await v1.register(aiChatRoutes);
      await v1.register(cortexRoutes);
      await v1.register(cortexPlugin);

      // Hub routes (atlas, feed, market intelligence, discover)
      await v1.register(hubRoutes);

      // Hub Community (forum, workspaces, reputation)
      await v1.register(hubCommunityRoutes);
      await v1.register(fraudDetectionRoutes);
      await v1.register(exhibitionLoansRoutes);
      await v1.register(fraudDetectionStatsRoutes);
      await v1.register(exhibitionLoanStatsRoutes);
      await v1.register(kycVerificationRoutes);

      // Quality scoring routes (composite quality metrics, tiers, alerts)
      await v1.register(qualityScoringRoutes);

      // Chroma Intake + ARC Derivative Factory
      // POST /chroma/intake, POST /chroma/master/lock, GET /chroma/skus, POST /arc/derivatives/spec, etc.
      await v1.register(chromaIntakeRoutes);
      await v1.register(chromaMasterStudioRoutes);
      await v1.register(chromaMasterArtistRoutes);
      await v1.register(chromaMasterArtistLayerRoutes);
      await v1.register(chromaMasterArtistAssetsRoutes);
      await v1.register(chromaMasterArtistBrushPresetRoutes);
      await v1.register(chromaMasterArtistPaletteRoutes);
      await v1.register((await import('./routes/cmsMerge.js')).default, { prefix: '/cms' });
      await v1.register(segmentationRoutes);
      await v1.register(chromaDevelopRoutes);

      // ML module routes (preflight risk, defect detection, turnaround prediction, recommendations)
      await v1.register(mlModulesRoutes);

      // Verification Network (public truth oracle + admin passport/rights/disputes)
      await v1.register(verificationRoutes);
      await v1.register(adminPassportsRoutes);
      await v1.register(adminEvidenceRoutes);
      await v1.register(adminPartnerKeysRoutes);

      // ARC Trust Protocol (ATP) admin routes
      await v1.register(atpAdminRoutes);

      // Phase 6 — Fingerprint Stack, Artist Identity, Ownership Wallet
      await v1.register(fingerprintStackRoutes);
      await v1.register(artistIdentityRoutes);
      await v1.register(ownershipWalletRoutes);

      // ETL Control Plane admin (job observability, deadletter replay, verify-cache stats)
      await v1.register(adminEtlRoutes);

      // Compliance export routes
      await v1.register(complianceRoutes);

      // Security admin routes (IP blocklist, abuse events)
      await v1.register(securityAdminRoutes);

      // Observability routes (request logging, performance metrics)
      await v1.register(observabilityRoutes);

      // EFOS + Eagle routes (consolidated plugin from packages/efos/)
      await v1.register(efosRoutesPlugin);

      // Asset Derivatives delivery
      await v1.register(assetDerivativesRoutes);
      // Backfill runner admin
      await v1.register(backfillRoutes);
      // Derivative governance admin
      await v1.register(adminDerivativeGovernanceRoutes);

      // Portal Licensing Hub (authenticated routes)
      await v1.register(portalLicensingRoutes);

      // Marketplace community overview (public, lightweight)
      await v1.register(marketplaceCommunityRoutes);

      // Enterprise Fleet dispatch
      await v1.register((await import('./routes/enterpriseFleet.js')).default);

      // OpenAPI/Swagger documentation (GET /v1/docs, GET /v1/docs/json)
      await v1.register(swaggerRoute);
    },
    { prefix: '/v1' },
  );

  // ── Music control (no auth — local osascript automation) ──────────────────
  await app.register(musicControlRoutes);

  // ── Company-namespaced route aliases (CHROMA / ARC / EAGLE) ──────────────────
  // These provide clean namespace separation for the 3-company architecture
  // while maintaining backward compatibility with legacy /v1/ops/* and /v1/lab/* routes

  // CHROMA Routes (Digital Capture Studio)
  await app.register(
    async function chromaRoutes(chroma) {
      await chroma.register(captureRoutes, { prefix: '/sessions' });
      await chroma.register(masterAssetsRoutes, { prefix: '/masters' });
      await chroma.register(chromaMasterUploadRoutes, { prefix: '/masters' });
      await chroma.register(chromaBookingRoutes, { prefix: '/booking' });
    },
    { prefix: '/v1/chroma' },
  );

  // ARC Routes (Verification & Licensing Platform)
  await app.register(
    async function arcRoutes(arc) {
      await arc.register(certificationRoutes, { prefix: '/certifications' });
      await arc.register(tokensRoutes, { prefix: '/tokens' });
      await arc.register(enterpriseLicensingRoutes, { prefix: '/licensing' });
      await arc.register(arcTrustGateRoutes);
      await arc.register(arcDerivativeFactoryRoutes);
      await arc.register(arcRightsLedgerRoutes);
      await arc.register(arcAssetPassportRoutes);
      await arc.register(arcLicensingDealsRoutes);
      await arc.register(arcContractsRoutes);
      await arc.register(arcSignaturesRoutes);
    },
    { prefix: '/v1/arc' },
  );

  // EAGLE Routes (Fulfillment & Production)
  await app.register(
    async function eagleRoutes(eagle) {
      await eagle.register(labRoutes, { prefix: '/queue' });
      await eagle.register(printOrdersRoutes, { prefix: '/fulfillment' });
      await eagle.register(printPartnersRoutes, { prefix: '/partners' });
      // Eagle print/config/customer routes from EFOS plugin
      await eagle.register(eagleRoutesPlugin);
    },
    { prefix: '/v1/eagle' },
  );

  // Validate blockchain configuration (fail fast if enabled but misconfigured)
  const { validateBlockchainConfigOrThrow } = await import('./services/blockchain/validation.js');
  validateBlockchainConfigOrThrow(app.log, db);

  // ── Background jobs & graceful shutdown ─────────────────────────────────────
  // Collect stoppable job references for graceful shutdown.
  const stoppableJobs: Array<{ name: string; stop: () => void }> = [];

  // IP blocklist expiry sweep (runs in all modes, lightweight)
  const blocklistSweepTimer = setInterval(() => {
    try {
      ipBlocklist.sweepExpired();
    } catch {
      /* non-fatal */
    }
  }, 300_000);
  blocklistSweepTimer.unref();
  stoppableJobs.push({ name: 'ipBlocklistSweep', stop: () => clearInterval(blocklistSweepTimer) });

  // Chroma booking hold expiry sweep (expires stale 10-min holds every 60s)
  const holdExpiryTimer = setInterval(() => {
    try {
      chromaHoldService.expireStaleHolds();
    } catch {
      /* non-fatal */
    }
  }, 60_000);
  holdExpiryTimer.unref();
  stoppableJobs.push({ name: 'chromaHoldExpiry', stop: () => clearInterval(holdExpiryTimer) });

  // Token blacklist expiry sweep (runs in all modes, lightweight)
  const tokenBlacklistSweepTimer = setInterval(() => {
    try {
      tokenBlacklist.sweepExpired();
    } catch {
      /* non-fatal */
    }
  }, 300_000);
  tokenBlacklistSweepTimer.unref();
  stoppableJobs.push({ name: 'tokenBlacklistSweep', stop: () => clearInterval(tokenBlacklistSweepTimer) });

  // Query cache cleanup (every 5 minutes)
  const queryCacheCleanupTimer = setInterval(() => {
    try {
      queryCache.cleanupExpired();
    } catch {
      /* non-fatal */
    }
  }, 300_000);
  queryCacheCleanupTimer.unref();
  stoppableJobs.push({ name: 'queryCacheCleanup', stop: () => clearInterval(queryCacheCleanupTimer) });

  // Request logger: hourly metrics rollup + graceful flush/stop
  const requestLoggerRollupTimer = setInterval(() => {
    try {
      const now = new Date();
      const periodEnd = now
        .toISOString()
        .replace('T', ' ')
        .replace(/\.\d{3}Z$/, '');
      const periodStart = new Date(now.getTime() - 3600_000)
        .toISOString()
        .replace('T', ' ')
        .replace(/\.\d{3}Z$/, '');
      requestLogger.rollupMetrics(periodStart, periodEnd);
    } catch {
      /* non-fatal */
    }
  }, 3_600_000);
  requestLoggerRollupTimer.unref();
  stoppableJobs.push({ name: 'requestLoggerRollup', stop: () => clearInterval(requestLoggerRollupTimer) });
  stoppableJobs.push({ name: 'requestLogger', stop: () => requestLogger.stop() });

  if (process.env.NODE_ENV !== 'test') {
    // Initialize job queue adapter (local or Redis depending on QUEUE_PROVIDER)
    try {
      const { createQueueAdapter } = await import('./services/queue/index.js');
      const queueAdapter = await createQueueAdapter(app.log);
      app.decorate('queue', queueAdapter);
      app.log.info({ provider: queueAdapter.provider }, 'Queue adapter initialized');

      // Register background jobs with the queue adapter (Redis: BullMQ workers, Local: no-op)
      const { registerQueueJobs, enqueueRecurringJobs } = await import('./services/queue/registerJobs.js');
      await registerQueueJobs(queueAdapter, db, app.log);
      const recurringTimer = await enqueueRecurringJobs(queueAdapter, app.log);
      if (recurringTimer)
        stoppableJobs.push({ name: 'queueRecurringScheduler', stop: () => clearInterval(recurringTimer) });
      stoppableJobs.push({
        name: 'queueAdapter',
        stop: () => {
          queueAdapter.stop().catch(() => {});
        },
      });
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Queue adapter init failed (falling back to cron)');
    }

    // Holder reward cron (daily at 2 AM)
    const rewardCron = startHolderRewardCron(app.log);
    if (rewardCron?.stop) stoppableJobs.push({ name: 'holderRewardCron', stop: rewardCron.stop });

    // NFT minting queue (every 2 minutes)
    const { startNFTMintingQueue } = await import('./jobs/nftMintingQueue.js');
    const mintQueue = startNFTMintingQueue(app.log);
    if (mintQueue?.stop) stoppableJobs.push({ name: 'nftMintingQueue', stop: mintQueue.stop });

    // Derivative rendering worker (conditional on DERIVATIVE_WORKER_ENABLED)
    try {
      const { DerivativeWorker } = await import('./jobs/derivativeWorker.js');
      if (DerivativeWorker.isEnabledByEnv()) {
        const derivativeWorker = new DerivativeWorker(db, app.log);
        derivativeWorker.start();
        stoppableJobs.push({ name: 'derivativeWorker', stop: () => derivativeWorker.stop() });
      }
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Derivative worker failed to start (non-fatal)');
    }

    // Print derivative worker (conditional on PRINT_WORKER_ENABLED=true, defaults OFF)
    try {
      const { PrintDerivativeWorker } = await import('./jobs/printDerivativeWorker.js');
      if (PrintDerivativeWorker.isEnabledByEnv()) {
        const printWorker = new PrintDerivativeWorker(db, app.log);
        printWorker.start();
        stoppableJobs.push({ name: 'printDerivativeWorker', stop: () => printWorker.stop() });
      }
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Print derivative worker failed to start (non-fatal)');
    }

    // CMS worker (conditional on CMS_WORKER_ENABLED=true, defaults OFF)
    try {
      const { CmsWorker } = await import('./jobs/cmsWorker.js');
      if (CmsWorker.isEnabledByEnv()) {
        const cmsWorker = new CmsWorker(db, app.log);
        cmsWorker.start();
        stoppableJobs.push({ name: 'cmsWorker', stop: () => cmsWorker.stop() });
      }
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'CMS worker failed to start (non-fatal)');
    }

    // Chroma render worker (conditional on CHROMA_RENDER_WORKER_ENABLED=true, defaults OFF)
    try {
      if (ChromaRenderWorker.isEnabledByEnv()) {
        const chromaRenderWorker = new ChromaRenderWorker(db, app.log);
        chromaRenderWorker.start();
        stoppableJobs.push({ name: 'chromaRenderWorker', stop: () => chromaRenderWorker.stop() });
      }
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Chroma render worker failed to start (non-fatal)');
    }

    // ── EFOS Workers (consolidated from packages/efos/) ──────────────────
    try {
      const efosJobs = await startEfosWorkers(db, app.log);
      stoppableJobs.push(...efosJobs);
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'EFOS workers failed to start (non-fatal)');
    }

    // Blockchain Event Listener (conditional on BLOCKCHAIN_ENABLED=true && BLOCKCHAIN_EVENT_LISTENER_ENABLED=true)
    if (process.env.BLOCKCHAIN_ENABLED === 'true' && process.env.BLOCKCHAIN_EVENT_LISTENER_ENABLED !== 'false') {
      try {
        const { BlockchainEventListener } = await import('./services/blockchainEventListener.js');
        const { ContractService } = await import('./services/blockchain/contractService.js');

        const contractService = new ContractService(app.log);
        if (contractService.isAvailable()) {
          const eventListener = new BlockchainEventListener(db, contractService, app.log, {
            pollInterval: parseInt(process.env.BLOCKCHAIN_EVENT_POLL_INTERVAL || '15000'), // 15 seconds
            fromBlock: parseInt(process.env.BLOCKCHAIN_EVENT_START_BLOCK || '0'),
            batchSize: parseInt(process.env.BLOCKCHAIN_EVENT_BATCH_SIZE || '1000'),
          });

          await eventListener.start();
          stoppableJobs.push({ name: 'blockchainEventListener', stop: () => eventListener.stop() });
          app.log.info('Blockchain event listener started');
        } else {
          app.log.warn('Blockchain event listener disabled (ContractService not available)');
        }
      } catch (error: any) {
        app.log.error({ error: error.message }, 'Failed to start blockchain event listener');
      }
    }

    // Wallet Balance Monitor (conditional on BLOCKCHAIN_ENABLED=true && WALLET_BALANCE_MONITOR_ENABLED=true)
    if (process.env.BLOCKCHAIN_ENABLED === 'true' && process.env.WALLET_BALANCE_MONITOR_ENABLED !== 'false') {
      try {
        const { WalletBalanceMonitor } = await import('./jobs/walletBalanceMonitor.js');
        const { ContractService } = await import('./services/blockchain/contractService.js');

        const contractService = new ContractService(app.log);
        if (contractService.isAvailable()) {
          const walletMonitor = new WalletBalanceMonitor(contractService, db, app.log, {
            checkInterval: parseInt(process.env.WALLET_BALANCE_CHECK_INTERVAL || '3600000'), // 1 hour
            alertThreshold: process.env.WALLET_BALANCE_ALERT_THRESHOLD || '0.5',
            criticalThreshold: process.env.WALLET_BALANCE_CRITICAL_THRESHOLD || '0.1',
          });

          await walletMonitor.start();
          stoppableJobs.push({ name: 'walletBalanceMonitor', stop: () => walletMonitor.stop() });
          app.log.info('Wallet balance monitor started');
        } else {
          app.log.warn('Wallet balance monitor disabled (ContractService not available)');
        }
      } catch (error: any) {
        app.log.error({ error: error.message }, 'Failed to start wallet balance monitor');
      }
    }

    // CDC Worker (conditional on CDC_ENABLED=true)
    if (process.env.CDC_ENABLED === 'true') {
      const { CDCWorker } = await import('./jobs/cdcWorker.js');
      const cdcWorker = new CDCWorker(db, {}, app.log);
      cdcWorker.start();
      stoppableJobs.push({ name: 'cdcWorker', stop: () => cdcWorker.stop() });
    }

    // Webhook Outbox Worker (conditional on WEBHOOK_OUTBOX_ENABLED=true)
    if (process.env.WEBHOOK_OUTBOX_ENABLED === 'true') {
      const { WebhookOutboxWorker } = await import('./jobs/webhookOutboxWorker.js');

      // Build a real HTTP client for production delivery using native fetch
      const httpClient = async (
        url: string,
        options: {
          method: string;
          headers: Record<string, string>;
          body: string;
          timeout: number;
        },
      ) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options.timeout);
        try {
          const res = await fetch(url, {
            method: options.method,
            headers: options.headers,
            body: options.body,
            signal: controller.signal,
          });
          const body = await res.text();
          return { status: res.status, body };
        } finally {
          clearTimeout(timer);
        }
      };

      const outboxWorker = new WebhookOutboxWorker(
        db,
        {
          batchSize: parseInt(process.env.WEBHOOK_OUTBOX_BATCH_SIZE || '50'),
          intervalMs: parseInt(process.env.WEBHOOK_OUTBOX_INTERVAL_MS || '5000'),
          httpClient,
        },
        app.log,
      );
      outboxWorker.start();
      stoppableJobs.push({ name: 'webhookOutbox', stop: () => outboxWorker.stop() });
    }

    // SLA Watchdog (conditional on SLA_WATCHDOG_ENABLED=true)
    if (process.env.SLA_WATCHDOG_ENABLED === 'true') {
      const { SLAWatchdog } = await import('./jobs/slaWatchdog.js');
      const slaWatchdog = new SLAWatchdog(
        db,
        {
          intervalMs: parseInt(process.env.SLA_WATCHDOG_INTERVAL_MS || '60000'),
        },
        app.log,
      );
      slaWatchdog.start();
      stoppableJobs.push({ name: 'slaWatchdog', stop: () => slaWatchdog.stop() });
    }

    // Database maintenance (WAL checkpoint, ANALYZE, PRAGMA tuning)
    if (process.env.DB_MAINTENANCE_ENABLED !== 'false') {
      const { DBMaintenanceWorker } = await import('./jobs/dbMaintenance.js');
      const dbMaint = new DBMaintenanceWorker(
        db,
        {
          checkpointIntervalMs: parseInt(process.env.DB_CHECKPOINT_INTERVAL_MS || '3600000'),
          analyzeIntervalMs: parseInt(process.env.DB_ANALYZE_INTERVAL_MS || '86400000'),
          cacheSizeMB: parseInt(process.env.DB_CACHE_SIZE_MB || '64'),
        },
        app.log,
      );
      dbMaint.start();
      stoppableJobs.push({ name: 'dbMaintenance', stop: () => dbMaint.stop() });
    }

    // Email queue processor (every 10 seconds)
    if (emailService.isEnabled()) {
      const emailInterval = setInterval(async () => {
        try {
          await emailService.processQueue(20);
        } catch {
          /* non-fatal */
        }
      }, 10_000);
      stoppableJobs.push({ name: 'emailQueueProcessor', stop: () => clearInterval(emailInterval) });
    }

    // ML model retraining scheduler (weekly, Sundays 3 AM)
    try {
      const { ModelRetrainingScheduler } = await import('./jobs/modelRetrainingScheduler.js');
      const mlScheduler = new ModelRetrainingScheduler(db, app.log);
      mlScheduler.start();
      stoppableJobs.push({ name: 'mlRetraining', stop: () => mlScheduler.stop() });
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'ML retraining scheduler failed to start (non-fatal)');
    }


  }

  // ── Graceful Shutdown Hook ──────────────────────────────────────────────────
  app.addHook('onClose', async (_instance) => {
    app.log.info({ jobs: stoppableJobs.map((j) => j.name) }, 'Shutting down background jobs...');
    for (const job of stoppableJobs) {
      try {
        job.stop();
        app.log.info({ job: job.name }, 'Job stopped');
      } catch (err: any) {
        app.log.warn({ job: job.name, error: err.message }, 'Job stop failed');
      }
    }

    // Flush and stop audit log exporter (final S3 flush)
    if (auditLogExporter) {
      try {
        await auditLogExporter.stop();
        app.log.info('Audit log exporter stopped (final batch flushed to S3)');
      } catch (err: any) {
        app.log.warn({ error: err.message }, 'Audit log exporter stop failed');
      }
    }

    // Flush and stop data lake writer
    try {
      await dataLakeWriter.stop();
      app.log.info('Data lake writer stopped (all buffers flushed)');
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Data lake writer stop failed');
    }

    // Close data lake query service
    try {
      await dataLakeQuery.close();
      app.log.info('Data lake query service closed');
    } catch (err: any) {
      app.log.warn({ error: err.message }, 'Data lake query close failed');
    }

    // Close database connection
    try {
      db.close();
      app.log.info('Database connection closed');
    } catch {
      // Already closed or in-memory (test)
    }
  });

  return app;
}

// Run directly (ES module check)
// In ES modules, check if this is the entry point using import.meta.url
import { fileURLToPath } from 'url';
import { argv } from 'process';

const __filename = fileURLToPath(import.meta.url);
const isDirectRun = argv[1] === __filename || argv[1]?.endsWith('dist-app/server.js');

if (isDirectRun) {
  buildServer()
    .then(async (app) => {
      const port = Number(process.env.PORT ?? 3000);
      const host = process.env.HOST || '127.0.0.1';
      await app.listen({ port, host });
      app.log.info(`Server listening on http://${host}:${port}`);

      // Graceful shutdown on SIGTERM / SIGINT (Docker, K8s, Ctrl-C)
      const shutdown = async (signal: string) => {
        app.log.info({ signal }, 'Received shutdown signal, draining...');
        try {
          await app.close(); // triggers onClose hooks (stops jobs, closes db)
          app.log.info('Server shut down gracefully');
          process.exit(0);
        } catch (err) {
          app.log.error({ err }, 'Error during shutdown');
          process.exit(1);
        }
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
