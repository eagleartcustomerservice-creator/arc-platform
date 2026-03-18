/**
 * Rights Engine
 *
 * Pure, deterministic Rights Expression Language (REL) policy evaluator.
 * Implements ABAC deny-wins semantics: if any statement matches and has
 * effect='deny', the overall decision is deny regardless of allow statements.
 *
 * Also handles DB interactions for:
 *   - Publishing and versioning rights policies
 *   - Computing and storing rights_now snapshots
 */

import { computeObjectHash } from './passportHasher.js';
import type {
  RelPolicyV1,
  RelStatement,
  RelPrincipal,
  RightsEvalContextV1,
  RightsNowResult,
  RelAction,
  ISODateTime,
} from '../contracts/passportV1.js';

export interface RightsSnapshotRow {
  snapshot_id: string;
  passport_id: string;
  computed_at: string;
  rights_now_json: string;
  rights_now_hash: string;
}

// ── Pure Evaluation ───────────────────────────────────────────────────────────

/**
 * Evaluate a REL policy against the given context.
 * Pure function — no DB, no side effects, same inputs → same output every time.
 *
 * Algorithm (deny-wins):
 *   1. Start with default_effect
 *   2. Collect all matching statements for the requested action + principal
 *   3. If ANY matching statement has effect='deny' → overall = deny
 *   4. If ANY matching statement has effect='allow' → overall = allow
 *   5. Otherwise → default_effect
 */
export function evaluatePolicy(
  policyJson: RelPolicyV1,
  context: RightsEvalContextV1,
): RightsNowResult {
  const now = new Date().toISOString() as ISODateTime;
  const ALL_ACTIONS: RelAction[] = [
    'view', 'print', 'download_master', 'sublicense',
    'exhibit', 'reproduce', 'create_derivative', 'sell_print',
  ];

  // Evaluate every action, not just the requested one — produces rights_now map
  const grants: RightsNowResult['grants'] = ALL_ACTIONS.map((action) => {
    const evalCtx: RightsEvalContextV1 = { ...context, action };
    const decision = evaluateSingleAction(policyJson, evalCtx, action);
    return decision;
  });

  return {
    evaluated_at: now,
    default_effect: policyJson.default_effect,
    grants,
    policy_id: policyJson.policy_id,
    policy_version: policyJson.version,
  };
}

/**
 * Evaluate a single action using deny-wins logic.
 */
function evaluateSingleAction(
  policy: RelPolicyV1,
  context: RightsEvalContextV1,
  action: RelAction,
): RightsNowResult['grants'][number] {
  const matchingStatements = policy.statements.filter((stmt) =>
    statementMatchesContext(stmt, action, context),
  );

  // Deny-wins: any matching deny overrides
  const denyStmt = matchingStatements.find((s) => s.effect === 'deny');
  if (denyStmt) {
    return { action, allowed: false, matched_sid: denyStmt.sid, reason: 'explicit_deny' };
  }

  const allowStmt = matchingStatements.find((s) => s.effect === 'allow');
  if (allowStmt) {
    return { action, allowed: true, matched_sid: allowStmt.sid, reason: 'explicit_allow' };
  }

  // No matching statement — use default
  const allowed = policy.default_effect === 'allow';
  return { action, allowed, reason: `default_${policy.default_effect}` };
}

/**
 * Returns true if the statement applies to the given action + context.
 */
function statementMatchesContext(
  stmt: RelStatement,
  action: RelAction,
  context: RightsEvalContextV1,
): boolean {
  // Action must be in the statement's actions list
  if (!stmt.actions.includes(action)) return false;

  // Principal must match
  if (!principalMatches(stmt.principals, context.principal)) return false;

  // Constraints must all pass
  if (stmt.conditions) {
    if (!constraintsPassed(stmt.conditions, context)) return false;
  }

  return true;
}

function principalMatches(
  stmtPrincipals: RelPrincipal[],
  ctxPrincipal: RelPrincipal,
): boolean {
  return stmtPrincipals.some((p) => {
    if (p.type === 'any') return true;
    if (p.type !== ctxPrincipal.type) return false;
    // For typed principals that need an ID match
    if ((p.type === 'partner' || p.type === 'person') && p.id) {
      return p.id === ctxPrincipal.id;
    }
    return true;
  });
}

