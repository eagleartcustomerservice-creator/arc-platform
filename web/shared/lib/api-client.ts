/**
 * ARC-Core Typed API Client
 *
 * Thin typed fetch wrapper for the arc-core Fastify backend.
 * Used by all 4 portals. Handles JWT refresh, error mapping,
 * and response typing.
 */

import type {
  ApiError,
  ApiKey,
  ArtistDirectoryItem,
  ArtistProfile,
  AuthTokenResponse,
  Actor,
  BlockchainConfig,
  BlockchainStatus,
  Cart,
  CommunityOverview,
  CaptureSession,
  CertificateVerification,
  CheckoutSession,
  ControlTowerSummary,
  DeveloperProfile,
  DeveloperStats,
  DiscoverResult,
  EarningsSummary,
  FinancialsConfig,
  FinancialTransaction,
  HealthStatus,
  Listing,
  MasterAsset,
  MasterTransition,
  MediaFile,
  OpticalCertification,
  Order,
  PartnerCapacity,
  PayoutRequest,
  PrintOrder,
  PrintPartner,
  QueueItem,
  QueueStats,
  SearchResult,
  SignedUrl,
  Token,
  TokenPricing,
  TokenUtility,
  SpecValidationResult,
  MasterLockStatus,
  LockMasterResult,
  PrintSku,
  SkuPrintReadiness,
  ComputedSkuPrice,
  EaglePrintJob,
  EaglePrintJobStatus,
  EaglePrintJobItem,
  EaglePrintPreset,
  EaglePrintOutput,
  EaglePrintEvent,
  EaglePipelineConductorRunRequest,
  EaglePipelineConductorRunSummary,
  EagleEfosWorkerPackagePullInput,
  EagleEfosWorkerValidateLockInput,
  EagleEfosWorkerRenderDerivativeInput,
  EagleEfosWorkerRipSpoolInput,
  EagleEfosWorkerPrintDispatchInput,
  EagleEfosWorkerTelemetryCorrelateInput,
  EagleEfosAppendTelemetryEventsInput,
  EagleEfosQcRecord,
  EagleEfosListQcRecordsQuery,
  EagleEfosListQcRecordsResult,
  EagleEfosCreateQcRecordInput,
  EagleEfosExceptionRequest,
  EagleEfosListExceptionRequestsQuery,
  EagleEfosListExceptionRequestsResult,
  EagleEfosCreateExceptionRequestInput,
  EagleEfosResolveExceptionRequestInput,
  EagleEfosListJobPackagesQuery,
  EagleEfosListJobPackagesResult,
  EagleEfosJobPackageSummary,
  EagleEfosShipCloseoutInput,
  EagleEfosShipCloseoutResult,
  EagleEfosPipelineState,
  EagleEfosPresetBundle,
  EagleEfosListPresetBundlesQuery,
  EagleEfosSite,
  EagleEfosSiteTopology,
  LicensingDeal,
  LicenseContact,
  LicenseDealAsset,
  LicenseTerms,
  ContractEvent,
  DealRoomDTO,
  ContractTemplate,
  ContractDocument,
  ContractApproval,
  SignatureEnvelope,
  AssetPassportDTO,
  UtilitySchedule,
  ChromaServiceDTO,
  ChromaAvailableSlotDTO,
  ChromaBookingHoldDTO,
  ChromaBookingDTO,
  ChromaBookingIntakeDTO,
  PayoutDashboard,
  PayoutHistoryItem,
  ConnectOnboardResponse,
  PayoutRequestResponse,
  Invoice,
  BillingReceipt,
  Estimate,
  CreditNote,
  CustomerNote,
  BillingAccountExtended,
  AccountSummary,
  AccountActivity,
  TaxRate,
  RecurringSchedule,
  RecurringInvoiceLog,
  Vendor,
  Product,
  ProductCategory,
  InventoryTransaction,
  ProductAttachment,
  PurchaseOrder,
  PurchaseOrderLine,
  EfosRipJob,
  EfosRipJobStatus,
  EfosRipJobEvent,
  EfosRipArtifact,
  EfosTransportProfile,
  EfosTransportStatus,
  EfosRipQueueStats,
  EfosRipWorkerStatus,
  EfosPreflightResult,
  EfosPrinterDevice,
  EfosMediaSubstrate,
  EfosChannelSet,
  EfosCalibration,
  EfosColorPolicy,
  EfosCpc,
  EfosQaRun,
  EfosDriftState,
  CmsSession,
  CmsSessionStatus,
  CmsGraphRow,
  CmsRender,
  CmsManifest,
  CmsEditGraph,
  CmsApprovalRequest,
  CmsEvidence,
  CmsEvidenceCreateResult,
  CmsColorSpec,
  CmsMetricsPack,
  CmsMeasurement,
  CmsScorecard,
  CmsIncident,
  CmsEditRecipe,
  FractionalListing,
  FractionalShareholder,
  ShareOrder,
  TradeExecution,
  OrderBook,
  PriceCandle,
  ShareholderProposal,
  ShareholderVote,
  ShareholderDividend,
  MarketplaceStatistics,
  FractionalStats,
} from './types';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

let _baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const _apiPrefix = '/v1';
let _accessToken: string | null = null;
let _refreshToken: string | null = null;
let _onTokenRefresh: ((tokens: { token: string; refresh_token: string }) => void) | null = null;
let _onAuthError: (() => void) | null = null;
let _currentActor: Actor | null = null;

/**
 * Session mode — when true, uses `credentials: 'include'` (cookies)
 * and injects X-CSRF-Token header on mutations. No Bearer token.
 * Used by artist portal (creator console) only.
 */
let _sessionMode = false;

/** Default timeout in milliseconds for all requests */
let _defaultTimeout = 30_000;

/** Maximum number of retry attempts for retryable errors */
const MAX_RETRIES = 3;

/** Base delay in ms for exponential backoff on 5xx errors */
const BASE_BACKOFF_MS = 1000;

/** HTTP status codes that trigger retry */
const RETRYABLE_SERVER_CODES = new Set([500, 501, 502, 503]);

/** Read arc_csrf cookie for CSRF header injection (session mode) */
function getCsrfTokenFromCookie(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(^|;\s*)arc_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[2]) : '';
}

export function configureApi(opts: {
  baseUrl?: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  onTokenRefresh?: (tokens: { token: string; refresh_token: string }) => void;
  onAuthError?: () => void;
  /** Global default timeout in milliseconds (default: 30000) */
  timeout?: number;
  /** Enable session mode (cookie auth with CSRF) — used by artist portal */
  sessionMode?: boolean;
}) {
  if (opts.baseUrl) _baseUrl = opts.baseUrl;
  if (opts.accessToken !== undefined) _accessToken = opts.accessToken;
  if (opts.refreshToken !== undefined) _refreshToken = opts.refreshToken;
  if (opts.onTokenRefresh) _onTokenRefresh = opts.onTokenRefresh;
  if (opts.onAuthError) _onAuthError = opts.onAuthError;
  if (opts.timeout !== undefined) _defaultTimeout = opts.timeout;
  if (opts.sessionMode !== undefined) _sessionMode = opts.sessionMode;
}

// ---------------------------------------------------------------------------
// Core Fetch
// ---------------------------------------------------------------------------

export class ApiRequestError extends Error {
  statusCode: number;
  body: ApiError;

  constructor(statusCode: number, body: ApiError) {
    super(body.message || body.error || `API error ${statusCode}`);
    this.name = 'ApiRequestError';
    this.statusCode = statusCode;
    this.body = body;
  }
}

let _refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (!_refreshToken) return false;

  // Deduplicate concurrent refresh attempts — only one in-flight at a time
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    try {
      const resp = await fetch(`${_baseUrl}${_apiPrefix}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: _refreshToken }),
      });

      if (!resp.ok) return false;

      const data = await resp.json();
      const accessToken = typeof data?.access_token === 'string' ? data.access_token : data?.token;
      const refreshToken = typeof data?.refresh_token === 'string' ? data.refresh_token : null;
      if (!accessToken || !refreshToken) return false;

      _accessToken = accessToken;
      _refreshToken = refreshToken;
      _onTokenRefresh?.({ token: accessToken, refresh_token: refreshToken });
      return true;
    } catch {
      return false;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Skip auth header (for public endpoints) */
  public?: boolean;
  /** AbortSignal for cancellation */
  signal?: AbortSignal;
  /** Per-request timeout in milliseconds (overrides global default) */
  timeout?: number;
  /** Set to false to disable automatic retry for this request */
  retry?: boolean;
  /** Set false to receive raw `{ ok, data, pagination }` payloads */
  unwrapData?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers — timeout + retry + request-id
// ---------------------------------------------------------------------------

/** Sleep helper that resolves after `ms` milliseconds */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Compute delay for a given retry attempt with jitter */
function retryDelay(attempt: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined) {
    // Add jitter to Retry-After: between 50-100% of the value
    return retryAfterMs * (0.5 + Math.random() * 0.5);
  }
  const base = BASE_BACKOFF_MS * Math.pow(2, attempt); // 1s, 2s, 4s
  return base * (0.5 + Math.random() * 0.5);
}

/** Parse the Retry-After header value to milliseconds. */
function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (!Number.isNaN(seconds) && seconds > 0) return seconds * 1000;
  // Try date parsing
  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    const delta = date - Date.now();
    return delta > 0 ? delta : undefined;
  }
  return undefined;
}

/** Determine whether a status code is retryable */
function isRetryable(status: number): boolean {
  return status === 429 || RETRYABLE_SERVER_CODES.has(status);
}

function asRecord(value: unknown): Record<string, any> | null {
  if (value && typeof value === 'object') return value as Record<string, any>;
  return null;
}

function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function usdToCents(value: unknown): number {
  return Math.round(toNumber(value) * 100);
}

function normalizeListing(item: any): Listing {
  const priceCents = item?.price_cents ?? item?.listing_price_cents;
  const normalizedPrice =
    priceCents !== undefined && priceCents !== null
      ? toNumber(priceCents)
      : usdToCents(item?.listing_price_usd ?? item?.price_usd ?? item?.current_price);

  return {
    ...item,
    listing_id: item?.listing_id ?? item?.token_id ?? '',
    token_id: item?.token_id ?? '',
    seller_person_id: item?.seller_person_id ?? item?.creator_person_id ?? '',
    price_cents: normalizedPrice,
    currency: item?.currency ?? 'USD',
    status: item?.listing_status ?? item?.status ?? 'active',
    listed_at: item?.listed_at ?? item?.created_at ?? new Date(0).toISOString(),
    title: item?.title ?? item?.master_title ?? 'Untitled',
    master_title: item?.master_title ?? item?.title ?? 'Untitled',
    artist_name: item?.artist_name ?? item?.creator_name ?? 'Unknown Artist',
  };
}

function normalizeSearchResult(payload: unknown): SearchResult {
  const body = asRecord(payload) ?? {};
  const rawItems = Array.isArray(body.data) ? body.data : Array.isArray(body.items) ? body.items : [];
  const total =
    toNumber(body?.pagination?.total) ||
    toNumber(body?.total) ||
    rawItems.length;
  const nextCursor =
    typeof body?.pagination?.next_cursor === 'string'
      ? body.pagination.next_cursor
      : (typeof body?.next_cursor === 'string' ? body.next_cursor : null);

  return {
    items: rawItems.map(normalizeListing),
    total,
    next_cursor: nextCursor,
  };
}

function normalizeDiscoverResult(payload: unknown): DiscoverResult {
  const body = asRecord(payload) ?? {};
  const rawItems = Array.isArray(body.data)
    ? body.data
    : (Array.isArray(body.recent) ? body.recent : []);
  const recent = rawItems.map(normalizeListing);
  return {
    recent,
    featured: recent.slice(0, 8),
    galleries: Array.isArray(body.galleries) ? body.galleries : [],
  };
}

function normalizeArtistDirectory(payload: unknown): {
  items: ArtistDirectoryItem[];
  total: number;
  next_cursor: string | null;
} {
  const body = asRecord(payload) ?? {};
  const rows = Array.isArray(body.data) ? body.data : [];
  const total =
    toNumber(body?.pagination?.total) ||
    toNumber(body?.total) ||
    rows.length;

  return {
    items: rows.map((row: any) => ({
      person_id: typeof row?.person_id === 'string' ? row.person_id : '',
      artist_name: typeof row?.artist_name === 'string' ? row.artist_name : 'Unknown Artist',
      works_count: toNumber(row?.works_count),
      active_listings: toNumber(row?.active_listings),
    })),
    total,
    next_cursor: null,
  };
}

function normalizeCommunityOverview(payload: unknown): CommunityOverview {
  const body = asRecord(payload) ?? {};
  const metrics = asRecord(body.metrics) ?? {};
  const tiers = Array.isArray(body.tiers) ? body.tiers : [];
  const topArtists = Array.isArray(body.top_artists) ? body.top_artists : [];
  const recent = Array.isArray(body.recent_activity) ? body.recent_activity : [];

  return {
    as_of: typeof body.as_of === 'string' ? body.as_of : new Date(0).toISOString(),
    metrics: {
      active_listings: toNumber(metrics.active_listings),
      artists_with_active_listings: toNumber(metrics.artists_with_active_listings),
      avg_listing_price_usd: toNumber(metrics.avg_listing_price_usd),
      total_tokens_minted: toNumber(metrics.total_tokens_minted),
      recent_sales_30d: toNumber(metrics.recent_sales_30d),
      sales_volume_30d_usd: toNumber(metrics.sales_volume_30d_usd),
    },
    tiers: tiers.map((tier: any) => ({
      tier: typeof tier?.tier === 'string' ? tier.tier : 'unknown',
      count: toNumber(tier?.count),
    })),
    top_artists: topArtists.map((artist: any) => ({
      artist_id: typeof artist?.artist_id === 'string' ? artist.artist_id : '',
      artist_name: typeof artist?.artist_name === 'string' ? artist.artist_name : 'Unknown Artist',
      active_listings: toNumber(artist?.active_listings),
    })),
    recent_activity: recent.map(normalizeListing),
  };
}

function normalizeMasterAsset(asset: any): MasterAsset {
  return {
    ...asset,
    title: asset?.title ?? asset?.master_title ?? 'Untitled',
    artist_name: asset?.artist_name ?? asset?.creator_name,
    is_certified: Boolean(asset?.is_certified),
  };
}

function normalizeToken(token: any): Token {
  return {
    ...token,
    master_title: token?.master_title ?? token?.asset_title ?? token?.title,
    title: token?.title ?? token?.asset_title ?? token?.master_title,
  };
}

const LAB_QUEUE_STATUS_ALIASES: Record<string, string> = {
  print_intent_created: 'queued',
  print_job_issued: 'queued',
  printed_qc_pending: 'printed',
  qc_passed: 'qc_pass',
  qc_failed: 'qc_fail',
  shipment_created: 'packed',
};

function normalizeLabQueueStatus(status: unknown): string {
  const raw = typeof status === 'string' ? status : '';
  if (!raw) return 'queued';
  return LAB_QUEUE_STATUS_ALIASES[raw] ?? raw;
}

function normalizeQueueItem(item: any): QueueItem {
  const rawStatus = item?.status ?? item?.state ?? item?.order_status ?? 'queued';
  return {
    ...item,
    status: normalizeLabQueueStatus(rawStatus),
  };
}

function normalizePrintOrder(order: any): PrintOrder {
  return {
    ...order,
    order_id: order?.order_id ?? order?.print_order_id ?? '',
    total_cents:
      order?.total_cents !== undefined && order?.total_cents !== null
        ? toNumber(order.total_cents)
        : usdToCents(order?.total_usd),
    customer_name: order?.customer_name ?? order?.requester_name ?? order?.buyer_name,
    item_count:
      order?.item_count ??
      (Array.isArray(order?.line_items) ? order.line_items.length : undefined) ??
      order?.quantity,
  };
}

function normalizeFinancialTransaction(tx: any): FinancialTransaction {
  return {
    ...tx,
    event_type: tx?.event_type ?? tx?.transaction_type ?? 'transaction',
    amount_cents:
      tx?.amount_cents !== undefined && tx?.amount_cents !== null
        ? toNumber(tx.amount_cents)
        : usdToCents(tx?.amount_usd),
    description: tx?.description ?? tx?.transaction_type ?? 'Transaction',
    created_at: tx?.created_at ?? tx?.settled_at ?? '',
  };
}

function normalizeEarningsSummary(artistId: string, payload: any): EarningsSummary {
  if (payload && typeof payload.total_earned_cents === 'number') {
    return payload as EarningsSummary;
  }

  const periods = Array.isArray(payload?.earnings) ? payload.earnings : [];
  const totalEarnedCents = usdToCents(payload?.lifetime_royalties);
  const pendingCents = usdToCents(payload?.pending_balance);
  const totalPaidOutCents = Math.max(totalEarnedCents - pendingCents, 0);

  const transactions: FinancialTransaction[] = periods.map((period: any, idx: number) => ({
    transaction_id: period?.earning_id ?? `earning-${idx}`,
    event_type: 'royalty',
    amount_cents: usdToCents(period?.total_royalties_usd),
    description: `Period ${period?.period_start ?? ''} - ${period?.period_end ?? ''}`.trim(),
    created_at: period?.period_end ?? period?.created_at ?? '',
  }));

  return {
    artist_person_id: artistId,
    total_earned_cents: totalEarnedCents,
    total_paid_out_cents: totalPaidOutCents,
    pending_cents: pendingCents,
    transactions,
  };
}

function normalizeCart(cart: any): Cart {
  const rawItems = Array.isArray(cart?.items) ? cart.items : [];
  const items = rawItems.map((item: any) => ({
    item_id: item?.item_id ?? item?.cart_item_id ?? '',
    cart_id: item?.cart_id ?? cart?.cart_id ?? '',
    listing_id: item?.listing_id ?? item?.token_id ?? '',
    price_cents:
      item?.price_cents !== undefined && item?.price_cents !== null
        ? toNumber(item.price_cents)
        : usdToCents(item?.price_usd ?? item?.listing_price_usd),
    title: item?.title ?? item?.master_title ?? 'Artwork',
  }));

  const totalCents =
    cart?.total_cents !== undefined && cart?.total_cents !== null
      ? toNumber(cart.total_cents)
      : items.reduce((sum: number, item: { price_cents: number }) => sum + item.price_cents, 0);

  return {
    ...cart,
    cart_id: cart?.cart_id ?? '',
    buyer_person_id: cart?.buyer_person_id ?? cart?.person_id ?? '',
    items,
    total_cents: totalCents,
    created_at: cart?.created_at ?? new Date(0).toISOString(),
  };
}

function normalizeCheckoutSession(session: any): CheckoutSession {
  return {
    ...session,
    checkout_id: session?.checkout_id ?? session?.session_id ?? '',
    cart_id: session?.cart_id ?? '',
    status: session?.status ?? 'pending',
    payment_intent_id: session?.payment_intent_id,
  };
}

function normalizeOrder(order: any): Order {
  return {
    ...order,
    order_id: order?.order_id ?? '',
    buyer_person_id: order?.buyer_person_id ?? order?.person_id ?? '',
    status: order?.status ?? 'pending',
    total_cents:
      order?.total_cents !== undefined && order?.total_cents !== null
        ? toNumber(order.total_cents)
        : usdToCents(order?.total_usd),
    ordered_at: order?.ordered_at ?? order?.created_at ?? '',
  };
}

function isAuthOrNetworkError(error: unknown): boolean {
  if (error instanceof ApiRequestError) {
    return error.statusCode === 401 || error.statusCode === 403;
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return (
      message.includes('failed to fetch') ||
      message.includes('network') ||
      message.includes('auth_required') ||
      message.includes('bearer token required')
    );
  }
  return false;
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function demoMasterAssetsRaw(): any[] {
  return [
    {
      master_id: 'master_demo_001',
      title: 'Aster Drift',
      creator_person_id: 'artist_demo_1',
      era_id: 'contemporary',
      state: 'active',
      lifecycle_phase: 'market',
      fingerprint_hash: 'demo_hash_001',
      asset_digest: 'demo_digest_001',
      asset_kind: 'painting',
      is_certified: true,
      created_at: isoHoursAgo(720),
      updated_at: isoHoursAgo(12),
      artist_name: 'Ari Chen',
      edition_count: 25,
      token_count: 18,
    },
    {
      master_id: 'master_demo_002',
      title: 'Glass Meridian',
      creator_person_id: 'artist_demo_2',
      era_id: 'contemporary',
      state: 'draft',
      lifecycle_phase: 'capture',
      fingerprint_hash: 'demo_hash_002',
      asset_digest: 'demo_digest_002',
      asset_kind: 'photography',
      is_certified: false,
      created_at: isoHoursAgo(480),
      updated_at: isoHoursAgo(48),
      artist_name: 'Maya Brooks',
      edition_count: 12,
      token_count: 0,
    },
    {
      master_id: 'master_demo_003',
      title: 'Obsidian Bloom',
      creator_person_id: 'artist_demo_3',
      era_id: 'modern',
      state: 'active',
      lifecycle_phase: 'distribution',
      fingerprint_hash: 'demo_hash_003',
      asset_digest: 'demo_digest_003',
      asset_kind: 'mixed_media',
      is_certified: true,
      created_at: isoHoursAgo(960),
      updated_at: isoHoursAgo(72),
      artist_name: 'Nolan Diaz',
      edition_count: 50,
      token_count: 41,
    },
    {
      master_id: 'master_demo_004',
      title: 'Helix Sun',
      creator_person_id: 'artist_demo_4',
      era_id: 'modern',
      state: 'archived',
      lifecycle_phase: 'archive',
      fingerprint_hash: 'demo_hash_004',
      asset_digest: 'demo_digest_004',
      asset_kind: 'print',
      is_certified: true,
      created_at: isoHoursAgo(2000),
      updated_at: isoHoursAgo(300),
      artist_name: 'Iris Vega',
      edition_count: 8,
      token_count: 8,
    },
    {
      master_id: 'master_demo_005',
      title: 'Northern Relay',
      creator_person_id: 'artist_demo_5',
      era_id: 'contemporary',
      state: 'active',
      lifecycle_phase: 'market',
      fingerprint_hash: 'demo_hash_005',
      asset_digest: 'demo_digest_005',
      asset_kind: 'painting',
      is_certified: true,
      created_at: isoHoursAgo(240),
      updated_at: isoHoursAgo(6),
      artist_name: 'Jules Patel',
      edition_count: 30,
      token_count: 26,
    },
    {
      master_id: 'master_demo_006',
      title: 'Quiet Vector',
      creator_person_id: 'artist_demo_6',
      era_id: 'modern',
      state: 'draft',
      lifecycle_phase: 'capture',
      fingerprint_hash: 'demo_hash_006',
      asset_digest: 'demo_digest_006',
      asset_kind: 'digital',
      is_certified: false,
      created_at: isoHoursAgo(96),
      updated_at: isoHoursAgo(2),
      artist_name: 'Soren Kim',
      edition_count: 100,
      token_count: 0,
    },
  ];
}

function demoMasterAssets(): MasterAsset[] {
  return demoMasterAssetsRaw().map((row) => normalizeMasterAsset(row));
}

function demoCaptureSessions(): CaptureSession[] {
  const sessions: any[] = [
    {
      session_id: 'cap_demo_001',
      master_id: 'master_demo_001',
      photographer_person_id: 'tech_demo_1',
      session_type: 'museum_grade',
      status: 'pending_qc',
      started_at: isoHoursAgo(72),
      completed_at: null,
      created_at: isoHoursAgo(72),
      master_title: 'Aster Drift',
      artist_name: 'Ari Chen',
      lab_name: 'Primary Lab',
      scheduled_at: isoHoursAgo(80),
      file_count: 46,
    },
    {
      session_id: 'cap_demo_002',
      master_id: 'master_demo_002',
      photographer_person_id: 'tech_demo_2',
      session_type: 'standard',
      status: 'in_progress',
      started_at: isoHoursAgo(10),
      completed_at: null,
      created_at: isoHoursAgo(10),
      master_title: 'Glass Meridian',
      artist_name: 'Maya Brooks',
      lab_name: 'Primary Lab',
      scheduled_at: isoHoursAgo(14),
      file_count: 12,
    },
    {
      session_id: 'cap_demo_003',
      master_id: 'master_demo_003',
      photographer_person_id: 'tech_demo_3',
      session_type: 'museum_grade',
      status: 'approved',
      started_at: isoHoursAgo(140),
      completed_at: isoHoursAgo(138),
      created_at: isoHoursAgo(140),
      master_title: 'Obsidian Bloom',
      artist_name: 'Nolan Diaz',
      lab_name: 'Annex Lab',
      scheduled_at: isoHoursAgo(146),
      file_count: 58,
    },
    {
      session_id: 'cap_demo_004',
      master_id: 'master_demo_004',
      photographer_person_id: 'tech_demo_4',
      session_type: 'quick',
      status: 'failed',
      started_at: isoHoursAgo(36),
      completed_at: isoHoursAgo(35),
      created_at: isoHoursAgo(36),
      master_title: 'Helix Sun',
      artist_name: 'Iris Vega',
      lab_name: 'Annex Lab',
      scheduled_at: isoHoursAgo(40),
      file_count: 7,
    },
    {
      session_id: 'cap_demo_005',
      master_id: 'master_demo_005',
      photographer_person_id: 'tech_demo_5',
      session_type: 'standard',
      status: 'scheduled',
      started_at: isoHoursAgo(-8),
      completed_at: null,
      created_at: isoHoursAgo(2),
      master_title: 'Northern Relay',
      artist_name: 'Jules Patel',
      lab_name: 'Primary Lab',
      scheduled_at: isoHoursAgo(-8),
      file_count: 0,
    },
  ];
  return sessions as CaptureSession[];
}

const DEMO_LAB_QUEUE_STORAGE_KEY = 'arc_demo_lab_queue_v1';
let _demoLabQueueCache: any[] | null = null;

function cloneDemoRows(rows: any[]): any[] {
  return JSON.parse(JSON.stringify(rows));
}

function canUseLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function defaultDemoLabQueueRows(): any[] {
  return [
    {
      queue_id: 'queue_demo_001',
      print_order_id: 'order_demo_001',
      order_id: 'MO_001',
      master_id: 'master_demo_001',
      token_id: 'tok_demo_001',
      status: 'printed',
      print_type: 'museum_giclee',
      claimed_by: 'tech_demo_1',
      title: 'Aster Drift',
      customer_name: 'Ari Collector',
      created_at: isoHoursAgo(30),
      partner_name: 'Primary Lab',
    },
    {
      queue_id: 'queue_demo_002',
      print_order_id: 'order_demo_002',
      order_id: 'MO_002',
      master_id: 'master_demo_002',
      token_id: 'tok_demo_002',
      status: 'packed',
      print_type: 'archival_matte',
      claimed_by: 'tech_demo_2',
      title: 'Glass Meridian',
      customer_name: 'Nadia Park',
      created_at: isoHoursAgo(20),
      partner_name: 'Primary Lab',
    },
    {
      queue_id: 'queue_demo_003',
      print_order_id: 'order_demo_003',
      order_id: 'MO_003',
      master_id: 'master_demo_003',
      token_id: 'tok_demo_003',
      status: 'shipped',
      print_type: 'museum_giclee',
      claimed_by: 'tech_demo_3',
      title: 'Obsidian Bloom',
      customer_name: 'Liam Ortiz',
      tracking_number: '1Z999AA10123456784',
      created_at: isoHoursAgo(72),
      partner_name: 'Annex Lab',
    },
    {
      queue_id: 'queue_demo_004',
      print_order_id: 'order_demo_004',
      order_id: 'MO_004',
      master_id: 'master_demo_005',
      token_id: 'tok_demo_004',
      status: 'claimed',
      print_type: 'canvas',
      claimed_by: 'tech_demo_4',
      title: 'Northern Relay',
      customer_name: 'Emma Watts',
      created_at: isoHoursAgo(8),
      partner_name: 'Primary Lab',
    },
  ];
}

function readDemoLabQueueRows(): any[] {
  if (_demoLabQueueCache) {
    return cloneDemoRows(_demoLabQueueCache);
  }

  if (canUseLocalStorage()) {
    const raw = localStorage.getItem(DEMO_LAB_QUEUE_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          _demoLabQueueCache = parsed;
          return cloneDemoRows(parsed);
        }
      } catch {
        // Ignore malformed local cache and use defaults
      }
    }
  }

  const defaults = defaultDemoLabQueueRows();
  _demoLabQueueCache = defaults;
  if (canUseLocalStorage()) {
    localStorage.setItem(DEMO_LAB_QUEUE_STORAGE_KEY, JSON.stringify(defaults));
  }
  return cloneDemoRows(defaults);
}

function writeDemoLabQueueRows(rows: any[]): void {
  _demoLabQueueCache = cloneDemoRows(rows);
  if (canUseLocalStorage()) {
    localStorage.setItem(DEMO_LAB_QUEUE_STORAGE_KEY, JSON.stringify(_demoLabQueueCache));
  }
}

function demoLabQueueRows(): any[] {
  return readDemoLabQueueRows();
}

function demoLabQueue(): QueueItem[] {
  return demoLabQueueRows().map(normalizeQueueItem);
}

function demoLabQueueItem(queueId: string, statusOverride?: string, extra: Record<string, unknown> = {}): QueueItem {
  const rows = readDemoLabQueueRows();
  const base = rows.find((row) => row.queue_id === queueId) ?? rows[0];
  const updated = {
    ...base,
    ...(statusOverride ? { status: statusOverride } : {}),
    ...extra,
    updated_at: new Date().toISOString(),
  };
  const idx = rows.findIndex((row) => row.queue_id === queueId);
  if (idx >= 0) {
    rows[idx] = updated;
  } else {
    rows.push(updated);
  }
  writeDemoLabQueueRows(rows);
  return normalizeQueueItem(updated);
}

function demoTokens(): Token[] {
  const rows: any[] = [
    {
      token_id: 'tok_demo_001',
      master_id: 'master_demo_001',
      edition_number: 1,
      tier: 'original',
      owner_person_id: 'collector_demo_1',
      nft_status: 'minted',
      nft_token_id: '1001',
      nft_contract_address: '0xDemoContract001',
      blockchain_tx_hash: '0xabc001',
      chain: 'polygon',
      created_at: isoHoursAgo(600),
      master_title: 'Aster Drift',
      owner_name: 'Collector One',
      edition_total: 25,
    },
    {
      token_id: 'tok_demo_002',
      master_id: 'master_demo_001',
      edition_number: 2,
      tier: 'limited',
      owner_person_id: 'collector_demo_2',
      nft_status: 'minted',
      nft_token_id: '1002',
      nft_contract_address: '0xDemoContract001',
      blockchain_tx_hash: '0xabc002',
      chain: 'polygon',
      created_at: isoHoursAgo(590),
      master_title: 'Aster Drift',
      owner_name: 'Collector Two',
      edition_total: 25,
    },
    {
      token_id: 'tok_demo_003',
      master_id: 'master_demo_003',
      edition_number: 7,
      tier: 'open',
      owner_person_id: 'collector_demo_3',
      nft_status: 'minting',
      nft_token_id: null,
      nft_contract_address: null,
      chain: 'polygon',
      created_at: isoHoursAgo(48),
      master_title: 'Obsidian Bloom',
      owner_name: 'Pending Mint',
      edition_total: 50,
    },
    {
      token_id: 'tok_demo_004',
      master_id: 'master_demo_004',
      edition_number: 1,
      tier: 'digital',
      owner_person_id: null,
      nft_status: 'unminted',
      nft_token_id: null,
      nft_contract_address: null,
      chain: 'offchain',
      created_at: isoHoursAgo(24),
      master_title: 'Helix Sun',
      owner_name: 'Unassigned',
      edition_total: 8,
    },
  ];
  return rows.map((row) => normalizeToken(row));
}

function demoPrintOrders(): PrintOrder[] {
  const rows: any[] = [
    {
      order_id: 'ord_demo_001',
      master_id: 'master_demo_001',
      token_id: 'tok_demo_001',
      status: 'pending',
      print_type: 'giclee',
      assigned_partner_id: 'partner_demo_1',
      created_at: isoHoursAgo(30),
      customer_name: 'Ari Collector',
      total_cents: 129900,
      item_count: 1,
    },
    {
      order_id: 'ord_demo_002',
      master_id: 'master_demo_003',
      token_id: 'tok_demo_003',
      status: 'processing',
      print_type: 'museum',
      assigned_partner_id: 'partner_demo_2',
      created_at: isoHoursAgo(22),
      customer_name: 'Nadia Park',
      total_cents: 84500,
      item_count: 2,
    },
    {
      order_id: 'ord_demo_003',
      master_id: 'master_demo_004',
      token_id: 'tok_demo_004',
      status: 'shipped',
      print_type: 'framed',
      assigned_partner_id: 'partner_demo_1',
      created_at: isoHoursAgo(70),
      customer_name: 'Liam Ortiz',
      total_cents: 212400,
      item_count: 1,
    },
    {
      order_id: 'ord_demo_004',
      master_id: 'master_demo_005',
      token_id: 'tok_demo_002',
      status: 'delivered',
      print_type: 'canvas',
      assigned_partner_id: 'partner_demo_3',
      created_at: isoHoursAgo(190),
      customer_name: 'Emma Watts',
      total_cents: 99500,
      item_count: 1,
    },
  ];
  return rows.map((row) => normalizePrintOrder(row));
}

const DEMO_EAGLE_PRINT_STORAGE_KEY = 'arc_demo_eagle_print_v1';

type DemoEagleState = {
  presets: EaglePrintPreset[];
  jobs: EaglePrintJob[];
  itemsByJob: Record<string, EaglePrintJobItem[]>;
  outputsByJob: Record<string, EaglePrintOutput[]>;
  eventsByJob: Record<string, EaglePrintEvent[]>;
};

type EagleCreateJobInput = {
  printer_id: string;
  roll_width_in: 24 | 36 | 44;
  preset_id: string;
  allow_rotate_90?: boolean;
  gutter_in?: number;
  render_dpi?: number;
  priority?: number;
};

type EagleAddItemInput = {
  derivative_asset_id: string;
  derivative_sha256: string;
  final_w_in: number;
  final_h_in: number;
  qty?: number;
  title?: string;
  sku?: string;
};

let _demoEagleStateCache: DemoEagleState | null = null;

function demoChromaServices(): { services: ChromaServiceDTO[]; count: number } {
  const services: ChromaServiceDTO[] = [
    {
      service_id: 'svc_demo_museum',
      location_id: 'loc_demo_primary',
      name: 'Museum-Grade Capture',
      description: 'Full-spectrum, color-calibrated capture with 16-bit depth for archival-quality reproduction.',
      session_type: 'museum_grade',
      duration_minutes: 120,
      price_cents: 75000,
      currency: 'usd',
      status: 'active',
      max_artworks: 3,
    },
    {
      service_id: 'svc_demo_standard',
      location_id: 'loc_demo_primary',
      name: 'Standard Capture',
      description: 'Professional-grade digitization for editions and marketplace listings.',
      session_type: 'standard',
      duration_minutes: 60,
      price_cents: 35000,
      currency: 'usd',
      status: 'active',
      max_artworks: 5,
    },
    {
      service_id: 'svc_demo_quick',
      location_id: 'loc_demo_primary',
      name: 'Quick Scan',
      description: 'Rapid high-resolution scan for documentation and proofing.',
      session_type: 'quick_scan',
      duration_minutes: 30,
      price_cents: 15000,
      currency: 'usd',
      status: 'active',
      max_artworks: 10,
    },
  ];
  return { services, count: services.length };
}

function demoChromaBookings(): { bookings: any[]; pagination: { total: number; limit: number; offset: number } } {
  const bookings = [
    {
      booking_id: 'bk_demo_001',
      hold_id: 'hold_demo_001',
      person_id: 'person_demo_1',
      service_id: 'svc_demo_museum',
      resource_id: 'res_demo_1',
      slot_start: isoHoursAgo(-48),
      slot_end: isoHoursAgo(-46),
      status: 'confirmed',
      price_cents: 75000,
      currency: 'usd',
      service: { name: 'Museum-Grade Capture' },
    },
    {
      booking_id: 'bk_demo_002',
      hold_id: 'hold_demo_002',
      person_id: 'person_demo_2',
      service_id: 'svc_demo_standard',
      resource_id: 'res_demo_1',
      slot_start: isoHoursAgo(24),
      slot_end: isoHoursAgo(23),
      status: 'intake_complete',
      price_cents: 35000,
      currency: 'usd',
      service: { name: 'Standard Capture' },
    },
    {
      booking_id: 'bk_demo_003',
      hold_id: 'hold_demo_003',
      person_id: 'person_demo_3',
      service_id: 'svc_demo_standard',
      resource_id: 'res_demo_2',
      slot_start: isoHoursAgo(4),
      slot_end: isoHoursAgo(3),
      status: 'in_progress',
      price_cents: 35000,
      currency: 'usd',
      service: { name: 'Standard Capture' },
    },
    {
      booking_id: 'bk_demo_004',
      hold_id: 'hold_demo_004',
      person_id: 'person_demo_1',
      service_id: 'svc_demo_quick',
      resource_id: 'res_demo_1',
      slot_start: isoHoursAgo(72),
      slot_end: isoHoursAgo(71.5),
      status: 'completed',
      price_cents: 15000,
      currency: 'usd',
      service: { name: 'Quick Scan' },
    },
    {
      booking_id: 'bk_demo_005',
      hold_id: 'hold_demo_005',
      person_id: 'person_demo_4',
      service_id: 'svc_demo_museum',
      resource_id: 'res_demo_2',
      slot_start: isoHoursAgo(168),
      slot_end: isoHoursAgo(166),
      status: 'completed',
      price_cents: 75000,
      currency: 'usd',
      service: { name: 'Museum-Grade Capture' },
    },
  ];
  return { bookings, pagination: { total: bookings.length, limit: 200, offset: 0 } };
}

function demoPayoutDashboard(personId: string): PayoutDashboard {
  return {
    person_id: personId,
    connect_status: {
      connected: false,
      verification_state: 'not_started',
      onboarding_complete: false,
      payouts_enabled: false,
      charges_enabled: false,
    },
    earnings: {
      total_earned_usd: 4250.00,
      total_paid_usd: 2800.00,
      pending_balance_usd: 1450.00,
      pending_balance_cents: 145000,
    },
    payout_readiness: {
      eligible: false,
      reason: 'stripe_not_connected',
      minimum_cents: 2500,
    },
    recent_payouts: demoPayoutHistory().slice(0, 5),
    payout_schedule: 'manual',
  };
}

function demoPayoutHistory(): PayoutHistoryItem[] {
  return [
    {
      earning_id: 'earn_demo_001',
      artist_person_id: 'demo_artist',
      period_start: new Date(Date.now() - 30 * 86400000).toISOString(),
      period_end: new Date(Date.now() - 23 * 86400000).toISOString(),
      total_sales_usd: 1200.00,
      total_royalties_usd: 120.00,
      total_platform_fees_usd: 120.00,
      net_earnings_usd: 960.00,
      payout_status: 'paid',
      payout_date: new Date(Date.now() - 20 * 86400000).toISOString(),
      payout_reference: 'stripe:tr_demo_001',
      created_at: new Date(Date.now() - 22 * 86400000).toISOString(),
    },
    {
      earning_id: 'earn_demo_002',
      artist_person_id: 'demo_artist',
      period_start: new Date(Date.now() - 60 * 86400000).toISOString(),
      period_end: new Date(Date.now() - 53 * 86400000).toISOString(),
      total_sales_usd: 2300.00,
      total_royalties_usd: 230.00,
      total_platform_fees_usd: 230.00,
      net_earnings_usd: 1840.00,
      payout_status: 'paid',
      payout_date: new Date(Date.now() - 50 * 86400000).toISOString(),
      payout_reference: 'stripe:tr_demo_002',
      created_at: new Date(Date.now() - 52 * 86400000).toISOString(),
    },
    {
      earning_id: 'earn_demo_003',
      artist_person_id: 'demo_artist',
      period_start: new Date(Date.now() - 7 * 86400000).toISOString(),
      period_end: new Date().toISOString(),
      total_sales_usd: 450.00,
      total_royalties_usd: 45.00,
      total_platform_fees_usd: 45.00,
      net_earnings_usd: 360.00,
      payout_status: 'pending',
      created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
  ];
}

// ---------------------------------------------------------------------------
// Dispute, Reconciliation & Freeze demo data
// ---------------------------------------------------------------------------

function demoDisputes() {
  return {
    disputes: [
      { dispute_id: 'dsp_001', stripe_dispute_id: 'dp_3MqLmR2eZvKY', order_id: 'ord_a1b2', payment_intent_id: 'pi_abc1', charge_id: 'ch_001', amount_cents: 45000, currency: 'usd', reason: 'fraudulent', status: 'needs_response', evidence_due_by: new Date(Date.now() + 5 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 3 * 86400000).toISOString(), updated_at: new Date(Date.now() - 3 * 86400000).toISOString() },
      { dispute_id: 'dsp_002', stripe_dispute_id: 'dp_4NrMnS3fWaLZ', order_id: 'ord_c3d4', payment_intent_id: 'pi_abc2', charge_id: 'ch_002', amount_cents: 12500, currency: 'usd', reason: 'product_not_received', status: 'under_review', evidence_due_by: new Date(Date.now() + 12 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 7 * 86400000).toISOString(), updated_at: new Date(Date.now() - 2 * 86400000).toISOString() },
      { dispute_id: 'dsp_003', stripe_dispute_id: 'dp_5OsNpT4gXbMA', order_id: 'ord_e5f6', payment_intent_id: 'pi_abc3', charge_id: 'ch_003', amount_cents: 89900, currency: 'usd', reason: 'duplicate', status: 'needs_response', evidence_due_by: new Date(Date.now() + 2 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 1 * 86400000).toISOString(), updated_at: new Date(Date.now() - 1 * 86400000).toISOString() },
      { dispute_id: 'dsp_004', stripe_dispute_id: 'dp_6PtOqU5hYcNB', order_id: 'ord_g7h8', payment_intent_id: 'pi_abc4', charge_id: 'ch_004', amount_cents: 25000, currency: 'usd', reason: 'general', status: 'won', evidence_due_by: null, funds_withdrawn: false, won: 1, resolved_at: new Date(Date.now() - 15 * 86400000).toISOString(), stripe_dispute_data: null, notes: 'Evidence accepted', created_at: new Date(Date.now() - 30 * 86400000).toISOString(), updated_at: new Date(Date.now() - 15 * 86400000).toISOString() },
      { dispute_id: 'dsp_005', stripe_dispute_id: 'dp_7QuPrV6iZdOC', order_id: 'ord_i9j0', payment_intent_id: 'pi_abc5', charge_id: 'ch_005', amount_cents: 67500, currency: 'usd', reason: 'credit_not_processed', status: 'lost', evidence_due_by: null, funds_withdrawn: true, won: 0, resolved_at: new Date(Date.now() - 10 * 86400000).toISOString(), stripe_dispute_data: null, notes: 'Insufficient evidence', created_at: new Date(Date.now() - 25 * 86400000).toISOString(), updated_at: new Date(Date.now() - 10 * 86400000).toISOString() },
      { dispute_id: 'dsp_006', stripe_dispute_id: 'dp_8RvQsW7jAePD', order_id: 'ord_k1l2', payment_intent_id: 'pi_abc6', charge_id: 'ch_006', amount_cents: 33000, currency: 'usd', reason: 'subscription_canceled', status: 'warning_needs_response', evidence_due_by: new Date(Date.now() + 1 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 5 * 86400000).toISOString(), updated_at: new Date(Date.now() - 1 * 86400000).toISOString() },
    ],
    stats: { total: 6, pending: 3, won: 1, lost: 1, total_amount_cents: 272900 },
  };
}

function demoReconciliations() {
  const records = [];
  for (let i = 0; i < 10; i++) {
    const date = new Date(Date.now() - i * 86400000);
    const variance = i === 2 ? 5200 : i === 5 ? -150 : 0;
    records.push({
      reconciliation_id: `rec_${String(i).padStart(3, '0')}`,
      reconciliation_date: date.toISOString().split('T')[0],
      stripe_available_balance_cents: 2500000 + i * 10000,
      stripe_pending_balance_cents: 350000 - i * 5000,
      stripe_connect_reserved_cents: 75000,
      stripe_total_balance_cents: 2925000 + i * 5000,
      ledger_balance_cents: 2925000 + i * 5000 + variance,
      variance_cents: variance,
      variance_percentage: variance === 0 ? 0 : (variance / (2925000 + i * 5000)) * 100,
      variance_acceptable: Math.abs(variance) < 100,
      status: (variance === 0 ? 'matched' : Math.abs(variance) < 100 ? 'matched' : i === 5 ? 'resolved' : 'variance') as 'matched' | 'variance' | 'resolved',
      resolved_at: i === 5 ? new Date(Date.now() - 4 * 86400000).toISOString() : null,
      resolved_by: i === 5 ? 'ops_admin' : null,
      notes: i === 5 ? 'Timing difference on pending transfer' : null,
      stripe_balance_snapshot: {},
      created_at: date.toISOString(),
    });
  }
  return records;
}

function demoStalePayouts() {
  return [
    { payout_id: 'pay_stale_001', person_id: 'person_art_01', amount_usd: 450.00, status: 'processing', executed_at: new Date(Date.now() - 48 * 3600000).toISOString(), created_at: new Date(Date.now() - 50 * 3600000).toISOString() },
    { payout_id: 'pay_stale_002', person_id: 'person_art_02', amount_usd: 125.00, status: 'processing', executed_at: new Date(Date.now() - 30 * 3600000).toISOString(), created_at: new Date(Date.now() - 32 * 3600000).toISOString() },
  ];
}

function demoActiveFreezes() {
  return [
    { freeze_id: 'frz_001', person_id: 'person_art_01', reason: 'refund_clawback' as const, trigger_event_id: 're_abc123', trigger_order_id: 'ord_x1', amount_cents: 45000, status: 'active' as const, created_at: new Date(Date.now() - 2 * 86400000).toISOString(), lifted_at: null, lifted_by: null, notes: 'Refund clawback — buyer disputed purchase', artist_name: 'Elena Voss' },
    { freeze_id: 'frz_002', person_id: 'person_art_02', reason: 'dispute_loss' as const, trigger_event_id: 'dp_def456', trigger_order_id: 'ord_x2', amount_cents: 89900, status: 'active' as const, created_at: new Date(Date.now() - 5 * 86400000).toISOString(), lifted_at: null, lifted_by: null, notes: 'Dispute lost — fraudulent charge', artist_name: 'Marco Chen' },
    { freeze_id: 'frz_003', person_id: 'person_art_03', reason: 'compliance_hold' as const, trigger_event_id: 'comp_789', trigger_order_id: null, amount_cents: 120000, status: 'active' as const, created_at: new Date(Date.now() - 10 * 86400000).toISOString(), lifted_at: null, lifted_by: null, notes: 'KYC documents under review', artist_name: 'Aisha Patel' },
    { freeze_id: 'frz_004', person_id: 'person_art_04', reason: 'manual' as const, trigger_event_id: 'manual_001', trigger_order_id: null, amount_cents: 35000, status: 'active' as const, created_at: new Date(Date.now() - 1 * 86400000).toISOString(), lifted_at: null, lifted_by: null, notes: 'Suspicious activity review', artist_name: 'Tomoko Sato' },
  ];
}

function demoRandomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

function demoRandomHex(length: number): string {
  const chars = 'abcdef0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]!;
  }
  return out;
}

function defaultDemoEaglePresets(): EaglePrintPreset[] {
  return [
    {
      preset_id: 'P9570|HAHN_PR308|HQ|REL',
      printer_model: 'Epson P9570',
      paper_vendor: 'Hahnemuhle',
      paper_name: 'Photo Rag 308',
      gsm: 308,
      roll_widths_csv: '24,36,44',
      quality_mode: 'HQ',
      resolution_dpi: 300,
      rendering_intent: 'RELATIVE',
      black_point_comp: 1,
      printable_margin_each_side_in: 0.25,
      icc_profile_id: 'HAHN_PR308_P9570_v1',
      hotfolder_key: 'P9570_HAHN_PR308_HQ_REL',
      is_active: 1,
      created_at: isoHoursAgo(720),
    },
    {
      preset_id: 'P9570|SOMERSET_VEL|HQ|REL',
      printer_model: 'Epson P9570',
      paper_vendor: 'Somerset',
      paper_name: 'Velvet Enhanced',
      gsm: 255,
      roll_widths_csv: '24,36,44',
      quality_mode: 'HQ',
      resolution_dpi: 300,
      rendering_intent: 'RELATIVE',
      black_point_comp: 1,
      printable_margin_each_side_in: 0.25,
      icc_profile_id: 'SOMERSET_VEL_P9570_v1',
      hotfolder_key: 'P9570_SOMERSET_VEL_HQ_REL',
      is_active: 1,
      created_at: isoHoursAgo(710),
    },
    {
      preset_id: 'P9570|MOAB_ENT|HQ|REL',
      printer_model: 'Epson P9570',
      paper_vendor: 'Moab',
      paper_name: 'Entrada Rag Bright',
      gsm: 300,
      roll_widths_csv: '24,36,44',
      quality_mode: 'HQ',
      resolution_dpi: 300,
      rendering_intent: 'RELATIVE',
      black_point_comp: 1,
      printable_margin_each_side_in: 0.25,
      icc_profile_id: 'MOAB_ENT_P9570_v1',
      hotfolder_key: 'P9570_MOAB_ENT_HQ_REL',
      is_active: 1,
      created_at: isoHoursAgo(700),
    },
  ];
}

function defaultDemoEagleState(): DemoEagleState {
  return {
    presets: defaultDemoEaglePresets(),
    jobs: [],
    itemsByJob: {},
    outputsByJob: {},
    eventsByJob: {},
  };
}

function cloneDemoEagleState(state: DemoEagleState): DemoEagleState {
  return JSON.parse(JSON.stringify(state));
}

function readDemoEagleState(): DemoEagleState {
  if (_demoEagleStateCache) {
    return cloneDemoEagleState(_demoEagleStateCache);
  }

  if (canUseLocalStorage()) {
    const raw = localStorage.getItem(DEMO_EAGLE_PRINT_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          _demoEagleStateCache = {
            presets: Array.isArray(parsed.presets) ? parsed.presets : defaultDemoEaglePresets(),
            jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
            itemsByJob: parsed.itemsByJob && typeof parsed.itemsByJob === 'object' ? parsed.itemsByJob : {},
            outputsByJob: parsed.outputsByJob && typeof parsed.outputsByJob === 'object' ? parsed.outputsByJob : {},
            eventsByJob: parsed.eventsByJob && typeof parsed.eventsByJob === 'object' ? parsed.eventsByJob : {},
          } as DemoEagleState;
          return cloneDemoEagleState(_demoEagleStateCache);
        }
      } catch {
        // Ignore malformed local cache and use defaults
      }
    }
  }

  const defaults = defaultDemoEagleState();
  _demoEagleStateCache = defaults;
  if (canUseLocalStorage()) {
    localStorage.setItem(DEMO_EAGLE_PRINT_STORAGE_KEY, JSON.stringify(defaults));
  }
  return cloneDemoEagleState(defaults);
}

function writeDemoEagleState(state: DemoEagleState): void {
  _demoEagleStateCache = cloneDemoEagleState(state);
  if (canUseLocalStorage()) {
    localStorage.setItem(DEMO_EAGLE_PRINT_STORAGE_KEY, JSON.stringify(_demoEagleStateCache));
  }
}

function demoEagleFindJob(state: DemoEagleState, jobId: string): EaglePrintJob {
  const job = state.jobs.find((row) => row.eagle_print_job_id === jobId);
  if (!job) {
    throw new Error(`Job '${jobId}' not found`);
  }
  return job;
}

function demoEagleInsertEvent(
  state: DemoEagleState,
  jobId: string,
  eventType: string,
  payload?: Record<string, unknown>,
): EaglePrintEvent {
  const event: EaglePrintEvent = {
    eagle_print_event_id: demoRandomId('evt'),
    eagle_print_job_id: jobId,
    event_type: eventType,
    actor: 'demo:operator',
    event_payload_json: payload ? JSON.stringify(payload) : null,
    created_at: new Date().toISOString(),
  };
  const existing = state.eventsByJob[jobId] ?? [];
  state.eventsByJob[jobId] = [...existing, event];
  return event;
}

function demoEagleTransitionJob(state: DemoEagleState, jobId: string, to: EaglePrintJobStatus): EaglePrintJob {
  const job = demoEagleFindJob(state, jobId);
  const from = job.status;
  job.status = to;
  job.updated_at = new Date().toISOString();
  demoEagleInsertEvent(state, jobId, 'STATUS_CHANGE', { from, to });
  return job;
}

function demoEaglePresets(params?: { active_only?: boolean; printer_model?: string }): EaglePrintPreset[] {
  let presets = readDemoEagleState().presets;
  if (params?.active_only !== false) {
    presets = presets.filter((p) => p.is_active === 1);
  }
  if (params?.printer_model) {
    presets = presets.filter((p) => p.printer_model === params.printer_model);
  }
  return presets;
}

function demoEagleCreateJob(body: EagleCreateJobInput): EaglePrintJob {
  const state = readDemoEagleState();
  const preset = state.presets.find((p) => p.preset_id === body.preset_id && p.is_active === 1);
  if (!preset) {
    throw new Error(`Preset '${body.preset_id}' not found or not active`);
  }
  const allowedRolls = preset.roll_widths_csv.split(',').map((raw) => Number(raw.trim()));
  if (!allowedRolls.includes(body.roll_width_in)) {
    throw new Error(`Roll width ${body.roll_width_in}" not supported by preset '${body.preset_id}'`);
  }

  const now = new Date().toISOString();
  const job: EaglePrintJob = {
    eagle_print_job_id: demoRandomId('eagle_demo'),
    status: 'DRAFT',
    priority: body.priority ?? 0,
    printer_id: body.printer_id,
    roll_width_in: body.roll_width_in,
    preset_id: body.preset_id,
    allow_rotate_90: body.allow_rotate_90 === false ? 0 : 1,
    gutter_in: body.gutter_in ?? 0.25,
    edge_margin_in: preset.printable_margin_each_side_in ?? 0.25,
    crop_marks_required: 1,
    labels_required: 1,
    label_font: 'Helvetica',
    label_font_size_pt: 10,
    label_zone_h_in: 0.5,
    output_format: 'TIFF',
    render_dpi: body.render_dpi ?? preset.resolution_dpi ?? 300,
    include_header_strip: 0,
    header_strip_h_in: 0,
    idempotency_key: demoRandomId('idem'),
    layout_hash: null,
    output_hash: null,
    layout_plan_json: null,
    created_by: 'demo:operator',
    claimed_by: null,
    created_at: now,
    claimed_at: null,
    updated_at: now,
  };

  state.jobs = [job, ...state.jobs];
  state.itemsByJob[job.eagle_print_job_id] = [];
  state.outputsByJob[job.eagle_print_job_id] = [];
  state.eventsByJob[job.eagle_print_job_id] = [];
  demoEagleInsertEvent(state, job.eagle_print_job_id, 'JOB_CREATED', { status: 'DRAFT' });
  writeDemoEagleState(state);
  return job;
}

