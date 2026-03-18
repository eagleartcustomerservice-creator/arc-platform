/**
 * ARC-Core Frontend Type Definitions
 *
 * Mirrors the backend API response shapes so all portals share
 * one set of typed interfaces.
 */

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface AuthTokenResponse {
  token: string;
  refresh_token: string;
  expires_in: number;
  actor: Actor;
}

export interface Actor {
  actor_person_id: string;
  identity_type: 'artist' | 'collector' | 'admin' | 'lab_technician' | 'platform_operator';
  full_name: string;
  email: string;
  caps: string[];
}

// ---------------------------------------------------------------------------
// Master Assets
// ---------------------------------------------------------------------------

export interface MasterAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  era_id: string;
  state: 'captured' | 'certified' | 'active_circulation' | 'distributed' | 'archived';
  lifecycle_phase: string;
  fingerprint_hash: string;
  asset_digest: string;
  asset_kind: string;
  is_certified: boolean;
  created_at: string;
  updated_at: string;
  artist_name?: string;
  edition_count?: number;
  token_count?: number;
  // Lock fields (migration 084)
  is_locked?: boolean;
  locked_at?: string;
  locked_by?: string;
  current_master_version?: string;
  policy_snapshot_hash?: string;
  icc_profile_name?: string;
  pixel_width?: number;
  pixel_height?: number;
  bit_depth?: number;
  spec_validation_status?: string;
  primary_object_key?: string | null;
  primary_content_hash_sha256?: string | null;
  primary_mime_type?: string | null;
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

export interface Token {
  token_id: string;
  master_id: string;
  edition_number: number;
  tier: 'original' | 'limited' | 'open' | 'digital';
  owner_person_id: string | null;
  nft_status: 'unminted' | 'minting' | 'minted' | 'failed';
  nft_token_id: string | null;
  nft_contract_address: string | null;
  chain: string;
  created_at: string;
  master_title?: string;
  title?: string;
  edition_total?: number;
  owner_name?: string;
  blockchain_tx_hash?: string;
}

// ---------------------------------------------------------------------------
// Marketplace
// ---------------------------------------------------------------------------

export interface Listing {
  listing_id: string;
  token_id: string;
  seller_person_id: string;
  price_cents: number;
  currency: string;
  status: 'active' | 'sold' | 'cancelled' | 'expired';
  listed_at: string;
  title?: string;
  master_title?: string;
  artist_name?: string;
  tier?: string;
  edition_number?: number;
  edition_total?: number;
}

export interface CartItem {
  item_id: string;
  cart_id: string;
  listing_id: string;
  price_cents: number;
  title?: string;
}

export interface Cart {
  cart_id: string;
  buyer_person_id: string;
  items: CartItem[];
  total_cents: number;
  created_at: string;
}

