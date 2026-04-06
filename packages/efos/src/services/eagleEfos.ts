import type { Database } from 'better-sqlite3';
import { createHash, verify, createPublicKey } from 'crypto';
import { randomUUID } from 'crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { canonicalize } from 'json-canonicalize';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';

export type EagleLane = 'AQ' | 'SOL';
export type EaglePrinterClass = 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
export type EagleManufacturer = 'epson' | 'canon';
export type EagleMediaPolicyMode = 'automatic_only' | 'mixed';
export type EagleUnknownMediaPolicy = 'hard_block' | 'warn';

export interface EagleSiteMediaPolicyInput {
  mode?: EagleMediaPolicyMode;
  allow_operator_override?: boolean;
  unknown_media_policy?: EagleUnknownMediaPolicy;
}

export interface PublishPresetBundleInput {
  preset_id: string;
  lane: EagleLane;
  printer_class: EaglePrinterClass;
  version: number;
  allowed_media_skus: string[];
  onyx_profile_map: Record<string, string>;
  color_lock: {
    policy: string;
    working_space: string;
    rendering_intent: string;
    black_point_compensation: boolean;
  };
  signature?: string;
  bundle_hash?: string;
  published_by?: string;
}

export interface MediaCatalogInput {
  canonical_media_sku: string;
  display_name: string;
  lane: EagleLane;
  allowed_printer_classes: EaglePrinterClass[];
  attributes?: Record<string, unknown>;
  is_active?: boolean;
}

export interface MediaAliasInput {
  canonical_media_sku: string;
  device_media_id: string;
  source?: string;
}

export interface EagleSiteInput {
  site_id: string;
  site_name: string;
  timezone?: string;
  status?: 'active' | 'inactive';
  media_policy?: EagleSiteMediaPolicyInput;
}

export interface EagleSitePrinterInput {
  printer_id: string;
  site_id?: string;
  lane: EagleLane;
  printer_class: EaglePrinterClass;
  manufacturer?: 'epson' | 'canon';
  adapter?: string;
  host?: string | null;
  calibration_max_age_hours?: number;
  media_source?: 'device_sensed' | 'operator_confirmed';
  enabled?: boolean;
}

export interface EagleDispatchQueueInput {
  dispatch_queue_id: string;
  site_id?: string;
  printer_id: string;
  lane: EagleLane;
  printer_class: EaglePrinterClass;
  queue_path?: string | null;
  state?: 'active' | 'paused' | 'quarantined';
}

export interface EagleRipQueueInput {
  rip_queue_id: string;
  site_id?: string;
  lane: EagleLane;
  printer_class: EaglePrinterClass;
  hotfolder_root: string;
  allowed_media_prefix: string;
  state?: 'active' | 'paused' | 'retired';
}

export interface EagleSiteTopologyInput {
  site: EagleSiteInput;
  printers: EagleSitePrinterInput[];
  dispatch_queues: EagleDispatchQueueInput[];
  rip_queues?: EagleRipQueueInput[];
}

export type EaglePipelineStage =
  | 'JOB_100_PACKAGE_PULL'
  | 'JOB_110_VALIDATE_AND_LOCK'
  | 'JOB_120_RENDER_DERIVATIVE'
  | 'JOB_130_RIP_SPOOL'
  | 'JOB_140_PRINT_DISPATCH'
  | 'JOB_150_TELEMETRY_CORRELATE'
  | 'JOB_160_QC_GATE'
  | 'JOB_170_SHIP_CLOSEOUT';

export type EaglePipelineStageRunStatus = 'started' | 'succeeded' | 'failed' | 'skipped';

export interface EaglePipelineArtifactInput {
  artifact_type:
    | 'manifest'
    | 'derivative'
    | 'spool'
    | 'rip_log'
    | 'telemetry_link'
    | 'shipping_label'
    | 'qc_evidence'
    | 'other';
  artifact_uri: string;
  artifact_hash?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface EaglePipelineStageStartInput {
  job_id: string;
  job_version?: number;
  stage_name: EaglePipelineStage;
  idempotency_key: string;
  worker_id?: string | null;
  input?: Record<string, unknown> | null;
}

export interface EaglePipelineStageCompleteInput {
  job_id: string;
  job_version?: number;
  stage_name: EaglePipelineStage;
  idempotency_key: string;
  output?: Record<string, unknown> | null;
  artifacts?: EaglePipelineArtifactInput[];
}

export interface EaglePipelineStageFailInput {
  job_id: string;
  job_version?: number;
  stage_name: EaglePipelineStage;
  idempotency_key: string;
  error_code?: string | null;
  error_message: string;
  output?: Record<string, unknown> | null;
}

export interface EaglePackagePullInput {
  job_id: string;
  job_version?: number;
  manifest_uri?: string | null;
  manifest_hash?: string | null;
  manifest_signature?: string | null;
  idempotency_key?: string | null;
  worker_id?: string | null;
  prefetch_artifacts?: EaglePipelineArtifactInput[] | null;
}

export interface EagleValidateLockInput {
  job_id: string;
  job_version?: number;
  idempotency_key?: string | null;
  worker_id?: string | null;
  require_manifest_signature?: boolean;
}

export interface EagleHotfolderIntakeInput {
  rip_queue_id: string;
  media_sku: string;
  inbound_filename: string;
  inbound_path?: string | null;
  manifest: Record<string, unknown>;
  artifact_ref?: Record<string, unknown> | null;
  checksum?: {
    manifest_sha256?: string;
    artifact_ref_sha256?: string;
  } | null;
  require_manifest_signature?: boolean;
}

export interface EagleHotfolderIntakeResult {
  accepted: boolean;
  status: 'accepted' | 'rejected';
  errors: string[];
  warnings: string[];
  manifest_hash: string;
  stage_idempotency_key: string | null;
  routing: {
    rip_queue_id: string;
    media_sku: string;
    inbound_path: string;
    work_path: string;
    fail_path: string;
  };
  stage_run?: Record<string, unknown> | null;
  validation_stage_run?: Record<string, unknown> | null;
  artifacts?: Array<Record<string, unknown>>;
}

export interface JobPackageValidationResult {
  ok: boolean;
  errors: string[];
  normalized?: {
    job_id: string;
    job_version: number;
    idempotency_key: string;
    account_id: string | null;
    project_id: string | null;
    site_id: string;
    lane: EagleLane;
    printer_class: EaglePrinterClass;
    target_printer_id: string | null;
    media_sku: string;
    preset_id: string;
    preset_version: number;
    preset_hash: string;
  };
}

export interface DispatchGateParams {
  job_id: string;
  job_version?: number;
  submit_printer_id?: string | null;
  sensed_media_id?: string | null;
  calibration_age_hours?: number | null;
  require_job_package?: boolean;
  require_device_sensed_media?: boolean;
}

export interface DispatchGateResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  package_row?: {
    job_id: string;
    job_version: number;
    status: string;
    lane: EagleLane;
    printer_class: EaglePrinterClass;
    target_printer_id: string | null;
    media_sku: string;
    site_id: string;
  };
}

export type EagleDispatchCandidateStatus = 'READY' | 'BUSY' | 'ERROR' | 'MAINTENANCE';

export interface EagleDispatchCandidateInput {
  printer_id: string;
  status: EagleDispatchCandidateStatus;
  queue_depth?: number;
  warning_count_last_n_minutes?: number;
  sensed_media_id?: string | null;
  calibration_age_hours?: number | null;
}

export interface EagleDispatchSelectTargetInput {
  job_id: string;
  job_version?: number;
  require_device_sensed_media?: boolean;
  reservation_ttl_seconds?: number;
  candidates: EagleDispatchCandidateInput[];
}

export interface EagleDispatchReleaseReservationInput {
  reservation_id: string;
  released_by?: string | null;
  reason?: string | null;
}

export interface EagleDispatchConsumeReservationInput {
  reservation_id: string;
  consumed_by?: string | null;
  dispatch_metadata?: Record<string, unknown> | null;
}

export interface EagleTelemetryCorrelationInput {
  job_id: string;
  job_version?: number;
  reservation_id?: string | null;
  printer_id?: string | null;
  spool_hash?: string | null;
  idempotency_key?: string | null;
}

export interface EagleShipCloseoutInput {
  job_id: string;
  job_version?: number;
  tracking_number?: string | null;
  label_uri?: string | null;
  carrier?: string | null;
  service_level?: string | null;
  dispatch_reservation_id?: string | null;
  idempotency_key?: string | null;
  closed_by?: string | null;
  cost_allocations?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface EagleRenderDerivativeInput {
  job_id: string;
  job_version?: number;
  derivative_uri: string;
  derivative_hash: string;
  idempotency_key?: string | null;
  worker_id?: string | null;
  metadata?: Record<string, unknown> | null;
  output?: Record<string, unknown> | null;
}

export interface EagleRipSpoolInput {
  job_id: string;
  job_version?: number;
  spool_uri: string;
  spool_hash: string;
  rip_log_uri?: string | null;
  rip_log_hash?: string | null;
  idempotency_key?: string | null;
  worker_id?: string | null;
  metadata?: Record<string, unknown> | null;
  output?: Record<string, unknown> | null;
}

export interface EagleDispatchExecuteInput {
  job_id: string;
  job_version?: number;
  require_device_sensed_media?: boolean;
  reservation_ttl_seconds?: number;
  worker_id?: string | null;
  dispatch_metadata?: Record<string, unknown> | null;
  printer_snapshot?: Record<string, unknown> | null;
  candidates: EagleDispatchCandidateInput[];
}

export interface EagleTelemetryEventInput {
  type: string;
  ts: string;
  payload?: Record<string, unknown>;
}

export interface IntegrityFindingsFilter {
  site_id?: string;
  status?: 'open' | 'resolved' | 'ignored';
  severity?: 'warn' | 'error' | 'critical';
  finding_type?: string;
  printer_id?: string;
  limit?: number;
  offset?: number;
}

export interface EagleQcRecordInput {
  job_id: string;
  job_version?: number;
  operator_id?: string | null;
  printer_id?: string | null;
  media_sku?: string | null;
  qc_result: 'PASS' | 'FAIL';
  reason_codes?: string[];
  notes?: string | null;
  idempotency_key?: string | null;
}

export interface EagleQcRecordResult {
  qc_record: Record<string, unknown>;
  stage_run: Record<string, unknown> | null;
  auto_exception_request: Record<string, unknown> | null;
  warnings: string[];
}

export interface EagleQcGateInput extends EagleQcRecordInput {
  worker_id?: string | null;
}

export interface EagleQcRecordsFilter {
  job_id?: string;
  job_version?: number;
  operator_id?: string;
  printer_id?: string;
  media_sku?: string;
  qc_result?: 'PASS' | 'FAIL';
  limit?: number;
  offset?: number;
}

export interface EagleExceptionRequestInput {
  job_id: string;
  job_version?: number;
  reason_code: string;
  details?: Record<string, unknown> | null;
  requested_by?: string | null;
}

export interface EagleExceptionCreateInput extends EagleExceptionRequestInput {
  worker_id?: string | null;
  idempotency_key?: string | null;
}

export interface EagleExceptionResolveInput {
  exception_id: string;
  resolution: 'approved' | 'denied' | 'applied';
  apply_reprint?: boolean;
  notes?: string | null;
  resolved_by?: string | null;
  worker_id?: string | null;
  idempotency_key?: string | null;
}

export interface EagleExceptionRequestFilter {
  job_id?: string;
  job_version?: number;
  status?: 'pending' | 'approved' | 'denied' | 'applied';
  reason_code?: string;
  limit?: number;
  offset?: number;
}

export interface EagleJobPackageFilter {
  job_id?: string;
  status?: 'SEALED' | 'VALIDATED' | 'DISPATCHED' | 'PRINTING' | 'QC' | 'CLOSED' | 'FAILED' | 'CANCELED';
  site_id?: string;
  lane?: EagleLane;
  printer_class?: EaglePrinterClass;
  target_printer_id?: string;
  media_sku?: string;
  preset_id?: string;
  account_id?: string;
  project_id?: string;
  limit?: number;
  offset?: number;
}

interface PresetBundlePayload {
  preset_id: string;
  lane: EagleLane;
  printer_class: EaglePrinterClass;
  version: number;
  allowed_media_skus: string[];
  onyx_profile_map: Record<string, string>;
  color_lock: {
    policy: string;
    working_space: string;
    rendering_intent: string;
    black_point_compensation: boolean;
  };
}

interface JobPackageManifest {
  [key: string]: unknown;
}

interface EagleSiteMediaPolicy {
  mode: EagleMediaPolicyMode;
  allow_operator_override: boolean;
  unknown_media_policy: EagleUnknownMediaPolicy;
}

interface EagleSitePolicyRow {
  media_policy_mode: string;
  media_policy_allow_operator_override: number;
  media_policy_unknown_media_policy: string;
}

const DEFAULT_SITE_MEDIA_POLICY: EagleSiteMediaPolicy = {
  mode: 'automatic_only',
  allow_operator_override: false,
  unknown_media_policy: 'hard_block',
};

function normalizeSet(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => String(value || '').trim())
        .filter((value) => value.length > 0),
    ),
  ).sort((a, b) => a.localeCompare(b));
}

function sortObjectKeys<T extends Record<string, string>>(input: T): T {
  const out: Record<string, string> = {};
  for (const key of Object.keys(input).sort((a, b) => a.localeCompare(b))) {
    out[key] = input[key];
  }
  return out as T;
}

function requireText(value: unknown, field: string): string {
  const normalized = String(value ?? '').trim();
  if (!normalized) {
    throw new Error(`${field} is required`);
  }
  return normalized;
}