function demoEagleListJobs(params?: { status?: string; printer_id?: string; limit?: number; offset?: number }) {
  const state = readDemoEagleState();
  let jobs = [...state.jobs];

  if (params?.status) {
    jobs = jobs.filter((row) => row.status === params.status);
  }
  if (params?.printer_id) {
    jobs = jobs.filter((row) => row.printer_id === params.printer_id);
  }

  jobs.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.created_at.localeCompare(b.created_at);
  });

  const total = jobs.length;
  const offset = Math.max(params?.offset ?? 0, 0);
  const limit = Math.min(Math.max(params?.limit ?? 50, 1), 200);
  return { jobs: jobs.slice(offset, offset + limit), total };
}

function demoEagleGetJob(jobId: string) {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  return {
    job,
    items: state.itemsByJob[jobId] ?? [],
    outputs: state.outputsByJob[jobId] ?? [],
  };
}

function demoEagleAddItems(jobId: string, items: EagleAddItemInput[]): EaglePrintJobItem[] {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'DRAFT') {
    throw new Error(`Cannot add items: job status is '${job.status}', must be DRAFT`);
  }

  const now = new Date().toISOString();
  const existing = state.itemsByJob[jobId] ?? [];
  const createdItems = items.map((item) => ({
    eagle_print_job_item_id: demoRandomId('item'),
    eagle_print_job_id: jobId,
    artist_id: null,
    artwork_id: null,
    master_asset_id: null,
    derivative_asset_id: item.derivative_asset_id,
    derivative_sha256: item.derivative_sha256,
    qty: item.qty ?? 1,
    final_w_in: item.final_w_in,
    final_h_in: item.final_h_in,
    sku: item.sku ?? null,
    title: item.title ?? null,
    notes: null,
    created_at: now,
  })) satisfies EaglePrintJobItem[];

  state.itemsByJob[jobId] = [...existing, ...createdItems];
  demoEagleInsertEvent(state, jobId, 'ITEMS_ADDED', {
    count: createdItems.length,
    item_ids: createdItems.map((row) => row.eagle_print_job_item_id),
  });
  job.updated_at = now;
  writeDemoEagleState(state);
  return state.itemsByJob[jobId] ?? [];
}

function demoEagleCommit(jobId: string): EaglePrintJob {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'DRAFT') {
    throw new Error(`Invalid transition: ${job.status} → COMMITTED`);
  }
  const items = state.itemsByJob[jobId] ?? [];
  if (items.length === 0) {
    throw new Error('Cannot commit: job has no items');
  }
  job.idempotency_key = demoRandomHex(64);
  const next = demoEagleTransitionJob(state, jobId, 'COMMITTED');
  writeDemoEagleState(state);
  return next;
}

function demoEagleImpose(jobId: string) {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'COMMITTED' && job.status !== 'IMPOSED') {
    throw new Error(`Job must be COMMITTED or IMPOSED, got ${job.status}`);
  }
  const items = state.itemsByJob[jobId] ?? [];
  if (items.length === 0) {
    throw new Error('No items in job');
  }

  const flatTiles = items.flatMap((item) => {
    const qty = Math.max(item.qty, 1);
    return Array.from({ length: qty }, (_, idx) => ({
      item,
      qtyIndex: idx + 1,
    }));
  });

  const contentWidthIn = Math.max(job.roll_width_in - (2 * job.edge_margin_in), 0.1);
  const usedHeightIn = flatTiles.reduce((sum, tile) => sum + tile.item.final_h_in + job.gutter_in, 0);
  const rollLengthIn = Math.max(usedHeightIn + (job.include_header_strip ? job.header_strip_h_in : 0), 1);
  const wastePercent = Math.max(0, Math.min(95, 8 + (flatTiles.length * 1.5)));
  const layoutHash = demoRandomHex(64);

  let yCursor = job.include_header_strip ? job.header_strip_h_in : 0;
  const tiles = flatTiles.map((tile, index) => {
    const y = yCursor;
    yCursor += tile.item.final_h_in + job.gutter_in;
    return {
      tile_id: `tile_${index + 1}`,
      print_job_item_id: tile.item.eagle_print_job_item_id,
      derivative_asset_id: tile.item.derivative_asset_id,
      derivative_sha256: tile.item.derivative_sha256,
      qty_index: tile.qtyIndex,
      rotation_deg: 0,
      x_in: job.edge_margin_in,
      y_in: y,
      trim_w_in: tile.item.final_w_in,
      trim_h_in: tile.item.final_h_in,
      pack_box_in: { w_in: tile.item.final_w_in, h_in: tile.item.final_h_in },
      label: {
        text: tile.item.title ?? tile.item.derivative_asset_id,
        x_in: job.edge_margin_in,
        y_in: y + tile.item.final_h_in,
        w_in: tile.item.final_w_in,
        h_in: job.label_zone_h_in,
      },
      crop_marks: {
        style: 'corner',
        mark_len_in: 0.2,
        stroke_pt: 0.5,
        offset_in: 0.05,
      },
    };
  });

  job.layout_hash = layoutHash;
  job.layout_plan_json = JSON.stringify({
    layout_plan_version: '1.0',
    impose_algo_version: 'demo-v1',
    print_job_id: jobId,
    printer_id: job.printer_id,
    roll_width_in: job.roll_width_in,
    preset_id: job.preset_id,
    policy: {
      allow_rotate_90: job.allow_rotate_90 === 1,
      gutter_in: job.gutter_in,
      printable_margin_each_side_in: job.edge_margin_in,
      render_dpi: job.render_dpi,
      crop_marks_required: true,
      labels_required: true,
      label_zone_h_in: job.label_zone_h_in,
      include_header_strip: job.include_header_strip === 1,
      header_strip_h_in: job.header_strip_h_in,
    },
    computed: {
      content_width_in: contentWidthIn,
      roll_length_in: rollLengthIn,
      used_height_in: usedHeightIn,
      waste_percent: wastePercent,
      estimated_cuts: flatTiles.length * 4,
      layout_hash: layoutHash,
    },
    tiles,
  });
  const transitioned = job.status === 'COMMITTED'
    ? demoEagleTransitionJob(state, jobId, 'IMPOSED')
    : job;
  transitioned.updated_at = new Date().toISOString();
  writeDemoEagleState(state);
  return {
    job: transitioned,
    layout_hash: layoutHash,
    metrics: {
      content_width_in: contentWidthIn,
      roll_length_in: rollLengthIn,
      used_height_in: usedHeightIn,
      waste_percent: wastePercent,
      estimated_cuts: flatTiles.length * 4,
      layout_hash: layoutHash,
    },
  };
}

function demoEagleRender(jobId: string) {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'IMPOSED') {
    throw new Error(`Job must be IMPOSED, got ${job.status}`);
  }
  const version = (state.outputsByJob[jobId]?.length ?? 0) + 1;
  const outputSha = demoRandomHex(64);
  const plan = job.layout_plan_json ? JSON.parse(job.layout_plan_json) : null;
  const output: EaglePrintOutput = {
    eagle_print_output_id: demoRandomId('out'),
    eagle_print_job_id: jobId,
    version,
    output_path: `/tmp/eagle/demo/${jobId}_v${version}.tif`,
    output_sha256: outputSha,
    roll_length_in: Number(plan?.computed?.roll_length_in ?? 100),
    waste_percent: Number(plan?.computed?.waste_percent ?? 12),
    num_tiles: Number(plan?.tiles?.length ?? 0),
    estimated_cuts: Number(plan?.computed?.estimated_cuts ?? 0),
    created_at: new Date().toISOString(),
  };

  state.outputsByJob[jobId] = [...(state.outputsByJob[jobId] ?? []), output];
  job.output_hash = outputSha;
  const transitioned = demoEagleTransitionJob(state, jobId, 'RENDERED');
  writeDemoEagleState(state);
  return {
    job: transitioned,
    render: {
      output_path: output.output_path,
      output_sha256: output.output_sha256,
      roll_length_in: output.roll_length_in,
      waste_percent: output.waste_percent,
      num_tiles: output.num_tiles,
      estimated_cuts: output.estimated_cuts,
      render_dpi: job.render_dpi,
    },
  };
}