export interface Order {
  order_id: string;
  buyer_person_id: string;
  status: 'pending' | 'paid' | 'completed' | 'refunded' | 'shipped';
  total_cents: number;
  ordered_at: string;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchParams {
  q?: string;
  era_id?: string;
  tier?: string;
  min_price?: number;
  max_price?: number;
  sort?: 'recent' | 'price_asc' | 'price_desc' | 'popular';
  cursor?: string;
  limit?: number;
}

export interface SearchResult {
  items: Listing[];
  next_cursor: string | null;
  total: number;
}

// ---------------------------------------------------------------------------
// Capture Sessions
// ---------------------------------------------------------------------------

export interface CaptureSession {
  session_id: string;
  master_id: string;
  photographer_person_id: string;
  session_type: 'museum_grade' | 'standard' | 'quick';
  status: 'in_progress' | 'pending_qc' | 'approved' | 'rejected';
  started_at: string;
  completed_at: string | null;
  created_at: string;
  master_title?: string;
  artwork_title?: string;
  artist_name?: string;
  lab_name?: string;
  facility?: string;
  scheduled_at?: string;
  file_count?: number;
  media_count?: number;
}

// ---------------------------------------------------------------------------
// Certifications
// ---------------------------------------------------------------------------

export interface OpticalCertification {
  certificate_id: string;
  master_id: string;
  certificate_number: string;
  fidelity_score: number;
  precision_level: number;
  certification_date: string;
  certifying_technician_person_id: string;
}

// ---------------------------------------------------------------------------
// Print Orders
// ---------------------------------------------------------------------------

export interface PrintOrder {
  order_id: string;
  master_id: string;
  token_id: string;
  status: string;
  print_type: string;
  assigned_partner_id: string | null;
  created_at: string;
  customer_name?: string;
  buyer_name?: string;
  total_cents?: number;
  item_count?: number;
  line_items?: unknown[];
}

export interface PrintPartner {
  partner_id: string;
  name: string;
  location: string;
  status: 'active' | 'inactive';
  capabilities: string[];
}

// ---------------------------------------------------------------------------
// Financials
// ---------------------------------------------------------------------------

export interface EarningsSummary {
  artist_person_id: string;
  total_earned_cents: number;
  total_paid_out_cents: number;
  pending_cents: number;
  transactions: FinancialTransaction[];
}

export interface FinancialTransaction {
  transaction_id: string;
  event_type: string;
  amount_cents: number;
  buyer_person_id?: string;
  collector_id?: string;
  buyer_name?: string;
  collector_name?: string;
  master_title?: string;
  description: string;
  created_at: string;
}

export interface PayoutRequest {
  payout_id: string;
  artist_person_id: string;
  amount_cents: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: string;
}

// ---------------------------------------------------------------------------
// Payout Dashboard
// ---------------------------------------------------------------------------

export type ConnectVerificationState = 'not_started' | 'pending_onboarding' | 'restricted' | 'verified' | 'disabled';

export interface ConnectStatus {
  connected: boolean;
  stripe_account_id?: string;
  verification_state: ConnectVerificationState;
  onboarding_complete: boolean;
  payouts_enabled: boolean;
  charges_enabled: boolean;
}

export interface PayoutReadiness {
  eligible: boolean;
  reason: 'ready' | 'stripe_not_connected' | 'stripe_not_verified' | 'below_minimum';
  minimum_cents: number;
  pending_cents?: number;
}

export interface PayoutDashboard {
  person_id: string;
  connect_status: ConnectStatus;
  earnings: {
    total_earned_usd?: number;
    total_paid_usd?: number;
    pending_balance_usd: number;
    pending_balance_cents: number;
  };
  payout_readiness: PayoutReadiness;
  recent_payouts: PayoutHistoryItem[];
  payout_schedule: 'manual' | 'daily' | 'weekly' | 'monthly';
}

export interface PayoutHistoryItem {
  earning_id: string;
  artist_person_id: string;
  period_start: string;
  period_end: string;
  total_sales_usd: number;
  total_royalties_usd: number;
  total_platform_fees_usd: number;
  net_earnings_usd: number;
  payout_status: 'pending' | 'processing' | 'paid' | 'failed';
  payout_date?: string;
  payout_reference?: string;
  created_at: string;
}

export interface ConnectOnboardResponse {
  stripe_account_id: string;
  onboarding_url: string;
  expires_at: string;
}

export interface PayoutRequestResponse {
  earning_id: string;
  person_id: string;
  amount_usd: number;
  amount_cents: number;
  payout_reference: string;
  status: string;
}

// ---------------------------------------------------------------------------
// Disputes
// ---------------------------------------------------------------------------

export interface PaymentDispute {
  dispute_id: string;
  stripe_dispute_id: string;
  order_id: string;
  payment_intent_id: string;
  charge_id: string;
  amount_cents: number;
  currency: string;
  reason: string;
  status: string;
  evidence_due_by: string | null;
  funds_withdrawn: boolean;
  won: number | null;
  resolved_at: string | null;
  stripe_dispute_data: Record<string, unknown> | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DisputeStats {
  total: number;
  pending: number;
  won: number;
  lost: number;
  total_amount_cents: number;
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

export interface Reconciliation {
  reconciliation_id: string;
  reconciliation_date: string;
  stripe_available_balance_cents: number;
  stripe_pending_balance_cents: number;
  stripe_connect_reserved_cents: number;
  stripe_total_balance_cents: number;
  ledger_balance_cents: number;
  variance_cents: number;
  variance_percentage: number;
  variance_acceptable: boolean;
  status: 'matched' | 'variance' | 'resolved';
  resolved_at: string | null;
  resolved_by: string | null;
  notes: string | null;
  stripe_balance_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface StalePayout {
  payout_id: string;
  person_id: string;
  amount_usd: number;
  status: string;
  executed_at: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Payout Freezes
// ---------------------------------------------------------------------------

export type FreezeReason = 'refund_clawback' | 'dispute_loss' | 'compliance_hold' | 'manual';

export interface PayoutFreeze {
  freeze_id: string;
  person_id: string;
  reason: FreezeReason;
  trigger_event_id: string | null;
  trigger_order_id: string | null;
  amount_cents: number;
  status: 'active' | 'lifted';
  created_at: string;
  lifted_at: string | null;
  lifted_by: string | null;
  notes: string | null;
  artist_name?: string;
}

export interface FreezeStatus {
  frozen: boolean;
  freeze_count: number;
  total_frozen_cents: number;
  reasons: string[];
}

export interface BalanceAdjustment {
  adjustment_id: string;
  artist_person_id: string;
  amount_cents: number;
  reason: string;
  order_id: string | null;
  stripe_refund_id: string | null;
  stripe_dispute_id: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export interface ControlTowerCountByState {
  state?: string;
  status?: string;
  count: number;
}

export interface ControlTowerSummary {
  ok: boolean;
  as_of: string;
  today: string;
  panels: {
    ecosystem_health: {
      people_created_today: number;
      masters_pending_certification: number;
      marketplace_orders_today: number;
      print_queue_active: number;
    };
    marketplace_ops: {
      active_listings: number;
      checkout_sessions_today: number;
      marketplace_orders_today: number;
      top_selling: Array<{ title: string; artist: string; revenue_usd: number; sales_count: number }>;
    };
    print_fulfillment: {
      print_queue_active: number;
      print_queue_by_state: ControlTowerCountByState[];
      print_orders_by_status: ControlTowerCountByState[];
      print_trend_7d: Array<{ date: string; count: number }>;
    };
    arc_tv: {
      plans_with_arc_tv: number;
      active_subscriptions_with_arc_tv: number;
    };
    licensing_enterprise: {
      licenses_by_status: ControlTowerCountByState[];
      active_count: number;
      pending_count: number;
    };
    arc_coin_blockchain: {
      financial_transactions_today: {
        count: number;
        amount_usd: number;
      };
      blockchain_events_today: number;
      tx_trend_7d: Array<{ date: string; count: number }>;
    };
  };
}

// ---------------------------------------------------------------------------
// Health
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
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export interface MediaFile {
  file_id: string;
  master_id?: string;
  media_role: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  created_at: string;
}

export interface SignedUrl {
  url: string;
  expires_at: string;
}

// ---------------------------------------------------------------------------
// Lab Queue
// ---------------------------------------------------------------------------

export interface QueueItem {
  queue_id: string;
  print_order_id: string;
  master_id: string;
  token_id: string;
  status: string;
  claimed_by?: string;
  created_at: string;
  print_type?: string;
  order_id?: string;
  partner_name?: string;
}

// ---------------------------------------------------------------------------
// Developer Portal
// ---------------------------------------------------------------------------

export interface DeveloperProfile {
  developer_id: string;
  person_id: string;
  app_name: string;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface ApiKey {
  key_id: string;
  developer_id: string;
  prefix: string;
  name: string;
  label?: string;
  status: 'active' | 'revoked' | 'expired';
  scopes: string[];
  created_at: string;
  last_used_at?: string;
}

export interface DeveloperStats {
  total_requests: number;
  requests_today: number;
  error_rate: number;
}

// ---------------------------------------------------------------------------
// Blockchain
// ---------------------------------------------------------------------------

export interface BlockchainStatus {
  token_id: string;
  nft_status: string;
  nft_token_id: string | null;
  contract_address: string | null;
  chain: string;
  transaction_hash?: string;
}

export interface BlockchainConfig {
  network: string;
  contract_address: string;
  chain_id: number;
  enabled: boolean;
}

export interface QueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
}

// ---------------------------------------------------------------------------
// Marketplace Discover
// ---------------------------------------------------------------------------

export interface DiscoverResult {
  recent: Listing[];
  featured: Listing[];
  galleries: Gallery[];
}

export interface Gallery {
  gallery_id: string;
  name: string;
  description: string;
  image_url?: string;
  listing_count: number;
}

export interface ArtistProfile {
  person_id: string;
  full_name: string;
  bio?: string;
  avatar_url?: string;
  total_works: number;
}

export interface ArtistDirectoryItem {
  person_id: string;
  artist_name: string;
  works_count: number;
  active_listings: number;
}

export interface CheckoutSession {
  checkout_id: string;
  cart_id: string;
  status: string;
  payment_intent_id?: string;
}

// ── Chroma Booking ──────────────────────────────────────────────

export interface ChromaServiceDTO {
  service_id: string;
  location_id: string;
  name: string;
  description?: string;
  session_type: 'museum_grade' | 'standard' | 'quick_scan';
  duration_minutes: number;
  price_cents: number;
  currency: string;
  status: string;
  max_artworks: number;
  created_at?: string;
  updated_at?: string;
}

export interface ChromaLocationDTO {
  location_id: string;
  name: string;
  address?: string;
  timezone: string;
  status: string;
}

export interface ChromaAvailableSlotDTO {
  resource_id: string;
  resource_name: string;
  slot_start: string;
  slot_end: string;
  duration_minutes: number;
}

export interface ChromaBookingHoldDTO {
  hold_id: string;
  person_id: string;
  service_id: string;
  resource_id: string;
  slot_start: string;
  slot_end: string;
  status: 'active' | 'released' | 'expired' | 'converted';
  expires_at: string;
  stripe_session_id?: string;
  created_at?: string;
}

export interface ChromaBookingDTO {
  booking_id: string;
  hold_id: string;
  person_id: string;
  service_id: string;
  resource_id: string;
  slot_start: string;
  slot_end: string;
  status: 'confirmed' | 'intake_complete' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  price_cents: number;
  currency: string;
  stripe_session_id?: string;
  capture_session_id?: string;
  notes?: string;
  intake?: ChromaBookingIntakeDTO;
  service_name?: string;
  session_type?: string;
  duration_minutes?: number;
  resource_name?: string;
  location_name?: string;
  location_address?: string;
  timezone?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ChromaBookingIntakeDTO {
  intake_id: string;
  booking_id: string;
  artwork_title: string;
  artwork_medium?: string;
  artwork_dimensions?: string;
  artwork_year?: string;
  special_requirements?: string;
  artist_statement?: string;
  insurance_value_usd?: number;
  fragile: boolean;
  requires_crating: boolean;
  metadata_json?: string;
  submitted_at?: string;
}

export interface CertificateVerification {
  valid: boolean;
  certificate?: OpticalCertification;
  master?: MasterAsset;
  token?: Token;
}

export interface CommunityOverviewMetrics {
  active_listings: number;
  artists_with_active_listings: number;
  avg_listing_price_usd: number;
  total_tokens_minted: number;
  recent_sales_30d: number;
  sales_volume_30d_usd: number;
}

export interface CommunityOverviewTier {
  tier: string;
  count: number;
}

export interface CommunityOverviewArtist {
  artist_id: string;
  artist_name: string;
  active_listings: number;
}

export interface CommunityOverview {
  as_of: string;
  metrics: CommunityOverviewMetrics;
  tiers: CommunityOverviewTier[];
  top_artists: CommunityOverviewArtist[];
  recent_activity: Listing[];
}

// ---------------------------------------------------------------------------
// Financials Config
// ---------------------------------------------------------------------------

export interface FinancialsConfig {
  platform_fee_percent: number;
  artist_share_percent: number;
  payout_threshold_cents: number;
  payout_schedule: string;
}

export interface PartnerCapacity {
  partner_id: string;
  daily_capacity: number;
  current_load: number;
  capabilities: string[];
}

export interface MasterTransition {
  transition_id: string;
  from_state: string;
  to_state: string;
  performed_by: string;
  performed_at: string;
  transitioned_at?: string;
}

export interface TokenUtility {
  token_id: string;
  unlocked_features: string[];
  tier_benefits: string[];
}

export interface TokenPricing {
  token_id: string;
  base_price_cents: number;
  current_price_cents: number;
  price_history: { price_cents: number; timestamp: string }[];
}

// ---------------------------------------------------------------------------
// API Response Envelope
// ---------------------------------------------------------------------------

export interface ApiResponse<T> {
  data: T;
  meta?: {
    cursor?: string;
    total?: number;
    page?: number;
  };
}

export interface ApiError {
  error: string;
  message: string;
  statusCode: number;
}

// ---------------------------------------------------------------------------
// Chroma Print Spec & Master Locking
// ---------------------------------------------------------------------------

export type ValidationStatus = 'PASS' | 'CONDITIONAL_PASS' | 'FAIL';

export interface IccProfileValidation {
  status: ValidationStatus;
  profile_name: string;
  message: string;
  action_required?: string;
}

export interface EffectivePpiResult {
  status: ValidationStatus;
  effective_ppi: number;
  long_edge_in: number;
  min_required: number;
  recommended: number;
  message: string;
}

export interface SpecValidationField {
  status: ValidationStatus;
  message?: string;
}

export interface SpecValidationResult {
  overall_status: ValidationStatus;
  icc_profile: IccProfileValidation;
  effective_ppi?: EffectivePpiResult;
  bit_depth: SpecValidationField;
  geometry?: SpecValidationField;
  file_format?: SpecValidationField;
  issues: string[];
  warnings: string[];
  can_proceed: boolean;
  requires_operator_override: boolean;
}

export interface MasterLockVersion {
  version_id: string;
  master_id: string;
  version_number: string;
  sha256_hash: string;
  icc_profile_name: string;
  pixel_width: number;
  pixel_height: number;
  bit_depth: number;
  file_size_bytes?: number;
  file_path: string;
  policy_snapshot_hash: string;
  policy_id: string;
  operator_id: string;
  locked_at: string;
  notes?: string;
}

export interface MasterLockStatus {
  master_id: string;
  is_locked: boolean;
  current_version?: string;
  version_count: number;
  locked_at?: string;
  locked_by?: string;
  latest_version?: MasterLockVersion;
}

export interface LockMasterResult {
  success: boolean;
  master_id: string;
  version: MasterLockVersion;
  was_already_locked: boolean;
  canonical_filename: string;
  policy_snapshot_hash: string;
}

// ---------------------------------------------------------------------------
// Chroma Print SKU Catalog
// ---------------------------------------------------------------------------

export type MediaFamily = 'RAG' | 'BARYTA' | 'LUSTER' | 'CANVAS' | 'METAL';
export type BorderPreset = 'B0' | 'B1' | 'B2' | 'CUSTOM';
export type SizeClass = 'SMALL' | 'MEDIUM' | 'LARGE' | 'XL';
export type TurnaroundTier = 'STD' | 'RUSH' | 'ECONOMY';

export interface PrintSku {
  sku_id: string;
  sku_code: string;
  media_family: MediaFamily;
  width_in: number;
  height_in: number;
  area_sq_in: number;
  border_preset: BorderPreset;
  border_in: number;
  image_area_width_in: number;
  image_area_height_in: number;
  turnaround_tier: TurnaroundTier;
  size_class: SizeClass;
  cached_cogs_usd?: number;
  cached_list_price_usd?: number;
  base_material_cost_usd?: number;
  ink_coverage_factor?: number;
  complexity_modifier?: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SkuPrintReadiness {
  sku_code: string;
  meets_minimum: boolean;
  effective_ppi: number;
  min_required_ppi: number;
  recommended_ppi: number;
  status: 'PASS' | 'CONDITIONAL_PASS' | 'FAIL';
  message: string;
  price_usd?: number;
}

export interface ComputedSkuPrice {
  sku_code: string;
  cogs_usd: number;
  list_price_usd: number;
  margin_gross: number;
  pricing_policy_id: string;
  computed_at: string;
}

// ---------------------------------------------------------------------------
// Eagle Print Orchestrator
// ---------------------------------------------------------------------------

export type EaglePrintJobStatus =
  | 'DRAFT'
  | 'COMMITTED'
  | 'IMPOSED'
  | 'RENDERED'
  | 'SUBMITTED'
  | 'SPOOLING'
  | 'PRINTING'
  | 'QC'
  | 'CLOSED'
  | 'FAILED'
  | 'CANCELED';

export interface EaglePrintPreset {
  preset_id: string;
  printer_model: string;
  paper_vendor: string;
  paper_name: string;
  gsm: number | null;
  roll_widths_csv: string;
  quality_mode: string;
  resolution_dpi: number;
  rendering_intent: string;
  black_point_comp: 0 | 1;
  printable_margin_each_side_in: number;
  icc_profile_id: string;
  hotfolder_key: string;
  is_active: 0 | 1;
  created_at: string;
}

export interface EaglePrintJob {
  eagle_print_job_id: string;
  status: EaglePrintJobStatus;
  priority: number;
  printer_id: string;
  roll_width_in: number;
  preset_id: string;
  allow_rotate_90: 0 | 1;
  gutter_in: number;
  edge_margin_in: number;
  crop_marks_required: 1;
  labels_required: 1;
  label_font: string;
  label_font_size_pt: number;
  label_zone_h_in: number;
  output_format: 'TIFF';
  render_dpi: number;
  include_header_strip: 0 | 1;
  header_strip_h_in: number;
  idempotency_key: string;
  layout_hash: string | null;
  output_hash: string | null;
  layout_plan_json: string | null;
  created_by: string | null;
  claimed_by: string | null;
  created_at: string;
  claimed_at: string | null;
  updated_at: string;
}

export interface EaglePrintJobItem {
  eagle_print_job_item_id: string;
  eagle_print_job_id: string;
  artist_id: string | null;
  artwork_id: string | null;
  master_asset_id: string | null;
  derivative_asset_id: string;
  derivative_sha256: string;
  qty: number;
  final_w_in: number;
  final_h_in: number;
  derivative_spec?: {
    spec_id: string;
    pixel_width: number | null;
    pixel_height: number | null;
    icc_profile_tag: string | null;
  };
  sku: string | null;
  title: string | null;
  notes: string | null;
  created_at: string;
}

export interface EaglePrintOutput {
  eagle_print_output_id: string;
  eagle_print_job_id: string;
  version: number;
  output_path: string;
  output_sha256: string;
  roll_length_in: number;
  waste_percent: number;
  num_tiles: number;
  estimated_cuts: number;
  created_at: string;
}

export interface EaglePrintEvent {
  eagle_print_event_id: string;
  eagle_print_job_id: string;
  event_type: string;
  actor: string | null;
  event_payload_json: string | null;
  created_at: string;
}

export interface EaglePipelineStageSummary {
  scanned?: number;
  pending?: number;
  accepted?: number;
  rejected?: number;
  blocked?: number;
  dispatched?: number;
  correlated?: number;
  passed?: number;
  failed?: number;
  closed?: number;
  errors?: number;
  batch_size?: number;
  dispatch_grace_minutes?: number;
  error?: string;
}

export interface EaglePipelineConductorRunRequest {
  worker_id?: string;
  dry_run?: boolean;
  run_hotfolder?: boolean;
  run_dispatch?: boolean;
  run_telemetry?: boolean;
  run_qc?: boolean;
  run_ship?: boolean;
  telemetry_dispatch_grace_minutes?: number;
}

export interface EaglePipelineConductorRunSummary {
  worker_id: string;
  dry_run: boolean;
  hotfolder?: EaglePipelineStageSummary;
  dispatch?: EaglePipelineStageSummary;
  telemetry?: EaglePipelineStageSummary;
  qc?: EaglePipelineStageSummary;
  ship?: EaglePipelineStageSummary;
  errors: number;
}

export interface EagleEfosWorkerPackagePullInput {
  job_id: string;
  job_version?: number;
  manifest_uri?: string;
  manifest_hash?: string;
  manifest_signature?: string;
  idempotency_key?: string;
  worker_id?: string;
}

export interface EagleEfosWorkerValidateLockInput {
  job_id: string;
  job_version?: number;
  idempotency_key?: string;
  worker_id?: string;
  require_manifest_signature?: boolean;
}

export interface EagleEfosWorkerRenderDerivativeInput {
  job_id: string;
  job_version?: number;
  derivative_uri: string;
  derivative_hash: string;
  idempotency_key?: string;
  worker_id?: string;
  metadata?: Record<string, unknown>;
  output?: Record<string, unknown>;
}

export interface EagleEfosWorkerRipSpoolInput {
  job_id: string;
  job_version?: number;
  spool_uri: string;
  spool_hash: string;
  rip_log_uri?: string;
  rip_log_hash?: string;
  idempotency_key?: string;
  worker_id?: string;
  metadata?: Record<string, unknown>;
  output?: Record<string, unknown>;
}

export interface EagleEfosDispatchCandidateInput {
  printer_id: string;
  status: 'READY' | 'BUSY' | 'ERROR' | 'MAINTENANCE';
  queue_depth?: number;
  warning_count_last_n_minutes?: number;
  sensed_media_id?: string;
  calibration_age_hours?: number;
}

export interface EagleEfosWorkerPrintDispatchInput {
  job_id: string;
  job_version?: number;
  require_device_sensed_media?: boolean;
  reservation_ttl_seconds?: number;
  worker_id?: string;
  dispatch_metadata?: Record<string, unknown>;
  printer_snapshot?: Record<string, unknown>;
  candidates: EagleEfosDispatchCandidateInput[];
}

export interface EagleEfosWorkerTelemetryCorrelateInput {
  job_id: string;
  job_version?: number;
  reservation_id?: string;
  printer_id?: string;
  spool_hash?: string;
  idempotency_key?: string;
}

export interface EagleEfosTelemetryEventInput {
  type: string;
  ts: string;
  payload?: Record<string, unknown>;
}

export interface EagleEfosAppendTelemetryEventsInput {
  job_id: string;
  job_version?: number;
  printer_id?: string;
  events: EagleEfosTelemetryEventInput[];
}

export interface EagleEfosQcRecord {
  qc_record_id: string;
  job_id: string;
  job_version: number;
  operator_id: string | null;
  printer_id: string | null;
  media_sku: string | null;
  qc_result: 'PASS' | 'FAIL';
  reason_codes_json: string | null;
  notes: string | null;
  idempotency_key: string;
  created_at: string;
}

export interface EagleEfosListQcRecordsQuery {
  job_id?: string;
  job_version?: number;
  operator_id?: string;
  printer_id?: string;
  media_sku?: string;
  qc_result?: 'PASS' | 'FAIL';
  limit?: number;
  offset?: number;
}

export interface EagleEfosListQcRecordsResult {
  records: EagleEfosQcRecord[];
  total: number;
  limit: number;
  offset: number;
}

export interface EagleEfosCreateQcRecordInput {
  job_id: string;
  job_version?: number;
  printer_id?: string;
  media_sku?: string;
  qc_result: 'PASS' | 'FAIL';
  reason_codes?: string[];
  notes?: string;
  idempotency_key?: string;
}

export interface EagleEfosExceptionRequest {
  exception_id: string;
  job_id: string;
  job_version: number;
  reason_code: string;
  details_json: string | null;
  status: 'pending' | 'approved' | 'denied' | 'applied';
  requested_by: string | null;
  approved_by: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface EagleEfosListExceptionRequestsQuery {
  job_id?: string;
  job_version?: number;
  status?: 'pending' | 'approved' | 'denied' | 'applied';
  reason_code?: string;
  limit?: number;
  offset?: number;
}

export interface EagleEfosListExceptionRequestsResult {
  exceptions: EagleEfosExceptionRequest[];
  total: number;
  limit: number;
  offset: number;
}

export interface EagleEfosCreateExceptionRequestInput {
  job_id: string;
  job_version?: number;
  reason_code: string;
  details?: Record<string, unknown>;
}

export interface EagleEfosResolveExceptionRequestInput {
  resolution: 'approved' | 'denied' | 'applied';
  notes?: string;
  apply_reprint?: boolean;
}

export type EagleEfosJobPackageStatus =
  | 'SEALED'
  | 'VALIDATED'
  | 'DISPATCHED'
  | 'PRINTING'
  | 'QC'
  | 'CLOSED'
  | 'FAILED'
  | 'CANCELED';

export interface EagleEfosJobPackageSummary {
  job_id: string;
  job_version: number;
  idempotency_key: string;
  account_id: string | null;
  project_id: string | null;
  site_id: string;
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ44' | 'AQ64' | 'SOL64';
  target_printer_id: string | null;
  media_sku: string;
  preset_id: string;
  preset_version: number;
  preset_hash: string;
  manifest_hash: string;
  manifest_signature: string | null;
  status: EagleEfosJobPackageStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EagleEfosListJobPackagesQuery {
  job_id?: string;
  status?: EagleEfosJobPackageStatus;
  site_id?: string;
  lane?: 'AQ' | 'SOL';
  printer_class?: 'AQ44' | 'AQ64' | 'SOL64';
  target_printer_id?: string;
  media_sku?: string;
  preset_id?: string;
  account_id?: string;
  project_id?: string;
  limit?: number;
  offset?: number;
}

export interface EagleEfosListJobPackagesResult {
  job_packages: EagleEfosJobPackageSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface EagleEfosShipCloseoutInput {
  job_id: string;
  job_version?: number;
  tracking_number?: string;
  label_uri?: string;
  carrier?: string;
  service_level?: string;
  dispatch_reservation_id?: string;
  idempotency_key?: string;
  cost_allocations?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface EagleEfosShipCloseoutSummary {
  job_id: string;
  job_version: number;
  closed_at?: string;
  closed_by?: string | null;
  tracking_number?: string | null;
  label_uri?: string | null;
  carrier?: string | null;
  service_level?: string | null;
  dispatch_reservation_id?: string | null;
}

export interface EagleEfosShipCloseoutResult {
  closed: boolean;
  warnings: string[];
  stage_run: Record<string, unknown> | null;
  artifacts: Array<Record<string, unknown>>;
  summary: EagleEfosShipCloseoutSummary;
}

export interface EagleEfosPipelineStageRun {
  stage_run_id: string;
  job_id: string;
  job_version: number;
  stage_name: string;
  idempotency_key: string;
  status: 'started' | 'succeeded' | 'failed' | 'skipped';
  attempt_no: number;
  worker_id: string | null;
  input_json: string | null;
  output_json: string | null;
  error_code: string | null;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EagleEfosPipelineArtifact {
  artifact_id: string;
  job_id: string;
  job_version: number;
  stage_name: string;
  artifact_type: string;
  artifact_uri: string;
  artifact_hash: string | null;
  metadata_json: string | null;
  created_at: string;
}

export interface EagleEfosPipelineState {
  job_package: Record<string, unknown>;
  stages: EagleEfosPipelineStageRun[];
  artifacts: EagleEfosPipelineArtifact[];
}

export interface EagleEfosPresetBundle {
  preset_id: string;
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ44' | 'AQ64' | 'SOL64';
  version: number;
  bundle_hash: string;
  signature: string | null;
  status: string;
  allowed_media_skus_json: string;
  created_at: string;
}

export interface EagleEfosListPresetBundlesQuery {
  lane?: 'AQ' | 'SOL';
  printer_class?: 'AQ44' | 'AQ64' | 'SOL64';
  status?: string;
}

export interface EagleEfosSite {
  site_id: string;
  site_name: string;
  timezone: string;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface EagleEfosSitePrinter {
  printer_id: string;
  site_id: string;
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ44' | 'AQ64' | 'SOL64';
  adapter: string;
  host: string | null;
  calibration_max_age_hours: number;
  media_source: 'device_sensed' | 'operator_confirmed';
  enabled: number | boolean;
  created_at: string;
  updated_at: string;
}

export interface EagleEfosDispatchQueue {
  dispatch_queue_id: string;
  site_id: string;
  printer_id: string;
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ44' | 'AQ64' | 'SOL64';
  queue_path: string | null;
  state: 'active' | 'paused' | 'quarantined';
  created_at: string;
  updated_at: string;
}

export interface EagleEfosSiteTopology {
  site: EagleEfosSite;
  printers: EagleEfosSitePrinter[];
  dispatch_queues: EagleEfosDispatchQueue[];
}

export interface EagleLayoutPlan {
  layout_plan_version: '1.0';
  impose_algo_version: string;
  print_job_id: string;
  printer_id: string;
  roll_width_in: number;
  preset_id: string;
  policy: {
    allow_rotate_90: boolean;
    gutter_in: number;
    printable_margin_each_side_in: number;
    render_dpi: number;
    crop_marks_required: true;
    labels_required: true;
    label_zone_h_in: number;
    include_header_strip: boolean;
    header_strip_h_in: number;
  };
  computed: {
    content_width_in: number;
    roll_length_in: number;
    used_height_in: number;
    waste_percent: number;
    estimated_cuts: number;
    layout_hash: string;
  };
  tiles: EagleLayoutTile[];
}

export interface EagleLayoutTile {
  tile_id: string;
  print_job_item_id: string;
  derivative_asset_id: string;
  derivative_sha256: string;
  qty_index: number;
  rotation_deg: 0 | 90;
  x_in: number;
  y_in: number;
  trim_w_in: number;
  trim_h_in: number;
  pack_box_in: { w_in: number; h_in: number };
  label: {
    text: string;
    x_in: number;
    y_in: number;
    w_in: number;
    h_in: number;
  };
  crop_marks: {
    style: 'corner';
    mark_len_in: number;
    stroke_pt: number;
    offset_in: number;
  };
}

// ---------------------------------------------------------------------------
// Licensing Deal Room
// ---------------------------------------------------------------------------

export type DealStage =
  | 'LEAD'
  | 'QUALIFIED'
  | 'NEGOTIATION'
  | 'LEGAL'
  | 'SIGNING'
  | 'ACTIVE'
  | 'RENEWAL'
  | 'CLOSED_WON'
  | 'CLOSED_LOST';

export type LicenseScope = 'PRINT' | 'DISPLAY' | 'COMMERCIAL' | 'EDITORIAL' | 'DIGITAL';

export type FeeModel = 'FLAT' | 'SUBSCRIPTION' | 'REVENUE_SHARE' | 'PER_LOCATION';

export interface LicensingDeal {
  deal_id: string;
  client_id: string;
  stage: DealStage;
  owner_user_id: string;
  title: string;
  estimated_value_cents: number;
  currency: string;
  close_target_date: string | null;
  probability: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  organization_name?: string;
}

export interface LicenseContact {
  contact_id: string;
  client_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  is_primary: number;
  created_at: string;
}

export interface LicenseDealAsset {
  deal_id: string;
  asset_id: string;
  role: 'PRIMARY' | 'OPTIONAL';
  created_at: string;
}

export interface LicenseTerms {
  deal_id: string;
  scope: LicenseScope;
  territory: string | null;
  start_at: string | null;
  end_at: string | null;
  fee_model: FeeModel;
  fee_cents: number;
  revshare_bps: number | null;
  per_location_cents: number | null;
  edition_cap: number | null;
  usage_limits_json: string | null;
  renewal_terms_json: string | null;
  special_terms_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractEvent {
  event_id: string;
  deal_id: string;
  event_type: string;
  payload_json: string | null;
  actor_user_id: string | null;
  created_at: string;
}

export interface DealRoomDTO {
  deal: LicensingDeal;
  client: { client_id: string; organization_name: string } | null;
  contacts: LicenseContact[];
  assets: LicenseDealAsset[];
  terms: LicenseTerms | null;
  events: ContractEvent[];
}

// ---------------------------------------------------------------------------
// Contract Management
// ---------------------------------------------------------------------------

export type DocStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'SENT_FOR_SIGNATURE' | 'SIGNED' | 'VOID';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ContractTemplate {
  template_id: string;
  name: string;
  version: number;
  doc_format: string;
  storage_uri: string;
  sha256: string;
  variables_schema_json: string;
  is_active: number;
  created_by: string | null;
  created_at: string;
}

export interface ContractDocument {
  doc_id: string;
  deal_id: string;
  template_id: string | null;
  status: DocStatus;
  doc_format: string;
  storage_uri: string;
  sha256: string;
  created_by: string | null;
  created_at: string;
}

export interface ContractApproval {
  approval_id: string;
  deal_id: string;
  doc_id: string;
  approver_user_id: string;
  status: ApprovalStatus;
  comment: string | null;
  created_at: string;
  decided_at: string | null;
}

// ---------------------------------------------------------------------------
// Contract Signatures
// ---------------------------------------------------------------------------

export type SignatureProvider = 'DOCUSIGN' | 'ADOBESIGN' | 'HELLOSIGN' | 'OTHER';
export type SignatureStatus =
  | 'CREATED'
  | 'SENT'
  | 'VIEWED'
  | 'SIGNED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'VOID'
  | 'SIGNED_REDUCED';

export interface SignatureEnvelope {
  envelope_id: string;
  deal_id: string;
  doc_id: string;
  provider: SignatureProvider;
  status: SignatureStatus;
  signers_json: string;
  provider_payload_json: string | null;
  signed_at: string | null;
  audit_uri: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Asset Passport
// ---------------------------------------------------------------------------

export interface AssetPassportDTO {
  passport_version: string;
  asset: {
    asset_id: string;
    asset_kind: string;
    title: string;
    artist: { artist_id: string; display_name: string } | null;
    created_at: string;
    thumbnail_url: string | null;
  };
  trust: {
    provenance_class: string;
    badge: { code: string; label: string; signed_at: string | null } | null;
    evidence: { type: string; ref_id: string; display: string }[];
  };
  rights: {
    effective_rights: {
      grant_id: string;
      scope: string;
      status: string;
      grantee_type: string;
      grantee_id: string;
      territory: string;
      valid_from: string | null;
      valid_until: string | null;
      max_editions: number | null;
      source_contract_doc_id: string | null;
    }[];
    availability: {
      can_print: boolean;
      can_license: boolean;
      can_mint: boolean;
    };
  };
  utility: {
    now: { utility_code: string; label: string; is_enabled: boolean }[];
    next_unlock: { at: string; in_seconds: number; items: string[] } | null;
    timeline: {
      schedule_id: string;
      milestone_at: string;
      utility_code: string;
      label: string;
      description: string | null;
      is_enabled: boolean;
      is_past: boolean;
    }[];
  };
  derivatives: {
    print_ready: { derivative_id: string; format: string; size_class: string }[];
    previews: { derivative_id: string; format: string }[];
  };
  commerce: {
    skus: { sku_code: string; media_family: string; size: string; price_usd: number | null }[];
    active_licenses_count: number;
  };
  audit: {
    recent_events: {
      at: string;
      event_type: string;
      summary: string;
      actor: string | null;
    }[];
  };
}

export interface UtilitySchedule {
  schedule_id: string;
  master_asset_id: string;
  milestone_at: string;
  utility_code: string;
  label: string;
  description: string | null;
  condition_json: string | null;
  is_enabled: number;
  created_by: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Billing
// ---------------------------------------------------------------------------

export interface Invoice {
  invoice_id: string;
  invoice_number: string | null;
  account_id: string;
  kind: 'one_off' | 'net_terms';
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  status: 'draft' | 'open' | 'paid' | 'void';
  terms_days: number | null;
  issued_at: string | null;
  due_at: string | null;
  paid_at: string | null;
  voided_at: string | null;
  voided_reason: string | null;
  created_at: string;
  updated_at: string;
  is_overdue?: boolean;
  lines?: InvoiceLine[];
}

export interface InvoiceLine {
  line_id: string;
  invoice_id: string;
  sku: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
  sort_order: number;
}

export interface BillingReceipt {
  invoice_id: string;
  invoice_number: string | null;
  account_name: string;
  billing_email: string | null;
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  paid_at: string | null;
  issued_at: string | null;
  lines: InvoiceLine[];
}

// ---------------------------------------------------------------------------
// Estimates
// ---------------------------------------------------------------------------

export interface Estimate {
  estimate_id: string;
  estimate_number: string | null;
  account_id: string;
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  status: 'draft' | 'sent' | 'accepted' | 'declined' | 'expired' | 'invoiced';
  valid_until: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  declined_reason: string | null;
  expired_at: string | null;
  converted_invoice_id: string | null;
  notes: string | null;
  terms_text: string | null;
  metadata_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  lines?: EstimateLine[];
}

export interface EstimateLine {
  line_id: string;
  estimate_id: string;
  sku: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
  sort_order: number;
  metadata_json: string | null;
}

// ---------------------------------------------------------------------------
// Credit Notes
// ---------------------------------------------------------------------------

export interface CreditNote {
  credit_note_id: string;
  credit_note_number: string | null;
  account_id: string;
  invoice_id: string | null;
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  status: 'draft' | 'issued' | 'void';
  reason: string;
  issued_at: string | null;
  voided_at: string | null;
  voided_by: string | null;
  voided_reason: string | null;
  metadata_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  lines?: CreditNoteLine[];
}

export interface CreditNoteLine {
  line_id: string;
  credit_note_id: string;
  invoice_line_id: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
  sort_order: number;
  metadata_json: string | null;
}

// ---------------------------------------------------------------------------
// Vendor Management
// ---------------------------------------------------------------------------

export interface Vendor {
  vendor_id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state_province: string | null;
  postal_code: string | null;
  country: string | null;
  tax_id: string | null;
  payment_terms_days: number;
  currency: string;
  notes: string | null;
  status: 'active' | 'inactive';
  created_by: string;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Products & Services
// ---------------------------------------------------------------------------

export interface ProductCategory {
  category_id: string;
  name: string;
  code: string | null;
  description: string | null;
  parent_category_id: string | null;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Product {
  product_id: string;
  sku: string;
  name: string;
  description: string | null;
  type: 'product' | 'service';
  category_id: string | null;
  category_name?: string | null;
  category_code?: string | null;
  unit_price_cents: number;
  cost_price_cents: number;
  currency: string;
  tax_rate_id: string | null;
  unit_of_measure: string;
  is_trackable: number;
  reorder_point: number;
  reorder_quantity: number;
  quantity_on_hand: number;
  quantity_reserved: number;
  image_url: string | null;
  notes: string | null;
  status: 'active' | 'inactive' | 'archived';
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryTransaction {
  transaction_id: string;
  product_id: string;
  type: 'purchase' | 'sale' | 'adjustment' | 'return' | 'transfer' | 'write_off';
  quantity: number;
  unit_cost_cents: number | null;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  performed_by: string;
  created_at: string;
}

export interface ProductAttachment {
  attachment_id: string;
  product_id: string;
  document_type: 'invoice' | 'purchase_order' | 'receipt' | 'memo' | 'warranty' | 'specification' | 'other';
  document_id: string | null;
  title: string;
  description: string | null;
  file_url: string | null;
  created_by: string;
  created_at: string;
}

export interface PurchaseOrderLine {
  line_id: string;
  po_id: string;
  product_id: string | null;
  product_name?: string | null;
  product_sku?: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
  quantity_received: number;
  sort_order: number;
}

export interface PurchaseOrder {
  po_id: string;
  po_number: string | null;
  vendor_id: string | null;
  vendor_name?: string | null;
  status: 'draft' | 'sent' | 'partial' | 'received' | 'cancelled';
  order_date: string | null;
  expected_date: string | null;
  received_date: string | null;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  currency: string;
  shipping_address: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  lines?: PurchaseOrderLine[];
}

// ---------------------------------------------------------------------------
// Customer Management
// ---------------------------------------------------------------------------

export interface CustomerNote {
  note_id: string;
  account_id: string;
  note_type: 'general' | 'billing' | 'support' | 'meeting' | 'internal';
  content: string;
  created_by: string;
  created_at: string;
}

export interface BillingAccountExtended {
  account_id: string;
  name: string;
  default_email: string | null;
  currency: string;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state_province: string | null;
  postal_code: string | null;
  country: string;
  website: string | null;
  payment_terms_days: number;
  credit_limit_cents: number | null;
  tax_id: string | null;
  account_status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  updated_at: string;
}

export interface AccountSummary {
  account_id: string;
  total_invoiced: number;
  total_paid: number;
  total_outstanding: number;
  total_overdue: number;
  total_credit_balance: number;
  last_payment_at: string | null;
  invoice_count: number;
  estimate_count: number;
  credit_note_count: number;
}

export interface AccountActivity {
  type: 'invoice' | 'estimate' | 'credit_note';
  id: string;
  number: string | null;
  status: string;
  total_cents: number;
  currency: string;
  date: string;
}

// ── Tax Rates ──

export interface TaxRate {
  tax_rate_id: string;
  name: string;
  rate_bps: number;
  country: string | null;
  region: string | null;
  description: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

// ── Recurring Invoices ──

export interface RecurringSchedule {
  schedule_id: string;
  schedule_number: string | null;
  account_id: string;
  currency: string;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  interval_count: number;
  day_of_month: number | null;
  start_date: string;
  end_date: string | null;
  next_run_date: string;
  status: 'draft' | 'active' | 'paused' | 'completed' | 'canceled';
  auto_send: number;
  notes: string | null;
  metadata_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  lines?: RecurringScheduleLine[];
}

export interface RecurringScheduleLine {
  line_id: string;
  schedule_id: string;
  sku: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  tax_rate_id: string | null;
  metadata_json: string | null;
  sort_order: number;
}

export interface RecurringInvoiceLog {
  log_id: string;
  schedule_id: string;
  invoice_id: string;
  period_start: string;
  period_end: string;
  generated_at: string;
}

// ── Expenses ──

export interface ExpenseCategory {
  category_id: string;
  name: string;
  code: string;
  gl_account_code: string;
  description: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  expense_id: string;
  expense_number: string | null;
  category_id: string;
  vendor_name: string;
  description: string;
  amount_cents: number;
  currency: string;
  expense_date: string;
  status: 'draft' | 'submitted' | 'approved' | 'paid' | 'rejected' | 'void';
  payment_method: 'cash' | 'check' | 'card' | 'bank_transfer' | 'other' | null;
  receipt_url: string | null;
  notes: string | null;
  submitted_by: string;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  paid_at: string | null;
  rejected_at: string | null;
  rejected_reason: string | null;
  voided_at: string | null;
  voided_by: string | null;
  voided_reason: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseWithCategory extends Expense {
  category: ExpenseCategory;
}

export interface ExpenseSummary {
  total_submitted: number;
  total_approved: number;
  total_paid: number;
  by_category: Array<{ category_id: string; category_name: string; total_cents: number; count: number }>;
  by_month: Array<{ month: string; total_cents: number; count: number }>;
}

// ── Financial Reports ──

export interface ProfitLossReport {
  period: { from: string; to: string };
  revenue_cents: number;
  expense_cents: number;
  net_cents: number;
  margin_pct: number;
  revenue_lines: Array<{ label: string; subtotal_cents: number; tax_cents: number; total_cents: number }>;
  expense_lines: Array<{ category_id: string; category_name: string; total_cents: number; count: number }>;
}

export interface ArAgingBucket {
  count: number;
  total_cents: number;
  invoices: Array<{ invoice_id: string; invoice_number: string | null; account_id: string; issued_at: string; due_at: string | null; total_cents: number; days_overdue: number }>;
}

export interface ArAgingReport {
  as_of: string;
  buckets: {
    current: ArAgingBucket;
    bucket_30: ArAgingBucket;
    bucket_60: ArAgingBucket;
    bucket_90: ArAgingBucket;
    bucket_90p: ArAgingBucket;
  };
}

export interface RevenueSummaryReport {
  group_by: 'month' | 'week';
  period: { from: string; to: string };
  rows: Array<{ period: string; invoice_count: number; subtotal_cents: number; tax_cents: number; total_cents: number }>;
}

export interface ExpenseSummaryReport {
  group_by: 'month' | 'category';
  period: { from: string; to: string };
  rows: Array<{ key: string; label: string; expense_count: number; total_cents: number }>;
}

export interface CashFlowReport {
  period: { from: string; to: string };
  inflow_cents: number;
  outflow_cents: number;
  net_cents: number;
  monthly: Array<{ month: string; inflow_cents: number; outflow_cents: number; net_cents: number }>;
}

export interface TaxLiabilityReport {
  period: { from: string; to: string };
  total_tax_cents: number;
  invoices_count: number;
  by_rate: Array<{ tax_rate_id: string | null; rate_name: string; rate_bps: number; tax_cents: number; invoice_count: number }>;
}

// ---------------------------------------------------------------------------
// EFOS RIP Engine
// ---------------------------------------------------------------------------

export type EfosRipJobStatus =
  | 'queued'
  | 'claimed'
  | 'decoding'
  | 'geometry'
  | 'color'
  | 'calibration'
  | 'screening'
  | 'packing'
  | 'spooling'
  | 'completed'
  | 'failed'
  | 'canceled';

export type EfosRenderingIntent =
  | 'perceptual'
  | 'relative_colorimetric'
  | 'absolute_colorimetric';

export type EfosTransportStatus = 'draft' | 'active' | 'deprecated' | 'revoked';

export interface EfosRipJob {
  job_id: string;
  input_sha256: string;
  job_spec_hash: string;
  dpi_x: number;
  dpi_y: number;
  width_px: number;
  height_px: number;
  tile_size: number;
  screening_version: string;
  engine_build_id: string;
  status: EfosRipJobStatus;
  error_code: string | null;
  error_message: string | null;
  transport_profile_id: string | null;
  source_file_path: string | null;
  output_dir: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  pdf_path: string | null;
  transport_job_id: string | null;
  retry_count: number;
  cache_dir: string | null;
  manifest_id: string | null;
  merkle_root_sha256: string | null;
  pdf_sha256: string | null;
  attestation_id: string | null;
  width_in: number | null;
  height_in: number | null;
  fit_mode: 'exact' | 'fit' | 'fill' | null;
  working_space_profile_id: string | null;
  media_icc_profile_id: string | null;
  normalization_intent: string | null;
  output_intent: string | null;
}

export interface EfosRipJobEvent {
  job_event_id: string;
  job_id: string;
  stage: string;
  status: 'started' | 'completed' | 'failed' | 'skipped';
  message: string | null;
  sha256_before: string | null;
  sha256_after: string | null;
  duration_ms: number | null;
  metadata_json: string | null;
  created_at: string;
}

export interface EfosRipArtifact {
  artifact_id: string;
  job_id: string;
  artifact_type: string;
  file_path: string;
  sha256: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface EfosTransportProfile {
  transport_profile_id: string;
  printer_model: string;
  driver: string;
  connection: 'usb' | 'network' | 'cups';
  media_key: string;
  dpi_x: number;
  dpi_y: number;
  raster_format: string;
  lp_options_json: string | null;
  profile_hash: string;
  status: EfosTransportStatus;
  description: string | null;
  media_icc_profile_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosRipQueueStats {
  queued: number;
  claimed: number;
  processing: number;
  completed: number;
  failed: number;
  canceled: number;
  total: number;
}

export interface EfosRipWorkerStatus {
  enabled: boolean;
  dry_run: boolean;
  worker_id: string;
  poll_interval_ms: number;
  cups_poll_ms: number;
  cups_timeout_ms: number;
}

export interface EfosPreflightGate {
  gate: string;
  pass: boolean;
  message: string;
}

export interface EfosPreflightResult {
  profile_id: string;
  all_passed: boolean;
  gates: EfosPreflightGate[];
}

/* ── Device Management Hub v3 domain types ────────────────── */

export interface EfosPrinterDevice {
  printer_id: string;
  vendor: string;
  model: string;
  serial: string | null;
  status: 'active' | 'paused' | 'decommissioned';
  site_id: string | null;
  lane: string | null;
  printer_class: string | null;
  adapter: string | null;
  host: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosMediaSubstrate {
  media_id: string;
  brand: string;
  name: string;
  surface: string;
  thickness_mm: number;
  weight_gsm: number | null;
  width_mm: number | null;
  status: 'active' | 'discontinued';
  created_at: string;
  updated_at: string;
}

export interface EfosChannelSet {
  channelset_id: string;
  name: string;
  printer_family: string;
  ink_set: string;
  status: 'draft' | 'approved' | 'archived';
  channelset_sha256: string | null;
  payload_json: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosCalibration {
  calibration_id: string;
  printer_id: string;
  media_id: string;
  ink_set: string;
  label: string | null;
  status: 'draft' | 'approved' | 'archived';
  calibration_sha256: string | null;
  payload_json: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosColorPolicy {
  policy_id: string;
  name: string;
  description: string | null;
  status: 'active' | 'draft' | 'retired';
  drift_warning_delta_e: number;
  drift_critical_delta_e: number;
  auto_block: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosCpc {
  cpc_id: string;
  name: string;
  status: 'draft' | 'approved' | 'archived';
  channelset_id: string;
  intent: string;
  bpc: boolean;
  cpc_sha256: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosQaRun {
  qa_run_id: string;
  printer_device_id: string;
  media_sku: string;
  profile_id: string | null;
  status: 'pending' | 'running' | 'passed' | 'failed';
  delta_e_mean: number | null;
  delta_e_max: number | null;
  pass_threshold: number;
  passed_policy: boolean | null;
  measurements_json: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EfosDriftState {
  drift_state_id: string;
  printer_device_id: string;
  media_sku: string;
  drift_status: 'nominal' | 'warning' | 'critical' | 'blocked';
  rolling_mean_delta_e: number;
  last_qa_run_id: string | null;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Chroma Master Studio (CMS)
// ---------------------------------------------------------------------------

export type CmsSessionStatus = 'draft' | 'rendering' | 'ready' | 'exporting' | 'exported' | 'failed';

export type CmsRenderStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export type CmsEditOpName =
  | 'white_balance'
  | 'exposure'
  | 'curves'
  | 'curves_v1'
  | 'curves_v2'
  | 'levels'
  | 'hsl'
  | 'saturation'
  | 'contrast'
  | 'clarity'
  | 'crop'
  | 'rotate'
  | 'sharpen'
  | 'noise_reduction'
  | 'reproduction'
  | 'vibrance'
  | 'color_grading'
  | 'perspective'
  | 'mesh_warp'
  | 'hsl_lut_v1'
  | 'vignette'
  | 'tint'
  | 'split_toning'
  | 'grain'
  | 'color_channels'
  | 'replace_color'
  | 'polarization'
  | 'dehaze'
  | 'definition'
  | 'texture'
  | 'free_transform'
  | 'image_size'
  | 'canvas_size'
  | 'resample'
  | 'scale'
  | 'dust_scratches'
  | 'brilliance';

export interface CmsEditGraphOp {
  op: CmsEditOpName;
  params: Record<string, unknown>;
}

export interface CmsEditGraph {
  schema?: 'cms.edit_graph.v1';
  seed?: number;
  working_space: 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB';
  global?: {
    transform?: { rotate_deg?: number; flip_x?: boolean; flip_y?: boolean };
    crop?: { enabled?: boolean; rect?: { x?: number; y?: number; w?: number; h?: number } };
  };
  ops: CmsEditGraphOp[];
}

export interface CmsSession {
  session_id: string;
  asset_id: string;
  status: CmsSessionStatus;
  input_object_key: string;
  input_sha256: string;
  input_mime: string;
  policy_id: string | null;
  cpc_id: string | null;
  cpc_snapshot_json: string | null;
  cpc_snapshot_sha256: string | null;
  metrics_pack_id: string | null;
  color_spec_id: string | null;
  pipeline_version: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  quarantine_status: string | null;
  quarantine_reason: string | null;
  quarantine_incident_id: string | null;
  quarantine_approval_request_id: string | null;
  quarantined_at: string | null;
  quarantined_by: string | null;
  active_recipe_id: string | null;
}

export interface CmsGraphRow {
  graph_id: string;
  session_id: string;
  version: number;
  graph_sha256: string;
  graph_json?: string;
  created_by?: string;
  created_at?: string;
  graph?: unknown;
}

export interface CmsRender {
  render_id: string;
  session_id: string;
  graph_sha256: string;
  kind: 'preview' | 'master' | 'proof';
  status: CmsRenderStatus;
  output_object_key: string | null;
  output_sha256: string | null;
  output_width: number | null;
  output_height: number | null;
  output_dpi: number | null;
  output_size_bytes: number | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  out_object_key?: string | null;
  out_sha256?: string | null;
  out_width?: number | null;
  out_height?: number | null;
  out_dpi_x?: number | null;
  out_dpi_y?: number | null;
  out_bytes?: number | null;
}

export interface CmsManifest {
  manifest_id: string;
  session_id: string;
  render_id?: string;
  manifest_sha256: string;
  manifest_json: string;
  created_at: string;
  graph_sha256?: string;
  attestation_id?: string | null;
  manifest?: unknown;
}

// ---------------------------------------------------------------------------
// CMS Admin/Governance Types
// ---------------------------------------------------------------------------

export interface CmsApprovalRequest {
  id: string;
  action_id: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface CmsEvidence {
  id: string;
  evidence_id?: string;
  kind: string;
  subject_type: string;
  subject_id: string;
  evidence_json: string;
  evidence_sha256: string;
  attestation_id?: string | null;
  created_at: string;
}

export interface CmsEvidenceCreateResult {
  evidence_id: string;
  evidence_sha256: string;
  attestation_id: string | null;
}

export interface CmsColorSpec {
  id: string;
  name: string;
  working_space: string;
  illuminant: string | null;
  observer: string | null;
  intent: string | null;
  target_profile_ref: string | null;
  status: 'draft' | 'active' | 'retired';
  immutability_hash: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface CmsMetricsPack {
  id: string;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'retired';
  de00_mean_max: number | null;
  de00_p95_max: number | null;
  de00_max_max: number | null;
  neutral_mean_max: number | null;
  neutral_max_max: number | null;
  trc_rmse_max: number | null;
  trc_max_deviation: number | null;
  created_at: string;
  updated_at: string;
}

export interface CmsMeasurement {
  id: string;
  session_id: string;
  render_id: string | null;
  chart_type: string;
  measurement_sha256: string;
  created_by: string;
  created_at: string;
}

export interface CmsScorecard {
  id: string;
  session_id: string;
  measurement_id: string;
  metrics_pack_id: string;
  scorecard_sha256: string;
  overall_pass: boolean;
  scores_json: string;
  created_by: string;
  created_at: string;
}

export interface CmsIncident {
  id: string;
  subject_type: string;
  subject_id: string;
  severity: string;
  title: string;
  status: 'open' | 'acknowledged' | 'resolved';
  details_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CmsEditRecipe {
  id: string;
  session_id: string;
  graph_id: string;
  graph_sha256: string;
  recipe_json?: string;
  recipe_hash?: string;
  status: 'draft' | 'committed';
  created_by: string;
  created_at: string;
  committed_at: string | null;
  committed_by: string | null;
  commit_message: string | null;
  pipeline_version: string | null;
  adjust_lut_registry_sha256: string | null;
  adjust_lut_registry_json?: string | null;
}

// ---------------------------------------------------------------------------
// CMS Layers
// ---------------------------------------------------------------------------

export type CmsBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft_light'
  | 'hard_light'
  | 'color_dodge'
  | 'color_burn'
  | 'darken'
  | 'lighten'
  | 'difference'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export interface CmsLayer {
  layer_id: string;
  type: 'pixel' | 'adjustment';
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: CmsBlendMode;
  /** For adjustment layers, the edit ops applied by this layer */
  ops?: CmsEditGraphOp[];
  /** Object storage key for pixel layer data (if any) */
  pixel_object_key?: string;
  /** Object storage key for layer mask (grayscale, if any) */
  mask_object_key?: string;
}

// ── Layer Model v2 ────────────────────────────────────────────────────

export interface CmsMaskStroke {
  tool: 'brush' | 'eraser';
  color: number;            // 0.0 (transparent) or 1.0 (opaque)
  hardness: number;
  size: number;             // brush diameter in image pixels (legacy)
  opacity: number;
  flow?: number;            // brush flow 0..1 (default 1)
  radius_n?: number;        // radius as fraction of image width (normalized, preferred)
  spacing_n?: number;       // spacing as fraction of image width (normalized)
  points: Array<{ x: number; y: number; pressure: number; t?: number }>;
}

export interface CmsMaskBrushV1 {
  mask_id: string;
  type: 'brush_v1';
  params: { seed?: number; strokes: CmsMaskStroke[] };
}

export type CmsMask = CmsMaskBrushV1;

export type CmsBlendModeV2 = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface CmsLayerV2 {
  layer_id: string;
  name: string;
  enabled: boolean;
  opacity: number;
  blend_mode: CmsBlendModeV2;
  mask?: CmsMask;
  ops: CmsEditGraphOp[];
  solo?: boolean;
  muted?: boolean;
}

/** Per-op LUT bake metadata (advisory — renderer uses op.params.lut_object_key only) */
export interface CmsLutMetaEntry {
  object_key: string;
  sha256?: string;
  params_hash?: string;
  baked_at: string;
  size: number;
  format: string;
  source_hash: string;
}

/** Advisory metadata attached to edit graph v2 */
export interface CmsEditGraphMeta {
  schema: 'chroma.edit_graph.meta.v1';
  luts: Record<string, Record<string, CmsLutMetaEntry>>;
}

export interface CmsEditGraphV2 {
  schema: 'cms.edit_graph.v2';
  seed?: number;
  working_space: 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB';
  global?: CmsEditGraph['global'];
  base_ops: CmsEditGraphOp[];
  layers: CmsLayerV2[];
  meta?: CmsEditGraphMeta;
}

export type CmsAnyGraph = CmsEditGraph | CmsEditGraphV2;

export function isCmsEditGraphV2(g: CmsAnyGraph): g is CmsEditGraphV2 {
  return (g as CmsEditGraphV2).schema === 'cms.edit_graph.v2';
}

// ── Chroma Master Artist (CMA) ────────────────────────────

export type CmaDocumentStatus = 'active' | 'archived' | 'deleted';
export type CmaExportStatus = 'pending' | 'compositing' | 'bridging' | 'completed' | 'failed';

export interface CmaDocument {
  doc_id: string;
  title: string;
  description: string | null;
  owner_person_id: string;
  color_spec_id: string | null;
  pipeline_version: string | null;
  canvas_width_px: number;
  canvas_height_px: number;
  canvas_dpi: number;
  status: CmaDocumentStatus;
  created_at: string;
  updated_at: string;
}

export interface CmaDocumentVersion {
  version_id: string;
  doc_id: string;
  version_number: number;
  doc_json: string;
  doc_json_sha256: string;
  asset_bundle_hash: string | null;
  font_manifest_hash: string | null;
  snapshot_label: string | null;
  created_by: string;
  created_at: string;
}

export interface CmaExport {
  export_id: string;
  doc_id: string;
  version_id: string;
  canvas_id: string;
  status: CmaExportStatus;
  master_object_key: string | null;
  master_sha256: string | null;
  master_width: number | null;
  master_height: number | null;
  master_dpi: number | null;
  cms_session_id: string | null;
  color_spec_id: string | null;
  pipeline_version: string | null;
  error_message: string | null;
  created_by: string;
  created_at: string;
  completed_at: string | null;
}

/** CMA Document JSON schema — the full document model */
export interface CmaDocJson {
  schema: 'cma.document.v1';
  canvases: CmaCanvas[];
  layers: CmaLayer[];
  resources: CmaResource[];
}

export interface CmaCanvas {
  canvas_id: string;
  width_px: number;
  height_px: number;
  dpi: number;
  background: { mode: 'transparent' | 'solid'; rgba?: [number, number, number, number] };
}

export type CmaLayerKind = 'image' | 'paint' | 'text' | 'adjustment' | 'group';
export type CmaBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface CmaLayer {
  layer_id: string;
  canvas_id: string;
  name: string;
  kind: CmaLayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend_mode: CmaBlendMode;
  transform?: { tx: number; ty: number; sx: number; sy: number; rot: number };
  asset?: { object_key: string; width: number; height: number };
  mask?: { object_key?: string };
}

export interface CmaResource {
  resource_id: string;
  kind: 'image' | 'font' | 'brush';
  object_key: string;
  sha256: string;
  mime: string;
  width?: number;
  height?: number;
}

// ---------------------------------------------------------------------------
// Gallery Exchange — Fractional Ownership & Secondary Marketplace
// ---------------------------------------------------------------------------

export interface FractionalListing {
  listing_id: string;
  master_id: string;
  title: string;
  artist_name?: string;
  share_price_usd: number;
  total_shares: number;
  sold_shares: number;
  funding_raised_usd: number;
  funding_goal_usd: number;
  shareholder_count: number;
  status: 'active' | 'fully_funded' | 'trading' | 'closed';
  created_at: string;
  updated_at: string;
}

export interface FractionalShareholder {
  shareholder_id: string;
  listing_id: string;
  person_id: string;
  shares_owned: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  total_cost: number;
  pnl_usd: number;
  pnl_pct: number;
  title?: string;
  artist_name?: string;
}

export interface ShareOrder {
  order_id: string;
  listing_id: string;
  person_id: string;
  side: 'buy' | 'sell';
  order_type: 'limit' | 'market';
  price_per_share: number;
  quantity: number;
  filled_quantity: number;
  total_value: number;
  status: 'open' | 'partially_filled' | 'filled' | 'cancelled';
  title?: string;
  created_at: string;
}

export interface TradeExecution {
  trade_id: string;
  listing_id: string;
  buyer_order_id: string;
  seller_order_id: string;
  side: 'buy' | 'sell';
  shares: number;
  price_per_share: number;
  total_value: number;
  platform_fee: number;
  settled_at: string;
  title?: string;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
}

export interface OrderBook {
  listing_id: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export interface PriceCandle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  price: number;
}

export interface ShareholderProposal {
  proposal_id: string;
  listing_id: string;
  title: string;
  description: string;
  proposal_type: string;
  proposer_person_id: string;
  proposer_name?: string;
  artwork_title?: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  quorum_required: number;
  total_voting_power: number;
  status: 'active' | 'passed' | 'rejected' | 'executed';
  has_voted: boolean;
  expires_at?: string;
  created_at: string;
}

export interface ShareholderVote {
  vote_id: string;
  proposal_id: string;
  person_id: string;
  vote: 'approve' | 'reject' | 'abstain';
  voting_power: number;
  notes?: string;
  created_at: string;
}

export interface DividendDistribution {
  distribution_id: string;
  listing_id: string;
  total_amount_usd: number;
  distribution_type: string;
  distributed_at: string;
}

export interface ShareholderDividend {
  dividend_id: string;
  distribution_id: string;
  listing_id: string;
  person_id: string;
  artwork_title?: string;
  distribution_type: string;
  amount_usd: number;
  payment_status: 'pending' | 'paid' | 'failed';
  distributed_at: string;
}

export interface MarketplaceStatistics {
  volume_24h: number;
  trade_count: number;
  active_orders: number;
  unique_traders: number;
  total_listings: number;
  total_market_cap: number;
  platform_fees_collected: number;
}

export interface FractionalStats {
  total_listings: number;
  total_shareholders: number;
  total_shares_traded: number;
  top_artworks: Array<{
    listing_id: string;
    title: string;
    volume_24h: number;
    trade_count: number;
    current_price: number;
  }>;
}
