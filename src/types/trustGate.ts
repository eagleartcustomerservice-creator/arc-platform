/**
 * Trust Gate + Derivative Factory + Rights Ledger Lite — Type Definitions
 *
 * Provenance classes, policy matrix, row interfaces, and input types
 * for the enforcement chain:
 *
 *   Asset → Provenance → Rights Grant → Derivative Recipe → Render → Commerce
 */

// ═══════════════════════════════════════════════════════════════
// Provenance Classes + Policy
// ═══════════════════════════════════════════════════════════════

export type ProvenanceClass = 'CHROMA_CAPTURED' | 'ARTIST_VERIFIED' | 'UNVERIFIED';

export type TrustGateAction =
  | 'DERIVATIVE_GENERATE'
  | 'SKU_CREATE'
  | 'LIST_PUBLISH'
  | 'PRINT_SUBMIT'
  | 'LICENSE_ISSUE'
  | 'MINT_TOKEN';

export type BadgeCode =
  | 'CHROMA_CERTIFIED'
  | 'OPC_LEVEL_5'
  | 'OPC_LEVEL_4'
  | 'ARTIST_VERIFIED'
  | 'PROVENANCE_COMPLETE';

export type EvidenceType = 'CAPTURE_SESSION' | 'ARTIST_KYC' | 'MANUAL_ADMIN';

/**
 * The canonical policy matrix.
 * Maps each provenance class to the set of actions it allows.
 */
export const PROVENANCE_POLICY_MATRIX: Record<ProvenanceClass, TrustGateAction[]> = {
  CHROMA_CAPTURED: [
    'DERIVATIVE_GENERATE',
    'SKU_CREATE',
    'LIST_PUBLISH',
    'PRINT_SUBMIT',
    'LICENSE_ISSUE',
    'MINT_TOKEN',
  ],
  ARTIST_VERIFIED: [
    'DERIVATIVE_GENERATE',
    'SKU_CREATE',
    'LIST_PUBLISH',
    'PRINT_SUBMIT',
  ],
  UNVERIFIED: [],
};

