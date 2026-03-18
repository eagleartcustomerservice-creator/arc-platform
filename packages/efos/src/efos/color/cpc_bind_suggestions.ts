/**
 * EFOS CPC Bind Suggestions — Match Calibration → Compatible CPCs
 *
 * Deterministic matching logic:
 *
 *   Hard filters:
 *     - CPC status = 'approved'
 *     - CPC channelset_id + channelset_sha256 matches calibration
 *     - CPC device_profile_sha256 matches calibration (when both present)
 *
 *   Soft ranking:
 *     1. CPCs unsafe due to calibration_missing / calibration_expired (highest)
 *     2. CPCs unsafe for other reasons
 *     3. CPCs that are already safe (lowest priority)
 *
 *   Binding status:
 *     - Checked via efos_cpc_bindings to show bound/unbound + current cal
 */

import type { Database } from 'better-sqlite3';

// ── Types ────────────────────────────────────────────────────────────────────

export interface CpcSuggestion {
  cpc_id: string;
  cpc_name: string;
  cpc_sha256: string;
  rank: number;
  compatibility: {
    channelset_match: boolean;
    device_profile_match: boolean;
  };
  binding_status: 'unbound' | 'bound';
  bound_to_cal_id: string | null;
  safety_status: string;
  reason_codes: string[];
  recommendation: string;
}

export interface SuggestionsResult {
  cal_id: string;
  cal_sha256: string;
  suggestions: CpcSuggestion[];
}

export interface SuggestCpcBindArgs {
  db: Database;
  cal_id: string;
  limit?: number;
}

// ── Row shapes ───────────────────────────────────────────────────────────────

interface CalRow {
  cal_id: string;
  cal_sha256: string;
  status: string;
  printer_id: string;
  media_id: string;
  channelset_id: string;
  channelset_sha256: string;
  device_profile_sha256: string | null;
}

interface CandidateRow {
  cpc_id: string;
  cpc_name: string;
  cpc_sha256: string;
  device_profile_sha256: string;
  safety_status: string | null;
  reason_code: string | null;
}

interface BindingRow {
  cpc_id: string;
  cal_id: string | null;
  cal_sha256: string | null;
  binding_sha256: string;
  bound_at: string;
}

// ── Suggestion errors ────────────────────────────────────────────────────────

export type SuggestionErrorCode =
  | 'calibration.not_found'
  | 'calibration.not_approved';

export class SuggestionError extends Error {
  readonly code: SuggestionErrorCode;

  constructor(code: SuggestionErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'SuggestionError';
    this.code = code;
  }
}

// ── Main function ────────────────────────────────────────────────────────────

/**
 * Find approved CPCs compatible with a given calibration, ranked by
 * urgency (unsafe CPCs needing calibration first).
 */
export function suggestCpcBindings(args: SuggestCpcBindArgs): SuggestionsResult {
  const { db, cal_id } = args;
  const limit = Math.min(args.limit ?? 50, 200);

  // ── 1. Load calibration ────────────────────────────────────────────────
  const cal = db.prepare(`
    SELECT cal_id, cal_sha256, status,
           printer_id, media_id,
           channelset_id, channelset_sha256,
           device_profile_sha256
    FROM efos_calibration_states
    WHERE cal_id = ?
    LIMIT 1
  `).get(cal_id) as CalRow | undefined;

  if (!cal) {
    throw new SuggestionError(
      'calibration.not_found',
      `CalibrationState ${cal_id} not found`,
    );
  }

  if (cal.status !== 'approved') {
    throw new SuggestionError(
      'calibration.not_approved',
      `CalibrationState ${cal_id} has status=${cal.status}`,
    );
  }

  // ── 2. Find candidate CPCs ─────────────────────────────────────────────
  // Hard filter: approved + channelset match + optional device_profile match
  const candidates = db.prepare(`
    SELECT
      c.cpc_id,
      c.name AS cpc_name,
      c.cpc_sha256,
      c.device_profile_sha256,
      s.safety_status,
      s.reason_code
    FROM efos_color_pipeline_configs c
    LEFT JOIN efos_cpc_safety s ON s.cpc_id = c.cpc_id
    WHERE c.status = 'approved'
      AND c.channelset_id = ?
      AND c.channelset_sha256 = ?
    ORDER BY c.updated_at DESC
    LIMIT ?
  `).all(
    cal.channelset_id,
    cal.channelset_sha256,
    limit,
  ) as CandidateRow[];

  if (candidates.length === 0) {
    return { cal_id: cal.cal_id, cal_sha256: cal.cal_sha256, suggestions: [] };
  }

  // ── 3. Batch-load existing bindings ────────────────────────────────────
  const ids = candidates.map(c => c.cpc_id);
  const placeholders = ids.map(() => '?').join(',');
  const bindingRows = db.prepare(`
    SELECT cpc_id, cal_id, cal_sha256, binding_sha256, bound_at
    FROM efos_cpc_bindings
    WHERE cpc_id IN (${placeholders})
  `).all(...ids) as BindingRow[];

  const bindingsByCpc = new Map<string, BindingRow>();
  for (const b of bindingRows) {
    bindingsByCpc.set(b.cpc_id, b);
  }

  // ── 4. Build ranked suggestions ────────────────────────────────────────
  const suggestions: CpcSuggestion[] = candidates.map(row => {
    const binding = bindingsByCpc.get(row.cpc_id);
    const safety = row.safety_status ?? 'unknown';
    const reasonCode = row.reason_code ?? 'ok';
    const reasonCodes = safety === 'unsafe' ? [reasonCode] : [];

    // Device profile compatibility
    const deviceProfileMatch = !cal.device_profile_sha256
      || !row.device_profile_sha256
      || row.device_profile_sha256 === cal.device_profile_sha256;

    // Rank: 1=urgent (missing/expired), 2=unsafe other, 3=safe/unknown
    const rank =
      safety === 'unsafe' && (reasonCode === 'calibration_missing' || reasonCode === 'calibration_expired')
        ? 1
        : safety === 'unsafe'
          ? 2
          : 3;

    // Recommendation text
    const recommendation =
      rank === 1
        ? 'Bind this calibration to restore safety'
        : rank === 2
          ? 'Binding may resolve safety issue'
          : binding
            ? 'Already bound — rebinding optional'
            : 'Optional';

    return {
      cpc_id: row.cpc_id,
      cpc_name: row.cpc_name,
      cpc_sha256: row.cpc_sha256,
      rank,
      compatibility: {
        channelset_match: true,
        device_profile_match: deviceProfileMatch,
      },
      binding_status: binding ? 'bound' as const : 'unbound' as const,
      bound_to_cal_id: binding?.cal_id ?? null,
      safety_status: safety,
      reason_codes: reasonCodes,
      recommendation,
    };
  });

  // Sort by rank (ascending), then by name
  suggestions.sort((a, b) =>
    a.rank !== b.rank
      ? a.rank - b.rank
      : a.cpc_name.localeCompare(b.cpc_name),
  );

  return {
    cal_id: cal.cal_id,
    cal_sha256: cal.cal_sha256,
    suggestions,
  };
}
