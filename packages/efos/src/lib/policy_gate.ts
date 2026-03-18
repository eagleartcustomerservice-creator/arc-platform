/**
 * EFOS Policy Gate — Bounded patch validation for Change Requests.
 *
 * This is the hard boundary that prevents AI or operators from proposing
 * changes to sensitive or out-of-scope paths.
 *
 * Rules (v1):
 *   - Patch must be non-empty.
 *   - Every patch op path must start with an allowed prefix.
 *   - Every patch op path must NOT start with a denied prefix.
 *   - Only "add", "replace", "remove" ops are allowed (RFC 6902 subset).
 *   - "add" and "replace" ops must include a value.
 *
 * Defaults (overridden by cr.guardrails if present):
 *   allowed_paths_prefixes: ["/color", "/screening", "/transport", "/ops"]
 *   deny_paths:             ["/secrets", "/keys", "/auth"]
 */

export interface JsonPatchOp {
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: unknown;
}

export interface PolicyGateResult {
  ok: true;
}

export interface PolicyGateFailure {
  ok: false;
  code: string;
  message: string;
}

export type PolicyGateOutcome = PolicyGateResult | PolicyGateFailure;

const DEFAULT_ALLOWED_PREFIXES = ['/color', '/screening', '/transport', '/ops'];

// Canonical deny list — ALWAYS enforced by the server, regardless of what
// a writer includes in their guardrails. Writers may add more paths in
// guardrails.deny_paths, but they can NEVER remove these.
const CANONICAL_DENY_PATHS = ['/secrets', '/keys', '/auth', '/users', '/rbac'];

const VALID_OPS = new Set<string>(['add', 'replace', 'remove']);

/**
 * Validate a Change Request proposed_change object against path guardrails.
 *
 * @param cr  The proposed_change JSON (must have a `patch` array).
 */
export function validateChangeRequestAgainstGuardrails(
  cr: unknown,
): PolicyGateOutcome {
  if (cr === null || typeof cr !== 'object' || Array.isArray(cr)) {
    return { ok: false, code: 'cr.invalid_payload', message: 'proposed_change must be an object.' };
  }

  const proposal = cr as Record<string, unknown>;
  const patch: unknown = proposal.patch;

  if (!Array.isArray(patch) || patch.length === 0) {
    return { ok: false, code: 'cr.no_patch', message: 'Change request must include at least one patch operation.' };
  }

  const guardrails = (proposal.guardrails as Record<string, unknown> | undefined) ?? {};
  const allowedPrefixes: string[] =
    Array.isArray(guardrails.allowed_paths_prefixes)
      ? (guardrails.allowed_paths_prefixes as string[])
      : DEFAULT_ALLOWED_PREFIXES;

  // Always start from the server-canonical deny list.
  // Writer-provided deny_paths are additive — they can add more deny entries
  // but can never remove the canonical ones.
  const extraDenyPaths: string[] = Array.isArray(guardrails.deny_paths)
    ? (guardrails.deny_paths as string[]).filter(
        (p) => !CANONICAL_DENY_PATHS.includes(p),
      )
    : [];
  const denyPaths: string[] = [...CANONICAL_DENY_PATHS, ...extraDenyPaths];

  for (const rawOp of patch) {
    if (rawOp === null || typeof rawOp !== 'object' || Array.isArray(rawOp)) {
      return { ok: false, code: 'cr.bad_op', message: 'Each patch entry must be an object.' };
    }

    const op = rawOp as Record<string, unknown>;

    if (typeof op.op !== 'string' || !VALID_OPS.has(op.op)) {
      return {
        ok: false,
        code: 'cr.bad_op',
        message: `Invalid op "${op.op}". Allowed: add, replace, remove.`,
      };
    }

    if (typeof op.path !== 'string' || !op.path.startsWith('/')) {
      return { ok: false, code: 'cr.bad_path', message: 'Patch op missing valid path (must start with /).' };
    }

    // Deny list (exact prefix match)
    for (const d of denyPaths) {
      if (op.path === d || op.path.startsWith(d + '/')) {
        return {
          ok: false,
          code: 'cr.deny_path',
          message: `Path denied by policy gate: ${op.path}`,
        };
      }
    }

    // Allow list
    const isAllowed = allowedPrefixes.some(
      (p) => op.path === p || (op.path as string).startsWith(p + '/'),
    );
    if (!isAllowed) {
      return {
        ok: false,
        code: 'cr.path_out_of_scope',
        message: `Path out of allowed scope: ${op.path}. Allowed prefixes: ${allowedPrefixes.join(', ')}`,
      };
    }

    // "add" and "replace" require a value
    if ((op.op === 'add' || op.op === 'replace') && op.value === undefined) {
      return {
        ok: false,
        code: 'cr.missing_value',
        message: `Op "${op.op}" requires a value at path ${op.path}`,
      };
    }
  }

  return { ok: true };
}

// ── JSON Pointer helper (RFC 6901) ───────────────────────────────────────────

/**
 * Resolve the parent object and leaf key for a JSON Pointer path.
 * Creates intermediate objects as needed for "add" operations.
 */
export function resolvePointer(
  obj: Record<string, unknown>,
  path: string,
): { parent: Record<string, unknown>; key: string } {
  const parts = path
    .split('/')
    .slice(1)
    .map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));

  let cur: Record<string, unknown> = obj;
  for (const p of parts.slice(0, -1)) {
    if (cur[p] == null || typeof cur[p] !== 'object' || Array.isArray(cur[p])) {
      cur[p] = {};
    }
    cur = cur[p] as Record<string, unknown>;
  }

  return { parent: cur, key: parts[parts.length - 1] };
}

/**
 * Apply a validated patch array to a mutable policy document in-place.
 * Supports add / replace / remove.
 */
export function applyPatch(
  doc: Record<string, unknown>,
  patch: JsonPatchOp[],
): void {
  for (const op of patch) {
    const { parent, key } = resolvePointer(doc, op.path);
    if (op.op === 'remove') {
      delete parent[key];
    } else {
      // add | replace
      parent[key] = op.value;
    }
  }
}