export interface AssertAllowedResult {
  allowed: boolean;
  reason: string;
  provenance_class: ProvenanceClass | null;
  badges: BadgeCode[];
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_asset_provenance
// ═══════════════════════════════════════════════════════════════

export interface ArcAssetProvenance {
  provenance_id: string;
  master_asset_id: string;
  provenance_class: ProvenanceClass;
  evidence_type: EvidenceType;
  evidence_id: string | null;
  badge_codes: string; // JSON array
  cert_signed_at: string | null;
  cert_signer_key_id: string | null;
  assigned_by: string;
  assigned_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_chroma_capture_sessions
// ═══════════════════════════════════════════════════════════════

export type ChromaSessionType = 'full_capture' | 're_capture' | 'calibration_only';
export type ChromaSessionStatus = 'open' | 'capturing' | 'processing' | 'completed' | 'failed';

export interface ArcChromaCaptureSession {
  capture_session_id: string;
  master_asset_id: string | null;
  operator_person_id: string;
  session_type: ChromaSessionType;
  status: ChromaSessionStatus;
  equipment_manifest_json: string | null;
  calibration_profile_id: string | null;
  started_at: string;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_artist_verifications
// ═══════════════════════════════════════════════════════════════

export type VerificationMethod = 'kyc_identity' | 'portfolio_review' | 'in_person' | 'institutional_voucher';
export type VerificationLevel = 'basic' | 'standard' | 'enhanced';
export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export interface ArcArtistVerification {
  verification_id: string;
  artist_person_id: string;
  verification_method: VerificationMethod;
  verification_level: VerificationLevel;
  status: VerificationStatus;
  reviewer_person_id: string | null;
  reviewed_at: string | null;
  evidence_json: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_derivative_recipes
// ═══════════════════════════════════════════════════════════════

export type RecipeOutputType = 'print' | 'web' | 'thumbnail' | 'analysis';
export type RecipeStatus = 'draft' | 'approved' | 'deprecated';

export interface ArcDerivativeRecipe {
  recipe_id: string;
  recipe_name: string;
  recipe_version: number;
  recipe_spec_json: string;
  recipe_hash_sha256: string;
  output_type: RecipeOutputType;
  media_family: string | null;
  status: RecipeStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/**
 * The canonical recipe spec structure stored in recipe_spec_json.
 * This is the minimum required fields for deterministic derivative generation.
 */
export interface RecipeSpec {
  target_w_in: number;
  target_h_in: number;
  dpi: number;
  color_policy: 'tag_only' | 'convert';
  sharpen_policy: 'off' | 'default';
  resample_policy: 'lanczos' | 'bicubic';
  crop_policy: 'fit' | 'fill' | 'none';
  border_baked: boolean;
  output_icc?: string;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_derivatives
// ═══════════════════════════════════════════════════════════════

export type DerivativeStatus = 'pending' | 'rendering' | 'complete' | 'failed';

export interface ArcDerivative {
  derivative_id: string;
  master_asset_id: string;
  recipe_id: string;
  render_spec_id: string | null;
  master_sha256: string;
  recipe_hash_sha256: string;
  output_sha256: string;
  output_file_path: string | null;
  output_px_width: number | null;
  output_px_height: number | null;
  output_file_size_bytes: number | null;
  generator_version: string;
  provenance_class: ProvenanceClass;
  status: DerivativeStatus;
  error_message: string | null;
  rendered_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_derivative_entitlements
// ═══════════════════════════════════════════════════════════════

export type EntitlementType = 'PRINT' | 'LICENSE' | 'MINT' | 'PREVIEW_ONLY';

export interface ArcDerivativeEntitlement {
  entitlement_id: string;
  derivative_id: string;
  entitlement_type: EntitlementType;
  granted_at: string;
  granted_by: string | null;
  revoked_at: string | null;
  notes: string | null;
}

// ═══════════════════════════════════════════════════════════════
// Row Interfaces — arc_rights_grants
// ═══════════════════════════════════════════════════════════════

export type RightType = 'PRINT' | 'LICENSE' | 'MINT';
export type GranteeType = 'platform' | 'person' | 'institution' | 'partner';
export type GrantStatus = 'active' | 'expired' | 'revoked' | 'exhausted';

export interface ArcRightsGrant {
  grant_id: string;
  master_asset_id: string;
  right_type: RightType;
  grantee_type: GranteeType;
  grantee_id: string | null;
  territory: string;
  max_editions: number | null;
  editions_used: number;
  valid_from: string;
  valid_until: string | null;
  status: GrantStatus;
  granted_by: string;
  granted_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Input Types
// ═══════════════════════════════════════════════════════════════

export interface AssignProvenanceInput {
  provenance_class: ProvenanceClass;
  evidence_type: EvidenceType;
  evidence_id?: string;
  notes?: string;
}

export interface CreateChromaCaptureSessionInput {
  operator_person_id: string;
  session_type: ChromaSessionType;
  equipment_manifest_json?: string;
  calibration_profile_id?: string;
  notes?: string;
}

export interface VerifyArtistInput {
  verification_method: VerificationMethod;
  verification_level: VerificationLevel;
  evidence_json?: string;
}

export interface CreateRecipeInput {
  recipe_name: string;
  recipe_spec_json: RecipeSpec;
  output_type: RecipeOutputType;
  media_family?: string;
}

export interface GenerateDerivativeInput {
  master_asset_id: string;
  recipe_id: string;
}

export interface CreateRightsGrantInput {
  master_asset_id: string;
  right_type: RightType;
  grantee_type: GranteeType;
  grantee_id?: string;
  territory?: string;
  max_editions?: number;
  valid_from?: string;
  valid_until?: string;
  granted_by: string;
}

export interface CheckRightResult {
  granted: boolean;
  grant_id?: string;
  reason: string;
}