function requirePositiveInt(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${field} must be a positive integer`);
  }
  return parsed;
}

function toSha256(canonical: string): string {
  return `sha256:${createHash('sha256').update(canonical, 'utf8').digest('hex')}`;
}

function deriveLaneFromMediaSku(mediaSku: string): EagleLane | null {
  if (mediaSku.startsWith('AQ_MEDIA_')) return 'AQ';
  if (mediaSku.startsWith('SOL_MEDIA_')) return 'SOL';
  return null;
}

function assertLaneClassPair(lane: EagleLane, printerClass: EaglePrinterClass, context: string): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (lane === 'SOL' && (printerClass === 'AQ24' || printerClass === 'AQ44' || printerClass === 'AQ60' || printerClass === 'AQ64')) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}

const EAGLE_PIPELINE_STAGE_ORDER: EaglePipelineStage[] = [
  'JOB_100_PACKAGE_PULL',
  'JOB_110_VALIDATE_AND_LOCK',
  'JOB_120_RENDER_DERIVATIVE',
  'JOB_130_RIP_SPOOL',
  'JOB_140_PRINT_DISPATCH',
  'JOB_150_TELEMETRY_CORRELATE',
  'JOB_160_QC_GATE',
  'JOB_170_SHIP_CLOSEOUT',
];

const EAGLE_PIPELINE_ARTIFACT_TYPES = new Set<string>([
  'manifest',
  'derivative',
  'spool',
  'rip_log',
  'telemetry_link',
  'shipping_label',
  'qc_evidence',
  'other',
]);

function normalizeDeviceMediaId(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  const withoutPunctuation = trimmed.replace(/[^A-Z0-9\s]/g, ' ');
  const collapsed = withoutPunctuation.replace(/\s+/g, ' ').trim();
  return collapsed;
}

function parseEnvFlag(key: string, defaultValue = false): boolean {
  const raw = String(process.env[key] ?? '').trim().toLowerCase();
  if (!raw) return defaultValue;
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function normalizeSiteMediaPolicy(
  input?: EagleSiteMediaPolicyInput | null,
  fallback?: Partial<EagleSiteMediaPolicy> | null,
  options?: { strict?: boolean },
): EagleSiteMediaPolicy {
  const modeRaw = String(input?.mode ?? fallback?.mode ?? DEFAULT_SITE_MEDIA_POLICY.mode).trim().toLowerCase();
  const mode: EagleMediaPolicyMode = modeRaw === 'mixed' ? 'mixed' : 'automatic_only';

  const requestedAllowOverride = input?.allow_operator_override ?? fallback?.allow_operator_override ?? false;
  if (options?.strict === true && mode === 'automatic_only' && requestedAllowOverride === true) {
    throw new Error('site.media_policy.allow_operator_override cannot be true when mode is automatic_only');
  }
  const allowOperatorOverride = mode === 'automatic_only' ? false : Boolean(requestedAllowOverride);

  const unknownPolicyRaw = String(
    input?.unknown_media_policy ?? fallback?.unknown_media_policy ?? DEFAULT_SITE_MEDIA_POLICY.unknown_media_policy,
  ).trim().toLowerCase();
  const unknownMediaPolicy: EagleUnknownMediaPolicy = unknownPolicyRaw === 'warn' ? 'warn' : 'hard_block';

  return {
    mode,
    allow_operator_override: allowOperatorOverride,
    unknown_media_policy: unknownMediaPolicy,
  };
}

function normalizeSha256(value: string): string {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) {
    throw new Error('sha256 value is required');
  }
  if (raw.startsWith('sha256:')) {
    return raw;
  }
  if (/^[a-f0-9]{64}$/.test(raw)) {
    return `sha256:${raw}`;
  }
  throw new Error(`invalid sha256 value '${value}'`);
}

function toLocalFilePath(uriOrPath: string): string {
  const raw = String(uriOrPath ?? '').trim();
  if (!raw) {
    throw new Error('artifact uri/path is required');
  }
  if (raw.startsWith('file://')) {
    try {
      return decodeURIComponent(new URL(raw).pathname);
    } catch {
      throw new Error(`invalid file uri '${uriOrPath}'`);
    }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    throw new Error(`unsupported non-local artifact uri '${raw}'`);
  }
  return raw;
}

function fileSha256(filePath: string): string {
  const bytes = readFileSync(filePath);
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

function parseSignature(signature: string): Buffer {
  const [scheme, encoded] = signature.split(':', 2);
  if (scheme !== 'ed25519' || !encoded) {
    throw new Error('signature must use ed25519:<base64> format');
  }
  return Buffer.from(encoded, 'base64');
}

function extractManifestField(manifest: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.');
  let current: unknown = manifest;
  for (const key of keys) {
    if (!current || typeof current !== 'object' || !(key in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export class EagleEfosService {
  private static presetHashVectorsVerified = false;
  private readonly db: Database;
  private readonly logger: { info: (obj: unknown, msg?: string) => void; warn: (obj: unknown, msg?: string) => void };

  constructor(db: Database, logger: { info: (obj: unknown, msg?: string) => void; warn: (obj: unknown, msg?: string) => void }) {
    this.db = db;
    this.logger = logger;
    if (
      !EagleEfosService.presetHashVectorsVerified
      && parseEnvFlag('EAGLE_PRESET_HASH_TEST_VECTORS_ENABLED', true)
    ) {
      EagleEfosService.verifyPresetHashTestVectors();
      EagleEfosService.presetHashVectorsVerified = true;
    }
  }

  static canonicalizePresetBundlePayload(input: PublishPresetBundleInput): PresetBundlePayload {
    const payload: PresetBundlePayload = {
      preset_id: requireText(input.preset_id, 'preset_id'),
      lane: input.lane,
      printer_class: input.printer_class,
      version: requirePositiveInt(input.version, 'version'),
      allowed_media_skus: normalizeSet(input.allowed_media_skus),
      onyx_profile_map: sortObjectKeys(input.onyx_profile_map),
      color_lock: {
        policy: requireText(input.color_lock?.policy, 'color_lock.policy'),
        working_space: requireText(input.color_lock?.working_space, 'color_lock.working_space'),
        rendering_intent: requireText(input.color_lock?.rendering_intent, 'color_lock.rendering_intent'),
        black_point_compensation: Boolean(input.color_lock?.black_point_compensation),
      },
    };

    return payload;
  }

  static hashPresetBundlePayload(payload: PresetBundlePayload): { canonical: string; bundle_hash: string } {
    const canonical = canonicalize(payload as unknown as object);
    return {
      canonical,
      bundle_hash: toSha256(canonical),
    };
  }

  static presetHashTestVectors(): Array<{
    name: string;
    input: PublishPresetBundleInput;
    expected_canonical: string;
    expected_bundle_hash: string;
  }> {
    const expectedCanonical = '{"allowed_media_skus":["AQ_MEDIA_EPSON_COLD_PRESS","AQ_MEDIA_EPSON_ENHANCED_MATTE","AQ_MEDIA_EPSON_HOT_PRESS"],"color_lock":{"black_point_compensation":true,"policy":"locked","rendering_intent":"relative_colorimetric","working_space":"AdobeRGB1998"},"lane":"AQ","onyx_profile_map":{"AQ_MEDIA_EPSON_COLD_PRESS":"ONYX_PROFILE_AQ64_EPSON_COLD_PRESS_V1","AQ_MEDIA_EPSON_ENHANCED_MATTE":"ONYX_PROFILE_AQ64_EPSON_ENHANCED_MATTE_V1","AQ_MEDIA_EPSON_HOT_PRESS":"ONYX_PROFILE_AQ64_EPSON_HOT_PRESS_V1"},"preset_id":"AQ64_PRESET_BUNDLE_STD","printer_class":"AQ64","version":1}';
    const expectedHash = 'sha256:6fadd15b045b84cbd6897543c1537d27b5fad10309dd1362752ddc7dca2c5721';

    return [
      {
        name: 'aq64_std_v1_canonical',
        input: {
          preset_id: 'AQ64_PRESET_BUNDLE_STD',
          lane: 'AQ',
          printer_class: 'AQ64',
          version: 1,
          allowed_media_skus: [
            'AQ_MEDIA_EPSON_COLD_PRESS',
            'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            'AQ_MEDIA_EPSON_HOT_PRESS',
          ],
          onyx_profile_map: {
            AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ64_EPSON_COLD_PRESS_V1',
            AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ64_EPSON_ENHANCED_MATTE_V1',
            AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ64_EPSON_HOT_PRESS_V1',
          },
          color_lock: {
            policy: 'locked',
            working_space: 'AdobeRGB1998',
            rendering_intent: 'relative_colorimetric',
            black_point_compensation: true,
          },
        },
        expected_canonical: expectedCanonical,
        expected_bundle_hash: expectedHash,
      },
      {
        name: 'aq64_std_v1_reordered_input',
        input: {
          preset_id: 'AQ64_PRESET_BUNDLE_STD',
          lane: 'AQ',
          printer_class: 'AQ64',
          version: 1,
          allowed_media_skus: [
            'AQ_MEDIA_EPSON_HOT_PRESS',
            'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            'AQ_MEDIA_EPSON_COLD_PRESS',
          ],
          onyx_profile_map: {
            AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ64_EPSON_HOT_PRESS_V1',
            AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ64_EPSON_COLD_PRESS_V1',
            AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ64_EPSON_ENHANCED_MATTE_V1',
          },
          color_lock: {
            policy: 'locked',
            working_space: 'AdobeRGB1998',
            rendering_intent: 'relative_colorimetric',
            black_point_compensation: true,
          },
        },
        expected_canonical: expectedCanonical,
        expected_bundle_hash: expectedHash,
      },
    ];
  }

  static verifyPresetHashTestVectors(
    vectors: Array<{
      name: string;
      input: PublishPresetBundleInput;
      expected_canonical: string;
      expected_bundle_hash: string;
    }> = EagleEfosService.presetHashTestVectors(),
  ): void {
    for (const vector of vectors) {
      const payload = EagleEfosService.canonicalizePresetBundlePayload(vector.input);
      const { canonical, bundle_hash } = EagleEfosService.hashPresetBundlePayload(payload);

      if (canonical !== vector.expected_canonical) {
        throw new Error(
          `EFOS preset hash test vector '${vector.name}' canonical mismatch`,
        );
      }

      if (bundle_hash !== vector.expected_bundle_hash) {
        throw new Error(
          `EFOS preset hash test vector '${vector.name}' hash mismatch (${bundle_hash} != ${vector.expected_bundle_hash})`,
        );
      }
    }
  }

  publishPresetBundle(input: PublishPresetBundleInput): {
    preset_id: string;
    lane: EagleLane;
    printer_class: EaglePrinterClass;
    version: number;
    bundle_hash: string;
    status: string;
    allowed_media_skus_json: string;
    created_at: string;
  } {
    const payload = EagleEfosService.canonicalizePresetBundlePayload(input);
    const { canonical, bundle_hash } = EagleEfosService.hashPresetBundlePayload(payload);

    if (input.bundle_hash && input.bundle_hash !== bundle_hash) {
      throw new Error(`bundle_hash mismatch: expected ${bundle_hash}, got ${input.bundle_hash}`);
    }

    this.maybeVerifyBundleSignature(bundle_hash, input.signature);

    const bundleRowId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(
      `INSERT INTO eagle_preset_bundles (
        bundle_row_id,
        preset_id,
        lane,
        printer_class,
        version,
        bundle_payload_json,
        bundle_hash,
        signature,
        allowed_media_skus_json,
        status,
        published_by,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    ).run(
      bundleRowId,
      payload.preset_id,
      payload.lane,
      payload.printer_class,
      payload.version,
      canonical,
      bundle_hash,
      input.signature ?? null,
      JSON.stringify(payload.allowed_media_skus),
      input.published_by ?? null,
      now,
      now,
    );

    this.logger.info({ preset_id: payload.preset_id, version: payload.version, bundle_hash }, 'Published EFOS preset bundle');

    return this.db.prepare(
      `SELECT preset_id, lane, printer_class, version, bundle_hash, status, allowed_media_skus_json, created_at
       FROM eagle_preset_bundles
       WHERE preset_id = ? AND version = ?`,
    ).get(payload.preset_id, payload.version) as {
      preset_id: string;
      lane: EagleLane;
      printer_class: EaglePrinterClass;
      version: number;
      bundle_hash: string;
      status: string;
      allowed_media_skus_json: string;
      created_at: string;
    };
  }

  listPresetBundles(filter?: { lane?: EagleLane; printer_class?: EaglePrinterClass; status?: string }) {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (filter?.lane) {
      where.push('lane = ?');
      params.push(filter.lane);
    }
    if (filter?.printer_class) {
      where.push('printer_class = ?');
      params.push(filter.printer_class);
    }
    if (filter?.status) {
      where.push('status = ?');
      params.push(filter.status);
    }

    return this.db.prepare(
      `SELECT preset_id, lane, printer_class, version, bundle_hash, signature, status, allowed_media_skus_json, created_at
       FROM eagle_preset_bundles
       WHERE ${where.join(' AND ')}
       ORDER BY preset_id ASC, version DESC`,
    ).all(...params);
  }

  listSites(filter?: { status?: 'active' | 'inactive' }) {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (filter?.status) {
      where.push('status = ?');
      params.push(filter.status);
    }

    const rows = this.db.prepare(
      `SELECT
         site_id,
         site_name,
         timezone,
         status,
         media_policy_mode,
         media_policy_allow_operator_override,
         media_policy_unknown_media_policy,
         created_at,
         updated_at
       FROM eagle_sites
       WHERE ${where.join(' AND ')}
       ORDER BY site_id ASC`,
    ).all(...params) as Array<Record<string, unknown>>;
    return rows.map((row) => this.withSiteMediaPolicy(row));
  }

  getSiteTopology(siteIdInput: string): {
    site: Record<string, unknown>;
    printers: Array<Record<string, unknown>>;
    dispatch_queues: Array<Record<string, unknown>>;
    rip_queues: Array<Record<string, unknown>>;
  } {
    const siteId = requireText(siteIdInput, 'site_id');
    const siteRow = this.db.prepare(
      `SELECT
         site_id,
         site_name,
         timezone,
         status,
         media_policy_mode,
         media_policy_allow_operator_override,
         media_policy_unknown_media_policy,
         created_at,
         updated_at
       FROM eagle_sites
       WHERE site_id = ?`,
    ).get(siteId) as Record<string, unknown> | undefined;

    if (!siteRow) {
      throw new Error(`site '${siteId}' not found`);
    }
    const site = this.withSiteMediaPolicy(siteRow);

    const printers = this.db.prepare(
      `SELECT
         printer_id,
         site_id,
         lane,
         printer_class,
         adapter,
         host,
         calibration_max_age_hours,
         media_source,
         enabled,
         created_at,
         updated_at
       FROM eagle_site_printers
       WHERE site_id = ?
       ORDER BY printer_id ASC`,
    ).all(siteId) as Array<Record<string, unknown>>;

    const dispatchQueues = this.db.prepare(
      `SELECT
         dispatch_queue_id,
         site_id,
         printer_id,
         lane,
         printer_class,
         queue_path,
         state,
         created_at,
         updated_at
       FROM eagle_dispatch_queues
       WHERE site_id = ?
       ORDER BY dispatch_queue_id ASC`,
    ).all(siteId) as Array<Record<string, unknown>>;

    const ripQueues = this.db.prepare(
      `SELECT
         rip_queue_id,
         site_id,
         lane,
         printer_class,
         hotfolder_root,
         allowed_media_prefix,
         state,
         created_at,
         updated_at
       FROM eagle_rip_queues
       WHERE site_id = ?
       ORDER BY rip_queue_id ASC`,
    ).all(siteId) as Array<Record<string, unknown>>;

    return {
      site,
      printers,
      dispatch_queues: dispatchQueues,
      rip_queues: ripQueues,
    };
  }

  upsertSiteTopology(input: EagleSiteTopologyInput): {
    site: Record<string, unknown>;
    printers: Array<Record<string, unknown>>;
    dispatch_queues: Array<Record<string, unknown>>;
    rip_queues: Array<Record<string, unknown>>;
  } {
    const siteId = requireText(input.site?.site_id, 'site.site_id');
    const siteName = requireText(input.site?.site_name, 'site.site_name');
    const timezone = String(input.site?.timezone ?? 'UTC').trim() || 'UTC';
    const siteStatus = input.site?.status === 'inactive' ? 'inactive' : 'active';

    const printers = Array.isArray(input.printers) ? input.printers : [];
    const dispatchQueues = Array.isArray(input.dispatch_queues) ? input.dispatch_queues : [];
    const ripQueues = Array.isArray(input.rip_queues) ? input.rip_queues : [];

    if (printers.length === 0) {
      throw new Error('printers must contain at least one row');
    }

    const printerIds = new Set<string>();
    for (const printer of printers) {
      const printerId = requireText(printer.printer_id, 'printers[].printer_id');
      if (printerIds.has(printerId)) {
        throw new Error(`duplicate printer_id '${printerId}' in topology payload`);
      }
      printerIds.add(printerId);
    }

    const dispatchQueueIds = new Set<string>();
    for (const queue of dispatchQueues) {
      const dispatchQueueId = requireText(queue.dispatch_queue_id, 'dispatch_queues[].dispatch_queue_id');
      if (dispatchQueueIds.has(dispatchQueueId)) {
        throw new Error(`duplicate dispatch_queue_id '${dispatchQueueId}' in topology payload`);
      }
      dispatchQueueIds.add(dispatchQueueId);
    }

    const now = new Date().toISOString();
    const existingPolicyRow = this.db.prepare(
      `SELECT
         media_policy_mode,
         media_policy_allow_operator_override,
         media_policy_unknown_media_policy
       FROM eagle_sites
       WHERE site_id = ?`,
    ).get(siteId) as EagleSitePolicyRow | undefined;
    const existingPolicy = existingPolicyRow
      ? normalizeSiteMediaPolicy(undefined, {
        mode: existingPolicyRow.media_policy_mode as EagleMediaPolicyMode,
        allow_operator_override: existingPolicyRow.media_policy_allow_operator_override === 1,
        unknown_media_policy: existingPolicyRow.media_policy_unknown_media_policy as EagleUnknownMediaPolicy,
      })
      : DEFAULT_SITE_MEDIA_POLICY;
    const sitePolicy = normalizeSiteMediaPolicy(input.site?.media_policy, existingPolicy, { strict: true });
    const automaticMediaOnly = sitePolicy.mode === 'automatic_only' && !sitePolicy.allow_operator_override;

    const upsertSiteStmt = this.db.prepare(
      `INSERT INTO eagle_sites (
        site_id,
        site_name,
        timezone,
        status,
        media_policy_mode,
        media_policy_allow_operator_override,
        media_policy_unknown_media_policy,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(site_id) DO UPDATE SET
        site_name = excluded.site_name,
        timezone = excluded.timezone,
        status = excluded.status,
        media_policy_mode = excluded.media_policy_mode,
        media_policy_allow_operator_override = excluded.media_policy_allow_operator_override,
        media_policy_unknown_media_policy = excluded.media_policy_unknown_media_policy,
        updated_at = excluded.updated_at`,
    );

    const upsertPrinterStmt = this.db.prepare(
      `INSERT INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        manufacturer,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(printer_id) DO UPDATE SET
        site_id = excluded.site_id,
        lane = excluded.lane,
        printer_class = excluded.printer_class,
        manufacturer = excluded.manufacturer,
        adapter = excluded.adapter,
        host = excluded.host,
        calibration_max_age_hours = excluded.calibration_max_age_hours,
        media_source = excluded.media_source,
        enabled = excluded.enabled,
        updated_at = excluded.updated_at`,
    );

    const upsertDispatchQueueStmt = this.db.prepare(
      `INSERT INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(dispatch_queue_id) DO UPDATE SET
        site_id = excluded.site_id,
        printer_id = excluded.printer_id,
        lane = excluded.lane,
        printer_class = excluded.printer_class,
        queue_path = excluded.queue_path,
        state = excluded.state,
        updated_at = excluded.updated_at`,
    );

    const upsertRipQueueStmt = this.db.prepare(
      `INSERT INTO eagle_rip_queues (
        rip_queue_id,
        site_id,
        lane,
        printer_class,
        hotfolder_root,
        allowed_media_prefix,
        state,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(rip_queue_id) DO UPDATE SET
        site_id = excluded.site_id,
        lane = excluded.lane,
        printer_class = excluded.printer_class,
        hotfolder_root = excluded.hotfolder_root,
        allowed_media_prefix = excluded.allowed_media_prefix,
        state = excluded.state,
        updated_at = excluded.updated_at`,
    );

    const tx = this.db.transaction(() => {
      upsertSiteStmt.run(
        siteId,
        siteName,
        timezone,
        siteStatus,
        sitePolicy.mode,
        sitePolicy.allow_operator_override ? 1 : 0,
        sitePolicy.unknown_media_policy,
        now,
        now,
      );

      for (const row of printers) {
        const printerId = requireText(row.printer_id, 'printers[].printer_id');
        const rowSiteId = String(row.site_id ?? siteId).trim() || siteId;
        if (rowSiteId !== siteId) {
          throw new Error(`printer '${printerId}' site_id '${rowSiteId}' must match site '${siteId}'`);
        }
        assertLaneClassPair(row.lane, row.printer_class, `printer '${printerId}'`);
        const mediaSource = row.media_source === 'operator_confirmed' ? 'operator_confirmed' : 'device_sensed';
        if (automaticMediaOnly && mediaSource !== 'device_sensed') {
          throw new Error(
            `printer '${printerId}' media_source '${mediaSource}' is not allowed by automatic media policy`,
          );
        }

        const manufacturer = row.manufacturer === 'canon' ? 'canon' : 'epson';
        upsertPrinterStmt.run(
          printerId,
          rowSiteId,
          row.lane,
          row.printer_class,
          manufacturer,
          String(row.adapter ?? 'snmp').trim() || 'snmp',
          row.host ? String(row.host).trim() : null,
          requirePositiveInt(row.calibration_max_age_hours ?? 24, `printer '${printerId}' calibration_max_age_hours`),
          mediaSource,
          row.enabled === false ? 0 : 1,
          now,
          now,
        );
      }

      for (const row of dispatchQueues) {
        const dispatchQueueId = requireText(row.dispatch_queue_id, 'dispatch_queues[].dispatch_queue_id');
        const printerId = requireText(row.printer_id, `dispatch_queue '${dispatchQueueId}' printer_id`);
        const rowSiteId = String(row.site_id ?? siteId).trim() || siteId;
        if (rowSiteId !== siteId) {
          throw new Error(`dispatch queue '${dispatchQueueId}' site_id '${rowSiteId}' must match site '${siteId}'`);
        }
        assertLaneClassPair(row.lane, row.printer_class, `dispatch queue '${dispatchQueueId}'`);

        const printer = this.db.prepare(
          `SELECT site_id, lane, printer_class
           FROM eagle_site_printers
           WHERE printer_id = ?`,
        ).get(printerId) as { site_id: string; lane: EagleLane; printer_class: EaglePrinterClass } | undefined;
        if (!printer) {
          throw new Error(`dispatch queue '${dispatchQueueId}' references unknown printer '${printerId}'`);
        }
        if (printer.site_id !== siteId) {
          throw new Error(`dispatch queue '${dispatchQueueId}' printer site mismatch (${printer.site_id} != ${siteId})`);
        }
        if (printer.lane !== row.lane) {
          throw new Error(`dispatch queue '${dispatchQueueId}' lane mismatch (${row.lane} != ${printer.lane})`);
        }
        if (printer.printer_class !== row.printer_class) {
          throw new Error(
            `dispatch queue '${dispatchQueueId}' class mismatch (${row.printer_class} != ${printer.printer_class})`,
          );
        }

        upsertDispatchQueueStmt.run(
          dispatchQueueId,
          rowSiteId,
          printerId,
          row.lane,
          row.printer_class,
          row.queue_path ? String(row.queue_path).trim() : null,
          row.state ?? 'active',
          now,
          now,
        );
      }

      const ripQueueIds = new Set<string>();
      for (const row of ripQueues) {
        const ripQueueId = requireText(row.rip_queue_id, 'rip_queues[].rip_queue_id');
        if (ripQueueIds.has(ripQueueId)) {
          throw new Error(`duplicate rip_queue_id '${ripQueueId}' in topology payload`);
        }
        ripQueueIds.add(ripQueueId);

        const rowSiteId = String(row.site_id ?? siteId).trim() || siteId;
        if (rowSiteId !== siteId) {
          throw new Error(`rip queue '${ripQueueId}' site_id '${rowSiteId}' must match site '${siteId}'`);
        }

        assertLaneClassPair(row.lane, row.printer_class, `rip queue '${ripQueueId}'`);
        const hotfolderRoot = requireText(row.hotfolder_root, `rip queue '${ripQueueId}' hotfolder_root`);
        const allowedMediaPrefix = requireText(
          row.allowed_media_prefix,
          `rip queue '${ripQueueId}' allowed_media_prefix`,
        );

        upsertRipQueueStmt.run(
          ripQueueId,
          rowSiteId,
          row.lane,
          row.printer_class,
          hotfolderRoot,
          allowedMediaPrefix,
          row.state ?? 'active',
          now,
          now,
        );
      }
    });

    tx();

    this.logger.info(
      {
        site_id: siteId,
        printer_count: printers.length,
        dispatch_queue_count: dispatchQueues.length,
        rip_queue_count: ripQueues.length,
      },
      'Upserted EFOS site topology',
    );

    return this.getSiteTopology(siteId);
  }

  upsertMediaCatalog(rows: MediaCatalogInput[]) {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO eagle_media_catalog (
        canonical_media_sku,
        display_name,
        lane,
        allowed_printer_classes_json,
        attributes_json,
        is_active,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(canonical_media_sku) DO UPDATE SET
        display_name = excluded.display_name,
        lane = excluded.lane,
        allowed_printer_classes_json = excluded.allowed_printer_classes_json,
        attributes_json = excluded.attributes_json,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`,
    );
    const deleteAllowlistStmt = this.db.prepare(
      `DELETE FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku = ?`,
    );
    const upsertAllowlistStmt = this.db.prepare(
      `INSERT OR IGNORE INTO eagle_lane_class_media_allowlist (
        lane,
        printer_class,
        canonical_media_sku,
        created_at
      ) VALUES (?, ?, ?, ?)`,
    );

    const tx = this.db.transaction((items: MediaCatalogInput[]) => {
      for (const row of items) {
        const canonicalMediaSku = requireText(row.canonical_media_sku, 'canonical_media_sku');
        const displayName = requireText(row.display_name, 'display_name');
        const allowedPrinterClasses = normalizeSet(row.allowed_printer_classes);
        for (const printerClass of allowedPrinterClasses) {
          assertLaneClassPair(row.lane, printerClass as EaglePrinterClass, `media '${canonicalMediaSku}'`);
        }

        stmt.run(
          canonicalMediaSku,
          displayName,
          row.lane,
          JSON.stringify(allowedPrinterClasses),
          row.attributes ? JSON.stringify(row.attributes) : null,
          row.is_active === false ? 0 : 1,
          now,
          now,
        );

        deleteAllowlistStmt.run(canonicalMediaSku);
        if (row.is_active === false) {
          continue;
        }
        for (const printerClass of allowedPrinterClasses) {
          upsertAllowlistStmt.run(row.lane, printerClass, canonicalMediaSku, now);
        }
      }
    });

    tx(rows);

    return { count: rows.length };
  }

  upsertMediaAliases(rows: MediaAliasInput[]) {
    const stmt = this.db.prepare(
      `INSERT INTO eagle_media_aliases (
        alias_id,
        canonical_media_sku,
        original_device_media_id,
        normalized_device_media_id,
        source,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(normalized_device_media_id, source) DO UPDATE SET
        canonical_media_sku = excluded.canonical_media_sku,
        original_device_media_id = excluded.original_device_media_id`,
    );

    const now = new Date().toISOString();

    const tx = this.db.transaction((items: MediaAliasInput[]) => {
      for (const row of items) {
        const deviceMediaId = requireText(row.device_media_id, 'device_media_id');
        stmt.run(
          randomUUID(),
          requireText(row.canonical_media_sku, 'canonical_media_sku'),
          deviceMediaId,
          normalizeDeviceMediaId(deviceMediaId),
          row.source ? String(row.source).trim() : 'global',
          now,
        );
      }
    });

    tx(rows);

    return { count: rows.length };
  }

  resolveMediaAlias(deviceMediaId: string, source = 'global') {
    const normalized = normalizeDeviceMediaId(requireText(deviceMediaId, 'device_media_id'));

    const resolved = this.db.prepare(
      `SELECT
          a.canonical_media_sku,
          c.display_name,
          c.lane,
          c.allowed_printer_classes_json,
          c.is_active,
          a.source
       FROM eagle_media_aliases a
       JOIN eagle_media_catalog c ON c.canonical_media_sku = a.canonical_media_sku
       WHERE a.normalized_device_media_id = ?
         AND a.source IN (?, 'global')
       ORDER BY CASE WHEN a.source = ? THEN 0 ELSE 1 END
       LIMIT 1`,
    ).get(normalized, source, source) as {
      canonical_media_sku: string;
      display_name: string;
      lane: EagleLane;
      allowed_printer_classes_json: string;
      is_active: 0 | 1;
      source: string;
    } | undefined;

    if (!resolved) {
      return {
        normalized_device_media_id: normalized,
        matched: false,
        canonical_media_sku: null,
      };
    }

    return {
      normalized_device_media_id: normalized,
      matched: true,
      canonical_media_sku: resolved.canonical_media_sku,
      display_name: resolved.display_name,
      lane: resolved.lane,
      allowed_printer_classes: JSON.parse(resolved.allowed_printer_classes_json || '[]'),
      is_active: resolved.is_active === 1,
      source: resolved.source,
    };
  }

  validateJobPackage(manifestInput: JobPackageManifest): JobPackageValidationResult {
    const manifest = manifestInput as Record<string, unknown>;
    const errors: string[] = [];

    const jobId = String(extractManifestField(manifest, 'job_id') ?? '').trim();
    const jobVersion = Number(extractManifestField(manifest, 'job_version'));
    const idempotencyKey = String(extractManifestField(manifest, 'integrity.idempotency_key') ?? '').trim();
    const siteId = String(extractManifestField(manifest, 'production.site_id') ?? '').trim();
    const printerClass = String(extractManifestField(manifest, 'production.printer_class') ?? '').trim() as EaglePrinterClass;
    const targetPrinterId = String(extractManifestField(manifest, 'production.target_printer_id') ?? '').trim();
    const mediaSku = String(extractManifestField(manifest, 'production.media_sku') ?? '').trim();
    const presetId = String(extractManifestField(manifest, 'color_lock.preset_id') ?? '').trim();
    const presetVersion = Number(extractManifestField(manifest, 'color_lock.preset_version'));
    const presetHash = String(
      extractManifestField(manifest, 'color_lock.preset_hash')
        ?? extractManifestField(manifest, 'rip.preset_bundle_hash')
        ?? '',
    ).trim();
    const colorPolicy = String(extractManifestField(manifest, 'color_lock.policy') ?? '').trim();

    if (!jobId) errors.push('job_id is required');
    if (!Number.isInteger(jobVersion) || jobVersion < 1) errors.push('job_version must be >= 1');
    if (!idempotencyKey) errors.push('integrity.idempotency_key is required');
    if (!siteId) errors.push('production.site_id is required');
    if (!printerClass) errors.push('production.printer_class is required');
    if (!mediaSku) errors.push('production.media_sku is required');
    if (!presetId) errors.push('color_lock.preset_id is required');
    if (!Number.isInteger(presetVersion) || presetVersion < 1) errors.push('color_lock.preset_version must be >= 1');
    if (!presetHash) errors.push('color_lock.preset_hash or rip.preset_bundle_hash is required');

    if (colorPolicy !== 'locked') {
      errors.push('color_lock.policy must be "locked"');
    }

    const laneFromMedia = deriveLaneFromMediaSku(mediaSku);
    if (!laneFromMedia) {
      errors.push('production.media_sku must use AQ_MEDIA_* or SOL_MEDIA_* prefix');
    }

    const site = this.db.prepare(
      'SELECT site_id FROM eagle_sites WHERE site_id = ? AND status = \'active\'',
    ).get(siteId) as { site_id: string } | undefined;
    if (!site) {
      errors.push(`site '${siteId}' is not registered or not active`);
    }

    const preset = this.db.prepare(
      `SELECT lane, printer_class, bundle_hash, allowed_media_skus_json
       FROM eagle_preset_bundles
       WHERE preset_id = ? AND version = ? AND status = 'active'`,
    ).get(presetId, presetVersion) as {
      lane: EagleLane;
      printer_class: EaglePrinterClass;
      bundle_hash: string;
      allowed_media_skus_json: string;
    } | undefined;

    if (!preset) {
      errors.push(`active preset bundle not found for ${presetId} v${presetVersion}`);
    } else {
      if (preset.bundle_hash !== presetHash) {
        errors.push(`preset hash mismatch: expected ${preset.bundle_hash}, got ${presetHash}`);
      }

      if (preset.printer_class !== printerClass) {
        errors.push(`printer_class mismatch: preset ${preset.printer_class} vs job ${printerClass}`);
      }

      if (laneFromMedia && preset.lane !== laneFromMedia) {
        errors.push(`lane mismatch: preset ${preset.lane} vs media lane ${laneFromMedia}`);
      }

      const allowedMedia = new Set<string>(JSON.parse(preset.allowed_media_skus_json || '[]'));
      if (!allowedMedia.has(mediaSku)) {
        errors.push(`media '${mediaSku}' not allowed by preset bundle ${presetId} v${presetVersion}`);
      }
    }

    if (laneFromMedia) {
      const allowRow = this.db.prepare(
        `SELECT 1 as ok
         FROM eagle_lane_class_media_allowlist
         WHERE lane = ? AND printer_class = ? AND canonical_media_sku = ?
         LIMIT 1`,
      ).get(laneFromMedia, printerClass, mediaSku) as { ok: number } | undefined;

      if (!allowRow) {
        errors.push(`media '${mediaSku}' is not lane/class approved for ${laneFromMedia}/${printerClass}`);
      }
    }

    if (targetPrinterId) {
      const printer = this.db.prepare(
        `SELECT site_id, lane, printer_class, enabled
         FROM eagle_site_printers
         WHERE printer_id = ?`,
      ).get(targetPrinterId) as {
        site_id: string;
        lane: EagleLane;
        printer_class: EaglePrinterClass;
        enabled: 0 | 1;
      } | undefined;

      if (!printer) {
        errors.push(`target printer '${targetPrinterId}' not found`);
      } else {
        if (printer.site_id !== siteId) errors.push(`target printer site mismatch (${printer.site_id} != ${siteId})`);
        if (printer.enabled !== 1) errors.push(`target printer '${targetPrinterId}' is disabled`);
        if (printer.printer_class !== printerClass) {
          errors.push(`target printer class mismatch (${printer.printer_class} != ${printerClass})`);
        }
        if (laneFromMedia && printer.lane !== laneFromMedia) {
          errors.push(`target printer lane mismatch (${printer.lane} != ${laneFromMedia})`);
        }
      }
    }

    const existingByIdempotency = this.db.prepare(
      'SELECT job_id, job_version FROM eagle_job_packages WHERE idempotency_key = ?',
    ).get(idempotencyKey) as { job_id: string; job_version: number } | undefined;

    if (existingByIdempotency && (existingByIdempotency.job_id !== jobId || existingByIdempotency.job_version !== jobVersion)) {
      errors.push(
        `idempotency_key already used by ${existingByIdempotency.job_id} v${existingByIdempotency.job_version}`,
      );
    }

    if (errors.length > 0 || !laneFromMedia) {
      return { ok: false, errors };
    }

    return {
      ok: true,
      errors,
      normalized: {
        job_id: jobId,
        job_version: jobVersion,
        idempotency_key: idempotencyKey,
        account_id: String(extractManifestField(manifest, 'tenant.account_id') ?? '').trim() || null,
        project_id: String(extractManifestField(manifest, 'tenant.project_id') ?? '').trim() || null,
        site_id: siteId,
        lane: laneFromMedia,
        printer_class: printerClass,
        target_printer_id: targetPrinterId || null,
        media_sku: mediaSku,
        preset_id: presetId,
        preset_version: presetVersion,
        preset_hash: presetHash,
      },
    };
  }

  sealJobPackage(manifestInput: JobPackageManifest, actorId?: string) {
    const validation = this.validateJobPackage(manifestInput);
    if (!validation.ok || !validation.normalized) {
      throw new Error(`job package validation failed: ${validation.errors.join('; ')}`);
    }

    const manifestCanonical = canonicalize(manifestInput as unknown as object);
    const manifestHash = toSha256(manifestCanonical);
    const providedManifestHash = String(extractManifestField(manifestInput as Record<string, unknown>, 'integrity.manifest_hash') ?? '').trim();

    if (providedManifestHash && providedManifestHash !== manifestHash) {
      throw new Error(`manifest hash mismatch: expected ${manifestHash}, got ${providedManifestHash}`);
    }

    const existing = this.db.prepare(
      `SELECT *
       FROM eagle_job_packages
       WHERE job_id = ? AND job_version = ?`,
    ).get(validation.normalized.job_id, validation.normalized.job_version) as
      | {
          eagle_job_package_id: string;
          manifest_hash: string;
        }
      | undefined;

    if (existing) {
      if (existing.manifest_hash === manifestHash) {
        return this.getJobPackage(validation.normalized.job_id, validation.normalized.job_version);
      }
      throw new Error(`job package already exists with different manifest hash for ${validation.normalized.job_id} v${validation.normalized.job_version}`);
    }

    const now = new Date().toISOString();
    const manifestSignature = String(extractManifestField(manifestInput as Record<string, unknown>, 'integrity.signature') ?? '').trim();

    this.db.prepare(
      `INSERT INTO eagle_job_packages (
        eagle_job_package_id,
        job_id,
        job_version,
        idempotency_key,
        account_id,
        project_id,
        site_id,
        lane,
        printer_class,
        target_printer_id,
        media_sku,
        preset_id,
        preset_version,
        preset_hash,
        manifest_json,
        manifest_hash,
        manifest_signature,
        status,
        created_by,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SEALED', ?, ?, ?)`,
    ).run(
      randomUUID(),
      validation.normalized.job_id,
      validation.normalized.job_version,
      validation.normalized.idempotency_key,
      validation.normalized.account_id,
      validation.normalized.project_id,
      validation.normalized.site_id,
      validation.normalized.lane,
      validation.normalized.printer_class,
      validation.normalized.target_printer_id,
      validation.normalized.media_sku,
      validation.normalized.preset_id,
      validation.normalized.preset_version,
      validation.normalized.preset_hash,
      manifestCanonical,
      manifestHash,
      manifestSignature || null,
      actorId ?? null,
      now,
      now,
    );

    this.logger.info(
      {
        job_id: validation.normalized.job_id,
        job_version: validation.normalized.job_version,
        manifest_hash: manifestHash,
      },
      'Sealed EFOS job package',
    );

    return this.getJobPackage(validation.normalized.job_id, validation.normalized.job_version);
  }

  getJobPackage(jobId: string, jobVersion: number) {
    return this.db.prepare(
      `SELECT *
       FROM eagle_job_packages
       WHERE job_id = ? AND job_version = ?`,
    ).get(jobId, jobVersion);
  }

  listJobPackages(filter?: EagleJobPackageFilter): {
    job_packages: Array<Record<string, unknown>>;
    total: number;
    limit: number;
    offset: number;
  } {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    const jobId = filter?.job_id ? String(filter.job_id).trim() : '';
    if (jobId) {
      where.push('job_id = ?');
      params.push(jobId);
    }

    const status = filter?.status ? String(filter.status).trim() : '';
    if (status) {
      where.push('status = ?');
      params.push(status);
    }

    const siteId = filter?.site_id ? String(filter.site_id).trim() : '';
    if (siteId) {
      where.push('site_id = ?');
      params.push(siteId);
    }

    const lane = filter?.lane ? String(filter.lane).trim() : '';
    if (lane) {
      where.push('lane = ?');
      params.push(lane);
    }

    const printerClass = filter?.printer_class ? String(filter.printer_class).trim() : '';
    if (printerClass) {
      where.push('printer_class = ?');
      params.push(printerClass);
    }

    const targetPrinterId = filter?.target_printer_id ? String(filter.target_printer_id).trim() : '';
    if (targetPrinterId) {
      where.push('target_printer_id = ?');
      params.push(targetPrinterId);
    }

    const mediaSku = filter?.media_sku ? String(filter.media_sku).trim() : '';
    if (mediaSku) {
      where.push('media_sku = ?');
      params.push(mediaSku);
    }

    const presetId = filter?.preset_id ? String(filter.preset_id).trim() : '';
    if (presetId) {
      where.push('preset_id = ?');
      params.push(presetId);
    }

    const accountId = filter?.account_id ? String(filter.account_id).trim() : '';
    if (accountId) {
      where.push('account_id = ?');
      params.push(accountId);
    }

    const projectId = filter?.project_id ? String(filter.project_id).trim() : '';
    if (projectId) {
      where.push('project_id = ?');
      params.push(projectId);
    }

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_job_packages
       WHERE ${where.join(' AND ')}`,
    ).get(...params) as { cnt: number } | undefined;

    const limitRaw = Number(filter?.limit ?? 50);
    const offsetRaw = Number(filter?.offset ?? 0);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;

    const jobPackages = this.db.prepare(
      `SELECT
         job_id,
         job_version,
         idempotency_key,
         account_id,
         project_id,
         site_id,
         lane,
         printer_class,
         target_printer_id,
         media_sku,
         preset_id,
         preset_version,
         preset_hash,
         manifest_hash,
         manifest_signature,
         status,
         created_by,
         created_at,
         updated_at
       FROM eagle_job_packages
       WHERE ${where.join(' AND ')}
       ORDER BY updated_at DESC, created_at DESC
       LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      job_packages: jobPackages,
      total: Number(countRow?.cnt ?? 0),
      limit,
      offset,
    };
  }

  executePackagePull(params: EaglePackagePullInput): {
    completed: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    artifacts: Array<Record<string, unknown>>;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;

    this.requireJobPackageExists(jobId, jobVersion);

    const pkg = this.db.prepare(
      `SELECT manifest_hash, manifest_signature
       FROM eagle_job_packages
       WHERE job_id = ? AND job_version = ?`,
    ).get(jobId, jobVersion) as {
      manifest_hash: string;
      manifest_signature: string | null;
    } | undefined;
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }

    const packageManifestHash = normalizeSha256(requireText(pkg.manifest_hash, 'job_package.manifest_hash'));
    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `pull:${jobId}:${jobVersion}:${packageManifestHash}`;
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;
    const manifestUri = params.manifest_uri && String(params.manifest_uri).trim().length > 0
      ? String(params.manifest_uri).trim()
      : `manifest://job/${jobId}/v${jobVersion}/manifest.json`;

    if (params.manifest_hash && String(params.manifest_hash).trim()) {
      const providedManifestHash = normalizeSha256(String(params.manifest_hash));
      if (providedManifestHash !== packageManifestHash) {
        return {
          completed: false,
          warnings: [`manifest hash mismatch for package pull (${providedManifestHash} != ${packageManifestHash})`],
          stage_run: null,
          artifacts: [],
          summary: {
            job_id: jobId,
            job_version: jobVersion,
            manifest_hash: packageManifestHash,
            idempotency_key: idempotencyKey,
            idempotent: false,
          },
        };
      }
    }

    const packageSignature = pkg.manifest_signature ? String(pkg.manifest_signature).trim() : '';
    if (params.manifest_signature && String(params.manifest_signature).trim() && packageSignature) {
      const providedSignature = String(params.manifest_signature).trim();
      if (providedSignature !== packageSignature) {
        return {
          completed: false,
          warnings: ['manifest signature mismatch for package pull'],
          stage_run: null,
          artifacts: [],
          summary: {
            job_id: jobId,
            job_version: jobVersion,
            manifest_hash: packageManifestHash,
            idempotency_key: idempotencyKey,
            idempotent: false,
          },
        };
      }
    }

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        completed: true,
        warnings: [],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_100_PACKAGE_PULL'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          manifest_hash: packageManifestHash,
          manifest_uri: manifestUri,
          idempotency_key: idempotencyKey,
          idempotent: true,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        completed: false,
        warnings: [`package pull stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_100_PACKAGE_PULL'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          manifest_hash: packageManifestHash,
          manifest_uri: manifestUri,
          idempotency_key: idempotencyKey,
          idempotent: true,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_100_PACKAGE_PULL',
        idempotency_key: idempotencyKey,
        worker_id: workerId,
        input: {
          manifest_hash: packageManifestHash,
          manifest_uri: manifestUri,
          source: 'worker_package_pull',
        },
      });
    }

    const warnings: string[] = [];
    const artifacts: EaglePipelineArtifactInput[] = [
      {
        artifact_type: 'manifest',
        artifact_uri: manifestUri,
        artifact_hash: packageManifestHash,
        metadata: {
          source: 'worker_package_pull',
          worker_id: workerId,
        },
      },
    ];
    const prefetched = Array.isArray(params.prefetch_artifacts) ? params.prefetch_artifacts : [];
    for (const item of prefetched) {
      if (!item || typeof item !== 'object') continue;
      const artifactUri = String(item.artifact_uri ?? '').trim();
      if (!artifactUri) continue;
      const artifactType = String(item.artifact_type ?? 'other').trim() as EaglePipelineArtifactInput['artifact_type'];
      let artifactHash: string | undefined;
      if (item.artifact_hash && String(item.artifact_hash).trim().length > 0) {
        try {
          artifactHash = normalizeSha256(String(item.artifact_hash));
        } catch (err: any) {
          warnings.push(`prefetch artifact hash ignored for '${artifactUri}': ${String(err?.message ?? err)}`);
        }
      }
      artifacts.push({
        artifact_type: artifactType,
        artifact_uri: artifactUri,
        artifact_hash: artifactHash,
        metadata: item.metadata && typeof item.metadata === 'object' ? item.metadata : undefined,
      });
    }

    const pulledAt = new Date().toISOString();
    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: idempotencyKey,
      output: {
        manifest_hash: packageManifestHash,
        manifest_uri: manifestUri,
        pulled_at: pulledAt,
      },
      artifacts,
    });

    return {
      completed: true,
      warnings,
      stage_run: completed.stage_run,
      artifacts: completed.artifacts,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        manifest_hash: packageManifestHash,
        manifest_uri: manifestUri,
        idempotency_key: idempotencyKey,
        pulled_at: pulledAt,
        idempotent: false,
      },
    };
  }

  executeValidateAndLock(params: EagleValidateLockInput): {
    completed: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const warnings: string[] = [];

    this.requireJobPackageExists(jobId, jobVersion);

    const pkg = this.db.prepare(
      `SELECT manifest_json, manifest_hash, manifest_signature, status
       FROM eagle_job_packages
       WHERE job_id = ? AND job_version = ?`,
    ).get(jobId, jobVersion) as {
      manifest_json: string;
      manifest_hash: string;
      manifest_signature: string | null;
      status: string;
    } | undefined;
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }
    if (pkg.status === 'FAILED' || pkg.status === 'CANCELED') {
      return {
        completed: false,
        warnings: [`job package '${jobId}' v${jobVersion} has terminal status '${pkg.status}'`],
        stage_run: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotent: false,
        },
      };
    }

    const manifestHash = normalizeSha256(requireText(pkg.manifest_hash, 'job_package.manifest_hash'));
    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `lock:${jobId}:${jobVersion}:${manifestHash}`;
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        completed: true,
        warnings: [],
        stage_run: existing,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          validation_result: 'ok',
          idempotent: true,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        completed: false,
        warnings: [`validate/lock stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          idempotent: true,
        },
      };
    }

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_110_VALIDATE_AND_LOCK');
    } catch (err: any) {
      return {
        completed: false,
        warnings: [String(err?.message ?? err)],
        stage_run: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          idempotent: false,
        },
      };
    }

    const requireManifestSignature = params.require_manifest_signature
      ?? parseEnvFlag('EAGLE_REQUIRE_MANIFEST_SIGNATURE', true);
    const manifestSignature = pkg.manifest_signature ? String(pkg.manifest_signature).trim() : '';
    const verifyKey = String(process.env.EAGLE_MANIFEST_VERIFY_PUBKEY ?? '').trim();

    if (requireManifestSignature && !manifestSignature) {
      return {
        completed: false,
        warnings: ['manifest signature is required by validate/lock policy'],
        stage_run: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          idempotent: false,
        },
      };
    }
    if (manifestSignature && verifyKey) {
      const signatureOk = EagleEfosService.verifyEd25519Signature(manifestHash, manifestSignature, verifyKey);
      if (!signatureOk) {
        return {
          completed: false,
          warnings: ['manifest signature verification failed during validate/lock'],
          stage_run: null,
          summary: {
            job_id: jobId,
            job_version: jobVersion,
            idempotency_key: idempotencyKey,
            manifest_hash: manifestHash,
            idempotent: false,
          },
        };
      }
    } else if (manifestSignature && !verifyKey) {
      if (requireManifestSignature) {
        return {
          completed: false,
          warnings: ['manifest signature verification key (EAGLE_MANIFEST_VERIFY_PUBKEY) is not configured; cannot verify required signature'],
          stage_run: null,
          summary: {
            job_id: jobId,
            job_version: jobVersion,
            idempotency_key: idempotencyKey,
            manifest_hash: manifestHash,
            idempotent: false,
          },
        };
      }
      warnings.push('manifest signature present but EAGLE_MANIFEST_VERIFY_PUBKEY is not configured; signature verification skipped');
    }

    let manifest: Record<string, unknown>;
    try {
      manifest = JSON.parse(pkg.manifest_json);
    } catch {
      return {
        completed: false,
        warnings: ['job package manifest_json is invalid'],
        stage_run: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          idempotent: false,
        },
      };
    }

    const validation = this.validateJobPackage(manifest);
    if (!validation.ok || !validation.normalized) {
      return {
        completed: false,
        warnings: validation.errors,
        stage_run: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          manifest_hash: manifestHash,
          validation_result: 'failed',
          idempotent: false,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_110_VALIDATE_AND_LOCK',
        idempotency_key: idempotencyKey,
        worker_id: workerId,
        input: {
          source: 'worker_validate_lock',
          manifest_hash: manifestHash,
        },
      });
    }

    const validatedAt = new Date().toISOString();
    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: idempotencyKey,
      output: {
        validation_result: 'ok',
        validated_at: validatedAt,
        source: 'worker_validate_lock',
        preset_id: validation.normalized.preset_id,
        preset_version: validation.normalized.preset_version,
        preset_hash: validation.normalized.preset_hash,
      },
    });

    return {
      completed: true,
      warnings,
      stage_run: completed.stage_run,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        idempotency_key: idempotencyKey,
        manifest_hash: manifestHash,
        validated_at: validatedAt,
        validation_result: 'ok',
        idempotent: false,
      },
    };
  }

  executeQcGate(params: EagleQcGateInput): {
    completed: boolean;
    warnings: string[];
    qc_record: Record<string, unknown> | null;
    stage_run: Record<string, unknown> | null;
    auto_exception_request: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `qc:${jobId}:${jobVersion}`;

    this.requireJobPackageExists(jobId, jobVersion);

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_160_QC_GATE');
    } catch (err: any) {
      const warning = String(err?.message ?? err);
      return {
        completed: false,
        warnings: [warning],
        qc_record: null,
        stage_run: null,
        auto_exception_request: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          qc_result: String(params.qc_result ?? '').trim().toUpperCase() || null,
          idempotent: false,
        },
      };
    }

    const existingStage = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existingStage && (existingStage.status === 'succeeded' || existingStage.status === 'skipped')) {
      const output = this.parseJsonObject(existingStage.output_json);
      const qcRecordId = String(output.qc_record_id ?? '').trim();
      const qcRecord = qcRecordId
        ? this.db.prepare(
          `SELECT *
           FROM eagle_qc_records
           WHERE qc_record_id = ?`,
        ).get(qcRecordId) as Record<string, unknown> | undefined
        : undefined;

      let autoExceptionRequest: Record<string, unknown> | null = null;
      if (String(qcRecord?.qc_result ?? '').trim().toUpperCase() === 'FAIL') {
        autoExceptionRequest = this.db.prepare(
          `SELECT *
           FROM eagle_exception_requests
           WHERE job_id = ? AND job_version = ? AND reason_code = 'EXC_REPRINT_QC_FAIL'
           ORDER BY created_at DESC
           LIMIT 1`,
        ).get(jobId, jobVersion) as Record<string, unknown> | null;
      }

      return {
        completed: true,
        warnings: [],
        qc_record: qcRecord ?? null,
        stage_run: existingStage,
        auto_exception_request: autoExceptionRequest,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          qc_record_id: qcRecord?.qc_record_id ?? (qcRecordId || null),
          qc_result: qcRecord?.qc_result ?? output.qc_result ?? null,
          idempotency_key: idempotencyKey,
          idempotent: true,
        },
      };
    }

    if (existingStage && existingStage.status === 'failed') {
      return {
        completed: false,
        warnings: [`qc gate stage is failed for idempotency_key '${idempotencyKey}'; manual retry required`],
        qc_record: null,
        stage_run: existingStage,
        auto_exception_request: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          idempotency_key: idempotencyKey,
          idempotent: true,
        },
      };
    }

    const qcResult = this.recordQcRecord({
      ...params,
      job_id: jobId,
      job_version: jobVersion,
      operator_id: params.operator_id ?? params.worker_id ?? null,
      idempotency_key: idempotencyKey,
    });

    const completed = Boolean(qcResult.stage_run && qcResult.stage_run.status === 'succeeded');
    return {
      completed,
      warnings: qcResult.warnings,
      qc_record: qcResult.qc_record ?? null,
      stage_run: qcResult.stage_run,
      auto_exception_request: qcResult.auto_exception_request,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        qc_record_id: qcResult.qc_record?.qc_record_id ?? null,
        qc_result: qcResult.qc_record?.qc_result ?? null,
        idempotency_key: idempotencyKey,
        idempotent: false,
      },
    };
  }

  recordQcRecord(params: EagleQcRecordInput): EagleQcRecordResult {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const qcResult = String(params.qc_result ?? '').trim().toUpperCase();
    if (qcResult !== 'PASS' && qcResult !== 'FAIL') {
      throw new Error(`qc_result must be PASS or FAIL`);
    }

    const pkg = this.getJobPackage(jobId, jobVersion) as
      | {
          job_id: string;
          job_version: number;
          target_printer_id: string | null;
          media_sku: string;
        }
      | undefined;
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }

    const reasonCodes = normalizeSet(
      Array.isArray(params.reason_codes) ? params.reason_codes : [],
    );
    const operatorId = params.operator_id ? String(params.operator_id).trim() : null;
    const printerId = params.printer_id ? String(params.printer_id).trim() : (pkg.target_printer_id ?? null);
    const mediaSku = params.media_sku ? String(params.media_sku).trim() : pkg.media_sku;
    const notes = params.notes && String(params.notes).trim()
      ? String(params.notes).trim()
      : null;
    const now = new Date().toISOString();
    const qcRecordId = randomUUID();

    this.db.prepare(
      `INSERT INTO eagle_qc_records (
        qc_record_id,
        job_id,
        job_version,
        operator_id,
        printer_id,
        media_sku,
        qc_result,
        reason_codes_json,
        notes,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      qcRecordId,
      jobId,
      jobVersion,
      operatorId,
      printerId,
      mediaSku,
      qcResult,
      reasonCodes.length > 0 ? JSON.stringify(reasonCodes) : null,
      notes,
      now,
    );

    const qcRecord = this.db.prepare(
      `SELECT *
       FROM eagle_qc_records
       WHERE qc_record_id = ?`,
    ).get(qcRecordId) as Record<string, unknown>;

    const warnings: string[] = [];
    const stageIdempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `qc:${jobId}:${jobVersion}`;
    let stageRun: Record<string, unknown> | null = null;
    let canRunStage = true;

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_160_QC_GATE');
    } catch (err: any) {
      canRunStage = false;
      warnings.push(String(err?.message ?? err));
    }

    if (canRunStage) {
      const existing = this.getPipelineStageRunByIdempotencyKey(stageIdempotencyKey);

      if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
        stageRun = existing;
      } else if (existing && existing.status === 'failed') {
        warnings.push(
          `qc gate stage is failed for idempotency_key '${stageIdempotencyKey}'; manual retry required`,
        );
      } else {
        if (!existing) {
          this.startPipelineStage({
            job_id: jobId,
            job_version: jobVersion,
            stage_name: 'JOB_160_QC_GATE',
            idempotency_key: stageIdempotencyKey,
            worker_id: operatorId,
            input: {
              qc_record_id: qcRecordId,
              qc_result: qcResult,
              operator_id: operatorId,
              printer_id: printerId,
              media_sku: mediaSku,
            },
          });
        }

        const completed = this.completePipelineStage({
          job_id: jobId,
          job_version: jobVersion,
          stage_name: 'JOB_160_QC_GATE',
          idempotency_key: stageIdempotencyKey,
          output: {
            qc_record_id: qcRecordId,
            qc_result: qcResult,
            reason_codes: reasonCodes,
            notes,
          },
          artifacts: [
            {
              artifact_type: 'qc_evidence',
              artifact_uri: `qc://records/${qcRecordId}`,
              metadata: {
                operator_id: operatorId,
                printer_id: printerId,
                media_sku: mediaSku,
                qc_result: qcResult,
              },
            },
          ],
        });
        stageRun = completed.stage_run;
      }
    }

    let autoExceptionRequest: Record<string, unknown> | null = null;
    if (qcResult === 'FAIL') {
      autoExceptionRequest = this.createExceptionRequest({
        job_id: jobId,
        job_version: jobVersion,
        reason_code: 'EXC_REPRINT_QC_FAIL',
        requested_by: operatorId,
        details: {
          source: 'qc_gate_auto',
          qc_record_id: qcRecordId,
          qc_result: qcResult,
          reason_codes: reasonCodes,
          notes,
          printer_id: printerId,
          media_sku: mediaSku,
        },
      });
    }

    return {
      qc_record: qcRecord,
      stage_run: stageRun,
      auto_exception_request: autoExceptionRequest,
      warnings,
    };
  }

  listQcRecords(filter?: EagleQcRecordsFilter): {
    records: Array<Record<string, unknown>>;
    total: number;
    limit: number;
    offset: number;
  } {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    const jobId = filter?.job_id ? String(filter.job_id).trim() : '';
    if (jobId) {
      where.push('job_id = ?');
      params.push(jobId);
    }

    const jobVersion = Number(filter?.job_version);
    if (Number.isInteger(jobVersion) && jobVersion > 0) {
      where.push('job_version = ?');
      params.push(jobVersion);
    }

    const operatorId = filter?.operator_id ? String(filter.operator_id).trim() : '';
    if (operatorId) {
      where.push('operator_id = ?');
      params.push(operatorId);
    }

    const printerId = filter?.printer_id ? String(filter.printer_id).trim() : '';
    if (printerId) {
      where.push('printer_id = ?');
      params.push(printerId);
    }

    const mediaSku = filter?.media_sku ? String(filter.media_sku).trim() : '';
    if (mediaSku) {
      where.push('media_sku = ?');
      params.push(mediaSku);
    }

    const qcResult = filter?.qc_result ? String(filter.qc_result).trim().toUpperCase() : '';
    if (qcResult) {
      where.push('qc_result = ?');
      params.push(qcResult);
    }

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_qc_records
       WHERE ${where.join(' AND ')}`,
    ).get(...params) as { cnt: number } | undefined;

    const limitRaw = Number(filter?.limit ?? 50);
    const offsetRaw = Number(filter?.offset ?? 0);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;

    const records = this.db.prepare(
      `SELECT *
       FROM eagle_qc_records
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      records,
      total: Number(countRow?.cnt ?? 0),
      limit,
      offset,
    };
  }

  executeExceptionCreate(params: EagleExceptionCreateInput): {
    completed: boolean;
    warnings: string[];
    exception_request: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const reasonCode = requireText(params.reason_code, 'reason_code');
    const requestedBy = params.requested_by
      ? String(params.requested_by).trim()
      : (params.worker_id ? String(params.worker_id).trim() : null);
    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `exception_create:${jobId}:${jobVersion}:${reasonCode}`;

    try {
      this.requireJobPackageExists(jobId, jobVersion);
    } catch (err: any) {
      return {
        completed: false,
        warnings: [String(err?.message ?? err)],
        exception_request: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          reason_code: reasonCode,
          idempotency_key: idempotencyKey,
          idempotent: false,
        },
      };
    }

    const existingByKey = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = ?
         AND reason_code = ?
       ORDER BY created_at DESC`,
    ).all(jobId, jobVersion, reasonCode) as Array<Record<string, unknown>>;

    for (const row of existingByKey) {
      const details = this.parseJsonObject(row.details_json);
      const existingKey = String(details.exception_create_idempotency_key ?? '').trim();
      if (existingKey && existingKey === idempotencyKey) {
        return {
          completed: true,
          warnings: [],
          exception_request: row,
          summary: {
            job_id: jobId,
            job_version: jobVersion,
            reason_code: reasonCode,
            exception_id: row.exception_id ?? null,
            status: row.status ?? null,
            idempotency_key: idempotencyKey,
            idempotent: true,
          },
        };
      }
    }

    const details = params.details && typeof params.details === 'object'
      ? { ...params.details }
      : {};
    details.exception_create_idempotency_key = idempotencyKey;

    let created = this.createExceptionRequest({
      job_id: jobId,
      job_version: jobVersion,
      reason_code: reasonCode,
      requested_by: requestedBy,
      details,
    });

    const createdDetails = this.parseJsonObject(created.details_json);
    const createdKey = String(createdDetails.exception_create_idempotency_key ?? '').trim();
    if (!createdKey || createdKey !== idempotencyKey) {
      createdDetails.exception_create_idempotency_key = idempotencyKey;
      this.db.prepare(
        `UPDATE eagle_exception_requests
         SET details_json = ?
         WHERE exception_id = ?`,
      ).run(
        JSON.stringify(createdDetails),
        String(created.exception_id),
      );
      const refreshed = this.db.prepare(
        `SELECT *
         FROM eagle_exception_requests
         WHERE exception_id = ?`,
      ).get(String(created.exception_id)) as Record<string, unknown> | undefined;
      if (refreshed) {
        created = refreshed;
      }
    }

    return {
      completed: true,
      warnings: [],
      exception_request: created,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        reason_code: reasonCode,
        exception_id: created.exception_id ?? null,
        status: created.status ?? null,
        idempotency_key: idempotencyKey,
        idempotent: false,
      },
    };
  }

  createExceptionRequest(params: EagleExceptionRequestInput): Record<string, unknown> {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const reasonCode = requireText(params.reason_code, 'reason_code');

    const pkg = this.getJobPackage(jobId, jobVersion);
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }

    const existing = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE job_id = ? AND job_version = ? AND reason_code = ? AND status = 'pending'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(jobId, jobVersion, reasonCode) as Record<string, unknown> | undefined;
    if (existing) {
      return existing;
    }

    const exceptionId = randomUUID();
    const now = new Date().toISOString();
    const requestedBy = params.requested_by ? String(params.requested_by).trim() : null;
    const details = params.details && typeof params.details === 'object'
      ? params.details
      : null;

    this.db.prepare(
      `INSERT INTO eagle_exception_requests (
        exception_id,
        job_id,
        job_version,
        reason_code,
        details_json,
        status,
        requested_by,
        created_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).run(
      exceptionId,
      jobId,
      jobVersion,
      reasonCode,
      details ? JSON.stringify(details) : null,
      requestedBy,
      now,
    );

    return this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE exception_id = ?`,
    ).get(exceptionId) as Record<string, unknown>;
  }

  listExceptionRequests(filter?: EagleExceptionRequestFilter): {
    exceptions: Array<Record<string, unknown>>;
    total: number;
    limit: number;
    offset: number;
  } {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    const jobId = filter?.job_id ? String(filter.job_id).trim() : '';
    if (jobId) {
      where.push('job_id = ?');
      params.push(jobId);
    }

    const jobVersion = Number(filter?.job_version);
    if (Number.isInteger(jobVersion) && jobVersion > 0) {
      where.push('job_version = ?');
      params.push(jobVersion);
    }

    const status = filter?.status ? String(filter.status).trim() : '';
    if (status) {
      where.push('status = ?');
      params.push(status);
    }

    const reasonCode = filter?.reason_code ? String(filter.reason_code).trim() : '';
    if (reasonCode) {
      where.push('reason_code = ?');
      params.push(reasonCode);
    }

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_exception_requests
       WHERE ${where.join(' AND ')}`,
    ).get(...params) as { cnt: number } | undefined;

    const limitRaw = Number(filter?.limit ?? 50);
    const offsetRaw = Number(filter?.offset ?? 0);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;

    const exceptions = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      exceptions,
      total: Number(countRow?.cnt ?? 0),
      limit,
      offset,
    };
  }

  executeExceptionResolution(params: EagleExceptionResolveInput): {
    completed: boolean;
    warnings: string[];
    exception_request: Record<string, unknown> | null;
    reprint_job_package: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const exceptionId = requireText(params.exception_id, 'exception_id');
    const resolution = String(params.resolution ?? '').trim();
    if (resolution !== 'approved' && resolution !== 'denied' && resolution !== 'applied') {
      throw new Error(`resolution must be approved, denied, or applied`);
    }

    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `exception_resolve:${exceptionId}:${resolution}:${params.apply_reprint === true ? 'apply' : 'noapply'}`;

    const row = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE exception_id = ?`,
    ).get(exceptionId) as {
      exception_id: string;
      job_id: string;
      job_version: number;
      status: 'pending' | 'approved' | 'denied' | 'applied';
      details_json: string | null;
    } | undefined;

    if (!row) {
      return {
        completed: false,
        warnings: [`exception request '${exceptionId}' not found`],
        exception_request: null,
        reprint_job_package: null,
        summary: {
          exception_id: exceptionId,
          resolution,
          idempotency_key: idempotencyKey,
          idempotent: false,
        },
      };
    }

    const details = row.details_json ? this.parseJsonObject(row.details_json) : {};
    const storedIdempotencyKey = String(details.resolution_idempotency_key ?? '').trim();
    const resolvedReprintJobId = String(details.reprint_job_id ?? '').trim();
    const resolvedReprintVersion = Number(details.reprint_job_version);
    const resolvedReprint = (
      resolvedReprintJobId
      && Number.isInteger(resolvedReprintVersion)
      && resolvedReprintVersion > 0
    )
      ? (this.getJobPackage(resolvedReprintJobId, resolvedReprintVersion) as Record<string, unknown> | null)
      : null;

    if (storedIdempotencyKey && storedIdempotencyKey === idempotencyKey && row.status !== 'pending') {
      const exceptionRequest = this.db.prepare(
        `SELECT *
         FROM eagle_exception_requests
         WHERE exception_id = ?`,
      ).get(exceptionId) as Record<string, unknown> | undefined;
      return {
        completed: true,
        warnings: [],
        exception_request: exceptionRequest ?? null,
        reprint_job_package: resolvedReprint,
        summary: {
          exception_id: exceptionId,
          resolution: row.status,
          idempotency_key: idempotencyKey,
          idempotent: true,
          reprint_job_id: resolvedReprint?.job_id ?? null,
          reprint_job_version: resolvedReprint?.job_version ?? null,
        },
      };
    }

    if ((row.status === 'denied' || row.status === 'applied') && storedIdempotencyKey !== idempotencyKey) {
      return {
        completed: false,
        warnings: [`exception request '${exceptionId}' is already ${row.status}`],
        exception_request: row as unknown as Record<string, unknown>,
        reprint_job_package: resolvedReprint,
        summary: {
          exception_id: exceptionId,
          resolution: row.status,
          idempotency_key: idempotencyKey,
          idempotent: false,
          reprint_job_id: resolvedReprint?.job_id ?? null,
          reprint_job_version: resolvedReprint?.job_version ?? null,
        },
      };
    }

    const resolvedBy = params.resolved_by
      ? String(params.resolved_by).trim()
      : (params.worker_id ? String(params.worker_id).trim() : null);
    const resolved = this.resolveExceptionRequest({
      exception_id: exceptionId,
      resolution,
      apply_reprint: params.apply_reprint ?? false,
      notes: params.notes ?? null,
      resolved_by: resolvedBy,
      idempotency_key: idempotencyKey,
    });

    return {
      completed: true,
      warnings: [],
      exception_request: resolved.exception_request,
      reprint_job_package: resolved.reprint_job_package ?? null,
      summary: {
        exception_id: exceptionId,
        resolution: resolved.exception_request?.status ?? resolution,
        idempotency_key: idempotencyKey,
        idempotent: false,
        reprint_job_id: resolved.reprint_job_package?.job_id ?? null,
        reprint_job_version: resolved.reprint_job_package?.job_version ?? null,
      },
    };
  }

  resolveExceptionRequest(params: {
    exception_id: string;
    resolution: 'approved' | 'denied' | 'applied';
    resolved_by?: string | null;
    notes?: string | null;
    apply_reprint?: boolean;
    idempotency_key?: string | null;
  }): {
    exception_request: Record<string, unknown>;
    reprint_job_package?: Record<string, unknown> | null;
  } {
    const exceptionId = requireText(params.exception_id, 'exception_id');
    const resolution = String(params.resolution).trim();
    if (resolution !== 'approved' && resolution !== 'denied' && resolution !== 'applied') {
      throw new Error(`resolution must be approved, denied, or applied`);
    }

    const row = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE exception_id = ?`,
    ).get(exceptionId) as {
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
    } | undefined;

    if (!row) {
      throw new Error(`exception request '${exceptionId}' not found`);
    }

    if (row.status === 'denied' || row.status === 'applied') {
      throw new Error(`exception request '${exceptionId}' is already ${row.status}`);
    }
    if (row.status === 'pending' && resolution === 'applied') {
      throw new Error(`exception request '${exceptionId}' must be approved before applied`);
    }

    const now = new Date().toISOString();
    const resolvedBy = params.resolved_by ? String(params.resolved_by).trim() : null;
    const resolutionIdempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : null;
    const notes = params.notes && String(params.notes).trim()
      ? String(params.notes).trim()
      : null;
    let details: Record<string, unknown> = {};
    if (row.details_json) {
      try {
        details = JSON.parse(row.details_json);
      } catch {
        details = {};
      }
    }
    if (notes) {
      details.resolution_notes = notes;
    }
    if (resolutionIdempotencyKey) {
      details.resolution_idempotency_key = resolutionIdempotencyKey;
    }

    let finalStatus: 'approved' | 'denied' | 'applied' = resolution;
    let reprintJobPackage: Record<string, unknown> | null = null;
    const shouldCreateReprint = params.apply_reprint === true && (resolution === 'approved' || resolution === 'applied');
    if (shouldCreateReprint) {
      reprintJobPackage = this.createReprintJobPackageFromException(row, resolvedBy ?? null);
      details.reprint_job_id = reprintJobPackage.job_id;
      details.reprint_job_version = reprintJobPackage.job_version;
      details.reprint_created_at = now;
      finalStatus = 'applied';
    }

    const approvedBy = (finalStatus === 'approved' || finalStatus === 'applied')
      ? (resolvedBy ?? row.approved_by ?? null)
      : row.approved_by;

    this.db.prepare(
      `UPDATE eagle_exception_requests
       SET status = ?, approved_by = ?, details_json = ?, resolved_at = ?
       WHERE exception_id = ?`,
    ).run(
      finalStatus,
      approvedBy,
      JSON.stringify(details),
      now,
      exceptionId,
    );

    const exceptionRequest = this.db.prepare(
      `SELECT *
       FROM eagle_exception_requests
       WHERE exception_id = ?`,
    ).get(exceptionId) as Record<string, unknown>;

    return {
      exception_request: exceptionRequest,
      reprint_job_package: reprintJobPackage,
    };
  }

  private createReprintJobPackageFromException(
    exceptionRow: {
      exception_id: string;
      job_id: string;
      job_version: number;
      reason_code: string;
      details_json: string | null;
    },
    approvedBy: string | null,
  ): Record<string, unknown> {
    const source = this.getJobPackage(exceptionRow.job_id, exceptionRow.job_version) as
      | {
          job_id: string;
          job_version: number;
          idempotency_key: string;
          manifest_json: string;
        }
      | undefined;
    if (!source) {
      throw new Error(`source job package '${exceptionRow.job_id}' v${exceptionRow.job_version} not found`);
    }

    let manifest: Record<string, unknown>;
    try {
      manifest = JSON.parse(source.manifest_json);
    } catch {
      throw new Error(`source job package '${exceptionRow.job_id}' v${exceptionRow.job_version} has invalid manifest`);
    }

    const maxVersionRow = this.db.prepare(
      `SELECT MAX(job_version) as max_version
       FROM eagle_job_packages
       WHERE job_id = ?`,
    ).get(exceptionRow.job_id) as { max_version: number | null } | undefined;
    const currentMaxVersion = Number(maxVersionRow?.max_version ?? exceptionRow.job_version);
    const nextVersion = Number.isInteger(currentMaxVersion) && currentMaxVersion >= 1
      ? currentMaxVersion + 1
      : exceptionRow.job_version + 1;

    const cloned = JSON.parse(JSON.stringify(manifest)) as Record<string, unknown>;
    cloned.job_version = nextVersion;

    const integrity = (
      cloned.integrity && typeof cloned.integrity === 'object'
        ? cloned.integrity
        : {}
    ) as Record<string, unknown>;
    const priorIdempotencyKey = String(integrity.idempotency_key ?? source.idempotency_key ?? '').trim();
    if (priorIdempotencyKey) {
      integrity.idempotency_key = priorIdempotencyKey.match(/:v\d+$/)
        ? priorIdempotencyKey.replace(/:v\d+$/, `:v${nextVersion}`)
        : `${priorIdempotencyKey}:v${nextVersion}`;
    } else {
      integrity.idempotency_key = `print_job:${exceptionRow.job_id}:v${nextVersion}`;
    }
    delete integrity.manifest_hash;
    cloned.integrity = integrity;

    const now = new Date().toISOString();
    const audit = (
      cloned.audit && typeof cloned.audit === 'object'
        ? cloned.audit
        : {}
    ) as Record<string, unknown>;
    const approvedExceptions = Array.isArray(audit.approved_exceptions)
      ? [...audit.approved_exceptions]
      : [];
    approvedExceptions.push({
      exception_id: exceptionRow.exception_id,
      reason_code: exceptionRow.reason_code,
      approved_by: approvedBy,
      approved_at: now,
    });
    audit.approved_exceptions = approvedExceptions;
    cloned.audit = audit;

    const sealed = this.sealJobPackage(cloned, approvedBy ?? undefined);
    if (!sealed || typeof sealed !== 'object') {
      throw new Error(`failed to create reprint job package for '${exceptionRow.job_id}'`);
    }
    return sealed as Record<string, unknown>;
  }

  listIntegrityFindings(filter?: IntegrityFindingsFilter): {
    findings: Array<Record<string, unknown>>;
    total: number;
    limit: number;
    offset: number;
  } {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    const siteId = filter?.site_id ? String(filter.site_id).trim() : '';
    if (siteId) {
      where.push('site_id = ?');
      params.push(siteId);
    }

    const status = filter?.status ? String(filter.status).trim() : '';
    if (status) {
      where.push('status = ?');
      params.push(status);
    }

    const severity = filter?.severity ? String(filter.severity).trim() : '';
    if (severity) {
      where.push('severity = ?');
      params.push(severity);
    }

    const findingType = filter?.finding_type ? String(filter.finding_type).trim() : '';
    if (findingType) {
      where.push('finding_type = ?');
      params.push(findingType);
    }

    const printerId = filter?.printer_id ? String(filter.printer_id).trim() : '';
    if (printerId) {
      where.push('printer_id = ?');
      params.push(printerId);
    }

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_integrity_findings
       WHERE ${where.join(' AND ')}`,
    ).get(...params) as { cnt: number } | undefined;

    const limitRaw = Number(filter?.limit ?? 50);
    const offsetRaw = Number(filter?.offset ?? 0);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;

    const findings = this.db.prepare(
      `SELECT *
       FROM eagle_integrity_findings
       WHERE ${where.join(' AND ')}
       ORDER BY
         CASE severity
           WHEN 'critical' THEN 0
           WHEN 'error' THEN 1
           ELSE 2
         END ASC,
         created_at DESC
       LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      findings,
      total: Number(countRow?.cnt ?? 0),
      limit,
      offset,
    };
  }

  resolveIntegrityFinding(params: {
    finding_id: string;
    resolution: 'resolved' | 'ignored';
    resolved_by?: string | null;
    notes?: string | null;
    release_quarantine?: boolean;
    cooldown_minutes?: number | null;
  }): Record<string, unknown> {
    const findingId = requireText(params.finding_id, 'finding_id');
    const resolution = String(params.resolution).trim();
    if (resolution !== 'resolved' && resolution !== 'ignored') {
      throw new Error(`resolution must be 'resolved' or 'ignored'`);
    }

    const finding = this.db.prepare(
      `SELECT *
       FROM eagle_integrity_findings
       WHERE finding_id = ?`,
    ).get(findingId) as Record<string, unknown> | undefined;

    if (!finding) {
      throw new Error(`integrity finding '${findingId}' not found`);
    }

    const now = new Date().toISOString();
    const nowMs = Date.parse(now);
    const resolvedBy = params.resolved_by ? String(params.resolved_by).trim() : null;
    const notes = params.notes && String(params.notes).trim()
      ? String(params.notes).trim()
      : null;
    const releaseQuarantine = params.release_quarantine === true;
    const cooldownMinutesRaw = Number(
      params.cooldown_minutes
      ?? process.env.EAGLE_QUARANTINE_RELEASE_MINUTES
      ?? 60,
    );
    const cooldownMinutes = Number.isFinite(cooldownMinutesRaw) && cooldownMinutesRaw >= 0
      ? Math.floor(cooldownMinutesRaw)
      : 60;

    let details: Record<string, unknown> = {};
    if (finding.details_json && typeof finding.details_json === 'string') {
      try {
        details = JSON.parse(finding.details_json);
      } catch {
        details = {};
      }
    }
    details.resolution_notes = notes;

    if (releaseQuarantine) {
      if (resolution !== 'resolved') {
        throw new Error(`invalid request: release_quarantine requires resolution='resolved'`);
      }

      const printerId = String(finding.printer_id ?? '').trim();
      if (!printerId) {
        throw new Error('invalid request: release_quarantine requires finding.printer_id');
      }

      if (cooldownMinutes > 0) {
        const findingCreatedAtMs = Date.parse(String(finding.created_at ?? ''));
        if (Number.isFinite(findingCreatedAtMs)) {
          const releaseEligibleAtMs = findingCreatedAtMs + (cooldownMinutes * 60 * 1000);
          if (nowMs < releaseEligibleAtMs) {
            throw new Error(
              `conflict: quarantine cooldown not met for printer '${printerId}' (${cooldownMinutes}m minimum)`,
            );
          }
        }
      }

      const cutoffIso = new Date(nowMs - (cooldownMinutes * 60 * 1000)).toISOString();
      const openCritical = this.db.prepare(
        `SELECT COUNT(*) AS cnt
         FROM eagle_integrity_findings
         WHERE printer_id = ?
           AND severity = 'critical'
           AND status = 'open'
           AND finding_id != ?
           AND created_at >= ?`,
      ).get(printerId, findingId, cutoffIso) as { cnt: number } | undefined;
      const openCriticalCount = Number(openCritical?.cnt ?? 0);
      if (openCriticalCount > 0) {
        throw new Error(
          `conflict: printer '${printerId}' still has ${openCriticalCount} open critical finding(s) in cooldown window`,
        );
      }

      const releasedQueues = this.db.prepare(
        `UPDATE eagle_dispatch_queues
         SET state = 'active'
         WHERE printer_id = ?
           AND state = 'quarantined'`,
      ).run(printerId) as { changes?: number } | undefined;
      const releasedCount = Number(releasedQueues?.changes ?? 0);

      details.quarantine_release = {
        requested: true,
        printer_id: printerId,
        queues_released: releasedCount,
        cooldown_minutes: cooldownMinutes,
        released_by: resolvedBy,
        released_at: now,
      };
    }

    this.db.prepare(
      `UPDATE eagle_integrity_findings
       SET status = ?, resolved_at = ?, resolved_by = ?, details_json = ?
       WHERE finding_id = ?`,
    ).run(resolution, now, resolvedBy, JSON.stringify(details), findingId);

    return this.db.prepare(
      `SELECT *
       FROM eagle_integrity_findings
       WHERE finding_id = ?`,
    ).get(findingId) as Record<string, unknown>;
  }

  evaluateDispatchGate(params: DispatchGateParams): DispatchGateResult {
    const jobId = requireText(params.job_id, 'job_id');
    const jobVersion = params.job_version ?? 1;
    const submitPrinterId = params.submit_printer_id ? String(params.submit_printer_id).trim() : '';
    const errors: string[] = [];
    const warnings: string[] = [];

    const requireJobPackage = params.require_job_package ?? parseEnvFlag('EAGLE_REQUIRE_JOB_PACKAGE', false);

    const pkg = this.db.prepare(
      `SELECT
          job_id,
          job_version,
          status,
          lane,
          printer_class,
          target_printer_id,
          media_sku,
          site_id
       FROM eagle_job_packages
       WHERE job_id = ? AND job_version = ?`,
    ).get(jobId, jobVersion) as
      | {
          job_id: string;
          job_version: number;
          status: string;
          lane: EagleLane;
          printer_class: EaglePrinterClass;
          target_printer_id: string | null;
          media_sku: string;
          site_id: string;
        }
      | undefined;

    if (!pkg) {
      if (requireJobPackage) {
        errors.push(`missing immutable job package for ${jobId} v${jobVersion}`);
      } else {
        warnings.push(`immutable job package not found for ${jobId} v${jobVersion}; legacy submit path allowed`);
      }
      return {
        ok: errors.length === 0,
        errors,
        warnings,
      };
    }

    const automaticMediaOnly = this.isAutomaticMediaOnlyPolicyEnabled(pkg.site_id);
    const requireDeviceSensedMedia = automaticMediaOnly
      ? true
      : (params.require_device_sensed_media ?? parseEnvFlag('EAGLE_REQUIRE_DEVICE_SENSED_MEDIA', false));

    if (!['SEALED', 'VALIDATED', 'DISPATCHED', 'PRINTING', 'QC', 'CLOSED'].includes(pkg.status)) {
      errors.push(`job package status '${pkg.status}' does not allow dispatch`);
    }

    const sitePrinterId = submitPrinterId || pkg.target_printer_id || '';
    if (sitePrinterId) {
      const printer = this.db.prepare(
        `SELECT
           site_id,
           lane,
           printer_class,
           enabled,
           calibration_max_age_hours
         FROM eagle_site_printers
         WHERE printer_id = ?`,
      ).get(sitePrinterId) as
        | {
            site_id: string;
            lane: EagleLane;
            printer_class: EaglePrinterClass;
            enabled: 0 | 1;
            calibration_max_age_hours: number;
          }
        | undefined;

      if (!printer) {
        errors.push(`printer '${sitePrinterId}' not registered in eagle_site_printers`);
      } else {
        if (printer.enabled !== 1) errors.push(`printer '${sitePrinterId}' is disabled`);
        if (printer.site_id !== pkg.site_id) errors.push(`printer site mismatch (${printer.site_id} != ${pkg.site_id})`);
        if (printer.lane !== pkg.lane) errors.push(`lane mismatch (${printer.lane} != ${pkg.lane})`);
        if (printer.printer_class !== pkg.printer_class) {
          errors.push(`printer class mismatch (${printer.printer_class} != ${pkg.printer_class})`);
        }

        if (typeof params.calibration_age_hours === 'number') {
          if (params.calibration_age_hours > printer.calibration_max_age_hours) {
            errors.push(
              `calibration stale (${params.calibration_age_hours}h > ${printer.calibration_max_age_hours}h)`,
            );
          }
        } else if (requireDeviceSensedMedia) {
          errors.push('calibration_age_hours is required by dispatch policy');
        }
      }
    } else {
      warnings.push(`no target printer id provided for dispatch gate evaluation on ${jobId} v${jobVersion}`);
    }

    if (params.sensed_media_id && String(params.sensed_media_id).trim().length > 0) {
      const resolved = this.resolveMediaAlias(String(params.sensed_media_id), 'global');
      if (!resolved.matched || !resolved.canonical_media_sku) {
        errors.push(`device sensed media '${params.sensed_media_id}' is unknown`);
      } else if (resolved.is_active === false) {
        errors.push(
          `device sensed media '${params.sensed_media_id}' maps to inactive media '${resolved.canonical_media_sku}'`,
        );
      } else if (
        Array.isArray(resolved.allowed_printer_classes)
        && resolved.allowed_printer_classes.length > 0
        && !resolved.allowed_printer_classes.includes(pkg.printer_class)
      ) {
        errors.push(
          `media '${resolved.canonical_media_sku}' is not allowed for printer class '${pkg.printer_class}'`,
        );
      } else if (resolved.canonical_media_sku !== pkg.media_sku) {
        errors.push(
          `media mismatch: sensed '${resolved.canonical_media_sku}' != package '${pkg.media_sku}'`,
        );
      }
    } else if (requireDeviceSensedMedia) {
      errors.push('device_sensed_media_id is required by dispatch policy');
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      package_row: pkg,
    };
  }

  selectDispatchTarget(params: EagleDispatchSelectTargetInput): {
    ok: boolean;
    errors: string[];
    selected: Record<string, unknown> | null;
    candidates: Array<Record<string, unknown>>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const candidates = Array.isArray(params.candidates) ? params.candidates : [];
    if (candidates.length === 0) {
      throw new Error('candidates must contain at least one printer status row');
    }

    const ttlInput = Number(params.reservation_ttl_seconds ?? 300);
    const reservationTtlSeconds = Number.isFinite(ttlInput)
      ? Math.min(3600, Math.max(30, Math.floor(ttlInput)))
      : 300;
    const now = new Date().toISOString();
    this.expireDispatchReservations(now);

    const existingReservation = this.getActiveDispatchReservationForJob(jobId, jobVersion, now);
    if (existingReservation) {
      return {
        ok: true,
        errors: [],
        selected: existingReservation,
        candidates: [],
      };
    }

    const pkg = this.getJobPackage(jobId, jobVersion) as
      | {
          job_id: string;
          job_version: number;
          site_id: string;
          lane: EagleLane;
          printer_class: EaglePrinterClass;
          target_printer_id: string | null;
          media_sku: string;
        }
      | undefined;
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }
    const automaticMediaOnly = this.isAutomaticMediaOnlyPolicyEnabled(pkg.site_id);

    const queueRows = this.db.prepare(
      `SELECT
          q.dispatch_queue_id,
          q.printer_id,
          q.state,
          p.site_id,
          p.lane,
          p.printer_class,
          p.calibration_max_age_hours,
          p.media_source,
          p.enabled
       FROM eagle_dispatch_queues q
       JOIN eagle_site_printers p ON p.printer_id = q.printer_id
       WHERE q.site_id = ?
         AND q.lane = ?
         AND q.printer_class = ?
         AND q.state = 'active'
         AND p.enabled = 1
       ORDER BY q.dispatch_queue_id ASC`,
    ).all(pkg.site_id, pkg.lane, pkg.printer_class) as Array<{
      dispatch_queue_id: string;
      printer_id: string;
      state: string;
      site_id: string;
      lane: EagleLane;
      printer_class: EaglePrinterClass;
      calibration_max_age_hours: number;
      media_source: 'device_sensed' | 'operator_confirmed';
      enabled: 0 | 1;
    }>;

    const filteredQueueRows = pkg.target_printer_id
      ? queueRows.filter((row) => row.printer_id === pkg.target_printer_id)
      : queueRows;

    if (filteredQueueRows.length === 0) {
      return {
        ok: false,
        errors: [`no active dispatch queues available for ${pkg.site_id}/${pkg.lane}/${pkg.printer_class}`],
        selected: null,
        candidates: [],
      };
    }

    const candidateMap = new Map<string, EagleDispatchCandidateInput>();
    for (const row of candidates) {
      const printerId = requireText(row.printer_id, 'candidates[].printer_id');
      if (candidateMap.has(printerId)) {
        throw new Error(`duplicate candidates[].printer_id '${printerId}'`);
      }
      candidateMap.set(printerId, row);
    }

    const evaluated: Array<Record<string, unknown> & {
      _queue_depth: number;
      _score_sort: number;
    }> = [];

    for (const queueRow of filteredQueueRows) {
      const evalRow: Record<string, unknown> & { _queue_depth: number; _score_sort: number } = {
        dispatch_queue_id: queueRow.dispatch_queue_id,
        printer_id: queueRow.printer_id,
        blocked_reasons: [] as string[],
        warnings: [] as string[],
        score: null as number | null,
        status: 'blocked',
        _queue_depth: Number.MAX_SAFE_INTEGER,
        _score_sort: Number.NEGATIVE_INFINITY,
      };

      const snapshot = candidateMap.get(queueRow.printer_id);
      if (!snapshot) {
        (evalRow.blocked_reasons as string[]).push('missing_printer_snapshot');
        evaluated.push(evalRow);
        continue;
      }

      if (snapshot.status !== 'READY') {
        (evalRow.blocked_reasons as string[]).push('printer_status_not_ready');
      }

      const requireDeviceSensedMedia = automaticMediaOnly
        ? true
        : (queueRow.media_source === 'device_sensed' || params.require_device_sensed_media === true);

      const gate = this.evaluateDispatchGate({
        job_id: jobId,
        job_version: jobVersion,
        submit_printer_id: queueRow.printer_id,
        sensed_media_id: snapshot.sensed_media_id ?? null,
        calibration_age_hours: snapshot.calibration_age_hours ?? null,
        require_device_sensed_media: requireDeviceSensedMedia,
        require_job_package: true,
      });

      if (!gate.ok) {
        (evalRow.blocked_reasons as string[]).push(
          ...gate.errors.map((msg) => this.mapDispatchGateError(msg)),
        );
      }
      (evalRow.warnings as string[]).push(...gate.warnings);

      const queueDepth = Math.max(0, Math.floor(Number(snapshot.queue_depth ?? 0)));
      const warningCount = Math.max(0, Math.floor(Number(snapshot.warning_count_last_n_minutes ?? 0)));
      const calibrationAgeHours = typeof snapshot.calibration_age_hours === 'number'
        ? snapshot.calibration_age_hours
        : null;
      const calibrationFresh = calibrationAgeHours === null
        ? false
        : calibrationAgeHours <= queueRow.calibration_max_age_hours;

      evalRow._queue_depth = queueDepth;
      if ((evalRow.blocked_reasons as string[]).length === 0) {
        const score = 10 + 10 + (calibrationFresh ? 5 : 0) - (queueDepth * 2) - (warningCount > 0 ? 5 : 0);
        evalRow.score = score;
        evalRow.status = 'eligible';
        evalRow._score_sort = score;
      }

      evaluated.push(evalRow);
    }

    const eligible = evaluated
      .filter((row) => row.status === 'eligible')
      .sort((a, b) => {
        if (a._score_sort !== b._score_sort) return b._score_sort - a._score_sort;
        if (a._queue_depth !== b._queue_depth) return a._queue_depth - b._queue_depth;
        return String(a.printer_id).localeCompare(String(b.printer_id));
      });

    if (eligible.length === 0) {
      return {
        ok: false,
        errors: ['no eligible dispatch target; all candidate printers are blocked'],
        selected: null,
        candidates: evaluated.map(({ _queue_depth, _score_sort, ...row }) => row),
      };
    }

    for (const row of eligible) {
      const reservation = this.tryReserveDispatchQueue({
        dispatch_queue_id: String(row.dispatch_queue_id),
        printer_id: String(row.printer_id),
        job_id: jobId,
        job_version: jobVersion,
        ttl_seconds: reservationTtlSeconds,
      });

      if (reservation) {
        return {
          ok: true,
          errors: [],
          selected: {
            ...reservation,
            score: row.score,
          },
          candidates: evaluated.map(({ _queue_depth, _score_sort, ...candidateRow }) => candidateRow),
        };
      }

      (row.blocked_reasons as string[]).push('queue_reserved');
      row.status = 'blocked';
      row.score = null;
    }

    return {
      ok: false,
      errors: ['all eligible dispatch queues were reserved by concurrent workers'],
      selected: null,
      candidates: evaluated.map(({ _queue_depth, _score_sort, ...row }) => row),
    };
  }

  releaseDispatchReservation(params: EagleDispatchReleaseReservationInput): Record<string, unknown> {
    const reservationId = requireText(params.reservation_id, 'reservation_id');
    const row = this.db.prepare(
      `SELECT *
       FROM eagle_dispatch_reservations
       WHERE reservation_id = ?`,
    ).get(reservationId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error(`dispatch reservation '${reservationId}' not found`);
    }

    if (row.status !== 'active') {
      return row;
    }

    const now = new Date().toISOString();
    this.db.prepare(
      `UPDATE eagle_dispatch_reservations
       SET status = 'released',
           released_at = ?,
           released_by = ?,
           released_reason = ?
       WHERE reservation_id = ?`,
    ).run(
      now,
      params.released_by ? String(params.released_by).trim() : null,
      params.reason ? String(params.reason).trim() : 'released_by_operator',
      reservationId,
    );

    return this.db.prepare(
      `SELECT *
       FROM eagle_dispatch_reservations
       WHERE reservation_id = ?`,
    ).get(reservationId) as Record<string, unknown>;
  }

  private buildDispatchQueueHandoff(params: {
    job_id: string;
    job_version: number;
    dispatch_queue_id: string;
    printer_id: string;
  }): {
    metadata: Record<string, unknown>;
    artifact: EaglePipelineArtifactInput;
  } {
    const queue = this.db.prepare(
      `SELECT queue_path
       FROM eagle_dispatch_queues
       WHERE dispatch_queue_id = ?`,
    ).get(params.dispatch_queue_id) as { queue_path: string | null } | undefined;
    if (!queue) {
      throw new Error(`dispatch queue '${params.dispatch_queue_id}' not found`);
    }

    const queuePath = String(queue.queue_path ?? '').trim();
    if (!queuePath) {
      throw new Error(`dispatch queue '${params.dispatch_queue_id}' is missing queue_path`);
    }

    const spool = this.db.prepare(
      `SELECT artifact_uri, artifact_hash
       FROM eagle_job_artifacts
       WHERE job_id = ?
         AND job_version = ?
         AND artifact_type = 'spool'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(params.job_id, params.job_version) as { artifact_uri: string; artifact_hash: string | null } | undefined;
    if (!spool) {
      throw new Error(`dispatch spool handoff requires spool artifact for ${params.job_id} v${params.job_version}`);
    }

    const spoolSourcePath = toLocalFilePath(spool.artifact_uri);
    if (!existsSync(spoolSourcePath)) {
      throw new Error(`spool source file not found at '${spoolSourcePath}'`);
    }

    const sourceHash = fileSha256(spoolSourcePath);
    const expectedHash = spool.artifact_hash
      ? normalizeSha256(spool.artifact_hash)
      : sourceHash;
    if (sourceHash !== expectedHash) {
      throw new Error(
        `spool source hash mismatch for ${params.job_id} v${params.job_version} (${sourceHash} != ${expectedHash})`,
      );
    }

    try {
      mkdirSync(queuePath, { recursive: true });
    } catch (err: any) {
      throw new Error(
        `dispatch queue path unavailable '${queuePath}': ${String(err?.message ?? err)}`,
      );
    }

    const ext = path.extname(spoolSourcePath) || '.prn';
    const handoffFilename = `${params.job_id}__v${params.job_version}__${params.printer_id}${ext}`;
    const handoffPath = path.join(queuePath, handoffFilename);
    copyFileSync(spoolSourcePath, handoffPath);

    const handoffHash = fileSha256(handoffPath);
    if (handoffHash !== expectedHash) {
      throw new Error(
        `dispatch handoff hash verification failed for ${params.job_id} v${params.job_version} (${handoffHash} != ${expectedHash})`,
      );
    }

    const handoffSize = statSync(handoffPath).size;
    const handoffUri = `file://${handoffPath}`;

    return {
      metadata: {
        queue_path: queuePath,
        handoff_uri: handoffUri,
        handoff_hash: handoffHash,
        handoff_size_bytes: handoffSize,
        spool_source_uri: spool.artifact_uri,
        spool_source_hash: expectedHash,
      },
      artifact: {
        artifact_type: 'other',
        artifact_uri: handoffUri,
        artifact_hash: handoffHash,
        metadata: {
          role: 'dispatch_queue_handoff',
          dispatch_queue_id: params.dispatch_queue_id,
          printer_id: params.printer_id,
          source_spool_uri: spool.artifact_uri,
          source_spool_hash: expectedHash,
        },
      },
    };
  }

  consumeDispatchReservation(params: EagleDispatchConsumeReservationInput): {
    reservation: Record<string, unknown>;
    stage_run: Record<string, unknown>;
  } {
    const reservationId = requireText(params.reservation_id, 'reservation_id');
    const now = new Date().toISOString();
    this.expireDispatchReservations(now);

    const row = this.db.prepare(
      `SELECT *
       FROM eagle_dispatch_reservations
       WHERE reservation_id = ?`,
    ).get(reservationId) as
      | {
          reservation_id: string;
          dispatch_queue_id: string;
          printer_id: string;
          job_id: string;
          job_version: number;
          status: 'active' | 'released' | 'expired' | 'consumed';
          expires_at: string;
        }
      | undefined;
    if (!row) {
      throw new Error(`dispatch reservation '${reservationId}' not found`);
    }

    if (row.status !== 'active' && row.status !== 'consumed') {
      throw new Error(`dispatch reservation '${reservationId}' is not active`);
    }
    if (row.status === 'active' && row.expires_at <= now) {
      throw new Error(`dispatch reservation '${reservationId}' is expired`);
    }

    const stageIdempotencyKey = `dispatch:${row.job_id}:${row.job_version}:${reservationId}`;
    const baseMetadata = params.dispatch_metadata && typeof params.dispatch_metadata === 'object'
      ? { ...params.dispatch_metadata }
      : {};

    let stageRun = this.getPipelineStageRunByIdempotencyKey(stageIdempotencyKey);
    if (!stageRun) {
      this.startPipelineStage({
        job_id: row.job_id,
        job_version: row.job_version,
        stage_name: 'JOB_140_PRINT_DISPATCH',
        idempotency_key: stageIdempotencyKey,
        worker_id: row.printer_id,
        input: {
          reservation_id: reservationId,
          dispatch_queue_id: row.dispatch_queue_id,
          printer_id: row.printer_id,
        },
      });
      stageRun = this.getPipelineStageRunByIdempotencyKey(stageIdempotencyKey);
    }

    if (!stageRun) {
      throw new Error(`dispatch reservation '${reservationId}' stage initialization failed`);
    }
    if (stageRun.status === 'failed') {
      throw new Error(`dispatch reservation '${reservationId}' previously failed dispatch handoff`);
    }
    if (stageRun.status === 'started') {
      let handoff:
        | {
            metadata: Record<string, unknown>;
            artifact: EaglePipelineArtifactInput;
          }
        | null = null;
      try {
        handoff = this.buildDispatchQueueHandoff({
          job_id: row.job_id,
          job_version: row.job_version,
          dispatch_queue_id: row.dispatch_queue_id,
          printer_id: row.printer_id,
        });

        const completed = this.completePipelineStage({
          job_id: row.job_id,
          job_version: row.job_version,
          stage_name: 'JOB_140_PRINT_DISPATCH',
          idempotency_key: stageIdempotencyKey,
          output: {
            reservation_id: reservationId,
            dispatch_queue_id: row.dispatch_queue_id,
            printer_id: row.printer_id,
            consumed_by: params.consumed_by ? String(params.consumed_by).trim() : null,
            metadata: {
              ...baseMetadata,
              spool_handoff: handoff.metadata,
            },
          },
          artifacts: [handoff.artifact],
        });
        stageRun = completed.stage_run as NonNullable<typeof stageRun>;
      } catch (err: any) {
        const handoffError = String(err?.message ?? err);
        try {
          this.failPipelineStage({
            job_id: row.job_id,
            job_version: row.job_version,
            stage_name: 'JOB_140_PRINT_DISPATCH',
            idempotency_key: stageIdempotencyKey,
            error_code: 'E_DISPATCH_HANDOFF',
            error_message: handoffError,
            output: {
              reservation_id: reservationId,
              dispatch_queue_id: row.dispatch_queue_id,
              printer_id: row.printer_id,
              consumed_by: params.consumed_by ? String(params.consumed_by).trim() : null,
              metadata: {
                ...baseMetadata,
                ...(handoff ? { spool_handoff: handoff.metadata } : {}),
              },
            },
          });
        } catch {
          // Preserve original handoff failure, stage error is best-effort here.
        }
        throw new Error(`dispatch spool handoff failed: ${handoffError}`);
      }
    }

    if (row.status === 'active') {
      this.db.prepare(
        `UPDATE eagle_dispatch_reservations
         SET status = 'consumed',
             released_at = ?,
             released_by = ?,
             released_reason = 'dispatch_consumed'
         WHERE reservation_id = ?`,
      ).run(
        now,
        params.consumed_by ? String(params.consumed_by).trim() : null,
        reservationId,
      );
    }

    const reservation = this.db.prepare(
      `SELECT *
       FROM eagle_dispatch_reservations
       WHERE reservation_id = ?`,
    ).get(reservationId) as Record<string, unknown>;

    return {
      reservation,
      stage_run: stageRun as Record<string, unknown>,
    };
  }

  executePrintDispatch(params: EagleDispatchExecuteInput): {
    dispatched: boolean;
    warnings: string[];
    errors: string[];
    selection: Record<string, unknown> | null;
    reservation: Record<string, unknown> | null;
    stage_run: Record<string, unknown> | null;
    auto_exception_request: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;

    this.requireJobPackageExists(jobId, jobVersion);

    const existingStage = this.getLatestSucceededStageRun(jobId, jobVersion, 'JOB_140_PRINT_DISPATCH');
    if (existingStage) {
      const output = this.parseJsonObject(existingStage.output_json);
      const reservationId = String(output.reservation_id ?? '').trim();
      let reservation: Record<string, unknown> | null = null;
      if (reservationId) {
        const reservationRow = this.db.prepare(
          `SELECT *
           FROM eagle_dispatch_reservations
           WHERE reservation_id = ?`,
        ).get(reservationId) as Record<string, unknown> | undefined;
        reservation = reservationRow ?? null;
      }

      return {
        dispatched: true,
        warnings: [],
        errors: [],
        selection: reservation
          ? {
              reservation_id: reservation.reservation_id,
              dispatch_queue_id: reservation.dispatch_queue_id,
              printer_id: reservation.printer_id,
            }
          : null,
        reservation,
        stage_run: existingStage,
        auto_exception_request: null,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          reservation_id: (reservation?.reservation_id ?? reservationId) || null,
          printer_id: reservation?.printer_id ?? output.printer_id ?? null,
          dispatch_queue_id: reservation?.dispatch_queue_id ?? output.dispatch_queue_id ?? null,
          idempotent: true,
        },
      };
    }

    const selection = this.selectDispatchTarget({
      job_id: jobId,
      job_version: jobVersion,
      require_device_sensed_media: params.require_device_sensed_media,
      reservation_ttl_seconds: params.reservation_ttl_seconds,
      candidates: params.candidates,
    });

    if (!selection.ok || !selection.selected) {
      const reasonCode = this.deriveDispatchFailureReasonCode(selection.errors, selection.candidates);
      const autoExceptionRequest = this.createExceptionRequest({
        job_id: jobId,
        job_version: jobVersion,
        reason_code: reasonCode,
        requested_by: workerId,
        details: {
          source: 'dispatch_worker_auto',
          stage: 'JOB_140_PRINT_DISPATCH',
          errors: selection.errors,
          candidates: selection.candidates,
        },
      });

      return {
        dispatched: false,
        warnings: [],
        errors: selection.errors,
        selection: selection.selected ?? null,
        reservation: null,
        stage_run: null,
        auto_exception_request: autoExceptionRequest,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          candidate_count: Array.isArray(params.candidates) ? params.candidates.length : 0,
          exception_reason_code: reasonCode,
          exception_id: autoExceptionRequest.exception_id ?? null,
        },
      };
    }

    const reservationId = requireText(selection.selected.reservation_id, 'selection.selected.reservation_id');
    const metadata = params.dispatch_metadata && typeof params.dispatch_metadata === 'object'
      ? { ...params.dispatch_metadata }
      : {};
    if (params.printer_snapshot && typeof params.printer_snapshot === 'object') {
      metadata.firmware_state_snapshot = params.printer_snapshot;
    }
    if (workerId) {
      metadata.dispatched_by_worker = workerId;
    }

    let consumed: { reservation: Record<string, unknown>; stage_run: Record<string, unknown> };
    try {
      consumed = this.consumeDispatchReservation({
        reservation_id: reservationId,
        consumed_by: workerId,
        dispatch_metadata: Object.keys(metadata).length > 0 ? metadata : null,
      });
    } catch (err: any) {
      const errorMessage = String(err?.message ?? err);
      const reasonCode = this.deriveDispatchFailureReasonCode([errorMessage], []);
      const autoExceptionRequest = this.createExceptionRequest({
        job_id: jobId,
        job_version: jobVersion,
        reason_code: reasonCode,
        requested_by: workerId,
        details: {
          source: 'dispatch_worker_auto',
          stage: 'JOB_140_PRINT_DISPATCH',
          errors: [errorMessage],
          selection: selection.selected,
        },
      });
      return {
        dispatched: false,
        warnings: [],
        errors: [errorMessage],
        selection: selection.selected,
        reservation: null,
        stage_run: null,
        auto_exception_request: autoExceptionRequest,
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          reservation_id: reservationId,
          printer_id: selection.selected.printer_id ?? null,
          dispatch_queue_id: selection.selected.dispatch_queue_id ?? null,
          exception_reason_code: reasonCode,
          exception_id: autoExceptionRequest.exception_id ?? null,
        },
      };
    }

    return {
      dispatched: true,
      warnings: [],
      errors: [],
      selection: selection.selected,
      reservation: consumed.reservation,
      stage_run: consumed.stage_run,
      auto_exception_request: null,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        reservation_id: consumed.reservation.reservation_id,
        printer_id: consumed.reservation.printer_id,
        dispatch_queue_id: consumed.reservation.dispatch_queue_id,
      },
    };
  }

  correlateTelemetryToDispatch(params: EagleTelemetryCorrelationInput): {
    correlated: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    artifacts: Array<Record<string, unknown>>;
    auto_exception_request: Record<string, unknown> | null;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const warnings: string[] = [];

    this.requireJobPackageExists(jobId, jobVersion);

    let reservationId = params.reservation_id ? String(params.reservation_id).trim() : '';
    let printerId = params.printer_id ? String(params.printer_id).trim() : '';
    const spoolHash = params.spool_hash ? String(params.spool_hash).trim() : '';

    if (reservationId) {
      const reservation = this.db.prepare(
        `SELECT reservation_id, printer_id
         FROM eagle_dispatch_reservations
         WHERE reservation_id = ?`,
      ).get(reservationId) as {
        reservation_id: string;
        printer_id: string;
      } | undefined;
      if (!reservation) {
        warnings.push(`reservation '${reservationId}' not found`);
        reservationId = '';
      } else if (!printerId) {
        printerId = reservation.printer_id;
      }
    }

    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : (
        reservationId
          ? `telemetry_link:${jobId}:${jobVersion}:${reservationId}`
          : spoolHash
            ? `telemetry_link:${jobId}:${jobVersion}:${spoolHash}`
            : printerId
              ? `telemetry_link:${jobId}:${jobVersion}:printer:${printerId}`
              : `telemetry_link:${jobId}:${jobVersion}:auto`
      );

    const where: string[] = ['job_id = ?', 'job_version = ?'];
    const args: unknown[] = [jobId, jobVersion];
    if (printerId) {
      where.push('printer_id = ?');
      args.push(printerId);
    }
    if (spoolHash) {
      where.push('spool_hash = ?');
      args.push(spoolHash);
    }

    const events = this.db.prepare(
      `SELECT printer_id, spool_hash, event_type, severity, event_ts
       FROM eagle_telemetry_events
       WHERE ${where.join(' AND ')}
       ORDER BY event_ts ASC, created_at ASC`,
    ).all(...args) as Array<{
      printer_id: string | null;
      spool_hash: string | null;
      event_type: string;
      severity: 'info' | 'warn' | 'error' | 'critical';
      event_ts: string;
    }>;

    if (events.length === 0) {
      const autoExceptionRequest = this.createExceptionRequest({
        job_id: jobId,
        job_version: jobVersion,
        reason_code: 'EXC_TELEMETRY_MISSING_MANUAL_QC',
        requested_by: null,
        details: {
          source: 'telemetry_correlate_auto',
          stage: 'JOB_150_TELEMETRY_CORRELATE',
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
        },
      });
      return {
        correlated: false,
        warnings: [...warnings, 'no telemetry events found for correlation target'],
        stage_run: null,
        artifacts: [],
        auto_exception_request: autoExceptionRequest,
        summary: {
          event_count: 0,
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
          exception_reason_code: 'EXC_TELEMETRY_MISSING_MANUAL_QC',
          exception_id: autoExceptionRequest.exception_id ?? null,
        },
      };
    }

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_150_TELEMETRY_CORRELATE');
    } catch (err: any) {
      return {
        correlated: false,
        warnings: [...warnings, String(err?.message ?? err)],
        stage_run: null,
        artifacts: [],
        auto_exception_request: null,
        summary: {
          event_count: events.length,
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
        },
      };
    }

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        correlated: true,
        warnings,
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_150_TELEMETRY_CORRELATE'),
        auto_exception_request: null,
        summary: {
          event_count: events.length,
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        correlated: false,
        warnings: [...warnings, `telemetry correlation stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_150_TELEMETRY_CORRELATE'),
        auto_exception_request: null,
        summary: {
          event_count: events.length,
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_150_TELEMETRY_CORRELATE',
        idempotency_key: idempotencyKey,
        worker_id: printerId || null,
        input: {
          reservation_id: reservationId || null,
          printer_id: printerId || null,
          spool_hash: spoolHash || null,
        },
      });
    }

    const eventTypes = Array.from(new Set(events.map((event) => event.event_type))).sort((a, b) => a.localeCompare(b));
    const severityCounts: Record<string, number> = {};
    for (const event of events) {
      severityCounts[event.severity] = (severityCounts[event.severity] ?? 0) + 1;
    }
    const firstEventTs = events[0]?.event_ts ?? null;
    const lastEventTs = events[events.length - 1]?.event_ts ?? null;
    const resolvedPrinterId = printerId || events.find((event) => event.printer_id)?.printer_id || null;
    const resolvedSpoolHash = spoolHash || events.find((event) => event.spool_hash)?.spool_hash || null;

    const telemetryLinkUri = [
      `telemetry://events/${jobId}/v${jobVersion}`,
      resolvedPrinterId ? `printer_id=${encodeURIComponent(String(resolvedPrinterId))}` : '',
      resolvedSpoolHash ? `spool_hash=${encodeURIComponent(String(resolvedSpoolHash))}` : '',
      reservationId ? `reservation_id=${encodeURIComponent(reservationId)}` : '',
    ].filter((part) => part.length > 0);
    const telemetryUri = telemetryLinkUri.length > 1
      ? `${telemetryLinkUri[0]}?${telemetryLinkUri.slice(1).join('&')}`
      : telemetryLinkUri[0];

    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_150_TELEMETRY_CORRELATE',
      idempotency_key: idempotencyKey,
      output: {
        reservation_id: reservationId || null,
        printer_id: resolvedPrinterId,
        spool_hash: resolvedSpoolHash,
        event_count: events.length,
        event_types: eventTypes,
        severity_counts: severityCounts,
        first_event_ts: firstEventTs,
        last_event_ts: lastEventTs,
      },
      artifacts: [
        {
          artifact_type: 'telemetry_link',
          artifact_uri: telemetryUri,
          artifact_hash: resolvedSpoolHash || undefined,
          metadata: {
            reservation_id: reservationId || null,
            printer_id: resolvedPrinterId,
            event_count: events.length,
            event_types: eventTypes,
            first_event_ts: firstEventTs,
            last_event_ts: lastEventTs,
          },
        },
      ],
    });

    return {
      correlated: true,
      warnings,
      stage_run: completed.stage_run,
      artifacts: completed.artifacts,
      auto_exception_request: null,
      summary: {
        reservation_id: reservationId || null,
        printer_id: resolvedPrinterId,
        spool_hash: resolvedSpoolHash,
        event_count: events.length,
        event_types: eventTypes,
        severity_counts: severityCounts,
        first_event_ts: firstEventTs,
        last_event_ts: lastEventTs,
      },
    };
  }

  completeRenderDerivative(params: EagleRenderDerivativeInput): {
    completed: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    artifacts: Array<Record<string, unknown>>;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const derivativeUri = requireText(params.derivative_uri, 'derivative_uri');
    const derivativeHash = normalizeSha256(requireText(params.derivative_hash, 'derivative_hash'));
    const warnings: string[] = [];

    this.requireJobPackageExists(jobId, jobVersion);

    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `render:${jobId}:${jobVersion}:${derivativeHash}`;
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_120_RENDER_DERIVATIVE');
    } catch (err: any) {
      return {
        completed: false,
        warnings: [...warnings, String(err?.message ?? err)],
        stage_run: null,
        artifacts: [],
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          derivative_uri: derivativeUri,
          derivative_hash: derivativeHash,
        },
      };
    }

    const priorHashes = this.listStageArtifactHashes(
      jobId,
      jobVersion,
      'JOB_120_RENDER_DERIVATIVE',
      'derivative',
    );
    if (priorHashes.length > 0 && !priorHashes.includes(derivativeHash)) {
      return {
        completed: false,
        warnings: [
          ...warnings,
          `conflict: derivative hash drift detected for ${jobId} v${jobVersion} (${derivativeHash} not in [${priorHashes.join(', ')}])`,
        ],
        stage_run: null,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_120_RENDER_DERIVATIVE'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          derivative_uri: derivativeUri,
          derivative_hash: derivativeHash,
          prior_derivative_hashes: priorHashes,
        },
      };
    }

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        completed: true,
        warnings,
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_120_RENDER_DERIVATIVE'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          derivative_uri: derivativeUri,
          derivative_hash: derivativeHash,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        completed: false,
        warnings: [...warnings, `render derivative stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_120_RENDER_DERIVATIVE'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          derivative_uri: derivativeUri,
          derivative_hash: derivativeHash,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_120_RENDER_DERIVATIVE',
        idempotency_key: idempotencyKey,
        worker_id: workerId,
        input: {
          derivative_uri: derivativeUri,
          derivative_hash: derivativeHash,
          ...(params.metadata && typeof params.metadata === 'object'
            ? { metadata: params.metadata }
            : {}),
        },
      });
    }

    const completedAt = new Date().toISOString();
    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_120_RENDER_DERIVATIVE',
      idempotency_key: idempotencyKey,
      output: {
        derivative_uri: derivativeUri,
        derivative_hash: derivativeHash,
        completed_at: completedAt,
        ...(params.output && typeof params.output === 'object'
          ? params.output
          : {}),
      },
      artifacts: [
        {
          artifact_type: 'derivative',
          artifact_uri: derivativeUri,
          artifact_hash: derivativeHash,
          metadata: params.metadata && typeof params.metadata === 'object'
            ? params.metadata
            : undefined,
        },
      ],
    });

    return {
      completed: true,
      warnings,
      stage_run: completed.stage_run,
      artifacts: completed.artifacts,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        derivative_uri: derivativeUri,
        derivative_hash: derivativeHash,
        completed_at: completedAt,
      },
    };
  }

  completeRipSpool(params: EagleRipSpoolInput): {
    completed: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    artifacts: Array<Record<string, unknown>>;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const spoolUri = requireText(params.spool_uri, 'spool_uri');
    const spoolHash = normalizeSha256(requireText(params.spool_hash, 'spool_hash'));
    const ripLogUri = params.rip_log_uri ? String(params.rip_log_uri).trim() : null;
    const ripLogHash = params.rip_log_hash ? normalizeSha256(params.rip_log_hash) : null;
    const warnings: string[] = [];

    this.requireJobPackageExists(jobId, jobVersion);

    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `rip:${jobId}:${jobVersion}:${spoolHash}`;
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_130_RIP_SPOOL');
    } catch (err: any) {
      return {
        completed: false,
        warnings: [...warnings, String(err?.message ?? err)],
        stage_run: null,
        artifacts: [],
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          spool_uri: spoolUri,
          spool_hash: spoolHash,
          rip_log_uri: ripLogUri,
        },
      };
    }

    const priorHashes = this.listStageArtifactHashes(
      jobId,
      jobVersion,
      'JOB_130_RIP_SPOOL',
      'spool',
    );
    if (priorHashes.length > 0 && !priorHashes.includes(spoolHash)) {
      return {
        completed: false,
        warnings: [
          ...warnings,
          `conflict: spool hash drift detected for ${jobId} v${jobVersion} (${spoolHash} not in [${priorHashes.join(', ')}])`,
        ],
        stage_run: null,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_130_RIP_SPOOL'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          spool_uri: spoolUri,
          spool_hash: spoolHash,
          prior_spool_hashes: priorHashes,
          rip_log_uri: ripLogUri,
        },
      };
    }

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        completed: true,
        warnings,
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_130_RIP_SPOOL'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          spool_uri: spoolUri,
          spool_hash: spoolHash,
          rip_log_uri: ripLogUri,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        completed: false,
        warnings: [...warnings, `rip spool stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_130_RIP_SPOOL'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          spool_uri: spoolUri,
          spool_hash: spoolHash,
          rip_log_uri: ripLogUri,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_130_RIP_SPOOL',
        idempotency_key: idempotencyKey,
        worker_id: workerId,
        input: {
          spool_uri: spoolUri,
          spool_hash: spoolHash,
          rip_log_uri: ripLogUri,
          ...(params.metadata && typeof params.metadata === 'object'
            ? { metadata: params.metadata }
            : {}),
        },
      });
    }

    const completedAt = new Date().toISOString();
    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_130_RIP_SPOOL',
      idempotency_key: idempotencyKey,
      output: {
        spool_uri: spoolUri,
        spool_hash: spoolHash,
        rip_log_uri: ripLogUri,
        completed_at: completedAt,
        ...(params.output && typeof params.output === 'object'
          ? params.output
          : {}),
      },
      artifacts: [
        {
          artifact_type: 'spool',
          artifact_uri: spoolUri,
          artifact_hash: spoolHash,
          metadata: params.metadata && typeof params.metadata === 'object'
            ? params.metadata
            : undefined,
        },
        ...(ripLogUri
          ? [{
              artifact_type: 'rip_log' as const,
              artifact_uri: ripLogUri,
              artifact_hash: ripLogHash || undefined,
            }]
          : []),
      ],
    });

    return {
      completed: true,
      warnings,
      stage_run: completed.stage_run,
      artifacts: completed.artifacts,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        spool_uri: spoolUri,
        spool_hash: spoolHash,
        rip_log_uri: ripLogUri,
        completed_at: completedAt,
      },
    };
  }

  completeShipCloseout(params: EagleShipCloseoutInput): {
    closed: boolean;
    warnings: string[];
    stage_run: Record<string, unknown> | null;
    artifacts: Array<Record<string, unknown>>;
    summary: Record<string, unknown>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const warnings: string[] = [];

    this.requireJobPackageExists(jobId, jobVersion);

    const trackingNumber = params.tracking_number ? String(params.tracking_number).trim() : null;
    const labelUri = params.label_uri ? String(params.label_uri).trim() : null;
    const carrier = params.carrier ? String(params.carrier).trim() : null;
    const serviceLevel = params.service_level ? String(params.service_level).trim() : null;
    const dispatchReservationId = params.dispatch_reservation_id ? String(params.dispatch_reservation_id).trim() : null;
    const closedBy = params.closed_by ? String(params.closed_by).trim() : null;

    if (!trackingNumber) {
      warnings.push('tracking_number is not provided; closeout will proceed without shipment tracking');
    }

    const idempotencyKey = params.idempotency_key
      ? requireText(params.idempotency_key, 'idempotency_key')
      : `ship:${jobId}:${jobVersion}`;

    try {
      this.assertPipelineStagePrerequisite(jobId, jobVersion, 'JOB_170_SHIP_CLOSEOUT');
    } catch (err: any) {
      return {
        closed: false,
        warnings: [...warnings, String(err?.message ?? err)],
        stage_run: null,
        artifacts: [],
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          tracking_number: trackingNumber,
          label_uri: labelUri,
        },
      };
    }

    const existing = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existing && (existing.status === 'succeeded' || existing.status === 'skipped')) {
      return {
        closed: true,
        warnings,
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_170_SHIP_CLOSEOUT'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          tracking_number: trackingNumber,
          label_uri: labelUri,
          carrier,
          service_level: serviceLevel,
          dispatch_reservation_id: dispatchReservationId,
        },
      };
    }
    if (existing && existing.status === 'failed') {
      return {
        closed: false,
        warnings: [...warnings, `ship closeout stage is failed for idempotency_key '${idempotencyKey}'`],
        stage_run: existing,
        artifacts: this.listPipelineArtifacts(jobId, jobVersion, 'JOB_170_SHIP_CLOSEOUT'),
        summary: {
          job_id: jobId,
          job_version: jobVersion,
          tracking_number: trackingNumber,
          label_uri: labelUri,
          carrier,
          service_level: serviceLevel,
          dispatch_reservation_id: dispatchReservationId,
        },
      };
    }

    if (!existing) {
      this.startPipelineStage({
        job_id: jobId,
        job_version: jobVersion,
        stage_name: 'JOB_170_SHIP_CLOSEOUT',
        idempotency_key: idempotencyKey,
        worker_id: closedBy,
        input: {
          tracking_number: trackingNumber,
          label_uri: labelUri,
          carrier,
          service_level: serviceLevel,
          dispatch_reservation_id: dispatchReservationId,
        },
      });
    }

    const completedAt = new Date().toISOString();
    const completed = this.completePipelineStage({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: 'JOB_170_SHIP_CLOSEOUT',
      idempotency_key: idempotencyKey,
      output: {
        closed_at: completedAt,
        closed_by: closedBy,
        tracking_number: trackingNumber,
        carrier,
        service_level: serviceLevel,
        dispatch_reservation_id: dispatchReservationId,
        ...(params.cost_allocations && typeof params.cost_allocations === 'object'
          ? { cost_allocations: params.cost_allocations }
          : {}),
        ...(params.metadata && typeof params.metadata === 'object'
          ? { metadata: params.metadata }
          : {}),
      },
      artifacts: [
        ...(labelUri
          ? [{
              artifact_type: 'shipping_label' as const,
              artifact_uri: labelUri,
              metadata: {
                tracking_number: trackingNumber,
                carrier,
                service_level: serviceLevel,
              },
            }]
          : []),
      ],
    });

    // Append an immutable provenance entry to the ops ledger so every ship
    // closeout is hash-chained and externally auditable.
    try {
      appendOpsLedgerEvent(this.db, {
        kind: 'eagle.job.ship_closed',
        ref_type: 'eagle_job_package',
        ref_id: `${jobId}:${jobVersion}`,
        source: closedBy ? { endpoint: 'ship_closeout', actor: closedBy } : null,
      });
    } catch (ledgerErr: any) {
      // Ledger append is best-effort: a missing or locked head row must not
      // roll back a successfully completed ship closeout.
      warnings.push(`ops ledger append skipped: ${String(ledgerErr?.message ?? ledgerErr)}`);
      this.logger.warn(
        { error: String(ledgerErr?.message ?? ledgerErr), job_id: jobId, job_version: jobVersion },
        'Ship closeout ops-ledger append failed (non-fatal)',
      );
    }

    return {
      closed: true,
      warnings,
      stage_run: completed.stage_run,
      artifacts: completed.artifacts,
      summary: {
        job_id: jobId,
        job_version: jobVersion,
        closed_at: completedAt,
        closed_by: closedBy,
        tracking_number: trackingNumber,
        label_uri: labelUri,
        carrier,
        service_level: serviceLevel,
        dispatch_reservation_id: dispatchReservationId,
      },
    };
  }

  markJobPackageStatus(
    jobId: string,
    jobVersion: number,
    status: 'SEALED' | 'VALIDATED' | 'DISPATCHED' | 'PRINTING' | 'QC' | 'CLOSED' | 'FAILED' | 'CANCELED',
  ): void {
    const now = new Date().toISOString();
    this.db.prepare(
      `UPDATE eagle_job_packages
       SET status = ?, updated_at = ?
       WHERE job_id = ? AND job_version = ?`,
    ).run(status, now, jobId, jobVersion);
  }

  startPipelineStage(params: EaglePipelineStageStartInput): Record<string, unknown> {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const stageName = this.requirePipelineStage(params.stage_name, 'stage_name');
    const idempotencyKey = requireText(params.idempotency_key, 'idempotency_key');
    const workerId = params.worker_id ? String(params.worker_id).trim() : null;
    const inputJson = params.input && typeof params.input === 'object'
      ? JSON.stringify(params.input)
      : null;

    this.requireJobPackageExists(jobId, jobVersion);

    const existingByKey = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (existingByKey) {
      this.assertPipelineIdempotencyMatch(existingByKey, jobId, jobVersion, stageName, idempotencyKey);
      return existingByKey;
    }

    this.assertPipelineStagePrerequisite(jobId, jobVersion, stageName);

    const now = new Date().toISOString();
    const attemptRow = this.db.prepare(
      `SELECT COALESCE(MAX(attempt_no), 0) AS max_attempt
       FROM eagle_job_stage_runs
       WHERE job_id = ? AND job_version = ? AND stage_name = ?`,
    ).get(jobId, jobVersion, stageName) as { max_attempt: number } | undefined;
    const attemptNo = Number(attemptRow?.max_attempt ?? 0) + 1;
    const stageRunId = randomUUID();

    this.db.prepare(
      `INSERT INTO eagle_job_stage_runs (
        stage_run_id,
        job_id,
        job_version,
        stage_name,
        attempt_no,
        idempotency_key,
        worker_id,
        status,
        input_json,
        started_at,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'started', ?, ?, ?, ?)`,
    ).run(
      stageRunId,
      jobId,
      jobVersion,
      stageName,
      attemptNo,
      idempotencyKey,
      workerId,
      inputJson,
      now,
      now,
      now,
    );

    return this.getPipelineStageRunById(stageRunId);
  }

  completePipelineStage(params: EaglePipelineStageCompleteInput): {
    stage_run: Record<string, unknown>;
    artifacts: Array<Record<string, unknown>>;
  } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const stageName = this.requirePipelineStage(params.stage_name, 'stage_name');
    const idempotencyKey = requireText(params.idempotency_key, 'idempotency_key');

    this.requireJobPackageExists(jobId, jobVersion);

    const stageRun = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (!stageRun) {
      throw new Error(`invalid pipeline operation: stage run not found for idempotency_key '${idempotencyKey}'`);
    }
    this.assertPipelineIdempotencyMatch(stageRun, jobId, jobVersion, stageName, idempotencyKey);

    if (stageRun.status === 'succeeded' || stageRun.status === 'skipped') {
      const artifacts = this.listPipelineArtifacts(jobId, jobVersion, stageName);
      return { stage_run: stageRun, artifacts };
    }
    if (stageRun.status === 'failed') {
      throw new Error(`invalid pipeline operation: stage '${stageName}' attempt is failed; start a new attempt`);
    }

    const now = new Date().toISOString();
    const outputJson = params.output && typeof params.output === 'object'
      ? JSON.stringify(params.output)
      : null;

    this.db.prepare(
      `UPDATE eagle_job_stage_runs
       SET status = 'succeeded',
           output_json = ?,
           finished_at = ?,
           updated_at = ?
       WHERE stage_run_id = ?`,
    ).run(outputJson, now, now, stageRun.stage_run_id);

    this.syncJobPackageStatusForPipelineStage(jobId, jobVersion, stageName, 'succeeded');

    const artifacts = this.upsertPipelineArtifacts({
      job_id: jobId,
      job_version: jobVersion,
      stage_name: stageName,
      artifacts: params.artifacts ?? [],
    });

    return {
      stage_run: this.getPipelineStageRunById(String(stageRun.stage_run_id)),
      artifacts,
    };
  }

  failPipelineStage(params: EaglePipelineStageFailInput): Record<string, unknown> {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const stageName = this.requirePipelineStage(params.stage_name, 'stage_name');
    const idempotencyKey = requireText(params.idempotency_key, 'idempotency_key');
    const errorMessage = requireText(params.error_message, 'error_message');
    const errorCode = params.error_code ? String(params.error_code).trim() : null;

    this.requireJobPackageExists(jobId, jobVersion);

    const stageRun = this.getPipelineStageRunByIdempotencyKey(idempotencyKey);
    if (!stageRun) {
      throw new Error(`invalid pipeline operation: stage run not found for idempotency_key '${idempotencyKey}'`);
    }
    this.assertPipelineIdempotencyMatch(stageRun, jobId, jobVersion, stageName, idempotencyKey);

    if (stageRun.status === 'failed') {
      return stageRun;
    }
    if (stageRun.status === 'succeeded' || stageRun.status === 'skipped') {
      throw new Error(`invalid pipeline operation: stage '${stageName}' is already ${stageRun.status}`);
    }

    const now = new Date().toISOString();
    const outputJson = params.output && typeof params.output === 'object'
      ? JSON.stringify(params.output)
      : null;
    this.db.prepare(
      `UPDATE eagle_job_stage_runs
       SET status = 'failed',
           output_json = ?,
           error_code = ?,
           error_message = ?,
           finished_at = ?,
           updated_at = ?
       WHERE stage_run_id = ?`,
    ).run(outputJson, errorCode, errorMessage, now, now, stageRun.stage_run_id);

    this.syncJobPackageStatusForPipelineStage(jobId, jobVersion, stageName, 'failed');

    return this.getPipelineStageRunById(String(stageRun.stage_run_id));
  }

  getPipelineState(jobIdInput: string, jobVersionInput?: number): {
    job_package: Record<string, unknown>;
    stages: Array<Record<string, unknown>>;
    artifacts: Array<Record<string, unknown>>;
  } {
    const jobId = requireText(jobIdInput, 'job_id');
    const requestedVersion = Number(jobVersionInput ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;

    const pkg = this.getJobPackage(jobId, jobVersion) as Record<string, unknown> | undefined;
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }

    const stages = this.db.prepare(
      `SELECT *
       FROM eagle_job_stage_runs
       WHERE job_id = ? AND job_version = ?
       ORDER BY started_at ASC, created_at ASC`,
    ).all(jobId, jobVersion) as Array<Record<string, unknown>>;

    const artifacts = this.listPipelineArtifacts(jobId, jobVersion);

    return {
      job_package: pkg,
      stages,
      artifacts,
    };
  }

  ingestHotfolderInbound(params: EagleHotfolderIntakeInput): EagleHotfolderIntakeResult {
    const ripQueueId = requireText(params.rip_queue_id, 'rip_queue_id');
    const mediaSku = requireText(params.media_sku, 'media_sku');
    const inboundFilenameRaw = requireText(params.inbound_filename, 'inbound_filename');
    const inboundFilename = inboundFilenameRaw.split('/').pop()?.split('\\').pop() ?? inboundFilenameRaw;
    const inboundPath = params.inbound_path && String(params.inbound_path).trim().length > 0
      ? String(params.inbound_path).trim()
      : `/eagle/hot/${ripQueueId}/${mediaSku}/inbound/${inboundFilename}`;
    const workPath = inboundPath.includes('/inbound/')
      ? inboundPath.replace('/inbound/', '/work/')
      : `/eagle/hot/${ripQueueId}/${mediaSku}/work/${inboundFilename}`;
    const failPath = inboundPath.includes('/inbound/')
      ? inboundPath.replace('/inbound/', '/fail/')
      : `/eagle/hot/${ripQueueId}/${mediaSku}/fail/${inboundFilename}`;

    const manifest = (params.manifest ?? {}) as Record<string, unknown>;
    const manifestCanonical = canonicalize(manifest as object);
    const manifestHash = toSha256(manifestCanonical);
    const errors: string[] = [];
    const warnings: string[] = [];

    const routing = {
      rip_queue_id: ripQueueId,
      media_sku: mediaSku,
      inbound_path: inboundPath,
      work_path: workPath,
      fail_path: failPath,
    };

    const parsedFilename = this.parseHotfolderManifestFilename(inboundFilename);
    if (!parsedFilename) {
      errors.push(`inbound_filename '${inboundFilename}' does not match canonical hotfolder naming contract`);
    }

    const ripQueue = this.db.prepare(
      `SELECT
         rip_queue_id,
         site_id,
         lane,
         printer_class,
         hotfolder_root,
         allowed_media_prefix,
         state
       FROM eagle_rip_queues
       WHERE rip_queue_id = ?`,
    ).get(ripQueueId) as
      | {
          rip_queue_id: string;
          site_id: string;
          lane: EagleLane;
          printer_class: EaglePrinterClass;
          hotfolder_root: string;
          allowed_media_prefix: string;
          state: 'active' | 'paused' | 'retired';
        }
      | undefined;
    if (!ripQueue) {
      errors.push(`rip_queue_id '${ripQueueId}' is not declared in rip queue registry`);
    } else {
      if (ripQueue.state !== 'active') {
        errors.push(`rip_queue_id '${ripQueueId}' is not active`);
      }
      const allowedMediaPrefix = String(ripQueue.allowed_media_prefix ?? '').trim();
      if (allowedMediaPrefix && !mediaSku.startsWith(allowedMediaPrefix)) {
        errors.push(
          `rip_queue_id '${ripQueueId}' requires media_sku prefix '${allowedMediaPrefix}' but got '${mediaSku}'`,
        );
      }
    }

    const validation = this.validateJobPackage(manifest);
    if (!validation.ok || !validation.normalized) {
      errors.push(...validation.errors);
    }

    if (parsedFilename && validation.normalized) {
      if (parsedFilename.job_id !== validation.normalized.job_id) {
        errors.push(`filename job_id '${parsedFilename.job_id}' does not match manifest job_id '${validation.normalized.job_id}'`);
      }
      if (parsedFilename.job_version !== validation.normalized.job_version) {
        errors.push(
          `filename job_version '${parsedFilename.job_version}' does not match manifest job_version '${validation.normalized.job_version}'`,
        );
      }
      if (parsedFilename.preset_hash !== validation.normalized.preset_hash) {
        errors.push(`filename preset_hash '${parsedFilename.preset_hash}' does not match manifest preset_hash '${validation.normalized.preset_hash}'`);
      }
      if (parsedFilename.printer_class !== validation.normalized.printer_class) {
        errors.push(
          `filename printer_class '${parsedFilename.printer_class}' does not match manifest printer_class '${validation.normalized.printer_class}'`,
        );
      }
      if (parsedFilename.media_sku !== validation.normalized.media_sku) {
        errors.push(`filename media_sku '${parsedFilename.media_sku}' does not match manifest media_sku '${validation.normalized.media_sku}'`);
      }
    }

    if (validation.normalized) {
      if (validation.normalized.media_sku !== mediaSku) {
        errors.push(`request media_sku '${mediaSku}' does not match manifest media_sku '${validation.normalized.media_sku}'`);
      }
      if (ripQueue && validation.normalized.site_id !== ripQueue.site_id) {
        errors.push(
          `rip_queue_id '${ripQueueId}' belongs to site '${ripQueue.site_id}' but manifest has site '${validation.normalized.site_id}'`,
        );
      }
      if (ripQueue && validation.normalized.printer_class !== ripQueue.printer_class) {
        errors.push(
          `rip_queue_id '${ripQueueId}' expects printer_class '${ripQueue.printer_class}' but manifest has '${validation.normalized.printer_class}'`,
        );
      }
      if (ripQueue && validation.normalized.lane !== ripQueue.lane) {
        errors.push(
          `rip_queue_id '${ripQueueId}' expects lane '${ripQueue.lane}' but manifest has '${validation.normalized.lane}'`,
        );
      }
    }

    const checksumManifest = params.checksum?.manifest_sha256 ? normalizeSha256(params.checksum.manifest_sha256) : null;
    if (checksumManifest && checksumManifest !== manifestHash) {
      errors.push(`checksum.manifest_sha256 mismatch: expected ${manifestHash}, got ${checksumManifest}`);
    }

    if (params.artifact_ref && typeof params.artifact_ref === 'object') {
      const artifactRef = params.artifact_ref as Record<string, unknown>;
      const artifactJobId = String(artifactRef.job_id ?? '').trim();
      const artifactJobVersion = Number(artifactRef.job_version);
      if (validation.normalized) {
        if (artifactJobId && artifactJobId !== validation.normalized.job_id) {
          errors.push(`artifact_ref job_id '${artifactJobId}' does not match manifest job_id '${validation.normalized.job_id}'`);
        }
        if (Number.isInteger(artifactJobVersion) && artifactJobVersion > 0 && artifactJobVersion !== validation.normalized.job_version) {
          errors.push(
            `artifact_ref job_version '${artifactJobVersion}' does not match manifest job_version '${validation.normalized.job_version}'`,
          );
        }
      }

      const checksumArtifact = params.checksum?.artifact_ref_sha256
        ? normalizeSha256(params.checksum.artifact_ref_sha256)
        : null;
      if (checksumArtifact) {
        const artifactCanonical = canonicalize(artifactRef as object);
        const artifactHash = toSha256(artifactCanonical);
        if (artifactHash !== checksumArtifact) {
          errors.push(`checksum.artifact_ref_sha256 mismatch: expected ${artifactHash}, got ${checksumArtifact}`);
        }
      }
    }

    const requireManifestSignature =
      params.require_manifest_signature ?? parseEnvFlag('EAGLE_REQUIRE_MANIFEST_SIGNATURE', true);
    const manifestSignature = String(extractManifestField(manifest, 'integrity.signature') ?? '').trim();
    const verifyKey = String(process.env.EAGLE_MANIFEST_VERIFY_PUBKEY ?? '').trim();
    if (requireManifestSignature && !manifestSignature) {
      errors.push('manifest signature is required by intake policy');
    }
    if (manifestSignature) {
      if (!verifyKey) {
        if (requireManifestSignature) {
          errors.push('manifest signature verification key is not configured');
        } else {
          warnings.push('manifest signature provided but EAGLE_MANIFEST_VERIFY_PUBKEY is not configured; signature verification skipped');
        }
      } else {
        const ok = EagleEfosService.verifyEd25519Signature(manifestHash, manifestSignature, verifyKey);
        if (!ok) {
          errors.push('manifest signature verification failed');
        }
      }
    }

    if (errors.length > 0 || !validation.normalized) {
      return {
        accepted: false,
        status: 'rejected',
        errors,
        warnings,
        manifest_hash: manifestHash,
        stage_idempotency_key: null,
        routing,
        stage_run: null,
        validation_stage_run: null,
        artifacts: [],
      };
    }

    // Ensure immutable package exists prior to stage execution; seal is idempotent.
    this.sealJobPackage(manifest, 'hotfolder-intake');

    const stageIdempotencyKey = `pull:${validation.normalized.job_id}:${validation.normalized.job_version}:${manifestHash}`;
    const prefetchArtifacts: EaglePipelineArtifactInput[] = [];
    if (params.artifact_ref && typeof params.artifact_ref === 'object') {
      const artifactRef = params.artifact_ref as Record<string, unknown>;
      const derivativeRenderUri = String(artifactRef.derivative_render_uri ?? '').trim();
      const derivativeRenderHash = String(artifactRef.derivative_render_hash ?? '').trim();
      if (derivativeRenderUri) {
        prefetchArtifacts.push({
          artifact_type: 'derivative',
          artifact_uri: derivativeRenderUri,
          artifact_hash: derivativeRenderHash || undefined,
          metadata: {
            source: 'hotfolder_artifact_ref',
            rip_queue_id: ripQueueId,
          },
        });
      }
    }

    const pulled = this.executePackagePull({
      job_id: validation.normalized.job_id,
      job_version: validation.normalized.job_version,
      idempotency_key: stageIdempotencyKey,
      worker_id: ripQueueId,
      manifest_uri: inboundPath,
      manifest_hash: manifestHash,
      manifest_signature: manifestSignature || null,
      prefetch_artifacts: prefetchArtifacts,
    });
    if (!pulled.completed) {
      return {
        accepted: false,
        status: 'rejected',
        errors: pulled.warnings.length > 0 ? pulled.warnings : ['package pull stage could not be completed'],
        warnings,
        manifest_hash: manifestHash,
        stage_idempotency_key: stageIdempotencyKey,
        routing,
        stage_run: pulled.stage_run ?? null,
        validation_stage_run: null,
        artifacts: pulled.artifacts ?? [],
      };
    }

    const lockIdempotencyKey = `lock:${validation.normalized.job_id}:${validation.normalized.job_version}:${manifestHash}`;
    const validationStage = this.executeValidateAndLock({
      job_id: validation.normalized.job_id,
      job_version: validation.normalized.job_version,
      idempotency_key: lockIdempotencyKey,
      worker_id: ripQueueId,
      require_manifest_signature: requireManifestSignature,
    });
    if (!validationStage.completed) {
      return {
        accepted: false,
        status: 'rejected',
        errors: validationStage.warnings.length > 0
          ? validationStage.warnings
          : ['validate and lock stage could not be completed'],
        warnings: [...warnings, ...pulled.warnings],
        manifest_hash: manifestHash,
        stage_idempotency_key: stageIdempotencyKey,
        routing,
        stage_run: pulled.stage_run ?? null,
        validation_stage_run: validationStage.stage_run ?? null,
        artifacts: pulled.artifacts ?? [],
      };
    }

    return {
      accepted: true,
      status: 'accepted',
      errors: [],
      warnings: [...warnings, ...pulled.warnings, ...validationStage.warnings],
      manifest_hash: manifestHash,
      stage_idempotency_key: stageIdempotencyKey,
      routing,
      stage_run: pulled.stage_run,
      validation_stage_run: validationStage.stage_run,
      artifacts: pulled.artifacts,
    };
  }

  appendTelemetryEvents(params: {
    job_id: string;
    job_version?: number;
    printer_id?: string | null;
    events: EagleTelemetryEventInput[];
  }): { count: number } {
    const jobId = requireText(params.job_id, 'job_id');
    const requestedVersion = Number(params.job_version ?? 1);
    const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0 ? requestedVersion : 1;
    const events = Array.isArray(params.events) ? params.events : [];
    if (events.length === 0) {
      return { count: 0 };
    }

    const pkg = this.getJobPackage(jobId, jobVersion) as
      | {
          site_id: string;
          lane: EagleLane;
          printer_class: EaglePrinterClass;
          target_printer_id: string | null;
        }
      | undefined;

    const normalizedPrinterId = String(params.printer_id ?? pkg?.target_printer_id ?? '').trim();

    let siteId = String(pkg?.site_id ?? '').trim();
    let lane: EagleLane | null = pkg?.lane ?? null;
    let printerClass: EaglePrinterClass | null = pkg?.printer_class ?? null;

    if (normalizedPrinterId) {
      const printer = this.db.prepare(
        `SELECT site_id, lane, printer_class
         FROM eagle_site_printers
         WHERE printer_id = ?`,
      ).get(normalizedPrinterId) as
        | {
            site_id: string;
            lane: EagleLane;
            printer_class: EaglePrinterClass;
          }
        | undefined;

      if (printer) {
        if (!siteId) siteId = printer.site_id;
        if (!lane) lane = printer.lane;
        if (!printerClass) printerClass = printer.printer_class;
      }
    }

    if (!siteId) {
      const fallbackSite = this.db.prepare(
        `SELECT site_id
         FROM eagle_sites
         WHERE status = 'active'
         ORDER BY site_id ASC
         LIMIT 1`,
      ).get() as { site_id: string } | undefined;
      if (!fallbackSite) {
        throw new Error('no active eagle site available for telemetry event recording');
      }
      siteId = fallbackSite.site_id;
    }

    const insert = this.db.prepare(
      `INSERT INTO eagle_telemetry_events (
        telemetry_event_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        job_id,
        job_version,
        spool_hash,
        event_type,
        severity,
        event_ts,
        payload_json,
        raw_payload_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    let count = 0;
    const tx = this.db.transaction((items: EagleTelemetryEventInput[]) => {
      for (const event of items) {
        const eventType = requireText(event.type, 'event.type');
        const payload = event.payload && typeof event.payload === 'object'
          ? event.payload
          : {};
        const eventTs = String(event.ts ?? '').trim() || new Date().toISOString();
        const spoolHash = typeof payload.spool_hash === 'string' && payload.spool_hash.trim()
          ? payload.spool_hash.trim()
          : null;
        const rawPayloadRef = typeof payload.raw_payload_ref === 'string' && payload.raw_payload_ref.trim()
          ? payload.raw_payload_ref.trim()
          : null;
        const severity = this.resolveTelemetrySeverity(eventType, payload);

        insert.run(
          randomUUID(),
          siteId,
          normalizedPrinterId || null,
          lane,
          printerClass,
          jobId,
          jobVersion,
          spoolHash,
          eventType,
          severity,
          eventTs,
          JSON.stringify(payload),
          rawPayloadRef,
        );
        count += 1;
      }
    });
    tx(events);

    return { count };
  }

  private parseHotfolderManifestFilename(filenameInput: string): {
    job_id: string;
    job_version: number;
    preset_hash: string;
    printer_class: EaglePrinterClass;
    media_sku: string;
  } | null {
    const filename = String(filenameInput ?? '').trim();
    const match = /^(.+?)__v(\d+)__(.+?)__(AQ44|AQ64|SOL64)__([A-Za-z0-9_.-]+)\.json$/.exec(filename);
    if (!match) {
      return null;
    }

    const jobVersion = Number(match[2]);
    if (!Number.isInteger(jobVersion) || jobVersion < 1) {
      return null;
    }

    return {
      job_id: match[1],
      job_version: jobVersion,
      preset_hash: match[3],
      printer_class: match[4] as EaglePrinterClass,
      media_sku: match[5],
    };
  }

  private mapDispatchGateError(message: string): string {
    const normalized = String(message ?? '').toLowerCase();
    if (normalized.includes('device_sensed_media_id is required')) return 'media_unknown';
    if (normalized.includes('unknown')) return 'media_unknown';
    if (normalized.includes('inactive media')) return 'media_not_allowed';
    if (normalized.includes('not allowed for printer class')) return 'media_not_allowed';
    if (normalized.includes('media mismatch')) return 'media_mismatch';
    if (normalized.includes('calibration_age_hours is required')) return 'calibration_stale';
    if (normalized.includes('calibration stale')) return 'calibration_stale';
    if (normalized.includes('lane mismatch')) return 'lane_mismatch';
    if (normalized.includes('printer class mismatch')) return 'printer_class_mismatch';
    if (normalized.includes('status') && normalized.includes('does not allow dispatch')) return 'package_status_blocked';
    return 'dispatch_gate_blocked';
  }

  private deriveDispatchFailureReasonCode(
    errors: string[],
    candidates: Array<Record<string, unknown>>,
  ): string {
    const blockedReasons = new Set<string>();
    for (const candidate of Array.isArray(candidates) ? candidates : []) {
      const reasons = Array.isArray(candidate.blocked_reasons) ? candidate.blocked_reasons : [];
      for (const reason of reasons) {
        const normalized = String(reason ?? '').trim().toLowerCase();
        if (normalized) blockedReasons.add(normalized);
      }
    }

    const normalizedErrors = (Array.isArray(errors) ? errors : [])
      .map((error) => String(error ?? '').toLowerCase());

    const hasErrorMatch = (token: string) => normalizedErrors.some((error) => error.includes(token));
    const hasBlocked = (token: string) => blockedReasons.has(token);

    if (hasBlocked('media_not_allowed') || hasErrorMatch('not allowed for printer class') || hasErrorMatch('inactive media')) {
      return 'EXC_MEDIA_NOT_ALLOWED';
    }
    if (hasBlocked('media_mismatch') || hasErrorMatch('media mismatch')) {
      return 'EXC_MEDIA_MISMATCH';
    }
    if (hasBlocked('media_unknown') || hasErrorMatch('media unknown') || hasErrorMatch('device sensed media')) {
      return 'EXC_MEDIA_UNKNOWN';
    }
    if (hasBlocked('calibration_stale') || hasErrorMatch('calibration')) {
      return 'EXC_CAL_STALE';
    }
    if (hasBlocked('queue_reserved') || hasErrorMatch('reserved') || hasErrorMatch('expired') || hasErrorMatch('not active')) {
      return 'EXC_DISPATCH_RESERVATION_CONFLICT';
    }
    if (hasBlocked('printer_status_not_ready') || hasBlocked('lane_mismatch') || hasBlocked('printer_class_mismatch')) {
      return 'EXC_DISPATCH_TARGET_BLOCKED';
    }
    if (hasErrorMatch('no eligible dispatch target') || hasErrorMatch('no active dispatch queues')) {
      return 'EXC_DISPATCH_NO_TARGET';
    }

    return 'EXC_DISPATCH_ERROR';
  }

  private withSiteMediaPolicy(row: Record<string, unknown>): Record<string, unknown> {
    const policy = normalizeSiteMediaPolicy(undefined, {
      mode: String(row.media_policy_mode ?? DEFAULT_SITE_MEDIA_POLICY.mode) as EagleMediaPolicyMode,
      allow_operator_override: Number(row.media_policy_allow_operator_override ?? 0) === 1,
      unknown_media_policy: String(
        row.media_policy_unknown_media_policy ?? DEFAULT_SITE_MEDIA_POLICY.unknown_media_policy,
      ) as EagleUnknownMediaPolicy,
    });

    const copy: Record<string, unknown> = { ...row };
    delete copy.media_policy_mode;
    delete copy.media_policy_allow_operator_override;
    delete copy.media_policy_unknown_media_policy;
    copy.media_policy = policy;
    return copy;
  }

  private resolveSiteMediaPolicy(siteIdInput?: string | null): EagleSiteMediaPolicy {
    const siteId = String(siteIdInput ?? '').trim();
    if (!siteId) {
      const envAutomatic = parseEnvFlag('EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY', true);
      return envAutomatic
        ? DEFAULT_SITE_MEDIA_POLICY
        : normalizeSiteMediaPolicy({ mode: 'mixed', allow_operator_override: true });
    }

    const policyRow = this.db.prepare(
      `SELECT
         media_policy_mode,
         media_policy_allow_operator_override,
         media_policy_unknown_media_policy
       FROM eagle_sites
       WHERE site_id = ?`,
    ).get(siteId) as EagleSitePolicyRow | undefined;

    if (!policyRow) {
      this.logger.warn(
        { site_id: siteId },
        'EFOS site media policy not found; enforcing automatic-only fail-closed policy',
      );
      return DEFAULT_SITE_MEDIA_POLICY;
    }

    return normalizeSiteMediaPolicy(undefined, {
      mode: policyRow.media_policy_mode as EagleMediaPolicyMode,
      allow_operator_override: policyRow.media_policy_allow_operator_override === 1,
      unknown_media_policy: policyRow.media_policy_unknown_media_policy as EagleUnknownMediaPolicy,
    });
  }

  private isAutomaticMediaOnlyPolicyEnabled(siteIdInput?: string | null): boolean {
    const policy = this.resolveSiteMediaPolicy(siteIdInput);
    return policy.mode === 'automatic_only' && !policy.allow_operator_override;
  }

  private expireDispatchReservations(nowIso: string): void {
    this.db.prepare(
      `UPDATE eagle_dispatch_reservations
       SET status = 'expired',
           released_at = ?,
           released_reason = COALESCE(released_reason, 'ttl_expired')
       WHERE status = 'active'
         AND expires_at <= ?`,
    ).run(nowIso, nowIso);
  }

  private getActiveDispatchReservationForJob(
    jobId: string,
    jobVersion: number,
    nowIso: string,
  ): Record<string, unknown> | null {
    const row = this.db.prepare(
      `SELECT *
       FROM eagle_dispatch_reservations
       WHERE job_id = ?
         AND job_version = ?
         AND status = 'active'
         AND expires_at > ?
       ORDER BY reserved_at DESC
       LIMIT 1`,
    ).get(jobId, jobVersion, nowIso) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  private tryReserveDispatchQueue(params: {
    dispatch_queue_id: string;
    printer_id: string;
    job_id: string;
    job_version: number;
    ttl_seconds: number;
  }): Record<string, unknown> | null {
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAtIso = new Date(now.getTime() + (params.ttl_seconds * 1000)).toISOString();
    const reservationId = randomUUID();

    const tx = this.db.transaction(() => {
      this.expireDispatchReservations(nowIso);

      const activeForQueue = this.db.prepare(
        `SELECT reservation_id
         FROM eagle_dispatch_reservations
         WHERE dispatch_queue_id = ?
           AND status = 'active'
           AND expires_at > ?
         LIMIT 1`,
      ).get(params.dispatch_queue_id, nowIso) as { reservation_id: string } | undefined;
      if (activeForQueue) {
        return null;
      }

      const activeForJob = this.db.prepare(
        `SELECT *
         FROM eagle_dispatch_reservations
         WHERE job_id = ?
           AND job_version = ?
           AND status = 'active'
           AND expires_at > ?
         LIMIT 1`,
      ).get(params.job_id, params.job_version, nowIso) as Record<string, unknown> | undefined;
      if (activeForJob) {
        return activeForJob;
      }

      this.db.prepare(
        `INSERT INTO eagle_dispatch_reservations (
          reservation_id,
          dispatch_queue_id,
          printer_id,
          job_id,
          job_version,
          status,
          reserved_at,
          expires_at
        ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      ).run(
        reservationId,
        params.dispatch_queue_id,
        params.printer_id,
        params.job_id,
        params.job_version,
        nowIso,
        expiresAtIso,
      );

      return this.db.prepare(
        `SELECT *
         FROM eagle_dispatch_reservations
         WHERE reservation_id = ?`,
      ).get(reservationId) as Record<string, unknown>;
    });

    try {
      return tx();
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (msg.includes('UNIQUE constraint failed')) {
        return null;
      }
      throw err;
    }
  }

  private requirePipelineStage(value: unknown, field: string): EaglePipelineStage {
    const normalized = requireText(value, field);
    if (!EAGLE_PIPELINE_STAGE_ORDER.includes(normalized as EaglePipelineStage)) {
      throw new Error(`invalid ${field}: '${normalized}'`);
    }
    return normalized as EaglePipelineStage;
  }

  private requireJobPackageExists(jobId: string, jobVersion: number): void {
    const pkg = this.getJobPackage(jobId, jobVersion);
    if (!pkg) {
      throw new Error(`job package '${jobId}' v${jobVersion} not found`);
    }
  }

  private getLatestSucceededStageRun(
    jobId: string,
    jobVersion: number,
    stageName: EaglePipelineStage,
  ): Record<string, unknown> | null {
    const row = this.db.prepare(
      `SELECT *
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = ?
         AND stage_name = ?
         AND status = 'succeeded'
       ORDER BY finished_at DESC, updated_at DESC, created_at DESC
       LIMIT 1`,
    ).get(jobId, jobVersion, stageName) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  private getPipelineStageRunById(stageRunId: string): Record<string, unknown> {
    const row = this.db.prepare(
      `SELECT *
       FROM eagle_job_stage_runs
       WHERE stage_run_id = ?`,
    ).get(stageRunId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error(`pipeline stage run '${stageRunId}' not found`);
    }
    return row;
  }

  private getPipelineStageRunByIdempotencyKey(idempotencyKey: string): (Record<string, unknown> & {
    stage_run_id: string;
    job_id: string;
    job_version: number;
    stage_name: EaglePipelineStage;
    status: EaglePipelineStageRunStatus;
  }) | null {
    const row = this.db.prepare(
      `SELECT *
       FROM eagle_job_stage_runs
       WHERE idempotency_key = ?`,
    ).get(idempotencyKey) as (Record<string, unknown> & {
      stage_run_id: string;
      job_id: string;
      job_version: number;
      stage_name: EaglePipelineStage;
      status: EaglePipelineStageRunStatus;
    }) | undefined;
    return row ?? null;
  }

  private assertPipelineIdempotencyMatch(
    existing: {
      job_id: string;
      job_version: number;
      stage_name: EaglePipelineStage;
    },
    jobId: string,
    jobVersion: number,
    stageName: EaglePipelineStage,
    idempotencyKey: string,
  ): void {
    if (existing.job_id !== jobId || Number(existing.job_version) !== Number(jobVersion) || existing.stage_name !== stageName) {
      throw new Error(
        `invalid idempotency reuse for '${idempotencyKey}': belongs to ${existing.job_id} v${existing.job_version} ${existing.stage_name}`,
      );
    }
  }

  private assertPipelineStagePrerequisite(jobId: string, jobVersion: number, stageName: EaglePipelineStage): void {
    const stageIndex = EAGLE_PIPELINE_STAGE_ORDER.indexOf(stageName);
    if (stageIndex <= 0) {
      return;
    }

    const prerequisiteStage = EAGLE_PIPELINE_STAGE_ORDER[stageIndex - 1];
    const prior = this.db.prepare(
      `SELECT 1 AS ok
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = ?
         AND stage_name = ?
         AND status = 'succeeded'
       LIMIT 1`,
    ).get(jobId, jobVersion, prerequisiteStage) as { ok: number } | undefined;

    if (!prior) {
      throw new Error(
        `invalid pipeline stage order: '${stageName}' requires '${prerequisiteStage}' to succeed first`,
      );
    }
  }

  private listPipelineArtifacts(
    jobId: string,
    jobVersion: number,
    stageName?: EaglePipelineStage,
  ): Array<Record<string, unknown>> {
    const where: string[] = ['job_id = ?', 'job_version = ?'];
    const params: unknown[] = [jobId, jobVersion];
    if (stageName) {
      where.push('created_by_stage = ?');
      params.push(stageName);
    }
    return this.db.prepare(
      `SELECT *
       FROM eagle_job_artifacts
       WHERE ${where.join(' AND ')}
       ORDER BY created_at ASC`,
    ).all(...params) as Array<Record<string, unknown>>;
  }

  private parseJsonObject(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object') {
      return value as Record<string, unknown>;
    }
    if (typeof value !== 'string' || value.trim().length === 0) {
      return {};
    }
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, unknown>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private listStageArtifactHashes(
    jobId: string,
    jobVersion: number,
    stageName: EaglePipelineStage,
    artifactType: EaglePipelineArtifactInput['artifact_type'],
  ): string[] {
    const rows = this.db.prepare(
      `SELECT artifact_hash
       FROM eagle_job_artifacts
       WHERE job_id = ?
         AND job_version = ?
         AND created_by_stage = ?
         AND artifact_type = ?
         AND artifact_hash IS NOT NULL
       ORDER BY created_at ASC`,
    ).all(jobId, jobVersion, stageName, artifactType) as Array<{ artifact_hash: string }>;

    const out: string[] = [];
    for (const row of rows) {
      try {
        const normalized = normalizeSha256(String(row.artifact_hash ?? ''));
        if (!out.includes(normalized)) {
          out.push(normalized);
        }
      } catch {
        // Ignore malformed historical hashes; deterministic checks use valid hashes only.
      }
    }
    return out;
  }

  private upsertPipelineArtifacts(params: {
    job_id: string;
    job_version: number;
    stage_name: EaglePipelineStage;
    artifacts: EaglePipelineArtifactInput[];
  }): Array<Record<string, unknown>> {
    const items = Array.isArray(params.artifacts) ? params.artifacts : [];
    if (items.length === 0) {
      return [];
    }

    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO eagle_job_artifacts (
        artifact_id,
        job_id,
        job_version,
        artifact_type,
        artifact_uri,
        artifact_hash,
        metadata_json,
        created_by_stage,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(job_id, job_version, artifact_type, artifact_uri) DO UPDATE SET
        artifact_hash = excluded.artifact_hash,
        metadata_json = excluded.metadata_json,
        created_by_stage = excluded.created_by_stage`,
    );

    const tx = this.db.transaction(() => {
      for (const item of items) {
        const artifactType = requireText(item.artifact_type, 'artifact.artifact_type');
        if (!EAGLE_PIPELINE_ARTIFACT_TYPES.has(artifactType)) {
          throw new Error(`invalid artifact.artifact_type '${artifactType}'`);
        }
        const artifactUri = requireText(item.artifact_uri, 'artifact.artifact_uri');
        const artifactHash = item.artifact_hash ? String(item.artifact_hash).trim() : null;
        const metadataJson = item.metadata && typeof item.metadata === 'object'
          ? JSON.stringify(item.metadata)
          : null;

        stmt.run(
          randomUUID(),
          params.job_id,
          params.job_version,
          artifactType,
          artifactUri,
          artifactHash,
          metadataJson,
          params.stage_name,
          now,
        );
      }
    });
    tx();

    return this.listPipelineArtifacts(params.job_id, params.job_version, params.stage_name);
  }

  private syncJobPackageStatusForPipelineStage(
    jobId: string,
    jobVersion: number,
    stageName: EaglePipelineStage,
    stageStatus: 'succeeded' | 'failed',
  ): void {
    if (stageStatus === 'failed') {
      this.markJobPackageStatus(jobId, jobVersion, 'FAILED');
      return;
    }

    switch (stageName) {
      case 'JOB_110_VALIDATE_AND_LOCK':
        this.markJobPackageStatus(jobId, jobVersion, 'VALIDATED');
        break;
      case 'JOB_140_PRINT_DISPATCH':
        this.markJobPackageStatus(jobId, jobVersion, 'DISPATCHED');
        break;
      case 'JOB_160_QC_GATE':
        this.markJobPackageStatus(jobId, jobVersion, 'QC');
        break;
      case 'JOB_170_SHIP_CLOSEOUT':
        this.markJobPackageStatus(jobId, jobVersion, 'CLOSED');
        break;
      default:
        break;
    }
  }

  static verifyEd25519Signature(hashValue: string, signatureValue: string, publicKeyPem: string): boolean {
    const signature = parseSignature(signatureValue);
    const normalizedHash = hashValue.startsWith('sha256:') ? hashValue.slice('sha256:'.length) : hashValue;
    const payload = Buffer.from(normalizedHash, 'utf8');
    const key = createPublicKey(publicKeyPem);
    return verify(null, payload, key, signature);
  }

  private maybeVerifyBundleSignature(bundleHash: string, signature?: string) {
    if (!signature) {
      return;
    }

    const publicKeyPem = process.env.EAGLE_BUNDLE_VERIFY_PUBKEY;
    if (!publicKeyPem) {
      this.logger.warn({ bundle_hash: bundleHash }, 'Preset bundle signature provided but EAGLE_BUNDLE_VERIFY_PUBKEY is not configured; skipping cryptographic verification');
      return;
    }

    const ok = EagleEfosService.verifyEd25519Signature(bundleHash, signature, publicKeyPem);
    if (!ok) {
      throw new Error('preset bundle signature verification failed');
    }
  }

  private resolveTelemetrySeverity(
    eventType: string,
    payload: Record<string, unknown>,
  ): 'info' | 'warn' | 'error' | 'critical' {
    const payloadSeverity = typeof payload.severity === 'string' ? payload.severity.trim().toLowerCase() : '';
    if (payloadSeverity === 'info' || payloadSeverity === 'warn' || payloadSeverity === 'error' || payloadSeverity === 'critical') {
      return payloadSeverity;
    }

    switch (eventType) {
      case 'PRINT_START':
      case 'PRINT_END':
      case 'SPOOL':
        return 'info';
      case 'ERROR':
        return 'error';
      default:
        return 'warn';
    }
  }
}

export const EagleMediaNormalizer = {
  normalizeDeviceMediaId,
};
