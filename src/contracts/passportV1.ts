/**
 * Provenance Passport v1 — TypeScript Contracts
 *
 * Pure type definitions — no runtime code.
 * All types are branded for nominal safety.
 *
 * Artefacts:
 *   PassportV1         — the portable, signed provenance passport
 *   EvidencePacketV1   — the "why you should trust it" bundle
 *   RelPolicyV1        — ABAC rights policy (Rights Expression Language)
 *   VerifyResponseV1   — public truth oracle response
 *   RightsEvalContextV1 — input context for policy evaluation
 */

// ── Branded Primitives ──────────────────────────────────────────────────────

declare const __brand: unique symbol;
type Brand<T, B> = T & { [__brand]: B };

export type ULID         = Brand<string, 'ULID'>;
export type Sha256Hex    = Brand<string, 'Sha256Hex'>;
export type ISODateTime  = Brand<string, 'ISODateTime'>;
export type Base64Url    = Brand<string, 'Base64Url'>;
export type URI          = Brand<string, 'URI'>;

// ── REL — Rights Expression Language ───────────────────────────────────────

export type RelAction =
  | 'view'
  | 'print'
  | 'download_master'
  | 'sublicense'
  | 'exhibit'
  | 'reproduce'
  | 'create_derivative'
  | 'sell_print';

export type PrincipalType = 'any' | 'authenticated' | 'partner' | 'owner' | 'person';

export interface RelPrincipal {
  type: PrincipalType;
  id?: string;           // required when type is 'partner' | 'person'
}

export interface PrintConstraints {
  max_prints?: number;
  max_width_inches?: number;
  max_height_inches?: number;
  allowed_paper_types?: string[];
}

export interface CommercialTerms {
  royalty_rate?: number;        // 0.0 – 1.0
  revenue_share?: number;       // 0.0 – 1.0
  min_price_usd?: number;
}

export interface RelConstraints {
  time_window?: {
    not_before?: ISODateTime;
    not_after?: ISODateTime;
  };
  geo?: {
    allowed_countries?: string[];   // ISO 3166-1 alpha-2
    blocked_countries?: string[];
  };
  resolution_cap?: number;          // max pixels on longest edge
  print_constraints?: PrintConstraints;
  commercial_terms?: CommercialTerms;
}

export interface RelStatement {
  sid: string;                       // statement ID, unique within policy
  effect: 'allow' | 'deny';
  principals: RelPrincipal[];
  actions: RelAction[];
  conditions?: RelConstraints;
}

export interface RelPolicyV1 {
  policy_id: string;
  version: number;
  default_effect: 'allow' | 'deny';
  statements: RelStatement[];
  issued_at: ISODateTime;
  issued_by: string;
}

// ── Evidence Packet ─────────────────────────────────────────────────────────

export interface ArtifactManifestEntry {
  file_id: string;
  role: 'primary' | 'derivative' | 'proof' | 'metadata';
  content_hash: Sha256Hex;
  size_bytes: number;
  mime_type: string;
}

export interface EvidencePacketV1 {
  evidence_packet_id: string;
  master_asset_id: string;
  capture_session_id?: string;
  capture_session_hash?: Sha256Hex;
  calibration_bundle_id?: string;
  calibration_bundle_hash?: Sha256Hex;
  qc_report_id?: string;
  qc_report_hash?: Sha256Hex;
  artifact_manifest: ArtifactManifestEntry[];
  assembled_at: ISODateTime;
}

// ── Signature Record ────────────────────────────────────────────────────────

export interface SignatureRecordV1 {
  kid: string;            // signer key ID (matches signer_keys.kid)
  alg: 'ed25519' | 'secp256k1' | 'p256';
  signed_at: ISODateTime;
  payload_hash: Sha256Hex; // sha256(JCS(unsigned_passport)) — what was signed
  sig: Base64Url;          // signature over payload_hash bytes
}

// ── Passport v1 ─────────────────────────────────────────────────────────────

export interface PassportIntegrity {
  passport_hash: Sha256Hex;   // sha256(JCS(full_passport_json))
  fingerprints?: {
    phash?: string;
    dhash?: string;
    ahash?: string;
  };
  content_addressing?: {
    ipfs_cid?: string;
    arweave_tx?: string;
  };
}

export interface PassportSubject {
  master_asset_id: string;
  title: string;
  creator_person_id: string;
  era_id?: string;
  lifecycle_phase?: string;
  fingerprint_hash?: string;  // existing fingerprint_hash from master_assets
}

export interface PassportRights {
  policy_id?: string;
  policy_version?: number;
  rights_now_hash?: Sha256Hex;
  rights_evaluated_at?: ISODateTime;
}

export interface PassportLineage {
  parent_passport_ids?: string[];
  edge_types?: string[];
}

export interface PassportV1 {
  '@context': 'https://arc.io/passport/v1';
  passport_id: string;
  version: number;
  issuer: {
    org_id: string;
    name?: string;
  };
  subject: PassportSubject;
  evidence?: EvidencePacketV1;
  rights?: PassportRights;
  lineage?: PassportLineage;
  status: 'valid' | 'superseded' | 'revoked' | 'disputed';
  issued_at: ISODateTime;
  updated_at: ISODateTime;
  signatures: SignatureRecordV1[];
  integrity?: PassportIntegrity;
}

// ── Verify Response v1 ──────────────────────────────────────────────────────

export interface ConfidenceVector {
  capture_integrity: number;  // 0-1
  provenance_depth: number;   // 0-1
  rights_clarity: number;     // 0-1
  overall: number;            // 0-1 average
}

export interface RightsNowResult {
  evaluated_at: ISODateTime;
  default_effect: 'allow' | 'deny';
  grants: {
    action: RelAction;
    allowed: boolean;
    matched_sid?: string;
    reason?: string;
  }[];
  policy_id?: string;
  policy_version?: number;
}

export interface LineageSummary {
  root_passport_id?: string;
  parent_count: number;
  child_count: number;
  edge_types: string[];
}

export interface VerifyResponseV1 {
  passport_id: string;
  status: {
    state: 'valid' | 'superseded' | 'revoked' | 'disputed' | 'unknown';
    as_of: ISODateTime;
    superseded_by?: string;
  };
  subject?: PassportSubject;
  confidence?: ConfidenceVector;
  rights_now?: RightsNowResult;
  lineage?: LineageSummary;
  signatures?: SignatureRecordV1[];
  verified_at: ISODateTime;
}

// ── Rights Evaluation Context ───────────────────────────────────────────────

export interface RightsEvalContextV1 {
  principal: RelPrincipal;
  action: RelAction;
  requested_at?: ISODateTime;
  geo_country?: string;       // ISO 3166-1 alpha-2
  resolution?: number;        // requested resolution (pixels on longest edge)
  print_size_inches?: { width: number; height: number };
  paper_type?: string;
}
