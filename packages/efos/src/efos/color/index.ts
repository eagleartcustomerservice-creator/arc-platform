/**
 * EFOS Color — CPC Safety + Remediation + Signed Admin Actions
 *
 * Barrel export for the CPC safety subsystem:
 *
 *   cpc_safety_types        — types, policy, result, errors
 *   cpc_safety_evaluator    — pure deterministic safety function
 *   cpc_safety_updater      — DB persistence + event emission + incidents
 *   remediation_types       — DRP types, builder policy, errors
 *   remediation_builder     — pure deterministic template builder
 *   remediation_service     — DB persistence for remediation plans
 *   admin_action_types      — signed action + binding schemas
 *   admin_action_service    — prepare/commit + Ed25519 verification
 *   cpc_bind_suggestions    — calibration → compatible CPC matching
 *   cpc_safety_refresh      — targeted batch safety re-evaluation
 */

export {
  CpcSafetyError,
  DEFAULT_CPC_SAFETY_POLICY,
} from './cpc_safety_types.js';

export type {
  CpcSafetyStatus,
  CpcSafetyReasonCode,
  CpcSafetyPolicyV1,
  CpcSafetyResult,
  CalValidityRow,
  CalRow,
  CpcSafetyErrorCode,
  IncidentSeverity,
} from './cpc_safety_types.js';

export {
  evaluateCpcSafety,
} from './cpc_safety_evaluator.js';

export type {
  EvaluateCpcSafetyArgs,
} from './cpc_safety_evaluator.js';

export {
  updateCpcSafety,
  updateCpcSafetyBatch,
} from './cpc_safety_updater.js';

export type {
  UpdateCpcSafetyArgs,
} from './cpc_safety_updater.js';

// ── Remediation ──────────────────────────────────────────────────────────────

export {
  RemediationError,
  DEFAULT_REMEDIATION_BUILDER_POLICY,
} from './remediation_types.js';

export type {
  RemediationPlanV1,
  RemediationStep,
  RemediationStepVerification,
  RemediationAiBlock,
  RemediationTrigger,
  RemediationObjective,
  RemediationPrefill,
  RemediationEvidence,
  RemediationBuilderPolicy,
  BuildRemediationPlanArgs,
  RemediationErrorCode,
  AiConfidence,
  AiStatus,
} from './remediation_types.js';

export {
  buildRemediationPlanV1,
} from './remediation_builder.js';

export {
  generatePlan,
  getPlan,
  listPlansForCpc,
  updatePlanAi,
  markPlanAiFailed,
} from './remediation_service.js';

export type {
  GeneratePlanArgs,
  UpdateAiArgs,
} from './remediation_service.js';

// ── Admin Actions + CPC Bindings ─────────────────────────────────────────────

export {
  AdminActionError,
  ACTION_TTL_MS,
} from './admin_action_types.js';

export type {
  AdminKeyRow,
  AdminKeyStatus,
  AdminKeyAlgorithm,
  AdminActionRow,
  AdminActionType,
  AdminActionStatus,
  LinkCalibrationToCpcActionV1,
  CpcBindingRow,
  CpcBindingStatus,
  CpcBindingObjectV1,
  CpcBindingEventRow,
  CpcBindingEventType,
  PrepareActionRequest,
  PrepareActionResponse,
  CommitActionRequest,
  CommitActionResponse,
  AdminActionErrorCode,
} from './admin_action_types.js';

export {
  prepareAction,
  commitAction,
} from './admin_action_service.js';

export type {
  PrepareArgs,
  CommitArgs,
} from './admin_action_service.js';

// ── CPC Bind Suggestions ────────────────────────────────────────────────────

export {
  suggestCpcBindings,
  SuggestionError,
} from './cpc_bind_suggestions.js';

export type {
  CpcSuggestion,
  SuggestionsResult,
  SuggestCpcBindArgs,
  SuggestionErrorCode,
} from './cpc_bind_suggestions.js';

// ── CPC Safety Refresh (targeted batch) ──────────────────────────────────────

export {
  refreshCpcSafety,
} from './cpc_safety_refresh.js';

export type {
  SafetyRefreshItem,
  SafetyRefreshResult,
  RefreshSafetyArgs,
} from './cpc_safety_refresh.js';