function demoEagleSubmit(jobId: string, body: {
  target_print_server: string;
  confirm_roll_width_in: number;
  confirm_paper_loaded: boolean;
  override_roll_mismatch?: boolean;
}): EaglePrintJob {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'RENDERED') {
    throw new Error(`Invalid transition: ${job.status} → SUBMITTED`);
  }
  if (!body.confirm_paper_loaded) {
    throw new Error('Must confirm paper is loaded');
  }
  if (body.confirm_roll_width_in !== job.roll_width_in && !body.override_roll_mismatch) {
    throw new Error('Roll width mismatch');
  }

  // In demo mode we fast-forward through print agent states so QC controls are testable end-to-end.
  demoEagleTransitionJob(state, jobId, 'SUBMITTED');
  demoEagleTransitionJob(state, jobId, 'SPOOLING');
  demoEagleTransitionJob(state, jobId, 'PRINTING');
  const transitioned = demoEagleTransitionJob(state, jobId, 'QC');
  writeDemoEagleState(state);
  return transitioned;
}

function demoEagleCancel(jobId: string): EaglePrintJob {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status === 'CLOSED' || job.status === 'CANCELED') {
    return job;
  }
  const transitioned = demoEagleTransitionJob(state, jobId, 'CANCELED');
  writeDemoEagleState(state);
  return transitioned;
}

function demoEagleQcPass(jobId: string): EaglePrintJob {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'QC') {
    throw new Error(`Invalid transition: ${job.status} → CLOSED`);
  }
  const transitioned = demoEagleTransitionJob(state, jobId, 'CLOSED');
  writeDemoEagleState(state);
  return transitioned;
}

function demoEagleQcFail(jobId: string, action?: string): EaglePrintJob {
  const state = readDemoEagleState();
  const job = demoEagleFindJob(state, jobId);
  if (job.status !== 'QC') {
    throw new Error(`Invalid transition: ${job.status} → FAILED`);
  }
  const transitioned = demoEagleTransitionJob(state, jobId, 'FAILED');
  if (action) {
    demoEagleInsertEvent(state, jobId, 'QC_FAIL_ACTION', { action });
  }
  writeDemoEagleState(state);
  return transitioned;
}

function demoEagleEvents(jobId: string): EaglePrintEvent[] {
  const state = readDemoEagleState();
  const events = state.eventsByJob[jobId];
  return Array.isArray(events) ? events : [];
}

function buildSeedSimulationItems(count: number): EagleAddItemInput[] {
  const templates = [
    { title: 'Aster Drift', sku: 'SKU-ASTER-16X20', final_w_in: 16, final_h_in: 20 },
    { title: 'Glass Meridian', sku: 'SKU-GLASS-24X30', final_w_in: 24, final_h_in: 30 },
    { title: 'Obsidian Bloom', sku: 'SKU-OBSIDIAN-18X24', final_w_in: 18, final_h_in: 24 },
    { title: 'Northern Relay', sku: 'SKU-NORTHERN-20X20', final_w_in: 20, final_h_in: 20 },
    { title: 'Quiet Vector', sku: 'SKU-QUIET-12X16', final_w_in: 12, final_h_in: 16 },
  ];

  const safeCount = Math.min(Math.max(Math.trunc(count) || 3, 1), 12);
  const seeded: EagleAddItemInput[] = [];
  for (let i = 0; i < safeCount; i++) {
    const t = templates[i % templates.length]!;
    seeded.push({
      derivative_asset_id: `sim_deriv_${demoRandomId(String(i + 1))}`,
      derivative_sha256: demoRandomHex(64),
      final_w_in: t.final_w_in,
      final_h_in: t.final_h_in,
      qty: i % 3 === 0 ? 2 : 1,
      title: t.title,
      sku: t.sku,
    });
  }
  return seeded;
}

function demoQualityThresholds() {
  return {
    thresholds: [
      { threshold_id: 'qt_1', tier: 'museum', min_quality_score: 0.95, description: 'Archival color accuracy and exceptional sharpness.' },
      { threshold_id: 'qt_2', tier: 'gallery', min_quality_score: 0.88, description: 'Strong dynamic range and calibrated capture profile.' },
      { threshold_id: 'qt_3', tier: 'professional', min_quality_score: 0.8, description: 'Production-ready for most edition workflows.' },
      { threshold_id: 'qt_4', tier: 'standard', min_quality_score: 0.7, description: 'Acceptable for standard reproductions.' },
      { threshold_id: 'qt_5', tier: 'basic', min_quality_score: 0.0, description: 'Below preferred threshold; recapture recommended.' },
    ],
  };
}

function demoQualityTierDistribution() {
  return {
    total_assets: 48,
    distribution: [
      { tier: 'museum', count: 8, percentage: 16.7 },
      { tier: 'gallery', count: 14, percentage: 29.2 },
      { tier: 'professional', count: 15, percentage: 31.3 },
      { tier: 'standard', count: 9, percentage: 18.8 },
      { tier: 'basic', count: 2, percentage: 4.2 },
    ],
  };
}

function demoQualityStats(days: number) {
  return {
    period_days: days,
    avg_score: 0.864,
    total_scored: 48,
    tier_breakdown: {
      museum: 8,
      gallery: 14,
      professional: 15,
      standard: 9,
      basic: 2,
    },
  };
}