function constraintsPassed(
  conditions: NonNullable<RelStatement['conditions']>,
  context: RightsEvalContextV1,
): boolean {
  const now = context.requested_at
    ? new Date(context.requested_at)
    : new Date();

  // Time window
  if (conditions.time_window) {
    const { not_before, not_after } = conditions.time_window;
    if (not_before && now < new Date(not_before)) return false;
    if (not_after && now > new Date(not_after)) return false;
  }

  // Geo
  if (conditions.geo && context.geo_country) {
    const { allowed_countries, blocked_countries } = conditions.geo;
    if (blocked_countries && blocked_countries.includes(context.geo_country)) return false;
    if (allowed_countries && !allowed_countries.includes(context.geo_country)) return false;
  }

  // Resolution cap
  if (conditions.resolution_cap !== undefined && context.resolution !== undefined) {
    if (context.resolution > conditions.resolution_cap) return false;
  }

  // Print constraints
  if (conditions.print_constraints && context.print_size_inches) {
    const pc = conditions.print_constraints;
    const { width, height } = context.print_size_inches;
    if (pc.max_width_inches !== undefined && width > pc.max_width_inches) return false;
    if (pc.max_height_inches !== undefined && height > pc.max_height_inches) return false;
    if (pc.allowed_paper_types && context.paper_type) {
      if (!pc.allowed_paper_types.includes(context.paper_type)) return false;
    }
  }

  return true;
}

// ── DB-Backed Operations ──────────────────────────────────────────────────────

export class RightsEngine {
  constructor(private db: any) {}

  /**
   * Get the active policy JSON for a master asset. Returns null if none exists.
   */
  getActivePolicy(masterAssetId: string): RelPolicyV1 | null {
    const row: any = this.db
      .prepare(
        `SELECT rpv.policy_json
         FROM rights_policies rp
         JOIN rights_policy_versions rpv ON rpv.policy_id = rp.policy_id
         WHERE rp.master_asset_id = ? AND rp.status = 'active'
         ORDER BY rpv.version DESC LIMIT 1`,
      )
      .get(masterAssetId);

    if (!row) return null;
    try {
      return JSON.parse(row.policy_json) as RelPolicyV1;
    } catch {
      return null;
    }
  }

  /**
   * Publish a new rights policy for a master asset.
   * Creates or updates the rights_policies row and appends a new version.
   * Returns the policy_id.
   */
  publishPolicy(masterAssetId: string, policyJson: RelPolicyV1, createdBy: string): string {
    const now = new Date().toISOString();

    // Archive any existing active policy
    this.db
      .prepare(
        `UPDATE rights_policies SET status = 'archived', updated_at = ?
         WHERE master_asset_id = ? AND status = 'active'`,
      )
      .run(now, masterAssetId);

    // Insert new active policy
    const policyId: string = this.db
      .prepare(
        `INSERT INTO rights_policies (master_asset_id, status, created_at, updated_at)
         VALUES (?, 'active', ?, ?)
         RETURNING policy_id`,
      )
      .get(masterAssetId, now, now)?.policy_id;

    if (!policyId) {
      throw new Error(`Failed to insert rights_policy for master_asset_id=${masterAssetId}`);
    }

    const policyJsonStr = JSON.stringify(policyJson);
    const policyHash = computeObjectHash(policyJson);

    this.db
      .prepare(
        `INSERT INTO rights_policy_versions
           (policy_id, version, policy_json, policy_hash, created_at, created_by)
         VALUES (?, 1, ?, ?, ?, ?)`,
      )
      .run(policyId, policyJsonStr, policyHash, now, createdBy);

    return policyId;
  }

  /**
   * Compute a rights_now snapshot for a passport and store it in rights_snapshots.
   * Uses the most recent active policy for the passport's master asset.
   * Returns the snapshot row (including rights_now_hash).
   */
  computeSnapshot(
    passportId: string,
    masterAssetId: string,
    context?: Partial<RightsEvalContextV1>,
  ): RightsSnapshotRow | null {
    const policy = this.getActivePolicy(masterAssetId);
    if (!policy) return null;

    const evalContext: RightsEvalContextV1 = {
      principal: { type: 'any' },
      action: 'view',
      ...context,
    };

    const rightsNow = evaluatePolicy(policy, evalContext);
    const rightsNowJson = JSON.stringify(rightsNow);
    const rightsNowHash = computeObjectHash(rightsNow);
    const now = new Date().toISOString();

    const row: any = this.db
      .prepare(
        `INSERT INTO rights_snapshots
           (passport_id, computed_at, rights_now_json, rights_now_hash)
         VALUES (?, ?, ?, ?)
         RETURNING *`,
      )
      .get(passportId, now, rightsNowJson, rightsNowHash);

    return row as RightsSnapshotRow;
  }

  /**
   * Get the most recent rights snapshot for a passport.
   */
  getLatestSnapshot(passportId: string): RightsSnapshotRow | null {
    return (
      this.db
        .prepare(
          `SELECT * FROM rights_snapshots
           WHERE passport_id = ?
           ORDER BY computed_at DESC LIMIT 1`,
        )
        .get(passportId) ?? null
    );
  }

  /**
   * Evaluate a policy directly (pure, exposed for routes).
   */
  evaluate(policyJson: RelPolicyV1, context: RightsEvalContextV1): RightsNowResult {
    return evaluatePolicy(policyJson, context);
  }
}