function normalizeActor(payload: any, fallbackPersonId = ''): Actor {
  const actor = asRecord(payload?.actor) ?? {};
  const person = asRecord(payload?.person) ?? {};

  const actorPersonId =
    (typeof actor.person_id === 'string' && actor.person_id) ||
    (typeof actor.actor_person_id === 'string' && actor.actor_person_id) ||
    (typeof person.person_id === 'string' && person.person_id) ||
    fallbackPersonId;

  const identityType =
    (typeof person.identity_type === 'string' && person.identity_type) ||
    (typeof actor.identity_type === 'string' && actor.identity_type) ||
    ((Array.isArray(actor.roles) && typeof actor.roles[0] === 'string') ? actor.roles[0] : 'collector');

  return {
    actor_person_id: actorPersonId,
    identity_type: identityType as Actor['identity_type'],
    full_name:
      (typeof person.full_name === 'string' && person.full_name) ||
      (typeof actor.full_name === 'string' && actor.full_name) ||
      actorPersonId,
    email:
      (typeof actor.email === 'string' && actor.email) ||
      (typeof person.email === 'string' && person.email) ||
      '',
    caps: Array.isArray(actor.caps) ? actor.caps : (Array.isArray(payload?.caps_granted) ? payload.caps_granted : []),
  };
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, signal } = opts;
  const retryEnabled = opts.retry !== false;
  const timeoutMs = opts.timeout ?? _defaultTimeout;
  const unwrapData = opts.unwrapData !== false;

  // Generate a unique request ID for tracing
  const requestId = crypto.randomUUID();

  const reqHeaders: Record<string, string> = {
    'Accept': 'application/json',
    'X-Request-Id': requestId,
    // Node.js 22.10.x (undici) has a TransformStream teardown bug that fires
    // after a compressed response body is fully consumed.  Disabling
    // content-encoding negotiation for Node-side fetches avoids the faulty
    // decompression path entirely.  Browsers override this header themselves
    // so client-side calls are unaffected.
    'Accept-Encoding': 'identity',
    ...headers,
  };

  if (body && !(body instanceof FormData)) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  // Session mode: inject CSRF header on mutations, skip Bearer
  if (_sessionMode) {
    if (method !== 'GET' && method !== 'HEAD') {
      const csrf = getCsrfTokenFromCookie();
      if (csrf) reqHeaders['X-CSRF-Token'] = csrf;
    }
  } else if (!opts.public && _accessToken) {
    reqHeaders['Authorization'] = `Bearer ${_accessToken}`;
  }

  const serializedBody =
    body instanceof FormData ? body : body ? JSON.stringify(body) : undefined;

  // --- Helper to execute a single fetch with timeout ---
  async function doFetch(hdrs: Record<string, string>): Promise<Response> {
    const controller = new AbortController();
    // Link caller's signal so external abort also cancels
    if (signal) {
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
      }
    }

    const timer = setTimeout(() => {
      controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    try {
      return await fetch(`${_baseUrl}${_apiPrefix}${path}`, {
        method,
        headers: hdrs,
        body: serializedBody,
        signal: controller.signal,
        // Session mode: send cookies for server-managed sessions
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
    } catch (err: unknown) {
      // Convert AbortError with our timeout message into a friendlier error
      if (
        err instanceof DOMException &&
        err.name === 'AbortError'
      ) {
        throw new Error(`Request timed out after ${timeoutMs}ms`);
      }
      // If the abort reason itself is our timeout error, surface it
      if (err instanceof Error && err.message.includes('timed out')) {
        throw err;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Execute with retry logic ---
  let lastError: unknown;
  const maxAttempts = retryEnabled ? MAX_RETRIES + 1 : 1; // 1 initial + up to 3 retries

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let resp: Response;

    try {
      resp = await doFetch(reqHeaders);
    } catch (err) {
      // Network / timeout errors are not retried — rethrow immediately
      throw err;
    }

    // Auto-refresh on 401 or 403 (only on first attempt, not a retry loop concern)
    // 401 = expired/invalid token, 403 = missing capabilities (stale token after role change)
    if ((resp.status === 401 || resp.status === 403) && !opts.public && _refreshToken && attempt === 0) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        reqHeaders['Authorization'] = `Bearer ${_accessToken}`;
        try {
          resp = await doFetch(reqHeaders);
        } catch (err) {
          throw err;
        }
      } else if (resp.status === 401) {
        _onAuthError?.();
      }
    }

    // Successful response
    if (resp.ok) {
      if (resp.status === 204) return undefined as T;
      const payload = await resp.json();
      const envelope = asRecord(payload);
      if (unwrapData && envelope?.ok === true && Object.prototype.hasOwnProperty.call(envelope, 'data')) {
        return envelope.data as T;
      }
      return payload as T;
    }

    // Check if we should retry
    if (retryEnabled && isRetryable(resp.status) && attempt < MAX_RETRIES) {
      const retryAfterMs = resp.status === 429
        ? parseRetryAfter(resp.headers.get('Retry-After'))
        : undefined;
      const delay = retryDelay(attempt, retryAfterMs);
      await sleep(delay);
      continue;
    }

    // Non-retryable or out of retries — throw
    let errorBody: ApiError;
    try {
      const payload = await resp.json();
      errorBody = {
        error: payload?.error ?? 'unknown',
        message: payload?.message ?? payload?.reason ?? resp.statusText,
        statusCode: payload?.statusCode ?? resp.status,
      };
    } catch {
      errorBody = { error: 'unknown', message: resp.statusText, statusCode: resp.status };
    }
    lastError = new ApiRequestError(resp.status, errorBody);
    throw lastError;
  }

  // Should not reach here, but satisfy TS
  throw lastError ?? new Error('Request failed');
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeCmsGraphRow(input: unknown): CmsGraphRow {
  const row = asRecord(input) ?? {};
  const graph_id = String(row.graph_id ?? row.id ?? '');

  return {
    ...(row as Record<string, unknown>),
    graph_id,
    session_id: String(row.session_id ?? ''),
    version: toNumber(row.version),
    graph_sha256: String(row.graph_sha256 ?? ''),
  } as CmsGraphRow;
}

function normalizeCmsRender(input: unknown): CmsRender {
  const row = asRecord(input) ?? {};
  const render_id = String(row.render_id ?? row.id ?? '');

  const output_object_key =
    typeof row.output_object_key === 'string'
      ? row.output_object_key
      : (typeof row.out_object_key === 'string' ? row.out_object_key : null);
  const output_sha256 =
    typeof row.output_sha256 === 'string'
      ? row.output_sha256
      : (typeof row.out_sha256 === 'string' ? row.out_sha256 : null);
  const output_width = toNullableNumber(row.output_width ?? row.out_width);
  const output_height = toNullableNumber(row.output_height ?? row.out_height);
  const output_dpi = toNullableNumber(row.output_dpi ?? row.out_dpi_x ?? row.out_dpi_y);
  const output_size_bytes = toNullableNumber(row.output_size_bytes ?? row.out_bytes);

  return {
    ...(row as Record<string, unknown>),
    render_id,
    session_id: String(row.session_id ?? ''),
    graph_sha256: String(row.graph_sha256 ?? ''),
    kind: (String(row.kind ?? 'preview') as CmsRender['kind']),
    status: String(row.status ?? 'queued') as CmsRender['status'],
    output_object_key,
    output_sha256,
    output_width,
    output_height,
    output_dpi,
    output_size_bytes,
    error_message: typeof row.error_message === 'string' ? row.error_message : null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  } as CmsRender;
}

function normalizeCmsManifest(input: unknown): CmsManifest {
  const row = asRecord(input) ?? {};
  const manifest_id = String(row.manifest_id ?? row.id ?? '');

  return {
    ...(row as Record<string, unknown>),
    manifest_id,
    session_id: String(row.session_id ?? ''),
    manifest_sha256: String(row.manifest_sha256 ?? ''),
    manifest_json: typeof row.manifest_json === 'string' ? row.manifest_json : JSON.stringify(row.manifest ?? {}),
    created_at: String(row.created_at ?? ''),
  } as CmsManifest;
}

// ---------------------------------------------------------------------------
// Typed API Methods
// ---------------------------------------------------------------------------

export const api = {
  // --- Auth ---
  auth: {
    login: async (personIdOrEmail: string, password: string) => {
      let payload: any;
      try {
        payload = await request<any>('/auth/token', {
          method: 'POST',
          body: { person_id: personIdOrEmail, password },
          public: true,
          unwrapData: false,
        });
      } catch (err) {
        if (err instanceof Error && err.message.toLowerCase().includes('failed to fetch')) {
          throw new Error('Unable to reach the server. Please check your connection and try again.');
        }
        if (err instanceof Error && err.message.includes('timed out')) {
          throw new Error('Server request timed out. Please try again.');
        }
        throw err;
      }
      if (payload?.mfa_required) {
        throw new Error(payload?.message || 'MFA verification required');
      }

      const token = typeof payload?.access_token === 'string' ? payload.access_token : payload?.token;
      const refreshToken = typeof payload?.refresh_token === 'string' ? payload.refresh_token : null;
      if (!token || !refreshToken) {
        throw new Error('Invalid auth response');
      }

      _accessToken = token;
      _refreshToken = refreshToken;
      _onTokenRefresh?.({ token, refresh_token: refreshToken });

      const actor = normalizeActor(payload, personIdOrEmail);
      _currentActor = actor;

      return {
        token,
        refresh_token: refreshToken,
        expires_in: toNumber(payload?.expires_in) || 900,
        actor,
      } satisfies AuthTokenResponse;
    },

    refresh: async (refreshToken: string) => {
      const payload = await request<any>('/auth/refresh', {
        method: 'POST',
        body: { refresh_token: refreshToken },
        public: true,
        unwrapData: false,
      });
      const token = typeof payload?.access_token === 'string' ? payload.access_token : payload?.token;
      const rotatedRefresh = typeof payload?.refresh_token === 'string' ? payload.refresh_token : refreshToken;
      if (!token) throw new Error('Invalid refresh response');

      _accessToken = token;
      _refreshToken = rotatedRefresh;
      _onTokenRefresh?.({ token, refresh_token: rotatedRefresh });

      return {
        token,
        refresh_token: rotatedRefresh,
        expires_in: toNumber(payload?.expires_in) || 900,
        actor: _currentActor ?? normalizeActor(payload),
      } satisfies AuthTokenResponse;
    },

    logout: async () => {
      if (!_refreshToken) return;
      await request<void>('/auth/logout', {
        method: 'POST',
        body: { refresh_token: _refreshToken },
      });
      _accessToken = null;
      _refreshToken = null;
      _currentActor = null;
    },

    me: async () => {
      const payload = await request<any>('/auth/me', { unwrapData: false });
      const actor = normalizeActor(payload);
      _currentActor = actor;
      return actor;
    },

    updateWallet: (walletAddress: string) =>
      request<Actor>('/auth/me/wallet', { method: 'PATCH', body: { wallet_address: walletAddress } }),
  },

  // --- Creator Auth (cookie-based session auth) ---
  creatorAuth: {
    login: (email: string, password: string) =>
      request<any>('/auth/creator/login', {
        method: 'POST',
        body: { email, password },
        public: true,
        unwrapData: false,
      }),

    mfaVerify: (challengeId: string, code: string, personId: string) =>
      request<any>('/auth/creator/mfa-verify', {
        method: 'POST',
        body: { challenge_id: challengeId, code, person_id: personId },
        public: true,
        unwrapData: false,
      }),

    logout: () =>
      request<any>('/auth/creator/logout', {
        method: 'POST',
        unwrapData: false,
      }),

    me: () =>
      request<any>('/auth/creator/me', { unwrapData: false }),
  },

  // --- Marketplace (public) ---
  marketplace: {
    search: async (params: Record<string, string | number | undefined>) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const payload = await request<any>(`/marketplace/search?${qs}`, {
        public: true,
        unwrapData: false,
      });
      return normalizeSearchResult(payload);
    },

    discover: async () => {
      const payload = await request<any>('/marketplace/discover', {
        public: true,
        unwrapData: false,
      });
      return normalizeDiscoverResult(payload);
    },

    communityOverview: async (limit = 24) => {
      const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 60);
      const payload = await request<any>(`/marketplace/community/overview?limit=${safeLimit}`, {
        public: true,
        unwrapData: false,
      });
      return normalizeCommunityOverview(payload?.data ?? payload);
    },

    getListingById: async (listingId: string) => {
      const row = await request<any>(`/marketplace/listings/${encodeURIComponent(listingId)}`, {
        public: true,
      });
      return normalizeListing(row);
    },

    getListingByTokenId: async (tokenId: string) => {
      const row = await request<any>(`/marketplace/tokens/${encodeURIComponent(tokenId)}/listing`, {
        public: true,
      });
      return normalizeListing(row);
    },

    artistProfile: (id: string) =>
      request<ArtistProfile>(`/marketplace/artists/${id}`, { public: true }),

    artists: async (params: Record<string, string | number | undefined> = {}) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
      }
      const payload = await request<any>(`/marketplace/artists${qs.toString() ? `?${qs}` : ''}`, {
        public: true,
        unwrapData: false,
      });
      return normalizeArtistDirectory(payload);
    },

    tokensByTier: async (tier: string) => {
      const rows = await request<any[]>(`/marketplace/tokens/tier/${tier}`, { public: true });
      return rows.map(normalizeListing);
    },

    // Authenticated
    createCart: async () => {
      const cart = await request<any>('/marketplace/cart', { method: 'POST' });
      return normalizeCart(cart);
    },

    getCart: async (id: string) => {
      const cart = await request<any>(`/marketplace/cart/${id}`);
      return normalizeCart(cart);
    },

    addToCart: (cartId: string, tokenId: string, itemType = 'digital_edition', printConfig?: Record<string, unknown>) =>
      request<any>(`/marketplace/cart/${cartId}/items`, {
        method: 'POST',
        body: {
          token_id: tokenId,
          item_type: itemType,
          ...(printConfig ? { print_config: printConfig } : {}),
        },
      }),

    removeFromCart: (itemId: string) =>
      request<void>(`/marketplace/cart/items/${itemId}`, { method: 'DELETE' }),

    checkout: async (cartId: string, email?: string) => {
      const resolvedEmail = email || _currentActor?.email || 'buyer@arc.local';
      const session = await request<any>('/marketplace/checkout', {
        method: 'POST',
        body: { cart_id: cartId, email: resolvedEmail },
      });
      return normalizeCheckoutSession(session);
    },

    completeCheckout: async (checkoutId: string, paymentIntentId: string) => {
      if (!paymentIntentId) {
        throw new Error('Missing payment_intent_id for checkout completion');
      }
      const order = await request<any>(`/marketplace/checkout/${checkoutId}/complete`, {
        method: 'POST',
        body: { payment_intent_id: paymentIntentId },
      });
      return normalizeOrder(order);
    },

    getOrder: async (id: string) => {
      const order = await request<any>(`/marketplace/orders/${id}`);
      return normalizeOrder(order);
    },

    collectorDashboard: () => request<any>('/marketplace/collector/dashboard'),
  },

  // --- Ops: Master Assets ---
  masters: {
    list: async () => {
      try {
        const rows = await request<any[]>('/ops/master-assets');
        return rows.map(normalizeMasterAsset);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoMasterAssets();
        }
        throw error;
      }
    },
    get: async (id: string) => {
      try {
        return normalizeMasterAsset(await request<any>(`/ops/master-assets/${id}`));
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoMasterAssets().find((master) => master.master_id === id) ?? demoMasterAssets()[0];
        }
        throw error;
      }
    },
    create: async (body: Record<string, unknown>) =>
      normalizeMasterAsset(await request<any>('/ops/master-assets', { method: 'POST', body })),
    certify: async (id: string) => normalizeMasterAsset(await request<any>(`/ops/master-assets/${id}/certify`, { method: 'PATCH' })),
    activate: async (id: string) => normalizeMasterAsset(await request<any>(`/ops/master-assets/${id}/activate`, { method: 'PATCH' })),
    transitions: (id: string) => request<MasterTransition[]>(`/ops/master-assets/${id}/transitions`),

    /** Upload a file and create a new master asset in one step. */
    createWithUpload: async (formData: FormData, onProgress?: (pct: number) => void): Promise<any> => {
      if (onProgress) {
        // XMLHttpRequest for upload progress (fetch doesn't support upload progress)
        return new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', `${_baseUrl}${_apiPrefix}/chroma/masters/upload`);
          xhr.setRequestHeader('Accept', 'application/json');
          xhr.setRequestHeader('X-Request-Id', crypto.randomUUID());

          if (_sessionMode) {
            const csrf = getCsrfTokenFromCookie();
            if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
            xhr.withCredentials = true;
          } else if (_accessToken) {
            xhr.setRequestHeader('Authorization', `Bearer ${_accessToken}`);
          }

          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
          };

          xhr.onload = () => {
            try {
              const json = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300 && json.ok) {
                resolve(json.data);
              } else {
                reject(new Error(json.reason || json.error || 'Upload failed'));
              }
            } catch { reject(new Error('Failed to parse upload response')); }
          };

          xhr.onerror = () => reject(new Error('Network error during upload'));
          xhr.send(formData);
        });
      }
      // Fallback without progress: use standard request()
      const res = await request<any>('/chroma/masters/upload', { method: 'POST', body: formData });
      return res;
    },
  },

  // --- Ops: Media ---
  media: {
    upload: (formData: FormData) =>
      request<MediaFile>('/ops/media/upload', { method: 'POST', body: formData }),

    attach: (masterId: string, fileId: string, role: string) =>
      request<MediaFile>(`/ops/master-assets/${masterId}/attach-media`, {
        method: 'POST',
        body: { file_id: fileId, media_role: role },
      }),

    get: (fileId: string) => request<MediaFile>(`/ops/media/${fileId}`),

    signedUrl: (fileId: string) =>
      request<SignedUrl>(`/ops/media/${fileId}/signed-url`, { method: 'POST' }),
  },

  // --- Ops: Tokens ---
  tokens: {
    list: async () => {
      try {
        const rows = await request<any[]>('/ops/tokens');
        return rows.map(normalizeToken);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoTokens();
        }
        throw error;
      }
    },
    get: async (id: string) => {
      try {
        return normalizeToken(await request<any>(`/ops/tokens/${id}`));
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoTokens().find((token) => token.token_id === id) ?? demoTokens()[0];
        }
        throw error;
      }
    },
    create: async (body: Record<string, unknown>) => normalizeToken(await request<any>('/ops/tokens', { method: 'POST', body })),
    batchCreate: async (body: Record<string, unknown>) => {
      const rows = await request<any[]>('/ops/tokens/batch', { method: 'POST', body });
      return rows.map(normalizeToken);
    },
    utility: (id: string) => request<TokenUtility>(`/ops/tokens/${id}/utility`),
    pricing: (id: string) => request<TokenPricing>(`/ops/tokens/${id}/pricing`),
  },

  // --- Ops: Capture Sessions ---
  capture: {
    list: async () => {
      try {
        return await request<CaptureSession[]>('/ops/capture/sessions');
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoCaptureSessions();
        }
        throw error;
      }
    },
    get: async (id: string) => {
      try {
        return await request<CaptureSession>(`/ops/capture/sessions/${id}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoCaptureSessions().find((session) => session.session_id === id) ?? demoCaptureSessions()[0];
        }
        throw error;
      }
    },
    create: (body: Record<string, unknown>) => request<CaptureSession>('/ops/capture/sessions', { method: 'POST', body }),
    uploadResult: (id: string, body: Record<string, unknown>) =>
      request<CaptureSession>(`/ops/capture/sessions/${id}/upload`, { method: 'PATCH', body }),
    qc: (id: string, body: Record<string, unknown>) =>
      request<CaptureSession>(`/ops/capture/sessions/${id}/qc`, { method: 'POST', body }),
    approve: (id: string) =>
      request<CaptureSession>(`/ops/capture/sessions/${id}/approve`, { method: 'POST' }),
  },

  // --- Ops: Certifications ---
  certifications: {
    list: async () => {
      try {
        return await request<MasterAsset[]>('/ops/master-assets');
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoMasterAssets();
        }
        throw error;
      }
    },
    create: (body: Record<string, unknown>) => request<OpticalCertification>('/ops/certifications', { method: 'POST', body }),
    get: (id: string) => request<OpticalCertification>(`/ops/certifications/${id}`),
    getByMaster: (masterId: string) => request<OpticalCertification>(`/ops/certifications/master/${masterId}`),
    pdf: (id: string) => request<{ url: string }>(`/ops/certifications/${id}/pdf`),
  },

  // --- Lab: Print Queue ---
  lab: {
    queue: async () => {
      if (!_accessToken) return demoLabQueue();
      try {
        const rows = await request<any[]>('/lab/queue');
        return rows.map(normalizeQueueItem);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoLabQueue();
        }
        throw error;
      }
    },
    claim: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'claimed');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/claim`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'claimed');
        throw error;
      }
    },
    startPrinting: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'printing');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/start-printing`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'printing');
        throw error;
      }
    },
    markPrinted: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'printed');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/mark-printed`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'printed');
        throw error;
      }
    },
    qcPass: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'qc_pass');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/qc-pass`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'qc_pass');
        throw error;
      }
    },
    qcFail: async (queueId: string, reason: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'qc_fail');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/qc-fail`, { method: 'POST', body: { reason } }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'qc_fail');
        throw error;
      }
    },
    pack: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'packed');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/pack`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'packed');
        throw error;
      }
    },
    createShipment: async (queueId: string, body: Record<string, unknown>) => {
      if (!_accessToken) {
        return demoLabQueueItem(queueId, 'shipment_created', {
          shipment_id: `ship_demo_${Math.random().toString(36).slice(2, 10)}`,
          tracking_number: body.tracking_number ?? body.label_ref ?? null,
          shipping_address: body.shipping_address ?? null,
          carrier: body.carrier ?? 'Manual',
        });
      }
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/create-shipment`, { method: 'POST', body }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoLabQueueItem(queueId, 'shipment_created', {
            shipment_id: `ship_demo_${Math.random().toString(36).slice(2, 10)}`,
            tracking_number: body.tracking_number ?? body.label_ref ?? null,
            shipping_address: body.shipping_address ?? null,
            carrier: body.carrier ?? 'Manual',
          });
        }
        throw error;
      }
    },
    markShipped: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'shipped');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/mark-shipped`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'shipped');
        throw error;
      }
    },
    complete: async (queueId: string) => {
      if (!_accessToken) return demoLabQueueItem(queueId, 'completed');
      try {
        return normalizeQueueItem(await request<any>(`/lab/queue/${queueId}/complete`, { method: 'POST' }));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoLabQueueItem(queueId, 'completed');
        throw error;
      }
    },
  },

  // --- Ops: Print Orders ---
  printOrders: {
    list: async () => {
      try {
        const rows = await request<any[]>('/ops/print-orders');
        return rows.map(normalizePrintOrder);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoPrintOrders();
        }
        throw error;
      }
    },
    get: async (id: string) => {
      try {
        return normalizePrintOrder(await request<any>(`/ops/print-orders/${id}`));
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoPrintOrders().find((order) => order.order_id === id) ?? demoPrintOrders()[0];
        }
        throw error;
      }
    },
    create: async (body: Record<string, unknown>) =>
      normalizePrintOrder(await request<any>('/ops/print-orders', { method: 'POST', body })),
    issueJob: (id: string) =>
      request<PrintOrder>(`/ops/print-orders/${id}/issue-job`, { method: 'POST' }),
    assignPartner: (id: string, partnerId: string) =>
      request<PrintOrder>(`/ops/print-orders/${id}/assign-partner`, {
        method: 'POST',
        body: { partner_id: partnerId },
      }),
  },

  // --- Ops: Financials ---
  financials: {
    transactions: async () => {
      const rows = await request<any[]>('/ops/financials/transactions');
      return rows.map(normalizeFinancialTransaction);
    },
    earnings: async (artistId: string) => {
      const payload = await request<any>(`/ops/financials/earnings/${artistId}`);
      return normalizeEarningsSummary(artistId, payload);
    },
    createPayout: (body: Record<string, unknown>) =>
      request<PayoutRequest>('/ops/financials/payouts', { method: 'POST', body }),
    config: () => request<FinancialsConfig>('/ops/financials/config'),
  },

  // --- Artist Payouts ---
  payouts: {
    dashboard: async (personId: string): Promise<PayoutDashboard> => {
      if (!_accessToken) return demoPayoutDashboard(personId || 'demo');
      try {
        return await request<PayoutDashboard>(`/payouts/dashboard/${personId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoPayoutDashboard(personId);
        throw error;
      }
    },
    connectOnboard: (body: { person_id: string; email?: string; return_url?: string; refresh_url?: string }) =>
      request<ConnectOnboardResponse>('/payouts/connect/onboard', { method: 'POST', body }),
    connectStatus: async (personId: string) => {
      if (!_accessToken) return { connected: false, verification_state: 'not_started' as const };
      try {
        return await request<any>(`/payouts/connect/status/${personId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { connected: false, verification_state: 'not_started' as const };
        throw error;
      }
    },
    requestPayout: (body: { person_id: string }) =>
      request<PayoutRequestResponse>('/payouts/request', { method: 'POST', body }),
    history: async (personId: string): Promise<PayoutHistoryItem[]> => {
      if (!_accessToken) return demoPayoutHistory();
      try {
        return await request<PayoutHistoryItem[]>(`/payouts/history/${personId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoPayoutHistory();
        throw error;
      }
    },
    earnings: async (personId: string) => {
      if (!_accessToken) return { pending_balance_usd: 0, total_earned_usd: 0 };
      try {
        return await request<any>(`/payouts/earnings/${personId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { pending_balance_usd: 0, total_earned_usd: 0 };
        throw error;
      }
    },
    updateSettings: async (personId: string, body: { payout_schedule?: string; payout_minimum_cents?: number }) => {
      return await request<{ person_id: string; payout_schedule: string; payout_minimum_cents: number }>(
        `/payouts/settings/${personId}`, { method: 'PATCH', body },
      );
    },
  },

  // --- Disputes ---
  disputes: {
    list: async (): Promise<any> => {
      if (!_accessToken) return demoDisputes();
      try {
        return await request<any>('/payments/disputes');
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoDisputes();
        throw error;
      }
    },
    get: (disputeId: string) => request<any>(`/payments/disputes/${disputeId}`),
  },

  // --- Reconciliation ---
  reconciliation: {
    recent: async (limit = 30): Promise<any> => {
      const demo = { count: demoReconciliations().length, reconciliations: demoReconciliations() };
      if (!_accessToken) return demo;
      try {
        return await request<any>(`/payments/reconciliation/recent?limit=${limit}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },
    get: (reconciliationId: string) => request<any>(`/payments/reconciliation/${reconciliationId}`),
    run: (date?: string) =>
      request<any>('/payments/reconciliation/run', { method: 'POST', body: date ? { date } : {} }),
    resolve: (reconciliationId: string, body: { resolved_by: string; notes: string }) =>
      request<any>(`/payments/reconciliation/${reconciliationId}/resolve`, { method: 'POST', body }),
    stalePayouts: async (thresholdHours = 24): Promise<any> => {
      const demo = { count: demoStalePayouts().length, threshold_hours: thresholdHours, stale_payouts: demoStalePayouts() };
      if (!_accessToken) return demo;
      try {
        return await request<any>(`/payments/reconciliation/stale-payouts?threshold_hours=${thresholdHours}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },
  },

  // --- Payout Freezes ---
  freezes: {
    list: async (): Promise<any> => {
      const demo = { count: demoActiveFreezes().length, total_frozen_cents: demoActiveFreezes().reduce((s, f) => s + f.amount_cents, 0), freezes: demoActiveFreezes() };
      if (!_accessToken) return demo;
      try {
        return await request<any>('/payments/freezes');
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },
    forPerson: async (personId: string): Promise<any> => {
      if (!_accessToken) return { person_id: personId, active_freeze_count: 0, total_frozen_cents: 0, adjusted_balance_cents: 0, adjustments_total_cents: 0, freezes: [] };
      try {
        return await request<any>(`/payments/freezes/person/${personId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { person_id: personId, active_freeze_count: 0, total_frozen_cents: 0, adjusted_balance_cents: 0, adjustments_total_cents: 0, freezes: [] };
        throw error;
      }
    },
    create: (body: { person_id: string; amount_cents: number; reason?: string; notes?: string }) =>
      request<any>('/payments/freezes', { method: 'POST', body }),
    lift: (freezeId: string, notes?: string) =>
      request<any>(`/payments/freezes/${freezeId}/lift`, { method: 'POST', body: notes ? { notes } : {} }),
  },

  // --- Ops: Print Partners ---
  partners: {
    list: async () => {
      const rows = await request<any[]>('/ops/print-partners');
      return rows.map((partner) => ({
        ...partner,
        name: partner?.name ?? partner?.partner_name ?? 'Partner',
        location:
          partner?.location ??
          [partner?.city, partner?.state, partner?.country].filter(Boolean).join(', '),
        status:
          partner?.status ??
          (partner?.is_active ? (partner?.is_accepting_orders ? 'active' : 'delay') : 'inactive'),
      })) as PrintPartner[];
    },
    get: (id: string) => request<PrintPartner>(`/ops/print-partners/${id}`),
    create: (body: Record<string, unknown>) => request<PrintPartner>('/ops/print-partners', { method: 'POST', body }),
    update: (id: string, body: Record<string, unknown>) => request<PrintPartner>(`/ops/print-partners/${id}`, { method: 'PATCH', body }),
    capacity: (id: string) => request<PartnerCapacity>(`/ops/print-partners/${id}/capacity`),
    updateCapacity: (id: string, body: Record<string, unknown>) =>
      request<PartnerCapacity>(`/ops/print-partners/${id}/capacity`, { method: 'POST', body }),
  },

  // --- Developer Portal ---
  developers: {
    get: (id: string) => request<DeveloperProfile>(`/api/developers/${id}`),
    keys: (id: string) => request<ApiKey[]>(`/api/developers/${id}/keys`),
    createKey: (id: string, body: Record<string, unknown>) =>
      request<ApiKey>(`/api/developers/${id}/keys`, { method: 'POST', body }),
    deleteKey: (developerId: string, keyId: string) =>
      request<void>(`/api/developers/${developerId}/keys/${keyId}`, { method: 'DELETE' }),
    stats: (id: string) => request<DeveloperStats>(`/api/developers/${id}/stats`),
    dashboard: (id: string) => request<DeveloperProfile>(`/api/developers/${id}/dashboard`),
  },

  // --- Admin: Control Tower ---
  admin: {
    controlTower: () => request<ControlTowerSummary>('/ops/control-tower/summary'),
  },

  // --- Admin: Eagle EFOS ---
  adminEagle: {
    runPipelineConductor: async (body: EaglePipelineConductorRunRequest = {}): Promise<EaglePipelineConductorRunSummary> => {
      const demoSummary: EaglePipelineConductorRunSummary = {
        worker_id: body.worker_id || 'demo-admin-pipeline-conductor',
        dry_run: Boolean(body.dry_run),
        hotfolder: body.run_hotfolder === false ? undefined : { scanned: 0, accepted: 0, rejected: 0, errors: 0 },
        dispatch: body.run_dispatch === false ? undefined : { pending: 0, dispatched: 0, blocked: 0, errors: 0, batch_size: 0 },
        telemetry: body.run_telemetry === false ? undefined : {
          pending: 0,
          correlated: 0,
          blocked: 0,
          errors: 0,
          batch_size: 0,
          dispatch_grace_minutes: body.telemetry_dispatch_grace_minutes ?? 0,
        },
        qc: body.run_qc === false ? undefined : { pending: 0, passed: 0, failed: 0, blocked: 0, errors: 0, batch_size: 0 },
        ship: body.run_ship === false ? undefined : { pending: 0, closed: 0, blocked: 0, errors: 0, batch_size: 0 },
        errors: 0,
      };

      if (!_accessToken) {
        return demoSummary;
      }

      try {
        const response = await request<{ pipeline: EaglePipelineConductorRunSummary }>(
          '/admin/eagle/pipeline-conductor/run',
          { method: 'POST', body },
        );
        return response.pipeline;
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoSummary;
        }
        throw error;
      }
    },

    getPipelineState: async (jobId: string, jobVersion = 1): Promise<EagleEfosPipelineState> => {
      const normalizedJobId = String(jobId ?? '').trim();
      if (!normalizedJobId) {
        throw new Error('jobId is required');
      }
      const versionCandidate = Number(jobVersion);
      const normalizedVersion = Number.isInteger(versionCandidate) && versionCandidate > 0 ? versionCandidate : 1;

      const nowIso = new Date().toISOString();
      const demo: EagleEfosPipelineState = {
        job_package: {
          job_id: normalizedJobId,
          job_version: normalizedVersion,
          status: 'SEALED',
          site_id: 'site_eagle_single_01',
          lane: 'AQ',
          printer_class: 'AQ64',
          target_printer_id: 'P_AQ64_01',
          media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          preset_id: 'AQ64_PRESET_BUNDLE_STD',
        },
        stages: [
          {
            stage_run_id: `stage_demo_${normalizedJobId}_${normalizedVersion}_100`,
            job_id: normalizedJobId,
            job_version: normalizedVersion,
            stage_name: 'JOB_100_PACKAGE_PULL',
            idempotency_key: `pull:${normalizedJobId}:${normalizedVersion}`,
            status: 'succeeded',
            attempt_no: 1,
            worker_id: 'demo-pipeline-worker',
            input_json: null,
            output_json: JSON.stringify({ manifest_uri: `manifest://job/${normalizedJobId}/v${normalizedVersion}/manifest.json` }),
            error_code: null,
            error_message: null,
            started_at: nowIso,
            finished_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ],
        artifacts: [
          {
            artifact_id: `artifact_demo_${normalizedJobId}_${normalizedVersion}_manifest`,
            job_id: normalizedJobId,
            job_version: normalizedVersion,
            stage_name: 'JOB_100_PACKAGE_PULL',
            artifact_type: 'manifest',
            artifact_uri: `manifest://job/${normalizedJobId}/v${normalizedVersion}/manifest.json`,
            artifact_hash: 'sha256:demo_manifest_hash',
            metadata_json: null,
            created_at: nowIso,
          },
        ],
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        const result = await request<{ pipeline: EagleEfosPipelineState }>(
          `/eagle/config/pipeline/${encodeURIComponent(normalizedJobId)}/${normalizedVersion}`,
        );
        return result.pipeline;
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerPackagePull: async (
      body: EagleEfosWorkerPackagePullInput,
    ): Promise<{ package_pull: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const demo = {
        package_pull: {
          completed: true,
          warnings: [],
          stage_run: {
            stage_run_id: `stage_demo_pull_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_100_PACKAGE_PULL',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          artifacts: [
            {
              artifact_type: 'manifest',
              artifact_uri: body.manifest_uri ?? `manifest://job/${body.job_id}/v${jobVersion}/manifest.json`,
              artifact_hash: body.manifest_hash ?? null,
            },
          ],
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            idempotent: false,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          package_pull: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/package-pull', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerValidateLock: async (
      body: EagleEfosWorkerValidateLockInput,
    ): Promise<{ validate_lock: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const demo = {
        validate_lock: {
          completed: true,
          warnings: [],
          stage_run: {
            stage_run_id: `stage_demo_lock_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_110_VALIDATE_AND_LOCK',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            idempotent: false,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          validate_lock: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/validate-lock', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerRenderDerivative: async (
      body: EagleEfosWorkerRenderDerivativeInput,
    ): Promise<{ render_derivative: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const demo = {
        render_derivative: {
          completed: true,
          warnings: [],
          stage_run: {
            stage_run_id: `stage_demo_render_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_120_RENDER_DERIVATIVE',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          artifacts: [
            {
              artifact_type: 'derivative',
              artifact_uri: body.derivative_uri,
              artifact_hash: body.derivative_hash,
            },
          ],
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            derivative_uri: body.derivative_uri,
            derivative_hash: body.derivative_hash,
            idempotent: false,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          render_derivative: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/render-derivative', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerRipSpool: async (
      body: EagleEfosWorkerRipSpoolInput,
    ): Promise<{ rip_spool: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const demo = {
        rip_spool: {
          completed: true,
          warnings: [],
          stage_run: {
            stage_run_id: `stage_demo_rip_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_130_RIP_SPOOL',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          artifacts: [
            {
              artifact_type: 'spool',
              artifact_uri: body.spool_uri,
              artifact_hash: body.spool_hash,
            },
          ],
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            spool_uri: body.spool_uri,
            spool_hash: body.spool_hash,
            idempotent: false,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          rip_spool: { completed: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/rip-spool', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerPrintDispatch: async (
      body: EagleEfosWorkerPrintDispatchInput,
    ): Promise<{ print_dispatch: { dispatched: boolean; warnings: string[]; errors: string[]; selection: Record<string, unknown> | null; reservation: Record<string, unknown> | null; stage_run: Record<string, unknown> | null; auto_exception_request: Record<string, unknown> | null; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const primaryCandidate = body.candidates?.[0];
      const reservationId = `res_demo_${body.job_id}_${jobVersion}`;
      const demo = {
        print_dispatch: {
          dispatched: true,
          warnings: [],
          errors: [],
          selection: {
            reservation_id: reservationId,
            dispatch_queue_id: `DQ_${primaryCandidate?.printer_id ?? 'P_AQ64_01'}`,
            printer_id: primaryCandidate?.printer_id ?? 'P_AQ64_01',
          },
          reservation: {
            reservation_id: reservationId,
            dispatch_queue_id: `DQ_${primaryCandidate?.printer_id ?? 'P_AQ64_01'}`,
            printer_id: primaryCandidate?.printer_id ?? 'P_AQ64_01',
            status: 'consumed',
            created_at: nowIso,
          },
          stage_run: {
            stage_run_id: `stage_demo_dispatch_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_140_PRINT_DISPATCH',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          auto_exception_request: null,
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            reservation_id: reservationId,
            printer_id: primaryCandidate?.printer_id ?? 'P_AQ64_01',
            dispatch_queue_id: `DQ_${primaryCandidate?.printer_id ?? 'P_AQ64_01'}`,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          print_dispatch: { dispatched: boolean; warnings: string[]; errors: string[]; selection: Record<string, unknown> | null; reservation: Record<string, unknown> | null; stage_run: Record<string, unknown> | null; auto_exception_request: Record<string, unknown> | null; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/print-dispatch', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    runWorkerTelemetryCorrelate: async (
      body: EagleEfosWorkerTelemetryCorrelateInput,
    ): Promise<{ telemetry_correlation: { correlated: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; auto_exception_request: Record<string, unknown> | null; summary: Record<string, unknown> } }> => {
      const nowIso = new Date().toISOString();
      const jobVersion = Number.isInteger(Number(body.job_version)) && Number(body.job_version) > 0 ? Number(body.job_version) : 1;
      const demo = {
        telemetry_correlation: {
          correlated: true,
          warnings: [],
          stage_run: {
            stage_run_id: `stage_demo_telemetry_${body.job_id}_${jobVersion}`,
            stage_name: 'JOB_150_TELEMETRY_CORRELATE',
            status: 'succeeded',
            attempt_no: 1,
            started_at: nowIso,
            finished_at: nowIso,
          },
          artifacts: [
            {
              artifact_type: 'telemetry_link',
              artifact_uri: `telemetry://events/${body.job_id}/v${jobVersion}`,
              artifact_hash: body.spool_hash ?? null,
            },
          ],
          auto_exception_request: null,
          summary: {
            job_id: body.job_id,
            job_version: jobVersion,
            reservation_id: body.reservation_id ?? null,
            printer_id: body.printer_id ?? null,
            spool_hash: body.spool_hash ?? null,
            event_count: 2,
          },
        },
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{
          telemetry_correlation: { correlated: boolean; warnings: string[]; stage_run: Record<string, unknown> | null; artifacts: Array<Record<string, unknown>>; auto_exception_request: Record<string, unknown> | null; summary: Record<string, unknown> };
        }>('/eagle/config/pipeline/workers/telemetry-correlate', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    appendTelemetryEvents: async (
      body: EagleEfosAppendTelemetryEventsInput,
    ): Promise<{ count: number; efos_package_status: 'PRINTING' | 'QC' | 'FAILED' | null }> => {
      const eventTypes = Array.isArray(body.events)
        ? body.events.map((event) => String(event.type ?? '').toUpperCase())
        : [];
      const status: 'PRINTING' | 'QC' | 'FAILED' | null = eventTypes.includes('ERROR')
        ? 'FAILED'
        : (eventTypes.includes('PRINT_COMPLETED') || eventTypes.includes('PRINT_END'))
          ? 'QC'
          : (eventTypes.includes('PRINT_STARTED') || eventTypes.includes('PRINT_START'))
            ? 'PRINTING'
            : null;

      const demo = {
        count: Array.isArray(body.events) ? body.events.length : 0,
        efos_package_status: status,
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<{ count: number; efos_package_status: 'PRINTING' | 'QC' | 'FAILED' | null }>(
          '/eagle/config/telemetry/events',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    listQcRecords: async (query: EagleEfosListQcRecordsQuery = {}): Promise<EagleEfosListQcRecordsResult> => {
      const qs = new URLSearchParams();
      if (query.job_id) qs.set('job_id', query.job_id);
      if (query.job_version) qs.set('job_version', String(query.job_version));
      if (query.operator_id) qs.set('operator_id', query.operator_id);
      if (query.printer_id) qs.set('printer_id', query.printer_id);
      if (query.media_sku) qs.set('media_sku', query.media_sku);
      if (query.qc_result) qs.set('qc_result', query.qc_result);
      if (query.limit) qs.set('limit', String(query.limit));
      if (query.offset) qs.set('offset', String(query.offset));
      const path = `/eagle/config/qc/records${qs.toString() ? `?${qs.toString()}` : ''}`;

      const demoQcRecord: EagleEfosQcRecord = {
        qc_record_id: 'qc_demo_001',
        job_id: 'job_demo_qc_001',
        job_version: 1,
        operator_id: 'demo_operator',
        printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        qc_result: 'PASS',
        reason_codes_json: '[]',
        notes: 'Demo QC record',
        idempotency_key: 'qc:job_demo_qc_001:1',
        created_at: new Date().toISOString(),
      };
      const demo: EagleEfosListQcRecordsResult = {
        records: [demoQcRecord],
        total: 1,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<EagleEfosListQcRecordsResult>(path);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    createQcRecord: async (body: EagleEfosCreateQcRecordInput): Promise<{
      qc_record: EagleEfosQcRecord;
      qc_gate_stage?: Record<string, unknown>;
      auto_exception_request?: EagleEfosExceptionRequest | null;
      warnings?: string[];
    }> => {
      const demoRecord: EagleEfosQcRecord = {
        qc_record_id: `qc_demo_${Math.random().toString(36).slice(2, 8)}`,
        job_id: body.job_id,
        job_version: body.job_version ?? 1,
        operator_id: 'demo_operator',
        printer_id: body.printer_id ?? null,
        media_sku: body.media_sku ?? null,
        qc_result: body.qc_result,
        reason_codes_json: JSON.stringify(body.reason_codes ?? []),
        notes: body.notes ?? null,
        idempotency_key: body.idempotency_key ?? `qc:${body.job_id}:${body.job_version ?? 1}`,
        created_at: new Date().toISOString(),
      };
      const demoException = body.qc_result === 'FAIL'
        ? {
          exception_id: `exc_demo_${Math.random().toString(36).slice(2, 8)}`,
          job_id: body.job_id,
          job_version: body.job_version ?? 1,
          reason_code: 'EXC_REPRINT_QC_FAIL',
          details_json: JSON.stringify({ source: 'demo_qc' }),
          status: 'pending' as const,
          requested_by: 'demo_operator',
          approved_by: null,
          created_at: new Date().toISOString(),
          resolved_at: null,
        }
        : null;

      if (!_accessToken) {
        return {
          qc_record: demoRecord,
          auto_exception_request: demoException,
          warnings: [],
        };
      }

      try {
        return await request<{
          qc_record: EagleEfosQcRecord;
          qc_gate_stage?: Record<string, unknown>;
          auto_exception_request?: EagleEfosExceptionRequest | null;
          warnings?: string[];
        }>('/eagle/config/qc/records', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return {
            qc_record: demoRecord,
            auto_exception_request: demoException,
            warnings: [],
          };
        }
        throw error;
      }
    },

    listExceptionRequests: async (
      query: EagleEfosListExceptionRequestsQuery = {},
    ): Promise<EagleEfosListExceptionRequestsResult> => {
      const qs = new URLSearchParams();
      if (query.job_id) qs.set('job_id', query.job_id);
      if (query.job_version) qs.set('job_version', String(query.job_version));
      if (query.status) qs.set('status', query.status);
      if (query.reason_code) qs.set('reason_code', query.reason_code);
      if (query.limit) qs.set('limit', String(query.limit));
      if (query.offset) qs.set('offset', String(query.offset));
      const path = `/eagle/config/exceptions${qs.toString() ? `?${qs.toString()}` : ''}`;

      const demoException: EagleEfosExceptionRequest = {
        exception_id: 'exc_demo_001',
        job_id: 'job_demo_qc_001',
        job_version: 1,
        reason_code: 'EXC_REPRINT_QC_FAIL',
        details_json: JSON.stringify({ source: 'demo_exception' }),
        status: 'pending',
        requested_by: 'demo_operator',
        approved_by: null,
        created_at: new Date().toISOString(),
        resolved_at: null,
      };

      const demo: EagleEfosListExceptionRequestsResult = {
        exceptions: [demoException],
        total: 1,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<EagleEfosListExceptionRequestsResult>(path);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    createExceptionRequest: async (body: EagleEfosCreateExceptionRequestInput): Promise<{
      exception_request: EagleEfosExceptionRequest;
    }> => {
      const demoException: EagleEfosExceptionRequest = {
        exception_id: `exc_demo_${Math.random().toString(36).slice(2, 8)}`,
        job_id: body.job_id,
        job_version: body.job_version ?? 1,
        reason_code: body.reason_code,
        details_json: body.details ? JSON.stringify(body.details) : null,
        status: 'pending',
        requested_by: 'demo_operator',
        approved_by: null,
        created_at: new Date().toISOString(),
        resolved_at: null,
      };

      if (!_accessToken) {
        return { exception_request: demoException };
      }

      try {
        return await request<{ exception_request: EagleEfosExceptionRequest }>(
          '/eagle/config/exceptions',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { exception_request: demoException };
        }
        throw error;
      }
    },

    resolveExceptionRequest: async (
      exceptionId: string,
      body: EagleEfosResolveExceptionRequestInput,
    ): Promise<{ exception_request: EagleEfosExceptionRequest; reprint_job_package?: Record<string, unknown> | null }> => {
      const demoException: EagleEfosExceptionRequest = {
        exception_id: exceptionId,
        job_id: 'job_demo_qc_001',
        job_version: 1,
        reason_code: 'EXC_REPRINT_QC_FAIL',
        details_json: JSON.stringify({ source: 'demo_exception_resolution' }),
        status: body.resolution,
        requested_by: 'demo_operator',
        approved_by: 'demo_manager',
        created_at: new Date().toISOString(),
        resolved_at: new Date().toISOString(),
      };

      if (!_accessToken) {
        return { exception_request: demoException, reprint_job_package: null };
      }

      try {
        return await request<{ exception_request: EagleEfosExceptionRequest; reprint_job_package?: Record<string, unknown> | null }>(
          `/eagle/config/exceptions/${encodeURIComponent(exceptionId)}/resolve`,
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { exception_request: demoException, reprint_job_package: null };
        }
        throw error;
      }
    },

    listJobPackages: async (query: EagleEfosListJobPackagesQuery = {}): Promise<EagleEfosListJobPackagesResult> => {
      const qs = new URLSearchParams();
      if (query.job_id) qs.set('job_id', query.job_id);
      if (query.status) qs.set('status', query.status);
      if (query.site_id) qs.set('site_id', query.site_id);
      if (query.lane) qs.set('lane', query.lane);
      if (query.printer_class) qs.set('printer_class', query.printer_class);
      if (query.target_printer_id) qs.set('target_printer_id', query.target_printer_id);
      if (query.media_sku) qs.set('media_sku', query.media_sku);
      if (query.preset_id) qs.set('preset_id', query.preset_id);
      if (query.account_id) qs.set('account_id', query.account_id);
      if (query.project_id) qs.set('project_id', query.project_id);
      if (query.limit) qs.set('limit', String(query.limit));
      if (query.offset) qs.set('offset', String(query.offset));
      const path = `/eagle/config/job-packages${qs.toString() ? `?${qs.toString()}` : ''}`;

      const demoJob: EagleEfosJobPackageSummary = {
        job_id: 'job_demo_qc_001',
        job_version: 1,
        idempotency_key: 'print_job:demo:line_1:v1',
        account_id: 'acct_demo',
        project_id: 'proj_demo',
        site_id: 'site_eagle_single_01',
        lane: 'AQ',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: 'sha256:demo_aq64_bundle_v1',
        manifest_hash: 'sha256:demo_manifest_hash_v1',
        manifest_signature: null,
        status: 'QC',
        created_by: 'demo_operator',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const demo: EagleEfosListJobPackagesResult = {
        job_packages: [demoJob],
        total: 1,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };

      if (!_accessToken) {
        return demo;
      }

      try {
        return await request<EagleEfosListJobPackagesResult>(path);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demo;
        }
        throw error;
      }
    },

    shipCloseout: async (body: EagleEfosShipCloseoutInput): Promise<{ ship_closeout: EagleEfosShipCloseoutResult }> => {
      const jobVersion = body.job_version ?? 1;
      const tracking = body.tracking_number ?? `AUTO-${body.job_id.slice(-6)}-${Date.now().toString().slice(-4)}`;
      const demoResult: EagleEfosShipCloseoutResult = {
        closed: true,
        warnings: [],
        stage_run: null,
        artifacts: [],
        summary: {
          job_id: body.job_id,
          job_version: jobVersion,
          closed_at: new Date().toISOString(),
          closed_by: 'demo_operator',
          tracking_number: tracking,
          label_uri: body.label_uri ?? null,
          carrier: body.carrier ?? 'Manual',
          service_level: body.service_level ?? 'ground',
          dispatch_reservation_id: body.dispatch_reservation_id ?? null,
        },
      };

      if (!_accessToken) {
        return { ship_closeout: demoResult };
      }

      try {
        return await request<{ ship_closeout: EagleEfosShipCloseoutResult }>(
          '/eagle/config/ship/closeout',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { ship_closeout: demoResult };
        }
        throw error;
      }
    },

    listPresetBundles: async (query: EagleEfosListPresetBundlesQuery = {}): Promise<EagleEfosPresetBundle[]> => {
      const qs = new URLSearchParams();
      if (query.lane) qs.set('lane', query.lane);
      if (query.printer_class) qs.set('printer_class', query.printer_class);
      if (query.status) qs.set('status', query.status);
      const path = `/eagle/config/preset-bundles${qs.toString() ? `?${qs.toString()}` : ''}`;

      const demoBundles: EagleEfosPresetBundle[] = [
        {
          preset_id: 'AQ64_PRESET_BUNDLE_STD',
          lane: 'AQ',
          printer_class: 'AQ64',
          version: 1,
          bundle_hash: 'sha256:demo_aq64_bundle_v1',
          signature: null,
          status: 'active',
          allowed_media_skus_json: JSON.stringify([
            'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            'AQ_MEDIA_EPSON_COLD_PRESS',
            'AQ_MEDIA_EPSON_HOT_PRESS',
          ]),
          created_at: new Date().toISOString(),
        },
      ];

      if (!_accessToken) {
        return demoBundles;
      }

      try {
        const result = await request<{ bundles: EagleEfosPresetBundle[] }>(path);
        return Array.isArray(result.bundles) ? result.bundles : [];
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoBundles;
        }
        throw error;
      }
    },

    listSites: async (status?: 'active' | 'inactive'): Promise<EagleEfosSite[]> => {
      const path = status ? `/eagle/config/sites?status=${encodeURIComponent(status)}` : '/eagle/config/sites';
      const demoSites: EagleEfosSite[] = [
        {
          site_id: 'site_eagle_single_01',
          site_name: 'Eagle Main Production',
          timezone: 'America/New_York',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      if (!_accessToken) {
        return demoSites;
      }

      try {
        const result = await request<{ sites: EagleEfosSite[] }>(path);
        return Array.isArray(result.sites) ? result.sites : [];
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoSites;
        }
        throw error;
      }
    },

    getSiteTopology: async (siteId: string): Promise<EagleEfosSiteTopology> => {
      const demoTopology: EagleEfosSiteTopology = {
        site: {
          site_id: siteId || 'site_eagle_single_01',
          site_name: 'Eagle Main Production',
          timezone: 'America/New_York',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        printers: [
          {
            printer_id: 'P_AQ64_01',
            site_id: siteId || 'site_eagle_single_01',
            lane: 'AQ',
            printer_class: 'AQ64',
            adapter: 'snmp',
            host: '10.30.0.51',
            calibration_max_age_hours: 24,
            media_source: 'device_sensed',
            enabled: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
        dispatch_queues: [
          {
            dispatch_queue_id: 'DQ_P_AQ64_01',
            site_id: siteId || 'site_eagle_single_01',
            printer_id: 'P_AQ64_01',
            lane: 'AQ',
            printer_class: 'AQ64',
            queue_path: '/eagle/dispatch/P_AQ64_01/queue',
            state: 'active',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      };

      if (!_accessToken) {
        return demoTopology;
      }

      try {
        const result = await request<{ topology: EagleEfosSiteTopology }>(
          `/eagle/config/sites/${encodeURIComponent(siteId)}/topology`,
        );
        return result.topology;
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoTopology;
        }
        throw error;
      }
    },

    getPrinterStatus: async (): Promise<{ printers: Record<string, unknown>[] }> => {
      if (!_accessToken) return { printers: [] };
      try {
        return await request<{ printers: Record<string, unknown>[] }>('/eagle/config/printers/status');
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { printers: [] };
        throw error;
      }
    },

    upsertSiteTopology: async (body: Record<string, unknown>): Promise<{ topology: EagleEfosSiteTopology | null }> => {
      if (!_accessToken) return { topology: null };
      try {
        return await request<{ topology: EagleEfosSiteTopology }>(
          '/eagle/config/sites/topology',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { topology: null };
        throw error;
      }
    },

    publishPresetBundle: async (body: {
      preset_id: string;
      lane: string;
      printer_class: string;
      version: number;
      allowed_media_skus?: string[];
    }): Promise<{ bundle: EagleEfosPresetBundle | null }> => {
      if (!_accessToken) return { bundle: null };
      try {
        return await request<{ bundle: EagleEfosPresetBundle }>(
          '/eagle/config/preset-bundles',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { bundle: null };
        throw error;
      }
    },

    upsertMediaCatalog: async (items: Array<Record<string, unknown>>): Promise<{ count: number }> => {
      if (!_accessToken) return { count: 0 };
      try {
        return await request<{ count: number }>(
          '/eagle/config/media/catalog',
          { method: 'POST', body: { items } },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { count: 0 };
        throw error;
      }
    },

    upsertMediaAliases: async (items: Array<Record<string, unknown>>): Promise<{ count: number }> => {
      if (!_accessToken) return { count: 0 };
      try {
        return await request<{ count: number }>(
          '/eagle/config/media/aliases',
          { method: 'POST', body: { items } },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { count: 0 };
        throw error;
      }
    },
  },

  // --- Blockchain ---
  blockchain: {
    status: (tokenId: string) =>
      request<BlockchainStatus>(`/blockchain/status/${tokenId}`, { public: true }),
    config: () =>
      request<BlockchainConfig>('/blockchain/config', { public: true }),
    mint: (tokenId: string) =>
      request<BlockchainStatus>(`/blockchain/mint/${tokenId}`, { method: 'POST' }),
    queueStats: () => request<QueueStats>('/blockchain/queue/stats'),

    // Event monitoring
    getEvents: (params?: { limit?: number; status?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set('limit', params.limit.toString());
      if (params?.status) qs.set('status', params.status);
      return request<Array<{
        event_id: string;
        event_type: string;
        contract_address: string;
        transaction_hash: string;
        block_number: number;
        event_data: any;
        indexed_at: string;
        processing_status: 'pending' | 'processed' | 'failed';
        error_message?: string;
      }>>(`/blockchain/events${qs.toString() ? `?${qs}` : ''}`);
    },

    // Wallet monitoring
    getWalletBalance: () => request<{
      address: string;
      balance_matic: number;
      balance_usd: number;
      last_checked: string;
      network: string;
    }>('/blockchain/wallet/balance'),

    getBalanceHistory: (params?: { days?: number }) => {
      const qs = new URLSearchParams();
      if (params?.days) qs.set('days', params.days.toString());
      return request<Array<{
        timestamp: string;
        balance_matic: number;
        balance_usd: number;
      }>>(`/blockchain/wallet/history${qs.toString() ? `?${qs}` : ''}`);
    },

    getWalletAlerts: (params?: { resolved?: boolean }) => {
      const qs = new URLSearchParams();
      if (params?.resolved !== undefined) qs.set('resolved', params.resolved.toString());
      return request<Array<{
        alert_id: string;
        severity: 'warning' | 'critical';
        threshold_matic: number;
        triggered_at: string;
        resolved_at?: string;
      }>>(`/blockchain/wallet/alerts${qs.toString() ? `?${qs}` : ''}`);
    },

    // Health monitoring
    getRPCStatus: () => request<Array<{
      endpoint: string;
      status: 'healthy' | 'degraded' | 'down';
      latency_ms: number;
      last_checked: string;
      error_message?: string;
    }>>('/blockchain/health/rpc'),

    getEventProcessingStats: () => request<{
      pending_events: number;
      processing_lag_seconds: number;
      last_event_time: string;
      events_per_minute: number;
    }>('/blockchain/health/events'),

    getGasStats: () => request<{
      base_fee_gwei: number;
      priority_fee_gwei: number;
      estimated_cost_usd: number;
      network: string;
      timestamp: string;
    }>('/blockchain/health/gas'),
  },

  // --- Print Pricing ---
  printPricing: {
    calculate: (body: {
      size_code: string;
      paper_code: string;
      product_type: 'paper_print' | 'canvas_print' | 'metal_print' | 'framed_print' | 'acrylic_print';
      edition_code: 'OE' | 'LE' | 'ME';
      edition_size?: number | null;
      artist_tier?: 'emerging' | 'established' | 'renowned' | 'master';
      time_state?: 'T0' | 'T1' | 'T2' | 'T3';
      demand_index?: number;
      mounting?: boolean;
      framing?: boolean;
    }) => request<any>('/print-pricing/calculate', { method: 'POST', body, public: true }),

    calculateBulk: (body: {
      size_code: string;
      paper_code: string;
      product_type: 'paper_print' | 'canvas_print' | 'metal_print' | 'framed_print' | 'acrylic_print';
      edition_code: 'OE' | 'LE' | 'ME';
      quantity: number;
      edition_size?: number | null;
      artist_tier?: 'emerging' | 'established' | 'renowned' | 'master';
      time_state?: 'T0' | 'T1' | 'T2' | 'T3';
      demand_index?: number;
      mounting?: boolean;
      framing?: boolean;
    }) => request<any>('/print-pricing/calculate-bulk', { method: 'POST', body, public: true }),

    getSizes: () => request<Array<{
      size_code: string;
      size_display: string;
      width_inches: number;
      height_inches: number;
      category: string;
    }>>('/print-pricing/sizes', { public: true }),

    getPapers: () => request<Array<{
      paper_code: string;
      paper_name: string;
      finish: string;
      archival_rating: string;
      cost_multiplier: number;
    }>>('/print-pricing/papers', { public: true }),

    getSizeRange: (sizeCode: string) => request<{
      size_display: string;
      min_price_usd: number;
      max_price_usd: number;
      avg_price_usd: number;
      product_count: number;
    }>(`/print-pricing/size-range/${encodeURIComponent(sizeCode)}`, { public: true }),

    editionComparison: (params?: {
      size_code?: string;
      paper_code?: string;
      product_type?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.size_code) qs.set('size_code', params.size_code);
      if (params?.paper_code) qs.set('paper_code', params.paper_code);
      if (params?.product_type) qs.set('product_type', params.product_type);
      return request<any>(`/print-pricing/edition-comparison${qs.toString() ? `?${qs}` : ''}`, { public: true });
    },
  },

  // --- Quality Scoring ---
  quality: {
    thresholds: async () => {
      try {
        return await request<{
          count: number;
          thresholds: Array<{
            threshold_id: string;
            tier: string;
            min_quality_score: number;
            description: string;
          }>;
        }>('/ops/quality/thresholds');
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return {
            ...demoQualityThresholds(),
            count: demoQualityThresholds().thresholds.length,
          };
        }
        throw error;
      }
    },

    stats: async (days: number = 30) => {
      try {
        return await request<{
          period_days: number;
          avg_score: number | null;
          total_scored: number;
          tier_breakdown: Record<string, number>;
        }>(`/ops/quality/stats?days=${days}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoQualityStats(days);
        }
        throw error;
      }
    },

    alerts: (limit: number = 10) => request<{
      count: number;
      alerts: Array<{
        alert_id: string;
        master_id: string;
        severity: string;
        message: string;
        created_at: string;
      }>;
    }>(`/ops/quality/alerts?limit=${limit}`),

    tierDistribution: async () => {
      try {
        return await request<{
          total_assets: number;
          distribution: Array<{
            tier: string;
            count: number;
            percentage: number;
          }>;
        }>('/ops/quality/tier-distribution');
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoQualityTierDistribution();
        }
        throw error;
      }
    },

    scoreHistory: (masterId: string) => request<{
      master_id: string;
      scores: Array<{
        score_id: string;
        quality_score: number;
        tier: string;
        scored_at: string;
      }>;
    }>(`/ops/quality/scores/${masterId}/history`),

    acknowledgeAlert: (alertId: string) => request<{ ok: boolean }>(`/ops/quality/alerts/${alertId}/acknowledge`, { method: 'POST' }),
  },

  // --- KYC/AML ---
  kyc: {
    myLimits: () => request<{
      current_tier: string | null;
      monthly_limit: number | null;
      spent_this_month: number;
      remaining: number | null;
    }>('/ops/kyc/limits/me'),

    myVerifications: () => request<{
      verifications: Array<{
        id: string;
        status: string;
        tier: string;
        created_at: string;
      }>;
    }>('/ops/kyc/verifications/me'),

    startVerification: (tier: string) => request<{
      verification_id: string;
      persona_inquiry_id: string;
      url: string;
    }>('/ops/kyc/verifications', { method: 'POST', body: { tier } }),

    checkTransaction: (amountUsd: number) => request<{
      allowed: boolean;
      current_tier: string | null;
      monthly_limit: number | null;
      spent_this_month: number;
      reason?: string;
    }>('/ops/kyc/check-transaction', { method: 'POST', body: { amount_usd: amountUsd } }),
  },

  // --- AI Valuation ---
  aiValuation: {
    models: () => request<{
      count: number;
      models: Array<{
        model_name: string;
        version: string;
        active: boolean;
      }>;
    }>('/ops/ai-valuation/models'),

    myBudget: () => request<{
      monthly_limit: number;
      spent_this_month: number;
      remaining: number;
      requests_this_month: number;
    }>('/ops/ai/budget/me'),
  },

  // --- Health ---
  health: {
    check: () => request<HealthStatus>('/health', { public: true }),
    live: () => request<HealthStatus>('/health/live', { public: true }),
    ready: () => request<HealthStatus>('/health/ready', { public: true }),
  },

  // --- Verify Certificate (public) ---
  verifyCertificate: (certificateNumber: string) =>
    request<CertificateVerification>(`/public/verify-certificate?certificate_number=${certificateNumber}`, { public: true }),

  // --- Chroma: Print Spec Validation & Intake ---
  chroma: {
    /**
     * Validate file spec before intake. Checks ICC profile, effective PPI,
     * bit depth, border geometry, and file format. Returns inline feedback
     * to surface in the capture session creation form.
     */
    validateIntake: (body: {
      master_id?: string;
      pixel_width: number;
      pixel_height: number;
      bit_depth: number;
      icc_profile_name: string;
      file_format?: string;
      file_size_bytes?: number;
      // Print size context for PPI check
      print_width_in?: number;
      print_height_in?: number;
      border_preset?: 'B0' | 'B1' | 'B2' | 'CUSTOM';
      border_in?: number;
      role?: 'inbound' | 'locked_master';
      operator_notes?: string;
    }) => request<SpecValidationResult>('/chroma/intake', { method: 'POST', body }),

    /** Get a stored spec validation result by ID */
    getValidation: (validationId: string) =>
      request<SpecValidationResult>(`/chroma/validation/${validationId}`),

    /** Get active remediation queue entries (FAIL/CONDITIONAL awaiting operator) */
    getRemediationQueue: (params?: { master_id?: string; status?: string }) => {
      const qs = new URLSearchParams();
      if (params?.master_id) qs.set('master_id', params.master_id);
      if (params?.status) qs.set('status', params.status);
      return request<Array<{
        queue_id: string;
        master_id: string;
        validation_id: string;
        status: string;
        overall_status: string;
        issues: string[];
        assigned_to?: string;
        created_at: string;
        resolved_at?: string;
      }>>(`/chroma/remediation${qs.toString() ? `?${qs}` : ''}`);
    },

    /** Lock a master asset, creating an immutable version record */
    lockMaster: (body: {
      master_id: string;
      operator_id: string;
      file_path: string;
      icc_profile_name: string;
      pixel_width: number;
      pixel_height: number;
      bit_depth: number;
      file_size_bytes?: number;
      notes?: string;
    }) => request<LockMasterResult>('/chroma/master/lock', { method: 'POST', body }),

    /** Get the lock status for a master asset */
    getLockStatus: (masterId: string) =>
      request<MasterLockStatus>(`/chroma/master/${encodeURIComponent(masterId)}/lock-status`),

    /** List all active print SKUs */
    listSkus: () => request<PrintSku[]>('/chroma/skus'),

    /** Get a single SKU by code */
    getSku: (skuCode: string) =>
      request<PrintSku>(`/chroma/skus/${encodeURIComponent(skuCode)}`),

    /** Check which SKUs a master asset can satisfy given its pixel dimensions */
    checkSkuReadiness: (body: {
      pixel_width: number;
      pixel_height: number;
      policy_id?: string;
    }) => request<SkuPrintReadiness[]>('/chroma/skus/readiness', { method: 'POST', body }),

    /** Get the current print pricing policy */
    getPricingPolicy: () =>
      request<{
        policy_id: string;
        policy_name: string;
        margin_gross: number;
        base_material_cost_usd: number;
        ink_cost_per_sqin_usd: number;
        labor_setup_usd: number;
        overhead_usd: number;
        price_rounding_ladder: string;
        rush_multiplier: number;
        economy_discount: number;
        is_active: boolean;
        effective_from: string;
      }>('/chroma/pricing-policy'),

    /** Get computed price for a specific SKU */
    getSkuPrice: (skuCode: string) =>
      request<ComputedSkuPrice>(`/chroma/skus/${encodeURIComponent(skuCode)}`),

    // ── Booking ──────────────────────────────────────────────────

    /** List active capture services (public) */
    listBookingServices: async (locationId?: string) => {
      try {
        const qs = locationId ? `?location_id=${encodeURIComponent(locationId)}` : '';
        return await request<{ services: ChromaServiceDTO[]; count: number }>(`/chroma/booking/services${qs}`, { public: true });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoChromaServices();
        throw error;
      }
    },

    /** Get available time slots for a service + date range (public) */
    getAvailability: (params: { service_id: string; start_date: string; end_date: string }) => {
      const qs = new URLSearchParams(params).toString();
      return request<{ slots: ChromaAvailableSlotDTO[]; count: number; service: ChromaServiceDTO | null }>(`/chroma/booking/availability?${qs}`, { public: true });
    },

    /** Create a 10-min hold on a time slot */
    createHold: (body: {
      service_id: string;
      resource_id: string;
      slot_start: string;
      slot_end: string;
      idempotency_key: string;
    }) => request<ChromaBookingHoldDTO>('/chroma/booking/holds', { method: 'POST', body }),

    /** Release a hold */
    releaseHold: (holdId: string) =>
      request<{ message: string }>(`/chroma/booking/holds/${encodeURIComponent(holdId)}`, { method: 'DELETE' }),

    /** Create Stripe checkout session from a hold */
    createBookingCheckout: (body: { hold_id: string; success_url: string; cancel_url: string }) =>
      request<{ checkout_url: string; stripe_session_id: string; hold_id: string }>('/chroma/booking/checkout', { method: 'POST', body }),

    /** List user's bookings */
    listBookings: async (params?: { status?: string; limit?: number; offset?: number }) => {
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.limit) qs.set('limit', String(params.limit));
        if (params?.offset) qs.set('offset', String(params.offset));
        return await request<{ bookings: ChromaBookingDTO[]; pagination: { total: number; limit: number; offset: number } }>(`/chroma/booking/bookings${qs.toString() ? `?${qs}` : ''}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demoChromaBookings() as any;
        throw error;
      }
    },

    /** Get a single booking detail */
    getBooking: (bookingId: string) =>
      request<ChromaBookingDTO>(`/chroma/booking/bookings/${encodeURIComponent(bookingId)}`),

    /** Submit pre-session intake form */
    submitIntake: (bookingId: string, body: {
      artwork_title: string;
      artwork_medium?: string;
      artwork_dimensions?: string;
      artwork_year?: string;
      special_requirements?: string;
      artist_statement?: string;
      insurance_value_usd?: number;
      fragile?: boolean;
      requires_crating?: boolean;
    }) => request<ChromaBookingIntakeDTO>(`/chroma/booking/bookings/${encodeURIComponent(bookingId)}/intake`, { method: 'POST', body }),
  },

  // --- ARC: Derivative Factory ---
  derivatives: {
    /** Build a deterministic render spec for a derivative */
    buildSpec: (body: {
      master_id: string;
      master_version: string;
      sku_code: string;
      output_format?: 'tif' | 'jpg';
      notes?: string;
      order_id?: string;
      license_id?: string;
    }) => request<{
      spec_id: string;
      master_id: string;
      master_version: string;
      sku_code: string;
      output_format: string;
      status: string;
      created_at: string;
    }>('/arc/derivatives/spec', { method: 'POST', body }),

    /** Enqueue a render spec for processing */
    enqueue: (specId: string) =>
      request<{ queued: boolean; spec_id: string }>('/arc/derivatives/enqueue', {
        method: 'POST',
        body: { spec_id: specId },
      }),

    /** Get a derivative render spec by ID */
    getSpec: (specId: string) =>
      request<{
        spec_id: string;
        master_id: string;
        master_version: string;
        sku_code: string;
        output_format: string;
        output_path?: string;
        sha256_hash?: string;
        status: string;
        rendered_at?: string;
        created_at: string;
      }>(`/arc/derivatives/${encodeURIComponent(specId)}`),
  },

  // --- Eagle Print Orchestrator ---
  eaglePrint: {
    // Presets
    listPresets: async (params?: { active_only?: boolean; printer_model?: string }) => {
      if (!_accessToken) {
        return { presets: demoEaglePresets(params) };
      }
      const qs = new URLSearchParams();
      if (params?.active_only !== undefined) qs.set('active_only', String(params.active_only));
      if (params?.printer_model) qs.set('printer_model', params.printer_model);
      const q = qs.toString();
      try {
        return await request<{ presets: EaglePrintPreset[] }>(`/eagle/print/presets${q ? `?${q}` : ''}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { presets: demoEaglePresets(params) };
        }
        throw error;
      }
    },

    // Jobs
    createJob: async (body: {
      printer_id: string;
      roll_width_in: 24 | 36 | 44;
      preset_id: string;
      allow_rotate_90?: boolean;
      gutter_in?: number;
      render_dpi?: number;
      priority?: number;
    }) => {
      if (!_accessToken) {
        return { job: demoEagleCreateJob(body) };
      }
      try {
        return await request<{ job: EaglePrintJob }>('/eagle/print/jobs', { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleCreateJob(body) };
        }
        throw error;
      }
    },

    listJobs: async (params?: { status?: string; printer_id?: string; limit?: number; offset?: number }) => {
      if (!_accessToken) {
        return demoEagleListJobs(params);
      }
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.printer_id) qs.set('printer_id', params.printer_id);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      const q = qs.toString();
      try {
        return await request<{ jobs: EaglePrintJob[]; total: number }>(`/eagle/print/jobs${q ? `?${q}` : ''}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoEagleListJobs(params);
        }
        throw error;
      }
    },

    getJob: async (jobId: string) => {
      if (!_accessToken) {
        return demoEagleGetJob(jobId);
      }
      try {
        return await request<{
          job: EaglePrintJob;
          items: EaglePrintJobItem[];
          outputs: EaglePrintOutput[];
        }>(`/eagle/print/jobs/${jobId}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoEagleGetJob(jobId);
        }
        throw error;
      }
    },

    // Items
    addItems: async (jobId: string, items: Array<{
      derivative_asset_id: string;
      derivative_sha256: string;
      final_w_in: number;
      final_h_in: number;
      qty?: number;
      title?: string;
      sku?: string;
    }>) => {
      if (!_accessToken) {
        return { items: demoEagleAddItems(jobId, items) };
      }
      try {
        return await request<{ items: EaglePrintJobItem[] }>(`/eagle/print/jobs/${jobId}/items`, {
          method: 'POST',
          body: { items },
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { items: demoEagleAddItems(jobId, items) };
        }
        throw error;
      }
    },

    // Lifecycle
    commit: async (jobId: string, body?: { confirm_loaded_roll_width_in?: number }) => {
      if (!_accessToken) {
        return { job: demoEagleCommit(jobId) };
      }
      try {
        return await request<{ job: EaglePrintJob }>(`/eagle/print/jobs/${jobId}/commit`, {
          method: 'POST',
          body: body ?? {},
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleCommit(jobId) };
        }
        throw error;
      }
    },

    impose: async (jobId: string, algorithm: 'MAXRECTS_BSSF' = 'MAXRECTS_BSSF') => {
      if (!_accessToken) {
        return demoEagleImpose(jobId);
      }
      try {
        return await request<{
          job: EaglePrintJob;
          layout_hash: string;
          metrics: {
            content_width_in: number;
            roll_length_in: number;
            used_height_in: number;
            waste_percent: number;
            estimated_cuts: number;
            layout_hash: string;
          };
        }>(`/eagle/print/jobs/${jobId}/impose`, { method: 'POST', body: { algorithm } });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoEagleImpose(jobId);
        }
        throw error;
      }
    },

    render: async (jobId: string, opts?: { override_dpi?: number }) => {
      if (!_accessToken) {
        return demoEagleRender(jobId);
      }
      try {
        return await request<{ job: EaglePrintJob; render?: Record<string, unknown> }>(`/eagle/print/jobs/${jobId}/render`, {
          method: 'POST',
          body: opts ?? {},
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return demoEagleRender(jobId);
        }
        throw error;
      }
    },

    submit: async (jobId: string, body: {
      target_print_server: string;
      confirm_roll_width_in: number;
      confirm_paper_loaded: boolean;
      override_roll_mismatch?: boolean;
      override_reason?: string;
    }) => {
      if (!_accessToken) {
        return { job: demoEagleSubmit(jobId, body) };
      }
      try {
        return await request<{ job: EaglePrintJob }>(`/eagle/print/jobs/${jobId}/submit`, { method: 'POST', body });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleSubmit(jobId, body) };
        }
        throw error;
      }
    },

    cancel: async (jobId: string, reason?: string) => {
      if (!_accessToken) {
        return { job: demoEagleCancel(jobId) };
      }
      try {
        return await request<{ job: EaglePrintJob }>(`/eagle/print/jobs/${jobId}/cancel`, {
          method: 'POST',
          body: { reason },
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleCancel(jobId) };
        }
        throw error;
      }
    },

    qcPass: async (jobId: string, notes?: string) => {
      if (!_accessToken) {
        return { job: demoEagleQcPass(jobId) };
      }
      try {
        return await request<{ job: EaglePrintJob }>(`/eagle/print/jobs/${jobId}/qc/pass`, {
          method: 'POST',
          body: { notes },
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleQcPass(jobId) };
        }
        throw error;
      }
    },

    qcFail: async (jobId: string, reason: string, action?: string, notes?: string) => {
      if (!_accessToken) {
        return { job: demoEagleQcFail(jobId, action) };
      }
      try {
        return await request<{ job: EaglePrintJob }>(`/eagle/print/jobs/${jobId}/qc/fail`, {
          method: 'POST',
          body: { reason, action, notes },
        });
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { job: demoEagleQcFail(jobId, action) };
        }
        throw error;
      }
    },

    seedSimulation: async (opts?: {
      printer_id?: string;
      roll_width_in?: 24 | 36 | 44;
      preset_id?: string;
      item_count?: number;
      priority?: number;
      advance_to?: 'DRAFT' | 'COMMITTED' | 'IMPOSED' | 'RENDERED' | 'QC';
    }) => {
      const presets = (await api.eaglePrint.listPresets()).presets;
      if (presets.length === 0) {
        throw new Error('No print presets available for simulation');
      }

      const selectedPreset = presets.find((p) => p.preset_id === opts?.preset_id) ?? presets[0]!;
      const allowedRolls = selectedPreset.roll_widths_csv
        .split(',')
        .map((raw) => Number(raw.trim()))
        .filter((value) => value === 24 || value === 36 || value === 44) as Array<24 | 36 | 44>;
      const rollWidth = opts?.roll_width_in && allowedRolls.includes(opts.roll_width_in)
        ? opts.roll_width_in
        : (allowedRolls[0] ?? 44);

      const created = await api.eaglePrint.createJob({
        printer_id: opts?.printer_id ?? 'P9570-01',
        roll_width_in: rollWidth,
        preset_id: selectedPreset.preset_id,
        priority: opts?.priority ?? 0,
      });

      const seededItems = buildSeedSimulationItems(opts?.item_count ?? 3);
      const added = await api.eaglePrint.addItems(created.job.eagle_print_job_id, seededItems);

      let job = created.job;
      const target = opts?.advance_to ?? 'DRAFT';
      if (target !== 'DRAFT') {
        job = (await api.eaglePrint.commit(job.eagle_print_job_id)).job;
      }
      if (target === 'IMPOSED' || target === 'RENDERED' || target === 'QC') {
        job = (await api.eaglePrint.impose(job.eagle_print_job_id)).job;
      }
      if (target === 'RENDERED' || target === 'QC') {
        job = (await api.eaglePrint.render(job.eagle_print_job_id)).job;
      }
      if (target === 'QC') {
        job = (await api.eaglePrint.submit(job.eagle_print_job_id, {
          target_print_server: 'DEMO-P9570-HOT1',
          confirm_roll_width_in: job.roll_width_in,
          confirm_paper_loaded: true,
        })).job;
      }

      return { job, items: added.items };
    },

    // Preview
    getPreviewSvgUrl: (jobId: string) => {
      if (!_accessToken || jobId.startsWith('eagle_demo_')) {
        const svg = [
          '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480">',
          '<rect width="100%" height="100%" fill="#0f172a"/>',
          '<rect x="24" y="24" width="912" height="432" fill="#111827" stroke="#374151"/>',
          '<text x="50%" y="46%" text-anchor="middle" fill="#e5e7eb" font-family="monospace" font-size="22">Simulation Preview</text>',
          `<text x="50%" y="56%" text-anchor="middle" fill="#9ca3af" font-family="monospace" font-size="14">${jobId}</text>`,
          '</svg>',
        ].join('');
        return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
      }
      return `${_baseUrl}${_apiPrefix}/eagle/print/jobs/${jobId}/preview.svg`;
    },

    // Events
    getEvents: async (jobId: string) => {
      if (!_accessToken) {
        return { events: demoEagleEvents(jobId) };
      }
      try {
        return await request<{ events: EaglePrintEvent[] }>(`/eagle/print/jobs/${jobId}/events`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) {
          return { events: demoEagleEvents(jobId) };
        }
        throw error;
      }
    },
  },

  // ── ARC Licensing Deal Room ──────────────────────────────────────────────
  licensing: {
    createDeal: (body: { client_id: string; title: string; owner_user_id: string; stage?: string; estimated_value_cents?: number; close_target_date?: string; probability?: number; notes?: string }) =>
      request<{ ok: boolean; data: { deal: LicensingDeal } }>('/arc/licensing/deals', { method: 'POST', body }),

    listDeals: (params?: { stage?: string; owner?: string; client_id?: string; limit?: number; offset?: number }) => {
      const qs = params ? '?' + new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]),
      ).toString() : '';
      return request<{ ok: boolean; data: { deals: LicensingDeal[]; total: number } }>(`/arc/licensing/deals${qs}`);
    },

    getDeal: (dealId: string) =>
      request<{ ok: boolean; data: DealRoomDTO }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}`),

    updateDeal: (dealId: string, body: { stage?: string; title?: string; estimated_value_cents?: number; probability?: number; notes?: string; close_target_date?: string }) =>
      request<{ ok: boolean; data: { deal: LicensingDeal } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}`, { method: 'PATCH', body }),

    attachAssets: (dealId: string, body: { assets: { asset_id: string; role?: string }[] }) =>
      request<{ ok: boolean; data: { attached: LicenseDealAsset[] } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/assets`, { method: 'POST', body }),

    detachAsset: (dealId: string, assetId: string) =>
      request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' }),

    setTerms: (dealId: string, body: { scope: string; fee_model: string; territory?: string; start_at?: string; end_at?: string; fee_cents?: number; revshare_bps?: number; per_location_cents?: number; edition_cap?: number }) =>
      request<{ ok: boolean; data: { terms: LicenseTerms } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/terms`, { method: 'POST', body }),

    createContact: (body: { client_id: string; name: string; email?: string; phone?: string; role?: string; is_primary?: boolean }) =>
      request<{ ok: boolean; data: { contact: LicenseContact } }>('/arc/licensing/contacts', { method: 'POST', body }),

    listContacts: (clientId: string) =>
      request<{ ok: boolean; data: { contacts: LicenseContact[] } }>(`/arc/licensing/contacts?client_id=${encodeURIComponent(clientId)}`),
  },

  // ── ARC Contract Management ─────────────────────────────────────────────
  contracts: {
    createTemplate: (body: { name: string; storage_uri: string; sha256: string; variables_schema_json: string; version?: number }) =>
      request<{ ok: boolean; data: { template: ContractTemplate } }>('/arc/licensing/templates', { method: 'POST', body }),

    listTemplates: (params?: { active_only?: string; limit?: number; offset?: number }) => {
      const qs = params ? '?' + new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]),
      ).toString() : '';
      return request<{ ok: boolean; data: { templates: ContractTemplate[]; total: number } }>(`/arc/licensing/templates${qs}`);
    },

    generateDocument: (dealId: string, body: { template_id: string; output_format?: string }) =>
      request<{ ok: boolean; data: { document: ContractDocument } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/documents/generate`, { method: 'POST', body }),

    uploadDocument: (dealId: string, body: { storage_uri: string; sha256: string; doc_format: string }) =>
      request<{ ok: boolean; data: { document: ContractDocument } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/documents/upload`, { method: 'POST', body }),

    listDocuments: (dealId: string) =>
      request<{ ok: boolean; data: { documents: ContractDocument[] } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/documents`),

    requestApproval: (dealId: string, body: { doc_id: string; approver_user_id: string }) =>
      request<{ ok: boolean; data: { approval: ContractApproval } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/approvals`, { method: 'POST', body }),

    decideApproval: (approvalId: string, body: { status: 'APPROVED' | 'REJECTED'; comment?: string }) =>
      request<{ ok: boolean; data: { approval: ContractApproval } }>(`/arc/licensing/approvals/${encodeURIComponent(approvalId)}`, { method: 'PATCH', body }),
  },

  // ── ARC E-Sign ──────────────────────────────────────────────────────────
  signatures: {
    send: (dealId: string, body: { doc_id: string; provider: string; signers_json: string }) =>
      request<{ ok: boolean; data: { envelope: SignatureEnvelope } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/signatures/send`, { method: 'POST', body }),

    listEnvelopes: (dealId: string) =>
      request<{ ok: boolean; data: { envelopes: SignatureEnvelope[] } }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/signatures`),
  },

  // ── ARC Asset Passport ──────────────────────────────────────────────────
  passport: {
    getInternal: (assetId: string) =>
      request<{ ok: boolean; data: AssetPassportDTO }>(`/arc/assets/${encodeURIComponent(assetId)}/passport`),

    getPublic: (assetId: string) =>
      request<{ ok: boolean; data: AssetPassportDTO }>(`/arc/assets/${encodeURIComponent(assetId)}/passport/public`, { public: true }),

    getUtility: (assetId: string) =>
      request<{ ok: boolean; data: { schedules: UtilitySchedule[] } }>(`/arc/assets/${encodeURIComponent(assetId)}/utility`, { public: true }),

    createSchedule: (body: { master_asset_id: string; milestone_at: string; utility_code: string; label: string; created_by: string; description?: string; condition_json?: string }) =>
      request<{ ok: boolean; data: { schedule: UtilitySchedule } }>('/arc/utility/schedules', { method: 'POST', body }),

    updateSchedule: (scheduleId: string, body: { milestone_at?: string; label?: string; description?: string; is_enabled?: boolean }) =>
      request<{ ok: boolean; data: { schedule: UtilitySchedule } }>(`/arc/utility/schedules/${encodeURIComponent(scheduleId)}`, { method: 'PATCH', body }),

    deleteSchedule: (scheduleId: string) =>
      request<{ ok: boolean }>(`/arc/utility/schedules/${encodeURIComponent(scheduleId)}`, { method: 'DELETE' }),
  },

  // ── Billing (Customer) ──────────────────────────────────────────────
  billing: {
    invoices: (params?: { status?: string; page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { invoices: Invoice[]; total?: number } }>(`/billing/invoices${q ? `?${q}` : ''}`);
    },

    invoice: (invoiceId: string) =>
      request<{ ok: boolean; data: { invoice: Invoice } }>(`/billing/invoices/${encodeURIComponent(invoiceId)}`),

    pay: (invoiceId: string, idempotencyKey?: string) =>
      request<{ ok: boolean; data: { client_secret: string; payment_intent_id: string; amount_cents: number; currency: string } }>(
        `/billing/invoices/${encodeURIComponent(invoiceId)}/pay`,
        {
          method: 'POST',
          body: idempotencyKey ? { idempotency_key: idempotencyKey } : {},
        },
      ),

    receipt: (invoiceId: string) =>
      request<{ ok: boolean; data: { receipt: BillingReceipt } }>(`/billing/invoices/${encodeURIComponent(invoiceId)}/receipt`),
  },

  // ── Billing (Admin) ───────────────────────────────────────────────
  adminBilling: {
    list: (params?: { status?: string; account_id?: string; page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.account_id) qs.set('account_id', params.account_id);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { invoices: Invoice[]; total: number; page: number; page_size: number } }>(`/admin/invoices${q ? `?${q}` : ''}`);
    },

    get: (invoiceId: string) =>
      request<{ ok: boolean; data: { invoice: Invoice; account: { account_id: string; name: string; default_email: string }; contacts: { contact_id: string; email: string; name: string; role: string }[] } }>(
        `/admin/invoices/${encodeURIComponent(invoiceId)}`,
      ),

    create: (body: { account_id: string; kind: 'one_off' | 'net_terms'; currency: string; terms_days?: number; lines: { description: string; quantity: number; unit_price_cents: number; sku?: string }[]; tax_cents?: number }) =>
      request<{ ok: boolean; data: { invoice_id: string; invoice: Invoice } }>('/admin/invoices', {
        method: 'POST',
        body,
      }),

    issue: (invoiceId: string) =>
      request<{ ok: boolean; data: { invoice: Invoice } }>(
        `/admin/invoices/${encodeURIComponent(invoiceId)}/issue`,
        { method: 'POST' },
      ),

    void: (invoiceId: string, reason: string) =>
      request<{ ok: boolean; data: { invoice: Invoice } }>(
        `/admin/invoices/${encodeURIComponent(invoiceId)}/void`,
        { method: 'POST', body: { reason } },
      ),

    emails: (invoiceId: string) =>
      request<{ ok: boolean; data: { emails: { email_id: string; template: string; recipient: string; status: string; created_at: string }[] } }>(
        `/admin/invoices/${encodeURIComponent(invoiceId)}/emails`,
      ),

    resendEmail: (invoiceId: string, template: string) =>
      request<{ ok: boolean }>(`/admin/invoices/${encodeURIComponent(invoiceId)}/email/resend`, {
        method: 'POST',
        body: { template },
      }),

    exceptions: () =>
      request<{ ok: boolean; data: { exceptions: { exception_id: string; exception_class: string; primary_id: string; invoice_id: string | null; details_json: string; status: string; created_at: string }[] } }>(
        '/admin/billing/exceptions',
      ),

    resolveException: (exceptionId: string, resolutionNotes: string) =>
      request<{ ok: boolean }>(`/admin/billing/exceptions/${encodeURIComponent(exceptionId)}/resolve`, {
        method: 'POST',
        body: { resolution_notes: resolutionNotes },
      }),

    sendEmail: (invoiceId: string, body: { to: string; subject: string; body_html: string }) =>
      request<{ ok: boolean; data: { message: string; email_id: string | null } }>(
        `/admin/invoices/${encodeURIComponent(invoiceId)}/email/send`,
        { method: 'POST', body },
      ),
  },

  // ── Estimates ─────────────────────────────────────────────────────

  adminEstimates: {
    list: (params?: { status?: string; account_id?: string; page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.account_id) qs.set('account_id', params.account_id);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { estimates: Estimate[]; total: number; page: number; page_size: number } }>(`/admin/estimates${q ? `?${q}` : ''}`);
    },

    get: (estimateId: string) =>
      request<{ ok: boolean; data: { estimate: Estimate } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}`,
      ),

    create: (body: { account_id: string; currency?: string; lines: { description: string; quantity: number; unit_price_cents: number; sku?: string }[]; notes?: string; terms_text?: string; valid_days?: number; metadata_json?: string }) =>
      request<{ ok: boolean; data: { estimate_id: string } }>('/admin/estimates', {
        method: 'POST',
        body,
      }),

    update: (estimateId: string, body: { notes?: string; terms_text?: string; valid_until?: string }) =>
      request<{ ok: boolean; data: { estimate: Estimate } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}`,
        { method: 'PATCH', body },
      ),

    send: (estimateId: string) =>
      request<{ ok: boolean; data: { estimate: Estimate } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}/send`,
        { method: 'POST' },
      ),

    accept: (estimateId: string) =>
      request<{ ok: boolean; data: { estimate: Estimate } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}/accept`,
        { method: 'POST' },
      ),

    decline: (estimateId: string, body?: { reason?: string }) =>
      request<{ ok: boolean; data: { estimate: Estimate } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}/decline`,
        { method: 'POST', body: body || {} },
      ),

    convert: (estimateId: string) =>
      request<{ ok: boolean; data: { estimate: Estimate; invoice_id: string } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}/convert`,
        { method: 'POST' },
      ),

    sendEmail: (estimateId: string, body: { to: string; subject: string; body_html: string }) =>
      request<{ ok: boolean; data: { message: string; email_id: string | null } }>(
        `/admin/estimates/${encodeURIComponent(estimateId)}/email/send`,
        { method: 'POST', body },
      ),
  },

  // ── Credit Notes ──────────────────────────────────────────────────

  adminCreditNotes: {
    list: (params?: { status?: string; account_id?: string; invoice_id?: string; page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.account_id) qs.set('account_id', params.account_id);
      if (params?.invoice_id) qs.set('invoice_id', params.invoice_id);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { credit_notes: CreditNote[]; total: number } }>(`/admin/credit-notes${q ? `?${q}` : ''}`);
    },

    get: (creditNoteId: string) =>
      request<{ ok: boolean; data: { credit_note: CreditNote } }>(
        `/admin/credit-notes/${encodeURIComponent(creditNoteId)}`,
      ),

    create: (body: { account_id: string; invoice_id?: string; currency?: string; reason: string; lines: { description: string; quantity: number; unit_price_cents: number; invoice_line_id?: string }[]; metadata_json?: string }) =>
      request<{ ok: boolean; data: { credit_note_id: string } }>('/admin/credit-notes', {
        method: 'POST',
        body,
      }),

    update: (creditNoteId: string, body: {
      reason?: string;
      lines?: Array<{ description: string; quantity: number; unit_price_cents: number; invoice_line_id?: string }>;
    }) =>
      request<{ ok: boolean; data: { credit_note: CreditNote } }>(
        `/admin/credit-notes/${encodeURIComponent(creditNoteId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    issue: (creditNoteId: string) =>
      request<{ ok: boolean; data: { credit_note: CreditNote } }>(
        `/admin/credit-notes/${encodeURIComponent(creditNoteId)}/issue`,
        { method: 'POST' },
      ),

    void: (creditNoteId: string, reason?: string) =>
      request<{ ok: boolean; data: { credit_note: CreditNote } }>(
        `/admin/credit-notes/${encodeURIComponent(creditNoteId)}/void`,
        { method: 'POST', body: { reason } },
      ),
  },

  // ── Customers ─────────────────────────────────────────────────────

  // ── Vendors ──────────────────────────────────────────────────────

  adminVendors: {
    list: (params?: { status?: string; search?: string; limit?: number; offset?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.search) qs.set('search', params.search);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      const q = qs.toString();
      return request<{ ok: boolean; data: { vendors: Vendor[]; total: number } }>(`/admin/vendors${q ? `?${q}` : ''}`);
    },

    get: (vendorId: string) =>
      request<{ ok: boolean; data: { vendor: Vendor } }>(
        `/admin/vendors/${encodeURIComponent(vendorId)}`,
      ),

    create: (body: {
      name: string;
      contact_name?: string;
      email?: string;
      phone?: string;
      website?: string;
      address_line1?: string;
      address_line2?: string;
      city?: string;
      state_province?: string;
      postal_code?: string;
      country?: string;
      tax_id?: string;
      payment_terms_days?: number;
      currency?: string;
      notes?: string;
    }) =>
      request<{ ok: boolean; data: { vendor: Vendor } }>('/admin/vendors', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    update: (vendorId: string, body: {
      name?: string;
      contact_name?: string | null;
      email?: string | null;
      phone?: string | null;
      website?: string | null;
      address_line1?: string | null;
      address_line2?: string | null;
      city?: string | null;
      state_province?: string | null;
      postal_code?: string | null;
      country?: string | null;
      tax_id?: string | null;
      payment_terms_days?: number;
      currency?: string;
      notes?: string | null;
      status?: 'active' | 'inactive';
    }) =>
      request<{ ok: boolean; data: { vendor: Vendor } }>(
        `/admin/vendors/${encodeURIComponent(vendorId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    deactivate: (vendorId: string) =>
      request<{ ok: boolean; data: { vendor: Vendor } }>(
        `/admin/vendors/${encodeURIComponent(vendorId)}`,
        { method: 'DELETE' },
      ),
  },

  // ── Products & Services ─────────────────────────────────────────────
  adminProducts: {
    list: (params?: { type?: string; category_id?: string; status?: string; search?: string; limit?: number; offset?: number }) =>
      request<{ ok: boolean; data: { products: Product[]; total: number } }>(
        `/admin/products${params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString() : ''}`,
      ),

    get: (productId: string) =>
      request<{ ok: boolean; data: { product: Product } }>(
        `/admin/products/${encodeURIComponent(productId)}`,
      ),

    create: (body: {
      name: string;
      sku: string;
      type: 'product' | 'service';
      unit_price_cents: number;
      description?: string;
      category_id?: string;
      cost_price_cents?: number;
      currency?: string;
      tax_rate_id?: string;
      unit_of_measure?: string;
      is_trackable?: boolean;
      reorder_point?: number;
      reorder_quantity?: number;
      quantity_on_hand?: number;
      image_url?: string;
      notes?: string;
    }) =>
      request<{ ok: boolean; data: { product: Product } }>(
        '/admin/products',
        { method: 'POST', body: JSON.stringify(body) },
      ),

    update: (productId: string, body: {
      name?: string;
      description?: string | null;
      category_id?: string | null;
      unit_price_cents?: number;
      cost_price_cents?: number;
      currency?: string;
      tax_rate_id?: string | null;
      unit_of_measure?: string;
      is_trackable?: boolean;
      reorder_point?: number;
      reorder_quantity?: number;
      image_url?: string | null;
      notes?: string | null;
      status?: 'active' | 'inactive' | 'archived';
    }) =>
      request<{ ok: boolean; data: { product: Product } }>(
        `/admin/products/${encodeURIComponent(productId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    archive: (productId: string) =>
      request<{ ok: boolean; data: { archived: boolean } }>(
        `/admin/products/${encodeURIComponent(productId)}`,
        { method: 'DELETE' },
      ),

    getTransactions: (productId: string, params?: { type?: string; limit?: number; offset?: number }) =>
      request<{ ok: boolean; data: { transactions: InventoryTransaction[] } }>(
        `/admin/products/${encodeURIComponent(productId)}/transactions${params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString() : ''}`,
      ),

    adjustStock: (productId: string, body: {
      quantity: number;
      type: string;
      notes?: string;
      reference_type?: string;
      reference_id?: string;
      unit_cost_cents?: number;
    }) =>
      request<{ ok: boolean; data: { transaction_id: string } }>(
        `/admin/products/${encodeURIComponent(productId)}/adjust`,
        { method: 'POST', body: JSON.stringify(body) },
      ),

    addAttachment: (productId: string, body: {
      document_type: string;
      title: string;
      document_id?: string;
      description?: string;
      file_url?: string;
    }) =>
      request<{ ok: boolean; data: { attachment_id: string } }>(
        `/admin/products/${encodeURIComponent(productId)}/attachments`,
        { method: 'POST', body: JSON.stringify(body) },
      ),

    listAttachments: (productId: string) =>
      request<{ ok: boolean; data: { attachments: ProductAttachment[] } }>(
        `/admin/products/${encodeURIComponent(productId)}/attachments`,
      ),

    removeAttachment: (productId: string, attachmentId: string) =>
      request<{ ok: boolean; data: { removed: boolean } }>(
        `/admin/products/${encodeURIComponent(productId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: 'DELETE' },
      ),

    inventorySummary: () =>
      request<{ ok: boolean; data: { total_products: number; total_value_cents: number; low_stock_count: number; out_of_stock_count: number } }>(
        '/admin/products/inventory/summary',
      ),

    lowStock: () =>
      request<{ ok: boolean; data: { products: Product[] } }>(
        '/admin/products/inventory/low-stock',
      ),
  },

  // ── Product Categories ──────────────────────────────────────────────
  adminProductCategories: {
    list: (activeOnly?: boolean) =>
      request<{ ok: boolean; data: { categories: ProductCategory[] } }>(
        `/admin/product-categories${activeOnly ? '?active_only=true' : ''}`,
      ),

    create: (body: { name: string; code?: string; description?: string; parent_category_id?: string; sort_order?: number }) =>
      request<{ ok: boolean; data: { category: ProductCategory } }>(
        '/admin/product-categories',
        { method: 'POST', body: JSON.stringify(body) },
      ),

    update: (categoryId: string, body: { name?: string; code?: string | null; description?: string | null; sort_order?: number; is_active?: boolean }) =>
      request<{ ok: boolean; data: { category: ProductCategory } }>(
        `/admin/product-categories/${encodeURIComponent(categoryId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    deactivate: (categoryId: string) =>
      request<{ ok: boolean; data: { deactivated: boolean } }>(
        `/admin/product-categories/${encodeURIComponent(categoryId)}`,
        { method: 'DELETE' },
      ),
  },

  // ── Purchase Orders ─────────────────────────────────────────────────
  adminPurchaseOrders: {
    list: (params?: { status?: string; vendor_id?: string; search?: string; limit?: number; offset?: number }) =>
      request<{ ok: boolean; data: { orders: PurchaseOrder[]; total: number } }>(
        `/admin/purchase-orders${params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString() : ''}`,
      ),

    get: (poId: string) =>
      request<{ ok: boolean; data: { order: PurchaseOrder } }>(
        `/admin/purchase-orders/${encodeURIComponent(poId)}`,
      ),

    create: (body: {
      vendor_id: string;
      order_date?: string;
      expected_date?: string;
      currency?: string;
      shipping_address?: string;
      notes?: string;
      lines: Array<{ product_id?: string; description: string; quantity: number; unit_price_cents: number }>;
    }) =>
      request<{ ok: boolean; data: { order: PurchaseOrder } }>(
        '/admin/purchase-orders',
        { method: 'POST', body: JSON.stringify(body) },
      ),

    update: (poId: string, body: {
      vendor_id?: string;
      order_date?: string | null;
      expected_date?: string | null;
      currency?: string;
      shipping_address?: string | null;
      notes?: string | null;
      lines?: Array<{ product_id?: string; description: string; quantity: number; unit_price_cents: number }>;
    }) =>
      request<{ ok: boolean; data: { order: PurchaseOrder } }>(
        `/admin/purchase-orders/${encodeURIComponent(poId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    send: (poId: string) =>
      request<{ ok: boolean; data: { order: PurchaseOrder } }>(
        `/admin/purchase-orders/${encodeURIComponent(poId)}/send`,
        { method: 'POST' },
      ),

    receive: (poId: string, lineReceipts: Array<{ line_id: string; quantity_received: number }>) =>
      request<{ ok: boolean; data: { order: PurchaseOrder } }>(
        `/admin/purchase-orders/${encodeURIComponent(poId)}/receive`,
        { method: 'POST', body: JSON.stringify({ line_receipts: lineReceipts }) },
      ),

    cancel: (poId: string) =>
      request<{ ok: boolean; data: { cancelled: boolean } }>(
        `/admin/purchase-orders/${encodeURIComponent(poId)}`,
        { method: 'DELETE' },
      ),
  },

  adminCustomers: {
    create: (body: {
      account_type: 'person' | 'org';
      name: string;
      default_email?: string;
      currency?: string;
      phone?: string;
      address_line1?: string;
      address_line2?: string;
      city?: string;
      state_province?: string;
      postal_code?: string;
      country?: string;
      website?: string;
      payment_terms_days?: number;
      credit_limit_cents?: number;
      tax_id?: string;
    }) =>
      request<{ ok: boolean; data: { account: BillingAccountExtended } }>(
        '/admin/customers',
        { method: 'POST', body },
      ),

    list: (params?: { q?: string; status?: string; page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.q) qs.set('q', params.q);
      if (params?.status) qs.set('status', params.status);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { accounts: BillingAccountExtended[]; total: number } }>(`/admin/customers${q ? `?${q}` : ''}`);
    },

    get: (accountId: string) =>
      request<{ ok: boolean; data: { account: BillingAccountExtended; summary: AccountSummary; contacts: { contact_id: string; email: string; name: string; role: string }[] } }>(
        `/admin/customers/${encodeURIComponent(accountId)}`,
      ),

    update: (accountId: string, body: { name?: string; phone?: string; address_line1?: string; address_line2?: string; city?: string; state_province?: string; postal_code?: string; country?: string; website?: string; payment_terms_days?: number; credit_limit_cents?: number; tax_id?: string; account_status?: string }) =>
      request<{ ok: boolean; data: { account: BillingAccountExtended } }>(
        `/admin/customers/${encodeURIComponent(accountId)}`,
        { method: 'PATCH', body },
      ),

    addNote: (accountId: string, body: { note_type: string; content: string }) =>
      request<{ ok: boolean; data: { note_id: string } }>(
        `/admin/customers/${encodeURIComponent(accountId)}/notes`,
        { method: 'POST', body },
      ),

    notes: (accountId: string, params?: { page?: number; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request<{ ok: boolean; data: { notes: CustomerNote[]; total: number } }>(
        `/admin/customers/${encodeURIComponent(accountId)}/notes${q ? `?${q}` : ''}`,
      );
    },

    activity: (accountId: string) =>
      request<{ ok: boolean; data: { activity: AccountActivity[] } }>(
        `/admin/customers/${encodeURIComponent(accountId)}/activity`,
      ),
  },

  // ── Tax Rates ──

  adminTaxRates: {
    list: (params?: { active_only?: boolean }) => {
      const qs = new URLSearchParams();
      if (params?.active_only) qs.set('active_only', 'true');
      const q = qs.toString();
      return request<{ ok: boolean; data: { tax_rates: TaxRate[]; total: number } }>(`/admin/tax-rates${q ? `?${q}` : ''}`);
    },

    get: (taxRateId: string) =>
      request<{ ok: boolean; data: { tax_rate: TaxRate } }>(
        `/admin/tax-rates/${encodeURIComponent(taxRateId)}`,
      ),

    create: (body: { name: string; rate_bps: number; country?: string; region?: string; description?: string }) =>
      request<{ ok: boolean; data: { tax_rate: TaxRate } }>('/admin/tax-rates', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    update: (taxRateId: string, body: { name?: string; rate_bps?: number; country?: string; region?: string; description?: string; is_active?: boolean }) =>
      request<{ ok: boolean; data: { tax_rate: TaxRate } }>(
        `/admin/tax-rates/${encodeURIComponent(taxRateId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    deactivate: (taxRateId: string) =>
      request<{ ok: boolean; data: { tax_rate: TaxRate } }>(
        `/admin/tax-rates/${encodeURIComponent(taxRateId)}`,
        { method: 'DELETE' },
      ),
  },

  // ── Recurring Invoices ──

  adminRecurring: {
    list: (params?: { status?: string; account_id?: string; limit?: number; offset?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.account_id) qs.set('account_id', params.account_id);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      const q = qs.toString();
      return request<{ ok: boolean; data: { schedules: RecurringSchedule[]; total: number } }>(`/admin/recurring${q ? `?${q}` : ''}`);
    },

    get: (scheduleId: string) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}`,
      ),

    create: (body: {
      account_id: string;
      frequency: string;
      start_date: string;
      lines: Array<{ description: string; quantity: number; unit_price_cents: number; sku?: string; tax_rate_id?: string }>;
      currency?: string;
      interval_count?: number;
      day_of_month?: number;
      end_date?: string;
      auto_send?: boolean;
      notes?: string;
    }) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>('/admin/recurring', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    activate: (scheduleId: string) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/activate`,
        { method: 'POST' },
      ),

    pause: (scheduleId: string) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/pause`,
        { method: 'POST' },
      ),

    resume: (scheduleId: string) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/resume`,
        { method: 'POST' },
      ),

    cancel: (scheduleId: string) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/cancel`,
        { method: 'POST' },
      ),

    update: (scheduleId: string, body: {
      frequency?: string;
      interval_count?: number;
      day_of_month?: number | null;
      start_date?: string;
      end_date?: string | null;
      auto_send?: boolean;
      notes?: string | null;
      lines?: Array<{ description: string; quantity: number; unit_price_cents: number; sku?: string; tax_rate_id?: string }>;
    }) =>
      request<{ ok: boolean; data: { schedule: RecurringSchedule } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    generate: (scheduleId: string) =>
      request<{ ok: boolean; data: { invoice_id: string } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/generate`,
        { method: 'POST' },
      ),

    history: (scheduleId: string) =>
      request<{ ok: boolean; data: { history: RecurringInvoiceLog[]; total: number } }>(
        `/admin/recurring/${encodeURIComponent(scheduleId)}/history`,
      ),
  },

  // ── Expenses ──

  adminExpenses: {
    list: (params?: { status?: string; category_id?: string; date_from?: string; date_to?: string; submitted_by?: string; limit?: number; offset?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.category_id) qs.set('category_id', params.category_id);
      if (params?.date_from) qs.set('date_from', params.date_from);
      if (params?.date_to) qs.set('date_to', params.date_to);
      if (params?.submitted_by) qs.set('submitted_by', params.submitted_by);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      const q = qs.toString();
      return request<{ ok: boolean; data: { expenses: import('./types').ExpenseWithCategory[]; total: number } }>(`/admin/expenses${q ? `?${q}` : ''}`);
    },

    summary: (dateFrom: string, dateTo: string) =>
      request<{ ok: boolean; data: { summary: import('./types').ExpenseSummary } }>(
        `/admin/expenses/summary?date_from=${encodeURIComponent(dateFrom)}&date_to=${encodeURIComponent(dateTo)}`,
      ),

    get: (expenseId: string) =>
      request<{ ok: boolean; data: { expense: import('./types').ExpenseWithCategory } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}`,
      ),

    create: (body: {
      category_id: string;
      vendor_name: string;
      description: string;
      amount_cents: number;
      expense_date: string;
      submitted_by: string;
      payment_method?: string;
      receipt_url?: string;
      notes?: string;
    }) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>('/admin/expenses', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    update: (expenseId: string, body: { vendor_name?: string; description?: string; amount_cents?: number; expense_date?: string; payment_method?: string; receipt_url?: string; notes?: string }) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    submit: (expenseId: string) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}/submit`,
        { method: 'POST' },
      ),

    approve: (expenseId: string) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}/approve`,
        { method: 'POST' },
      ),

    reject: (expenseId: string, reason: string) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}/reject`,
        { method: 'POST', body: JSON.stringify({ reason }) },
      ),

    pay: (expenseId: string, paymentMethod?: string) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}/pay`,
        { method: 'POST', body: JSON.stringify(paymentMethod ? { payment_method: paymentMethod } : {}) },
      ),

    void: (expenseId: string, reason: string) =>
      request<{ ok: boolean; data: { expense: import('./types').Expense } }>(
        `/admin/expenses/${encodeURIComponent(expenseId)}`,
        { method: 'DELETE', body: JSON.stringify({ reason }) },
      ),
  },

  // ── Expense Categories ──

  adminExpenseCategories: {
    list: (activeOnly?: boolean) => {
      const q = activeOnly ? '?active_only=true' : '';
      return request<{ ok: boolean; data: { categories: import('./types').ExpenseCategory[] } }>(`/admin/expense-categories${q}`);
    },

    create: (body: { name: string; code: string; gl_account_code: string; description?: string }) =>
      request<{ ok: boolean; data: { category: import('./types').ExpenseCategory } }>('/admin/expense-categories', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    update: (categoryId: string, body: { name?: string; code?: string; gl_account_code?: string; description?: string }) =>
      request<{ ok: boolean; data: { category: import('./types').ExpenseCategory } }>(
        `/admin/expense-categories/${encodeURIComponent(categoryId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),

    deactivate: (categoryId: string) =>
      request<{ ok: boolean; data: { category: import('./types').ExpenseCategory } }>(
        `/admin/expense-categories/${encodeURIComponent(categoryId)}`,
        { method: 'DELETE' },
      ),
  },

  // ── Financial Reports ──

  adminReports: {
    profitLoss: (dateFrom: string, dateTo: string) =>
      request<{ ok: boolean; data: { report: import('./types').ProfitLossReport } }>(
        `/admin/reports/profit-loss?from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`,
      ),

    arAging: (asOf?: string) => {
      const q = asOf ? `?as_of=${encodeURIComponent(asOf)}` : '';
      return request<{ ok: boolean; data: { report: import('./types').ArAgingReport } }>(`/admin/reports/ar-aging${q}`);
    },

    revenue: (dateFrom: string, dateTo: string, groupBy?: 'month' | 'week') => {
      const qs = new URLSearchParams({ from: dateFrom, to: dateTo });
      if (groupBy) qs.set('group_by', groupBy);
      return request<{ ok: boolean; data: { report: import('./types').RevenueSummaryReport } }>(`/admin/reports/revenue?${qs.toString()}`);
    },

    expenses: (dateFrom: string, dateTo: string, groupBy?: 'month' | 'category') => {
      const qs = new URLSearchParams({ from: dateFrom, to: dateTo });
      if (groupBy) qs.set('group_by', groupBy);
      return request<{ ok: boolean; data: { report: import('./types').ExpenseSummaryReport } }>(`/admin/reports/expenses?${qs.toString()}`);
    },

    cashFlow: (dateFrom: string, dateTo: string) =>
      request<{ ok: boolean; data: { report: import('./types').CashFlowReport } }>(
        `/admin/reports/cash-flow?from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`,
      ),

    taxLiability: (dateFrom: string, dateTo: string) =>
      request<{ ok: boolean; data: { report: import('./types').TaxLiabilityReport } }>(
        `/admin/reports/tax-liability?from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`,
      ),
  },

  // --- EFOS RIP Engine ---
  efosRip: {
    // ── Jobs ──────────────────────────────────────────────────────────
    listJobs: async (params?: {
      status?: EfosRipJobStatus;
      limit?: number;
      offset?: number;
    }): Promise<{ jobs: EfosRipJob[]; total: number }> => {
      const demo: { jobs: EfosRipJob[]; total: number } = { jobs: [], total: 0 };
      if (!_accessToken) return demo;
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.limit) qs.set('limit', String(params.limit));
        if (params?.offset) qs.set('offset', String(params.offset));
        const q = qs.toString();
        return await request<{ jobs: EfosRipJob[]; total: number }>(
          `/efos/rip/jobs${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },

    getJob: async (jobId: string): Promise<{ job: EfosRipJob | null }> => {
      if (!_accessToken) return { job: null };
      try {
        return await request<{ job: EfosRipJob }>(`/efos/rip/jobs/${encodeURIComponent(jobId)}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { job: null };
        throw error;
      }
    },

    getJobEvents: async (jobId: string): Promise<{ events: EfosRipJobEvent[] }> => {
      if (!_accessToken) return { events: [] };
      try {
        return await request<{ events: EfosRipJobEvent[] }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/events`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { events: [] };
        throw error;
      }
    },

    getJobArtifacts: async (jobId: string): Promise<{ artifacts: EfosRipArtifact[] }> => {
      if (!_accessToken) return { artifacts: [] };
      try {
        return await request<{ artifacts: EfosRipArtifact[] }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/artifacts`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { artifacts: [] };
        throw error;
      }
    },

    claimJob: async (jobId: string): Promise<{ job: EfosRipJob | null }> => {
      if (!_accessToken) return { job: null };
      try {
        return await request<{ job: EfosRipJob }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/claim`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { job: null };
        throw error;
      }
    },

    processJob: async (
      jobId: string,
      opts?: { copies?: number },
    ): Promise<{ job: EfosRipJob | null; result: Record<string, unknown> | null }> => {
      if (!_accessToken) return { job: null, result: null };
      try {
        const body = opts?.copies && opts.copies > 1 ? { copies: opts.copies } : undefined;
        return await request<{ job: EfosRipJob; result: Record<string, unknown> }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/process`,
          { method: 'POST', body: body ? JSON.stringify(body) : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { job: null, result: null };
        throw error;
      }
    },

    cancelJob: async (jobId: string): Promise<{ job: EfosRipJob | null }> => {
      if (!_accessToken) return { job: null };
      try {
        return await request<{ job: EfosRipJob }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/cancel`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { job: null };
        throw error;
      }
    },

    getQueueStats: async (): Promise<{ stats: EfosRipQueueStats }> => {
      const demo: { stats: EfosRipQueueStats } = {
        stats: { queued: 0, claimed: 0, processing: 0, completed: 0, failed: 0, canceled: 0, total: 0 },
      };
      if (!_accessToken) return demo;
      try {
        return await request<{ stats: EfosRipQueueStats }>('/efos/rip/queue/stats');
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },

    getWorkerStatus: async (): Promise<{ worker: EfosRipWorkerStatus | null }> => {
      if (!_accessToken) return { worker: null };
      try {
        return await request<{ worker: EfosRipWorkerStatus }>('/efos/rip/worker/status');
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { worker: null };
        throw error;
      }
    },

    getJobManifest: async (
      jobId: string,
    ): Promise<{ manifest: Record<string, unknown> | null }> => {
      if (!_accessToken) return { manifest: null };
      try {
        return await request<{ manifest: Record<string, unknown> }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/print-manifest`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { manifest: null };
        throw error;
      }
    },

    verifyManifest: async (
      jobId: string,
    ): Promise<{ valid: boolean; errors: string[] }> => {
      if (!_accessToken) return { valid: false, errors: ['Not authenticated'] };
      try {
        return await request<{ valid: boolean; errors: string[] }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/print-manifest/verify`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { valid: false, errors: ['Auth error'] };
        throw error;
      }
    },

    getAttestation: async (
      jobId: string,
    ): Promise<{ attestation: Record<string, unknown> | null }> => {
      if (!_accessToken) return { attestation: null };
      try {
        return await request<{ attestation: Record<string, unknown> }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/attestation`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { attestation: null };
        throw error;
      }
    },

    verifyAttestation: async (
      jobId: string,
    ): Promise<{ valid: boolean; errors: string[] }> => {
      if (!_accessToken) return { valid: false, errors: ['Not authenticated'] };
      try {
        return await request<{ valid: boolean; errors: string[] }>(
          `/efos/rip/jobs/${encodeURIComponent(jobId)}/attestation/verify`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { valid: false, errors: ['Auth error'] };
        throw error;
      }
    },

    // ── Transport Profiles ────────────────────────────────────────────
    listTransportProfiles: async (params?: {
      status?: EfosTransportStatus;
      printer_model?: string;
    }): Promise<{ profiles: EfosTransportProfile[] }> => {
      if (!_accessToken) return { profiles: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.printer_model) qs.set('printer_model', params.printer_model);
        const q = qs.toString();
        return await request<{ profiles: EfosTransportProfile[] }>(
          `/efos/rip/transport-profiles${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profiles: [] };
        throw error;
      }
    },

    getTransportProfile: async (
      id: string,
    ): Promise<{ profile: EfosTransportProfile | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: EfosTransportProfile }>(
          `/efos/rip/transport-profiles/${encodeURIComponent(id)}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    activateProfile: async (
      id: string,
    ): Promise<{ profile: EfosTransportProfile | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: EfosTransportProfile }>(
          `/efos/rip/transport-profiles/${encodeURIComponent(id)}/activate`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    deprecateProfile: async (
      id: string,
    ): Promise<{ profile: EfosTransportProfile | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: EfosTransportProfile }>(
          `/efos/rip/transport-profiles/${encodeURIComponent(id)}/deprecate`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    preflightProfile: async (
      id: string,
    ): Promise<EfosPreflightResult> => {
      const demo: EfosPreflightResult = { profile_id: id, all_passed: false, gates: [] };
      if (!_accessToken) return demo;
      try {
        return await request<EfosPreflightResult>(
          `/efos/rip/transport-profiles/${encodeURIComponent(id)}/preflight`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return demo;
        throw error;
      }
    },

    // ── Upload for RIP ──────────────────────────────────────────────
    uploadForRip: async (
      file: File,
      onProgress?: (pct: number) => void,
    ): Promise<{ filePath: string; fileName: string; sha256: string; sizeBytes: number }> => {
      const demo = { filePath: '', fileName: '', sha256: '', sizeBytes: 0 };
      if (!_accessToken) return demo;

      return new Promise((resolve, reject) => {
        const formData = new FormData();
        formData.append('file', file);

        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${_baseUrl}${_apiPrefix}/efos/rip/upload`);
        xhr.setRequestHeader('Authorization', `Bearer ${_accessToken}`);
        xhr.setRequestHeader('X-Request-ID', crypto.randomUUID());

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && onProgress) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          try {
            const body = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && body.ok) {
              resolve(body.data);
            } else {
              reject(new Error(body.reason || body.error || `Upload failed (${xhr.status})`));
            }
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };

        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.ontimeout = () => reject(new Error('Upload timed out'));
        xhr.timeout = 300000; // 5 minutes for large TIFFs
        xhr.send(formData);
      });
    },

    // ── Create RIP Job ──────────────────────────────────────────────
    createJob: async (params: {
      sourceFilePath: string;
      dpiX: number;
      dpiY: number;
      transportProfileId: string;
      engineBuildId?: string;
      // Geometry
      widthIn?: number;
      heightIn?: number;
      fitMode?: 'exact' | 'fit' | 'fill';
      // Color
      normalizationIntent?: string;
      outputIntent?: string;
      mediaIccProfileId?: string;
      // Metadata
      title?: string;
      // Layout & finishing
      borderSizeIn?: number;
      borderColor?: 'white' | 'black';
      cropMarks?: boolean;
      rollWidthIn?: number;
      cutMode?: 'cut' | 'roll';
    }): Promise<{ job: EfosRipJob | null }> => {
      if (!_accessToken) return { job: null };
      try {
        const body: Record<string, unknown> = {
          sourceFilePath: params.sourceFilePath,
          dpiX: params.dpiX,
          dpiY: params.dpiY,
          transportProfileId: params.transportProfileId,
          engineBuildId: params.engineBuildId ?? 'eagle-v1.0',
        };
        // Only include optional fields when provided (schema has additionalProperties: false)
        if (params.widthIn != null) body.widthIn = params.widthIn;
        if (params.heightIn != null) body.heightIn = params.heightIn;
        if (params.fitMode != null) body.fitMode = params.fitMode;
        if (params.normalizationIntent != null) body.normalizationIntent = params.normalizationIntent;
        if (params.outputIntent != null) body.outputIntent = params.outputIntent;
        if (params.mediaIccProfileId != null) body.mediaIccProfileId = params.mediaIccProfileId;
        if (params.title != null) body.title = params.title;
        if (params.borderSizeIn != null) body.borderSizeIn = params.borderSizeIn;
        if (params.borderColor != null) body.borderColor = params.borderColor;
        if (params.cropMarks != null) body.cropMarks = params.cropMarks;
        if (params.rollWidthIn != null) body.rollWidthIn = params.rollWidthIn;
        if (params.cutMode != null) body.cutMode = params.cutMode;
        return await request<{ job: EfosRipJob }>(
          '/efos/rip/jobs',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { job: null };
        throw error;
      }
    },

    // ── List ICC Profiles ───────────────────────────────────────────
    listIccProfiles: async (params?: {
      role?: string;
      approval_status?: string;
    }): Promise<{ profiles: Array<{ profile_id: string; name: string; role: string; approval_status: string }> }> => {
      if (!_accessToken) return { profiles: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.role) qs.set('role', params.role);
        if (params?.approval_status) qs.set('approval_status', params.approval_status);
        const q = qs.toString();
        const res = await request<{ rows: Array<{ profile_id: string; name: string; role: string; approval_status: string }> }>(
          `/efos/color/icc/profiles${q ? `?${q}` : ''}`,
        );
        return { profiles: res.rows ?? [] };
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profiles: [] };
        throw error;
      }
    },

    // ── ChannelSets ────────────────────────────────────────────────────
    listChannelSets: async (params?: {
      status?: string;
      printer_family?: string;
    }): Promise<{ channelsets: EfosChannelSet[] }> => {
      if (!_accessToken) return { channelsets: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.printer_family) qs.set('printer_family', params.printer_family);
        const q = qs.toString();
        return await request<{ channelsets: EfosChannelSet[] }>(
          `/efos/rip/channelsets${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { channelsets: [] };
        throw error;
      }
    },

    getChannelSet: async (id: string): Promise<{ channelset: EfosChannelSet | null }> => {
      if (!_accessToken) return { channelset: null };
      try {
        return await request<{ channelset: EfosChannelSet }>(
          `/efos/rip/channelsets/${encodeURIComponent(id)}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { channelset: null };
        throw error;
      }
    },

    createChannelSet: async (body: {
      name: string;
      printer_family: string;
      ink_set: string;
      payload_json?: string;
    }): Promise<{ channelset: EfosChannelSet | null }> => {
      if (!_accessToken) return { channelset: null };
      try {
        return await request<{ channelset: EfosChannelSet }>(
          '/efos/rip/channelsets',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { channelset: null };
        throw error;
      }
    },

    approveChannelSet: async (id: string, note?: string): Promise<{ channelset: EfosChannelSet | null }> => {
      if (!_accessToken) return { channelset: null };
      try {
        return await request<{ channelset: EfosChannelSet }>(
          `/efos/rip/channelsets/${encodeURIComponent(id)}/approve`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { channelset: null };
        throw error;
      }
    },

    archiveChannelSet: async (id: string, note?: string): Promise<{ channelset: EfosChannelSet | null }> => {
      if (!_accessToken) return { channelset: null };
      try {
        return await request<{ channelset: EfosChannelSet }>(
          `/efos/rip/channelsets/${encodeURIComponent(id)}/archive`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { channelset: null };
        throw error;
      }
    },

    // ── Transport Profile Creation ─────────────────────────────────────
    createTransportProfile: async (body: {
      printer_model: string;
      driver: string;
      connection: string;
      media_key: string;
      dpi_x: number;
      dpi_y: number;
      raster_format: string;
      description?: string;
    }): Promise<{ profile: EfosTransportProfile | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: EfosTransportProfile }>(
          '/efos/rip/transport-profiles',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    // ── ICC Profile Mutations ──────────────────────────────────────────
    registerIccProfile: async (body: {
      name: string;
      role: string;
      description?: string;
    }): Promise<{ profile: { profile_id: string; name: string; role: string; approval_status: string } | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: { profile_id: string; name: string; role: string; approval_status: string } }>(
          '/efos/color/icc/profiles',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    approveIccProfile: async (id: string, note?: string): Promise<{ profile: { profile_id: string; approval_status: string } | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: { profile_id: string; approval_status: string } }>(
          `/efos/color/icc/profiles/${encodeURIComponent(id)}/approve`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    disableIccProfile: async (id: string): Promise<{ profile: { profile_id: string; approval_status: string } | null }> => {
      if (!_accessToken) return { profile: null };
      try {
        return await request<{ profile: { profile_id: string; approval_status: string } }>(
          `/efos/color/icc/profiles/${encodeURIComponent(id)}/disable`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { profile: null };
        throw error;
      }
    },

    // ── Printers ───────────────────────────────────────────────────────
    listPrinters: async (params?: {
      status?: string;
      site_id?: string;
    }): Promise<{ printers: EfosPrinterDevice[] }> => {
      if (!_accessToken) return { printers: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.site_id) qs.set('site_id', params.site_id);
        const q = qs.toString();
        return await request<{ printers: EfosPrinterDevice[] }>(
          `/efos/printers${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { printers: [] };
        throw error;
      }
    },

    registerPrinter: async (body: {
      vendor: string;
      model: string;
      serial?: string;
      site_id?: string;
      lane?: string;
      printer_class?: string;
    }): Promise<{ printer: EfosPrinterDevice | null }> => {
      if (!_accessToken) return { printer: null };
      try {
        return await request<{ printer: EfosPrinterDevice }>(
          '/efos/printers',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { printer: null };
        throw error;
      }
    },

    // ── Media ──────────────────────────────────────────────────────────
    listMedia: async (params?: {
      status?: string;
    }): Promise<{ media: EfosMediaSubstrate[] }> => {
      if (!_accessToken) return { media: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        const q = qs.toString();
        return await request<{ media: EfosMediaSubstrate[] }>(
          `/efos/media${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { media: [] };
        throw error;
      }
    },

    registerMedia: async (body: {
      brand: string;
      name: string;
      surface: string;
      thickness_mm: number;
      weight_gsm?: number;
      width_mm?: number;
    }): Promise<{ media: EfosMediaSubstrate | null }> => {
      if (!_accessToken) return { media: null };
      try {
        return await request<{ media: EfosMediaSubstrate }>(
          '/efos/media',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { media: null };
        throw error;
      }
    },
  },

  // ── EFOS Color Pipeline ───────────────────────────────────────────────
  efosColor: {
    // ── Calibrations ─────────────────────────────────────────────────
    listCalibrations: async (params?: {
      status?: string;
      printer_id?: string;
    }): Promise<{ calibrations: EfosCalibration[] }> => {
      if (!_accessToken) return { calibrations: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.printer_id) qs.set('printer_id', params.printer_id);
        const q = qs.toString();
        return await request<{ calibrations: EfosCalibration[] }>(
          `/efos/calibrations${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { calibrations: [] };
        throw error;
      }
    },

    getCalibration: async (id: string): Promise<{ calibration: EfosCalibration | null }> => {
      if (!_accessToken) return { calibration: null };
      try {
        return await request<{ calibration: EfosCalibration }>(
          `/efos/calibrations/${encodeURIComponent(id)}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { calibration: null };
        throw error;
      }
    },

    createCalibration: async (body: {
      printer_id: string;
      media_id: string;
      ink_set: string;
      label?: string;
      payload_json?: string;
    }): Promise<{ calibration: EfosCalibration | null }> => {
      if (!_accessToken) return { calibration: null };
      try {
        return await request<{ calibration: EfosCalibration }>(
          '/efos/calibrations',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { calibration: null };
        throw error;
      }
    },

    approveCalibration: async (id: string, note?: string): Promise<{ calibration: EfosCalibration | null }> => {
      if (!_accessToken) return { calibration: null };
      try {
        return await request<{ calibration: EfosCalibration }>(
          `/efos/calibrations/${encodeURIComponent(id)}/approve`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { calibration: null };
        throw error;
      }
    },

    archiveCalibration: async (id: string, note?: string): Promise<{ calibration: EfosCalibration | null }> => {
      if (!_accessToken) return { calibration: null };
      try {
        return await request<{ calibration: EfosCalibration }>(
          `/efos/calibrations/${encodeURIComponent(id)}/archive`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { calibration: null };
        throw error;
      }
    },

    addCalibrationArtifact: async (id: string, body: {
      artifact_type: string;
      artifact_uri: string;
      artifact_hash?: string;
    }): Promise<{ artifact: Record<string, unknown> | null }> => {
      if (!_accessToken) return { artifact: null };
      try {
        return await request<{ artifact: Record<string, unknown> }>(
          `/efos/calibrations/${encodeURIComponent(id)}/artifacts`,
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { artifact: null };
        throw error;
      }
    },

    // ── Color Policies ───────────────────────────────────────────────
    listColorPolicies: async (params?: {
      status?: string;
    }): Promise<{ policies: EfosColorPolicy[] }> => {
      if (!_accessToken) return { policies: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        const q = qs.toString();
        return await request<{ policies: EfosColorPolicy[] }>(
          `/efos/color/policies${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { policies: [] };
        throw error;
      }
    },

    createColorPolicy: async (body: {
      name: string;
      description?: string;
      drift_warning_delta_e: number;
      drift_critical_delta_e: number;
      auto_block?: boolean;
    }): Promise<{ policy: EfosColorPolicy | null }> => {
      if (!_accessToken) return { policy: null };
      try {
        return await request<{ policy: EfosColorPolicy }>(
          '/efos/color/policies',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { policy: null };
        throw error;
      }
    },

    activateColorPolicy: async (id: string): Promise<{ policy: EfosColorPolicy | null }> => {
      if (!_accessToken) return { policy: null };
      try {
        return await request<{ policy: EfosColorPolicy }>(
          `/efos/color/policies/${encodeURIComponent(id)}/activate`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { policy: null };
        throw error;
      }
    },

    retireColorPolicy: async (id: string): Promise<{ policy: EfosColorPolicy | null }> => {
      if (!_accessToken) return { policy: null };
      try {
        return await request<{ policy: EfosColorPolicy }>(
          `/efos/color/policies/${encodeURIComponent(id)}/retire`,
          { method: 'POST' },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { policy: null };
        throw error;
      }
    },

    // ── CPCs (Color Pipeline Configurations) ─────────────────────────
    listCpcs: async (params?: {
      status?: string;
      channelset_id?: string;
    }): Promise<{ cpcs: EfosCpc[] }> => {
      if (!_accessToken) return { cpcs: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.channelset_id) qs.set('channelset_id', params.channelset_id);
        const q = qs.toString();
        return await request<{ cpcs: EfosCpc[] }>(
          `/efos/color/pipelines${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { cpcs: [] };
        throw error;
      }
    },

    getCpc: async (id: string): Promise<{ cpc: EfosCpc | null }> => {
      if (!_accessToken) return { cpc: null };
      try {
        return await request<{ cpc: EfosCpc }>(
          `/efos/color/pipelines/${encodeURIComponent(id)}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { cpc: null };
        throw error;
      }
    },

    createCpc: async (body: {
      name: string;
      channelset_id: string;
      intent: string;
      bpc?: boolean;
    }): Promise<{ cpc: EfosCpc | null }> => {
      if (!_accessToken) return { cpc: null };
      try {
        return await request<{ cpc: EfosCpc }>(
          '/efos/color/pipelines',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { cpc: null };
        throw error;
      }
    },

    approveCpc: async (id: string, note?: string): Promise<{ cpc: EfosCpc | null }> => {
      if (!_accessToken) return { cpc: null };
      try {
        return await request<{ cpc: EfosCpc }>(
          `/efos/color/pipelines/${encodeURIComponent(id)}/approve`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { cpc: null };
        throw error;
      }
    },

    archiveCpc: async (id: string, note?: string): Promise<{ cpc: EfosCpc | null }> => {
      if (!_accessToken) return { cpc: null };
      try {
        return await request<{ cpc: EfosCpc }>(
          `/efos/color/pipelines/${encodeURIComponent(id)}/archive`,
          { method: 'POST', body: note ? { note } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { cpc: null };
        throw error;
      }
    },

    // ── QA Runs ──────────────────────────────────────────────────────
    listQaRuns: async (params?: {
      status?: string;
      printer_device_id?: string;
    }): Promise<{ qa_runs: EfosQaRun[] }> => {
      if (!_accessToken) return { qa_runs: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.printer_device_id) qs.set('printer_device_id', params.printer_device_id);
        const q = qs.toString();
        return await request<{ qa_runs: EfosQaRun[] }>(
          `/efos/color/qa-runs${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { qa_runs: [] };
        throw error;
      }
    },

    createQaRun: async (body: {
      printer_device_id: string;
      media_sku: string;
      profile_id?: string;
      pass_threshold: number;
    }): Promise<{ qa_run: EfosQaRun | null }> => {
      if (!_accessToken) return { qa_run: null };
      try {
        return await request<{ qa_run: EfosQaRun }>(
          '/efos/color/qa-runs',
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { qa_run: null };
        throw error;
      }
    },

    completeQaRun: async (id: string, body: {
      delta_e_mean: number;
      delta_e_max: number;
      measurements_json?: string;
    }): Promise<{ qa_run: EfosQaRun | null }> => {
      if (!_accessToken) return { qa_run: null };
      try {
        return await request<{ qa_run: EfosQaRun }>(
          `/efos/color/qa-runs/${encodeURIComponent(id)}/complete`,
          { method: 'POST', body },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { qa_run: null };
        throw error;
      }
    },

    failQaRun: async (id: string, reason?: string): Promise<{ qa_run: EfosQaRun | null }> => {
      if (!_accessToken) return { qa_run: null };
      try {
        return await request<{ qa_run: EfosQaRun }>(
          `/efos/color/qa-runs/${encodeURIComponent(id)}/fail`,
          { method: 'POST', body: reason ? { reason } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { qa_run: null };
        throw error;
      }
    },

    // ── Drift ────────────────────────────────────────────────────────
    listDrift: async (params?: {
      drift_status?: string;
      printer_device_id?: string;
    }): Promise<{ drift_states: EfosDriftState[] }> => {
      if (!_accessToken) return { drift_states: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.drift_status) qs.set('drift_status', params.drift_status);
        if (params?.printer_device_id) qs.set('printer_device_id', params.printer_device_id);
        const q = qs.toString();
        return await request<{ drift_states: EfosDriftState[] }>(
          `/efos/color/drift${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { drift_states: [] };
        throw error;
      }
    },

    resetDrift: async (deviceId: string, mediaSku: string, reason?: string): Promise<{ drift_state: EfosDriftState | null }> => {
      if (!_accessToken) return { drift_state: null };
      try {
        return await request<{ drift_state: EfosDriftState }>(
          `/efos/color/drift/${encodeURIComponent(deviceId)}/${encodeURIComponent(mediaSku)}/reset`,
          { method: 'POST', body: reason ? { reason } : undefined },
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { drift_state: null };
        throw error;
      }
    },
  },

  // --- Chroma Master Studio (CMS) ---
  cms: {
    createSession: async (input: {
      asset_id: string;
      input_object_key: string;
      input_sha256: string;
      input_mime: string;
      policy_id?: string;
      cpc_id?: string;
      created_by: string;
    }): Promise<CmsSession> => {
      return request<CmsSession>('/cms/sessions', {
        method: 'POST',
        body: input,
      });
    },

    getSession: async (sessionId: string): Promise<CmsSession | null> => {
      try {
        return await request<CmsSession>(`/cms/sessions/${encodeURIComponent(sessionId)}`);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return null;
        throw error;
      }
    },

    listSessions: async (params?: {
      status?: CmsSessionStatus;
      asset_id?: string;
      cursor?: string;
      limit?: number;
    }): Promise<{ items: CmsSession[]; next_cursor: string | null }> => {
      try {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.asset_id) qs.set('asset_id', params.asset_id);
        if (params?.cursor) qs.set('cursor', params.cursor);
        if (params?.limit) qs.set('limit', String(params.limit));
        const q = qs.toString();
        return await request<{ items: CmsSession[]; next_cursor: string | null }>(
          `/cms/sessions${q ? `?${q}` : ''}`,
        );
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { items: [], next_cursor: null };
        throw error;
      }
    },

    updateStatus: async (sessionId: string, status: CmsSessionStatus): Promise<CmsSession> => {
      return request<CmsSession>(
        `/cms/sessions/${encodeURIComponent(sessionId)}/status`,
        { method: 'PATCH', body: { status } },
      );
    },

    submitGraph: async (sessionId: string, graph: CmsEditGraph): Promise<{ graph: CmsGraphRow; duplicate: boolean }> => {
      const payload = await request<unknown>(
        `/cms/sessions/${encodeURIComponent(sessionId)}/graphs`,
        { method: 'POST', body: graph },
      );
      const row = asRecord(payload);
      const wrapped = asRecord(row?.graph);
      const graphRow = normalizeCmsGraphRow(wrapped ?? row);
      const duplicate = Boolean(row?.duplicate ?? wrapped?.duplicate ?? false);
      return { graph: graphRow, duplicate };
    },

    listGraphs: async (sessionId: string): Promise<CmsGraphRow[]> => {
      try {
        const res = await request<unknown>(
          `/cms/sessions/${encodeURIComponent(sessionId)}/graphs`,
        );
        if (Array.isArray(res)) {
          return res.map((row) => normalizeCmsGraphRow(row));
        }
        const body = asRecord(res);
        const graphs = Array.isArray(body?.graphs) ? body.graphs : [];
        return graphs.map((row) => normalizeCmsGraphRow(row));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return [];
        throw error;
      }
    },

    queuePreview: async (sessionId: string, graphSha256: string, size: 1024 | 2048 = 2048): Promise<{ render: CmsRender; queued: boolean }> => {
      const payload = await request<unknown>(
        `/cms/sessions/${encodeURIComponent(sessionId)}/render/preview`,
        { method: 'POST', body: { graph_sha256: graphSha256, size } },
      );
      const row = asRecord(payload);
      const wrapped = asRecord(row?.render);
      return {
        render: normalizeCmsRender(wrapped ?? row),
        queued: Boolean(row?.queued ?? wrapped?.queued ?? false),
      };
    },

    getRender: async (renderId: string): Promise<CmsRender | null> => {
      try {
        const payload = await request<unknown>(`/cms/renders/${encodeURIComponent(renderId)}`);
        return normalizeCmsRender(payload);
      } catch (error) {
        if (isAuthOrNetworkError(error)) return null;
        throw error;
      }
    },

    exportMaster: async (
      sessionId: string,
      graphSha256: string,
      exportSpec: Record<string, unknown>,
    ): Promise<{ render: CmsRender; queued: boolean }> => {
      const payload = await request<unknown>(
        `/cms/sessions/${encodeURIComponent(sessionId)}/export`,
        { method: 'POST', body: { graph_sha256: graphSha256, export_spec: exportSpec } },
      );
      const row = asRecord(payload);
      const wrapped = asRecord(row?.render);
      return {
        render: normalizeCmsRender(wrapped ?? row),
        queued: Boolean(row?.queued ?? wrapped?.queued ?? false),
      };
    },

    listManifests: async (sessionId: string): Promise<CmsManifest[]> => {
      try {
        const res = await request<unknown>(
          `/cms/sessions/${encodeURIComponent(sessionId)}/manifests`,
        );
        if (Array.isArray(res)) {
          return res.map((row) => normalizeCmsManifest(row));
        }
        const body = asRecord(res);
        const manifests = Array.isArray(body?.manifests) ? body.manifests : [];
        return manifests.map((row) => normalizeCmsManifest(row));
      } catch (error) {
        if (isAuthOrNetworkError(error)) return [];
        throw error;
      }
    },

    getParity: async (sessionId: string): Promise<{
      session_id: string;
      parity: 'ok' | 'preview_only';
      ops: { proofable: string[]; preview_only: string[]; unknown: string[] };
      blockers: string[];
    } | null> => {
      try {
        return await request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/parity`);
      } catch {
        return null;
      }
    },

    createEditRecipe: async (sessionId: string): Promise<{ id: string; session_id: string; status: string }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/edit-recipes`, {
        method: 'POST',
      });
    },

    commitEditRecipe: async (recipeId: string, commitMessage?: string): Promise<{ id: string; status: string }> => {
      return request(`/admin/cms/edit-recipes/${encodeURIComponent(recipeId)}/commit`, {
        method: 'POST',
        body: commitMessage ? { commit_message: commitMessage } : {},
      });
    },

    setActiveRecipe: async (sessionId: string, recipeId: string): Promise<{ session_id: string; active_recipe_id: string; set_at: string }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/active-recipe`, {
        method: 'POST',
        body: { recipe_id: recipeId },
      });
    },

    listCommittedRecipes: async (sessionId: string, limit = 50, offset = 0): Promise<{
      session_id: string;
      active_recipe_id: string | null;
      recipes: CmsEditRecipe[];
      paging: { total: number; limit: number; offset: number; has_prev: boolean; has_next: boolean };
    }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/committed-recipes?limit=${limit}&offset=${offset}`);
    },

    queueProofRender: async (sessionId: string, recipeId: string): Promise<{ render: CmsRender; deduped: boolean }> => {
      return request(`/admin/cms/renders/proof`, {
        method: 'POST',
        body: { session_id: sessionId, recipe_id: recipeId },
      });
    },

    // ── Approvals ────────────────────────────────────────────────────

    getPendingApprovalCount: async (): Promise<{ pending: number }> => {
      return request('/admin/cms/approvals/pending-count');
    },

    listApprovals: async (params?: {
      status?: string;
      q?: string;
      limit?: number;
      offset?: number;
      subject_type?: string;
      subject_id?: string;
      sort?: string;
      order?: 'asc' | 'desc';
    }): Promise<{ approvals: CmsApprovalRequest[]; paging: { total: number; limit: number; offset: number; has_prev: boolean; has_next: boolean } }> => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.q) qs.set('q', params.q);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      if (params?.subject_type) qs.set('subject_type', params.subject_type);
      if (params?.subject_id) qs.set('subject_id', params.subject_id);
      if (params?.sort) qs.set('sort', params.sort);
      if (params?.order) qs.set('order', params.order);
      const q = qs.toString();
      return request(`/admin/cms/approvals${q ? `?${q}` : ''}`);
    },

    getApproval: async (id: string): Promise<{ approval_request: CmsApprovalRequest }> => {
      return request(`/admin/cms/approvals/${encodeURIComponent(id)}`);
    },

    decideApproval: async (id: string, decision: 'approved' | 'rejected'): Promise<CmsApprovalRequest> => {
      return request(`/admin/cms/approvals/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        body: { decision },
      });
    },

    decideBulkApprovals: async (
      decision: 'approved' | 'rejected',
      approvalRequestIds: string[],
    ): Promise<{ decision: string; results: { id: string; ok: boolean; error?: string }[] }> => {
      return request('/admin/cms/approvals/decide-bulk', {
        method: 'POST',
        body: { decision, approval_request_ids: approvalRequestIds },
      });
    },

    // ── Quarantine ───────────────────────────────────────────────────

    getQuarantineStatus: async (sessionId: string): Promise<{
      session_id: string;
      quarantine: { quarantine_status: string | null; quarantine_reason: string | null } | null;
      approval_request: CmsApprovalRequest | null;
    }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/quarantine`);
    },

    unquarantineSession: async (sessionId: string, reason?: string): Promise<unknown> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/unquarantine`, {
        method: 'POST',
        body: { reason },
      });
    },

    // ── Evidence ─────────────────────────────────────────────────────

    createEvidence: async (input: {
      kind: string;
      subject_type: string;
      subject_id: string;
      evidence_json: unknown;
      attest?: boolean;
    }): Promise<CmsEvidenceCreateResult> => {
      const payload = await request<unknown>('/admin/cms/evidence', { method: 'POST', body: input });
      const row = asRecord(payload) ?? {};
      const evidenceId = String(row.evidence_id ?? row.id ?? '');
      return {
        evidence_id: evidenceId,
        evidence_sha256: String(row.evidence_sha256 ?? ''),
        attestation_id: typeof row.attestation_id === 'string' ? row.attestation_id : null,
      };
    },

    attachEvidence: async (evidenceId: string, input: {
      link_type: string;
      link_id: string;
      severity?: string;
    }): Promise<unknown> => {
      return request(`/admin/cms/evidence/${encodeURIComponent(evidenceId)}/attach`, {
        method: 'POST',
        body: input,
      });
    },

    getEvidence: async (evidenceId: string): Promise<CmsEvidence> => {
      const payload = await request<unknown>(`/admin/cms/evidence/${encodeURIComponent(evidenceId)}`);
      const row = asRecord(payload) ?? {};
      return {
        ...(row as Record<string, unknown>),
        id: String(row.id ?? row.evidence_id ?? evidenceId),
        evidence_id: String(row.evidence_id ?? row.id ?? evidenceId),
        kind: String(row.kind ?? ''),
        subject_type: String(row.subject_type ?? ''),
        subject_id: String(row.subject_id ?? ''),
        evidence_json: String(row.evidence_json ?? '{}'),
        evidence_sha256: String(row.evidence_sha256 ?? ''),
        created_at: String(row.created_at ?? ''),
      } as CmsEvidence;
    },

    listEvidenceByLink: async (linkType: string, linkId: string): Promise<{ items: CmsEvidence[] }> => {
      const payload = await request<unknown>(`/admin/cms/evidence/by-link?link_type=${encodeURIComponent(linkType)}&link_id=${encodeURIComponent(linkId)}`);
      const body = asRecord(payload) ?? {};
      const items = Array.isArray(body.items) ? body.items : [];
      return {
        items: items.map((item) => {
          const row = asRecord(item) ?? {};
          const id = String(row.id ?? row.evidence_id ?? '');
          return {
            ...(row as Record<string, unknown>),
            id,
            evidence_id: String(row.evidence_id ?? id),
            kind: String(row.kind ?? ''),
            subject_type: String(row.subject_type ?? ''),
            subject_id: String(row.subject_id ?? ''),
            evidence_json: String(row.evidence_json ?? '{}'),
            evidence_sha256: String(row.evidence_sha256 ?? ''),
            created_at: String(row.created_at ?? ''),
          } as CmsEvidence;
        }),
      };
    },

    // ── Color Specs ──────────────────────────────────────────────────

    createColorSpec: async (input: {
      name: string;
      working_space: string;
      illuminant?: string;
      observer?: string;
      intent?: string;
      target_profile_ref?: string;
      version?: number;
    }): Promise<CmsColorSpec> => {
      return request('/admin/cms/color-specs', { method: 'POST', body: input });
    },

    updateColorSpecStatus: async (specId: string, action: 'activate' | 'retire'): Promise<CmsColorSpec> => {
      return request('/admin/cms/color-specs', {
        method: 'POST',
        body: { action, spec_id: specId },
      });
    },

    listColorSpecs: async (status?: string): Promise<{ items: CmsColorSpec[] }> => {
      const q = status ? `?status=${encodeURIComponent(status)}` : '';
      return request(`/admin/cms/color-specs${q}`);
    },

    getColorSpec: async (id: string): Promise<CmsColorSpec> => {
      return request(`/admin/cms/color-specs/${encodeURIComponent(id)}`);
    },

    // ── Metrics Packs ────────────────────────────────────────────────

    createMetricsPack: async (input: {
      name: string;
      description?: string;
      de00_mean_max?: number;
      de00_p95_max?: number;
      de00_max_max?: number;
      neutral_mean_max?: number;
      neutral_max_max?: number;
      trc_rmse_max?: number;
      trc_max_deviation?: number;
    }): Promise<CmsMetricsPack> => {
      return request('/admin/cms/metrics-packs', { method: 'POST', body: input });
    },

    updateMetricsPackStatus: async (packId: string, action: 'activate' | 'retire'): Promise<CmsMetricsPack> => {
      return request('/admin/cms/metrics-packs', {
        method: 'POST',
        body: { action, pack_id: packId },
      });
    },

    listMetricsPacks: async (status?: string): Promise<{ items: CmsMetricsPack[] }> => {
      const q = status ? `?status=${encodeURIComponent(status)}` : '';
      return request(`/admin/cms/metrics-packs${q}`);
    },

    getMetricsPack: async (id: string): Promise<CmsMetricsPack> => {
      return request(`/admin/cms/metrics-packs/${encodeURIComponent(id)}`);
    },

    // ── Measurements ─────────────────────────────────────────────────

    ingestMeasurement: async (sessionId: string, input: {
      chart_type: string;
      render_id?: string;
      patches?: unknown[];
    }): Promise<CmsMeasurement> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/measurements`, {
        method: 'POST',
        body: input,
      });
    },

    listMeasurements: async (sessionId: string): Promise<{ items: CmsMeasurement[] }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/measurements`);
    },

    // ── Scorecards ───────────────────────────────────────────────────

    computeScorecard: async (sessionId: string, input: {
      measurement_id: string;
      metrics_pack_id?: string;
    }): Promise<CmsScorecard> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/compute-scorecard`, {
        method: 'POST',
        body: input,
      });
    },

    listScorecards: async (sessionId: string): Promise<{ items: CmsScorecard[] }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/scorecards`);
    },

    getLatestScorecard: async (sessionId: string): Promise<{ scorecard: CmsScorecard | null }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/scorecards/latest`);
    },

    // ── Incidents ────────────────────────────────────────────────────

    createIncident: async (input: {
      subject_type: string;
      subject_id: string;
      severity: string;
      title: string;
      details_json?: unknown;
    }): Promise<CmsIncident> => {
      return request('/admin/incidents', { method: 'POST', body: input });
    },

    listIncidents: async (params?: {
      status?: string;
      severity?: string;
      subject_type?: string;
      subject_id?: string;
      cursor?: string;
      limit?: number;
    }): Promise<{ items: CmsIncident[] }> => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.severity) qs.set('severity', params.severity);
      if (params?.subject_type) qs.set('subject_type', params.subject_type);
      if (params?.subject_id) qs.set('subject_id', params.subject_id);
      if (params?.cursor) qs.set('cursor', params.cursor);
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request(`/admin/incidents${q ? `?${q}` : ''}`);
    },

    getIncident: async (id: string): Promise<CmsIncident> => {
      return request(`/admin/incidents/${encodeURIComponent(id)}`);
    },

    updateIncident: async (id: string, action: 'acknowledge' | 'resolve'): Promise<CmsIncident> => {
      return request(`/admin/incidents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { action },
      });
    },

    // ── Edit Recipes ─────────────────────────────────────────────────

    listEditRecipes: async (sessionId: string): Promise<{ recipes: CmsEditRecipe[] }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}/edit-recipes`);
    },

    getEditRecipe: async (recipeId: string): Promise<CmsEditRecipe> => {
      return request(`/admin/cms/edit-recipes/${encodeURIComponent(recipeId)}`);
    },

    // ── Render Verification ──────────────────────────────────────────

    verifyRenderFingerprint: async (renderId: string): Promise<unknown> => {
      return request(`/admin/cms/renders/${encodeURIComponent(renderId)}/verify-fingerprint`, {
        method: 'POST',
      });
    },

    // ── Soft-Proof LUT ───────────────────────────────────────────────

    getSoftProofLut: async (params?: {
      profile_ref?: string;
      size?: number;
      intent?: 'perceptual' | 'relative' | 'saturation' | 'absolute';
      bpc?: boolean;
    }): Promise<ArrayBuffer> => {
      const qs = new URLSearchParams();
      if (params?.profile_ref) qs.set('profile_ref', params.profile_ref);
      if (params?.size) qs.set('size', String(params.size));
      if (params?.intent) qs.set('intent', params.intent);
      if (params?.bpc !== undefined) qs.set('bpc', params.bpc ? '1' : '0');
      const q = qs.toString();
      const url = `${_baseUrl}${_apiPrefix}/admin/cms/softproof/lut${q ? `?${q}` : ''}`;
      const headers: Record<string, string> = {};
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        headers,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (!resp.ok) throw new Error(`Soft-proof LUT fetch failed: ${resp.status}`);
      return resp.arrayBuffer();
    },

    // ── HSL LUT Factory ────────────────────────────────────────────────

    bakeHslLut: async (params: Record<string, unknown>): Promise<{
      kind: string;
      size: number;
      format: string;
      object_key: string;
      params_hash: string;
    }> => {
      return request('/admin/cms/luts/hsl', {
        method: 'POST',
        body: JSON.stringify({ params }),
      });
    },

    getHslLutBytes: async (paramsHash: string): Promise<ArrayBuffer> => {
      const url = `${_baseUrl}${_apiPrefix}/admin/cms/luts/hsl/${encodeURIComponent(paramsHash)}`;
      const headers: Record<string, string> = {};
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        headers,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (!resp.ok) throw new Error(`HSL LUT fetch failed: ${resp.status}`);
      return resp.arrayBuffer();
    },

    // ── Admin Session Detail ─────────────────────────────────────────

    getAdminSessionDetail: async (sessionId: string): Promise<{
      session: CmsSession;
      graphs: CmsGraphRow[];
      renders: CmsRender[];
      manifests: CmsManifest[];
    }> => {
      return request(`/admin/cms/sessions/${encodeURIComponent(sessionId)}`);
    },

    listAdminSessions: async (params?: {
      status?: CmsSessionStatus;
      asset_id?: string;
      cursor?: string;
      limit?: number;
    }): Promise<{ items: CmsSession[]; next_cursor: string | null }> => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.asset_id) qs.set('asset_id', params.asset_id);
      if (params?.cursor) qs.set('cursor', params.cursor);
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return request(`/admin/cms/sessions${q ? `?${q}` : ''}`);
    },

    // ── Single Graph / Manifest ──────────────────────────────────────

    getGraph: async (graphId: string): Promise<CmsGraphRow | null> => {
      try {
        return await request<CmsGraphRow>(`/cms/graphs/${encodeURIComponent(graphId)}`);
      } catch { return null; }
    },

    getManifest: async (manifestId: string): Promise<CmsManifest | null> => {
      try {
        return await request<CmsManifest>(`/cms/manifests/${encodeURIComponent(manifestId)}`);
      } catch { return null; }
    },

    verifyRender: async (renderId: string): Promise<unknown> => {
      return request(`/cms/renders/${encodeURIComponent(renderId)}/verify`);
    },

    /** Natural language edit command */
    nlEdit: async (sessionId: string, command: string): Promise<{ ok: boolean; ops: any[]; confidence: number; reasoning: string }> => {
      return request(`/cms/sessions/${encodeURIComponent(sessionId)}/nl-edit`, {
        method: 'POST',
        body: { command },
        unwrapData: false,
      });
    },

    /** Correction suggestions for a session */
    correctionSuggestion: async (sessionId: string): Promise<any> => {
      return request(`/cms/sessions/${encodeURIComponent(sessionId)}/nl-edit`, {
        method: 'POST',
        body: { command: 'suggest corrections' },
        unwrapData: false,
      });
    },

    /** Server-side ML segmentation — returns raw Float32Array mask bytes */
    async segmentSession(sessionId: string): Promise<ArrayBuffer> {
      const url = `${_baseUrl}${_apiPrefix}/cms/sessions/${encodeURIComponent(sessionId)}/segment`;
      const headers: Record<string, string> = {};
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (!resp.ok) throw new Error(`Segment failed: ${resp.status}`);
      return resp.arrayBuffer();
    },
  },

  // --- Chroma Master Artist (CMA) ---
  cma: {
    listDocuments: async (opts?: { status?: string; limit?: number; offset?: number }) => {
      const qs = new URLSearchParams();
      if (opts?.status) qs.set('status', opts.status);
      if (opts?.limit !== undefined) qs.set('limit', String(opts.limit));
      if (opts?.offset !== undefined) qs.set('offset', String(opts.offset));
      const q = qs.toString();
      return request(`/chroma-artist/documents${q ? `?${q}` : ''}`);
    },
    getDocument: (docId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}`),
    createDocument: (body: { title?: string; canvas_width_px?: number; canvas_height_px?: number; canvas_dpi?: number }) =>
      request('/chroma-artist/documents', { method: 'POST', body }),
    updateDocument: (docId: string, body: { title?: string; description?: string; status?: string }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}`, { method: 'PATCH', body }),
    listVersions: (docId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/versions`),
    createVersion: (docId: string, body: { doc_json: any; snapshot_label?: string }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/versions`, { method: 'POST', body }),
    createExport: (body: { doc_id: string; version_id: string; canvas_id: string }) =>
      request('/chroma-artist/exports', { method: 'POST', body }),
    getExport: (exportId: string) =>
      request(`/chroma-artist/exports/${encodeURIComponent(exportId)}`),

    listLayers: (docId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers`),

    upsertLayer: (docId: string, body: {
      layer_id: string; name?: string; opacity?: number;
      blend_mode?: string; visible?: number; sort_order?: number;
    }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers`, { method: 'POST', body }),

    patchLayer: (docId: string, layerId: string, body: {
      name?: string; opacity?: number; blend_mode?: string;
      visible?: number; sort_order?: number;
    }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}`, { method: 'PATCH', body }),

    deleteLayer: (docId: string, layerId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}`, { method: 'DELETE' }),

    putLayerPixels: async (docId: string, layerId: string, pixels: Uint8Array): Promise<void> => {
      const url = `${_baseUrl}${_apiPrefix}/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}/pixels`;
      const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        method: 'PUT',
        headers,
        body: pixels.buffer as ArrayBuffer,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (!resp.ok) throw new Error(`putLayerPixels failed: ${resp.status}`);
    },

    getLayerPixels: async (docId: string, layerId: string): Promise<Uint8Array | null> => {
      const url = `${_baseUrl}${_apiPrefix}/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}/pixels`;
      const headers: Record<string, string> = {};
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        headers,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (resp.status === 404) return null;
      if (!resp.ok) throw new Error(`getLayerPixels failed: ${resp.status}`);
      return new Uint8Array(await resp.arrayBuffer());
    },

    getTextureAssets: (category?: string) => {
      const qs = category ? `?category=${encodeURIComponent(category)}` : '';
      return request(`/chroma-artist/assets/textures${qs}`);
    },

    getPaletteGroups: () =>
      request('/chroma-artist/palette-groups'),

    addPaletteGroup: (name: string) =>
      request('/chroma-artist/palette-groups', { method: 'POST', body: { name } }),

    removePaletteSwatch: (groupId: string, swatchId: string) =>
      request(`/chroma-artist/palette-groups/${encodeURIComponent(groupId)}/swatches/${encodeURIComponent(swatchId)}`, { method: 'DELETE' }),
  },

  // --- Cortex Control Dashboard ---
  cortex: {
    /** System status overview — health of all Cortex subsystems */
    status: async (): Promise<any> => {
      return request('/cortex/status', { unwrapData: false });
    },

    /** Active autonomous task executions */
    tasksActive: async (): Promise<any> => {
      return request('/cortex/tasks/active', { unwrapData: false });
    },

    /** Execution detail */
    taskDetail: async (executionId: string): Promise<any> => {
      return request(`/cortex/tasks/${encodeURIComponent(executionId)}`, { unwrapData: false });
    },

    /** Execution progress */
    taskProgress: async (executionId: string): Promise<any> => {
      return request(`/cortex/tasks/${encodeURIComponent(executionId)}/progress`, { unwrapData: false });
    },

    /** Cancel a running execution */
    taskCancel: async (executionId: string): Promise<any> => {
      return request(`/cortex/tasks/${encodeURIComponent(executionId)}/cancel`, { method: 'POST', unwrapData: false });
    },

    /** Recent execution history */
    tasksHistory: async (limit = 20): Promise<any> => {
      return request(`/cortex/tasks/history?limit=${limit}`, { unwrapData: false });
    },

    /** Strategy preview for text input */
    tasksPreview: async (text: string): Promise<any> => {
      return request('/cortex/tasks/preview', { method: 'POST', body: { text }, unwrapData: false });
    },

    /** Orchestration stats */
    orchestrationStats: async (): Promise<any> => {
      return request('/cortex/orchestration/stats', { unwrapData: false });
    },

    /** Learning engine stats */
    learningStats: async (): Promise<any> => {
      return request('/cortex/learning/stats', { unwrapData: false });
    },

    /** Recent learning experiences */
    learningExperiences: async (limit = 20): Promise<any> => {
      return request(`/cortex/learning/experiences?limit=${limit}`, { unwrapData: false });
    },

    /** Goal summary */
    goalsSummary: async (): Promise<any> => {
      return request('/cortex/goals/summary', { unwrapData: false });
    },

    /** List goals by status */
    goalsList: async (status?: string): Promise<any> => {
      const qs = status ? `?status=${status}` : '';
      return request(`/cortex/goals${qs}`, { unwrapData: false });
    },

    /** Goal detail */
    goalDetail: async (goalId: string): Promise<any> => {
      return request(`/cortex/goals/${encodeURIComponent(goalId)}`, { unwrapData: false });
    },

    /** Start a goal */
    goalStart: async (goalId: string): Promise<any> => {
      return request(`/cortex/goals/${encodeURIComponent(goalId)}/start`, { method: 'POST', unwrapData: false });
    },

    /** Pause a goal */
    goalPause: async (goalId: string): Promise<any> => {
      return request(`/cortex/goals/${encodeURIComponent(goalId)}/pause`, { method: 'POST', unwrapData: false });
    },

    /** Cancel a goal */
    goalCancel: async (goalId: string): Promise<any> => {
      return request(`/cortex/goals/${encodeURIComponent(goalId)}/cancel`, { method: 'POST', unwrapData: false });
    },

    /** Memory stats */
    memoryStats: async (): Promise<any> => {
      return request('/cortex/memory/stats', { unwrapData: false });
    },

    /** Knowledge graph entity investigation */
    investigate: async (entityId: string): Promise<any> => {
      return request(`/cortex/knowledge/investigate/${encodeURIComponent(entityId)}`, { unwrapData: false });
    },

    /** Send message to Cortex chat */
    chat: async (text: string, sessionId?: string, scope?: string): Promise<any> => {
      return request('/cortex/chat', {
        method: 'POST',
        body: { text, session_id: sessionId, scope },
        unwrapData: false,
      });
    },

    /** Execute a previously confirmed pending action */
    confirmAction: async (text: string, sessionId?: string, pendingAction?: unknown): Promise<any> => {
      return request('/cortex/chat', {
        method: 'POST',
        body: { text, session_id: sessionId, confirmed: true, pendingAction },
        unwrapData: false,
      });
    },

    /** Streaming chat — returns raw Response for ReadableStream consumption */
    chatStream: async (text: string, sessionId?: string, scope?: string): Promise<Response> => {
      const url = `${_baseUrl}${_apiPrefix}/cortex/chat/stream`;
      const body = JSON.stringify({ text, session_id: sessionId, scope });

      // If no token, try a refresh first
      if (!_accessToken && _refreshToken) {
        await refreshAccessToken();
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (_accessToken) headers['Authorization'] = `Bearer ${_accessToken}`;

      const res = await fetch(url, { method: 'POST', headers, body });

      // Auto-refresh on 401/403 and retry once
      if ((res.status === 401 || res.status === 403) && _refreshToken) {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          const retryHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          if (_accessToken) retryHeaders['Authorization'] = `Bearer ${_accessToken}`;
          return fetch(url, { method: 'POST', headers: retryHeaders, body });
        }
      }

      return res;
    },

    /** List chat sessions */
    chatSessions: async (): Promise<any> => {
      return request('/cortex/chat/sessions', { unwrapData: false });
    },

    /** Get single chat session detail (messages) */
    chatSessionDetail: async (sessionId: string): Promise<any> => {
      return request(`/cortex/chat/session?session_id=${encodeURIComponent(sessionId)}`, { unwrapData: false });
    },

    /** Delete a chat session */
    chatSessionDelete: async (sessionId: string): Promise<any> => {
      return request('/cortex/chat/session', { method: 'DELETE', body: { session_id: sessionId }, unwrapData: false });
    },

    /** Governance overview */
    governanceOverview: async (): Promise<any> => {
      return request('/cortex/governance/overview', { unwrapData: false });
    },

    // ─── Memory ──────────────────────────────────────────
    /** Store a memory entry */
    memoryRemember: async (context_key: string, type: string, payload: unknown, ttl_seconds?: number): Promise<any> => {
      return request('/cortex/core/memory/remember', { method: 'POST', body: { context_key, type, payload, ttl_seconds }, unwrapData: false });
    },
    /** Recall memories by key / type */
    memoryRecall: async (context_key: string, type?: string, limit?: number): Promise<any> => {
      const qs = new URLSearchParams({ context_key });
      if (type) qs.set('type', type);
      if (limit) qs.set('limit', String(limit));
      return request(`/cortex/core/memory/recall?${qs}`, { unwrapData: false });
    },
    /** Full context for a key */
    memoryContext: async (context_key: string): Promise<any> => {
      return request(`/cortex/core/memory/context?context_key=${encodeURIComponent(context_key)}`, { unwrapData: false });
    },
    /** Find patterns */
    memoryPatterns: async (type?: string, min_confidence?: number): Promise<any> => {
      const qs = new URLSearchParams();
      if (type) qs.set('type', type);
      if (min_confidence !== undefined) qs.set('min_confidence', String(min_confidence));
      return request(`/cortex/core/memory/patterns?${qs}`, { unwrapData: false });
    },
    /** Record an observation */
    memoryObserve: async (type: string, description: string, evidence?: unknown): Promise<any> => {
      return request('/cortex/core/memory/observe', { method: 'POST', body: { type, description, evidence }, unwrapData: false });
    },

    // ─── Authenticity (AIx) ──────────────────────────────
    /** Compute fresh AIx score */
    authenticityCompute: async (master_id: string): Promise<any> => {
      return request('/cortex/core/authenticity/compute', { method: 'POST', body: { master_id }, unwrapData: false });
    },
    /** Get cached AIx score */
    authenticityScore: async (master_id: string): Promise<any> => {
      return request(`/cortex/core/authenticity/score?master_id=${encodeURIComponent(master_id)}`, { unwrapData: false });
    },
    /** AIx score history */
    authenticityHistory: async (master_id: string, limit = 20): Promise<any> => {
      return request(`/cortex/core/authenticity/history?master_id=${encodeURIComponent(master_id)}&limit=${limit}`, { unwrapData: false });
    },

    // ─── Market Intelligence ─────────────────────────────
    /** Get trends for entity */
    marketTrends: async (entity_id: string, score_type: string, days = 30): Promise<any> => {
      return request(`/cortex/core/market/trends?entity_id=${encodeURIComponent(entity_id)}&score_type=${encodeURIComponent(score_type)}&days=${days}`, { unwrapData: false });
    },
    /** Top artists leaderboard */
    marketTopArtists: async (limit = 10): Promise<any> => {
      return request(`/cortex/core/market/top-artists?limit=${limit}`, { unwrapData: false });
    },
    /** Most liquid artworks */
    marketMostLiquid: async (limit = 10): Promise<any> => {
      return request(`/cortex/core/market/most-liquid?limit=${limit}`, { unwrapData: false });
    },

    // ─── Intake Pipeline ─────────────────────────────────
    /** List pending intakes */
    intakePending: async (): Promise<any> => {
      return request('/cortex/core/intake/pending', { unwrapData: false });
    },
    /** List intakes needing review */
    intakeNeedsReview: async (): Promise<any> => {
      return request('/cortex/core/intake/needs-review', { unwrapData: false });
    },
    /** Approve an intake */
    intakeApprove: async (intake_id: string, approved_by: string): Promise<any> => {
      return request('/cortex/core/intake/approve', { method: 'POST', body: { intake_id, approved_by }, unwrapData: false });
    },
    /** Reject an intake */
    intakeReject: async (intake_id: string, rejected_by: string, reason: string): Promise<any> => {
      return request('/cortex/core/intake/reject', { method: 'POST', body: { intake_id, rejected_by, reason }, unwrapData: false });
    },

    // ─── Fleet & Diagnostics (EFOS) ─────────────────────
    /** Run full diagnostic on a printer */
    diagnose: async (printer_id: string, nozzle_health?: number, profile_mismatch?: number): Promise<any> => {
      return request('/cortex/diagnose', { method: 'POST', body: { printer_id, nozzle_health, profile_mismatch }, unwrapData: false });
    },
    /** Fleet-wide risk status */
    printerFleet: async (): Promise<any> => {
      return request('/cortex/printer-fleet', { unwrapData: false });
    },
    /** Risk assessment for a printer */
    riskAssessment: async (printer_id: string, nozzle_health?: number, profile_mismatch?: number): Promise<any> => {
      return request('/cortex/risk-assessment', { method: 'POST', body: { printer_id, nozzle_health, profile_mismatch }, unwrapData: false });
    },
    /** Build case file */
    caseFile: async (printer_id: string, incident_id?: string): Promise<any> => {
      return request('/cortex/case-file', { method: 'POST', body: { printer_id, incident_id }, unwrapData: false });
    },

    // ─── PoQ Certificates ────────────────────────────────
    /** Generate PoQ certificate */
    poqGenerate: async (job_id: string): Promise<any> => {
      return request('/cortex/poq/generate', { method: 'POST', body: { job_id }, unwrapData: false });
    },
    /** Verify / get PoQ certificate */
    poqVerify: async (certificate_id: string): Promise<any> => {
      return request(`/cortex/poq/${encodeURIComponent(certificate_id)}`, { unwrapData: false });
    },

    // ─── Email Queue ─────────────────────────────────────
    /** List email queue */
    emailQueue: async (limit = 50): Promise<any> => {
      return request(`/cortex/email/queue?limit=${limit}`, { unwrapData: false });
    },
    /** Create email draft */
    emailDraft: async (to: string, subject: string, body_text: string, context?: string): Promise<any> => {
      return request('/cortex/email/draft', { method: 'POST', body: { to, subject, body: body_text, context }, unwrapData: false });
    },
    /** List email drafts */
    emailDrafts: async (): Promise<any> => {
      return request('/cortex/email/drafts', { unwrapData: false });
    },

    // ─── Identity Graph ───────────────────────────────────
    /** Get relations for an entity */
    identityRelations: async (entity_id: string, direction?: string, type?: string): Promise<any> => {
      const qs = new URLSearchParams({ entity_id });
      if (direction) qs.set('direction', direction);
      if (type) qs.set('type', type);
      return request(`/cortex/core/identity/relations?${qs}`, { unwrapData: false });
    },
    /** Get neighbors within N hops */
    identityNeighbors: async (entity_id: string, hops = 1): Promise<any> => {
      return request(`/cortex/core/identity/neighbors?entity_id=${encodeURIComponent(entity_id)}&hops=${hops}`, { unwrapData: false });
    },
    /** Shortest path between two entities */
    identityPath: async (from_id: string, to_id: string): Promise<any> => {
      return request(`/cortex/core/identity/path?from=${encodeURIComponent(from_id)}&to=${encodeURIComponent(to_id)}`, { unwrapData: false });
    },
    /** Get subgraph around entity */
    identitySubgraph: async (entity_id: string, depth = 2): Promise<any> => {
      return request(`/cortex/core/identity/subgraph?entity_id=${encodeURIComponent(entity_id)}&depth=${depth}`, { unwrapData: false });
    },
    /** Get degree centrality */
    identityDegree: async (entity_id: string): Promise<any> => {
      return request(`/cortex/core/identity/degree?entity_id=${encodeURIComponent(entity_id)}`, { unwrapData: false });
    },

    // ─── Market POST Endpoints ────────────────────────────
    /** Compute momentum score */
    marketMomentum: async (entity_id: string): Promise<any> => {
      return request('/cortex/core/market/momentum', { method: 'POST', body: { entity_id }, unwrapData: false });
    },
    /** Compute liquidity score */
    marketLiquidity: async (entity_id: string): Promise<any> => {
      return request('/cortex/core/market/liquidity', { method: 'POST', body: { entity_id }, unwrapData: false });
    },
    /** Compute confidence score */
    marketConfidence: async (entity_id: string): Promise<any> => {
      return request('/cortex/core/market/confidence', { method: 'POST', body: { entity_id }, unwrapData: false });
    },
    /** Compute demand score */
    marketDemand: async (entity_id: string): Promise<any> => {
      return request('/cortex/core/market/demand', { method: 'POST', body: { entity_id }, unwrapData: false });
    },

    // ─── Goal Creation ────────────────────────────────────
    /** Create a new goal */
    goalCreate: async (title: string, category: string, priority: string, deadline?: string): Promise<any> => {
      return request('/cortex/goals', { method: 'POST', body: { title, category, priority, deadline }, unwrapData: false });
    },

    // ─── Governance ───────────────────────────────────────
    /** List governance workflows */
    governanceWorkflows: async (): Promise<any> => {
      return request('/cortex/governance/workflows', { unwrapData: false });
    },
    /** Get workflow detail */
    governanceWorkflowDetail: async (id: string): Promise<any> => {
      return request(`/cortex/governance/workflows/${encodeURIComponent(id)}`, { unwrapData: false });
    },
    /** Execute a governance workflow */
    governanceWorkflowExecute: async (id: string, params?: Record<string, unknown>): Promise<any> => {
      return request(`/cortex/governance/workflows/${encodeURIComponent(id)}/execute`, { method: 'POST', body: params ?? {}, unwrapData: false });
    },
    /** List governance executions */
    governanceExecutions: async (status?: string): Promise<any> => {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      return request(`/cortex/governance/executions${qs}`, { unwrapData: false });
    },
    /** Get execution detail */
    governanceExecutionDetail: async (id: string): Promise<any> => {
      return request(`/cortex/governance/executions/${encodeURIComponent(id)}`, { unwrapData: false });
    },
    /** List governance traces */
    governanceTraces: async (principal_id?: string, limit = 50): Promise<any> => {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (principal_id) qs.set('principal_id', principal_id);
      return request(`/cortex/governance/traces?${qs}`, { unwrapData: false });
    },
    /** List governance audit events */
    governanceAudit: async (limit = 50): Promise<any> => {
      return request(`/cortex/governance/audit?limit=${limit}`, { unwrapData: false });
    },

    // ─── Subsystem Status ──────────────────────────────────
    /** Get subsystem status and stats */
    subsystemStatus: async (slug: string): Promise<any> => {
      return request(`/cortex/subsystem/${encodeURIComponent(slug)}/status`, { unwrapData: false });
    },
  },

  // --- Gallery Exchange (Fractional Ownership & Secondary Marketplace) ---
  exchange: {
    /** List all fractional listings */
    getListings: async (): Promise<any> => {
      return request('/ops/fractional-listings', { unwrapData: false });
    },
    /** List active funding rounds */
    getActiveListings: async (): Promise<any> => {
      return request('/ops/fractional-listings/active', { unwrapData: false });
    },
    /** Get listing details */
    getListingDetails: async (listingId: string): Promise<any> => {
      return request(`/ops/fractional-listings/${encodeURIComponent(listingId)}`, { unwrapData: false });
    },
    /** Purchase shares in a funding round */
    purchaseShares: async (listingId: string, quantity: number): Promise<any> => {
      return request('/ops/fractional-shares/purchase', { method: 'POST', body: { listing_id: listingId, quantity }, unwrapData: false });
    },
    /** Get current user's holdings */
    getMyHoldings: async (): Promise<any> => {
      return request('/ops/fractional-shares/my-holdings', { unwrapData: false });
    },
    /** Get share transactions */
    getTransactions: async (listingId?: string): Promise<any> => {
      const qs = listingId ? `?listing_id=${encodeURIComponent(listingId)}` : '';
      return request(`/ops/fractional-shares/transactions${qs}`, { unwrapData: false });
    },
    /** Place a buy/sell order */
    placeOrder: async (order: { listing_id: string; side: 'buy' | 'sell'; order_type: 'limit' | 'market'; price?: number; quantity: number }): Promise<any> => {
      return request('/ops/marketplace/orders', { method: 'POST', body: order, unwrapData: false });
    },
    /** Get current user's orders */
    getMyOrders: async (listingId?: string): Promise<any> => {
      const qs = listingId ? `?listing_id=${encodeURIComponent(listingId)}` : '';
      return request(`/ops/marketplace/orders${qs}`, { unwrapData: false });
    },
    /** Cancel an order */
    cancelOrder: async (orderId: string): Promise<any> => {
      return request(`/ops/marketplace/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE', unwrapData: false });
    },
    /** Get order book for a listing */
    getOrderBook: async (listingId: string): Promise<any> => {
      return request(`/ops/marketplace/orderbook/${encodeURIComponent(listingId)}`, { unwrapData: false });
    },
    /** Get trade history */
    getMyTrades: async (listingId?: string, limit?: number): Promise<any> => {
      const params = new URLSearchParams();
      if (listingId) params.set('listing_id', listingId);
      if (limit) params.set('limit', String(limit));
      const qs = params.toString() ? `?${params.toString()}` : '';
      return request(`/ops/marketplace/trades${qs}`, { unwrapData: false });
    },
    /** Get price history for a listing */
    getPriceHistory: async (listingId: string): Promise<any> => {
      return request(`/ops/marketplace/price-history/${encodeURIComponent(listingId)}`, { unwrapData: false });
    },
    /** Get marketplace statistics */
    getMarketStatistics: async (): Promise<any> => {
      return request('/ops/marketplace/statistics', { unwrapData: false });
    },
    /** List governance proposals */
    getProposals: async (listingId?: string): Promise<any> => {
      const qs = listingId ? `?listing_id=${encodeURIComponent(listingId)}` : '';
      return request(`/ops/fractional-governance/proposals${qs}`, { unwrapData: false });
    },
    /** Get proposal details */
    getProposal: async (proposalId: string): Promise<any> => {
      return request(`/ops/fractional-governance/proposals/${encodeURIComponent(proposalId)}`, { unwrapData: false });
    },
    /** Cast a vote on a proposal */
    castVote: async (proposalId: string, vote: 'approve' | 'reject' | 'abstain', notes?: string): Promise<any> => {
      return request('/ops/fractional-governance/vote', { method: 'POST', body: { proposal_id: proposalId, vote, notes }, unwrapData: false });
    },
    /** Finalize a proposal */
    finalizeProposal: async (proposalId: string): Promise<any> => {
      return request(`/ops/fractional-governance/proposals/${encodeURIComponent(proposalId)}/finalize`, { method: 'POST', unwrapData: false });
    },
    /** Get current user's dividends */
    getMyDividends: async (): Promise<any> => {
      return request('/ops/fractional-dividends/my-dividends', { unwrapData: false });
    },
    /** Get fractional stats */
    getFractionalStats: async (): Promise<any> => {
      return request('/ops/fractional-stats', { unwrapData: false });
    },
  },

  // --- Eagle: Sublimation Jobs & Materials ---
  eagleSublimation: {
    listMaterials: async (): Promise<any> => {
      if (!_accessToken) return { materials: [] };
      try {
        return await request('/eagle/sublimation/materials', { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { materials: [] };
        throw error;
      }
    },

    createJob: async (payload: Record<string, any>): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request('/eagle/sublimation/jobs', { method: 'POST', body: payload, unwrapData: false });
    },

    listTemplates: async (): Promise<any> => {
      if (!_accessToken) return { templates: [] };
      try {
        return await request('/eagle/sublimation/templates', { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { templates: [] };
        throw error;
      }
    },

    getTemplate: async (templateId: string): Promise<any> => {
      if (!_accessToken) return null;
      try {
        return await request(`/eagle/sublimation/templates/${encodeURIComponent(templateId)}`, { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return null;
        throw error;
      }
    },
  },

  // --- Eagle: Sublimation Calibration ---
  eagleCalibration: {
    listSessions: async (): Promise<any> => {
      if (!_accessToken) return { sessions: [] };
      try {
        return await request('/eagle/sublimation/calibration/sessions', { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { sessions: [] };
        throw error;
      }
    },

    createSession: async (materialId: string, gridSize: number): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request('/eagle/sublimation/calibration/sessions', {
        method: 'POST',
        body: { material_id: materialId, grid_size: gridSize },
        unwrapData: false,
      });
    },

    generateChart: async (sessionId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/chart`, {
        method: 'POST',
        unwrapData: false,
      });
    },

    markPrinted: async (sessionId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/printed`, {
        method: 'POST',
        unwrapData: false,
      });
    },

    importMeasurements: async (sessionId: string, file: File): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(
        `${_baseUrl}${_apiPrefix}/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/import`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${_accessToken}`,
            'X-Request-ID': crypto.randomUUID(),
          },
          body: formData,
        },
      );
      return res.json();
    },

    analyze: async (sessionId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/analyze`, {
        method: 'POST',
        unwrapData: false,
      });
    },

    applyCorrection: async (sessionId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/apply`, {
        method: 'POST',
        unwrapData: false,
      });
    },
  },

  // --- Eagle: Production Queue ---
  eagleProduction: {
    listJobs: async (params?: { technology?: string[]; search?: string }): Promise<any> => {
      if (!_accessToken) return { jobs: [] };
      try {
        const qs = new URLSearchParams();
        if (params?.technology?.length) {
          params.technology.forEach((t) => qs.append('technology', t));
        }
        if (params?.search) qs.set('search', params.search);
        const q = qs.toString();
        return await request(`/eagle/production/jobs${q ? `?${q}` : ''}`, { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return { jobs: [] };
        throw error;
      }
    },

    getJob: async (jobId: string): Promise<any> => {
      if (!_accessToken) return null;
      try {
        return await request(`/eagle/production/jobs/${encodeURIComponent(jobId)}`, { unwrapData: false });
      } catch (error) {
        if (isAuthOrNetworkError(error)) return null;
        throw error;
      }
    },

    advanceJob: async (jobId: string, toState: string, reason?: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/advance`, {
        method: 'POST',
        body: { to_state: toState, ...(reason ? { reason } : {}) },
        unwrapData: false,
      });
    },

    retryJob: async (jobId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
        unwrapData: false,
      });
    },

    cancelJob: async (jobId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
        unwrapData: false,
      });
    },

    reprintJob: async (jobId: string): Promise<any> => {
      if (!_accessToken) return { ok: false, error: 'Not authenticated' };
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/reprint`, {
        method: 'POST',
        unwrapData: false,
      });
    },
  },
};

export default api;
