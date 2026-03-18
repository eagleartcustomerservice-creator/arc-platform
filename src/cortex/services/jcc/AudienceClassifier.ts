import type { JccFacts, JccAudienceMode, JccTone, ClassificationResult } from '../../domain/jcc.js';

/**
 * Founder Mode Default: audience defaults to "founder" unless domain
 * or explicit hint overrides. Tone defaults to "assertive" (founder baseline)
 * and only escalates to "urgent" on failures / tier-2 risk.
 */
export function classifyAudience(
  facts: JccFacts,
  hintAudience?: JccAudienceMode,
  hintTone?: JccTone,
): ClassificationResult {
  const audience = hintAudience ?? deriveAudience(facts);
  const tone = hintTone ?? deriveTone(facts, audience);
  const reason = buildReason(facts, audience, tone, !!hintAudience, !!hintTone);
  return { audience, tone, reason };
}

function deriveAudience(facts: JccFacts): JccAudienceMode {
  const domain = facts.run.intent?.domain;
  switch (domain) {
    case 'efos':
      return 'ops';
    case 'system':
      return 'engineer';
    // email, files, dev, unknown — all default to founder (executive packet)
    default:
      return 'founder';
  }
}

function deriveTone(facts: JccFacts, audience: JccAudienceMode): JccTone {
  const hasFailures = facts.actions.some((a) => a.status === 'failed');
  const riskTier = facts.run.riskTier;

  // Urgent: tier-2 risk or any failures
  if (riskTier === 2 || hasFailures) return 'urgent';

  // Empathetic: pending human confirmation
  const hasPending = facts.actions.some(
    (a) => a.policyOutcome === 'needs_confirmation' || a.status === 'pending_confirmation',
  );
  if (hasPending) return 'empathetic';

  // Founder baseline is assertive; engineer/ops baseline is calm
  if (audience === 'founder' || audience === 'investor') return 'assertive';
  if (riskTier === 1) return 'assertive';

  return 'calm';
}

function buildReason(
  facts: JccFacts,
  audience: JccAudienceMode,
  tone: JccTone,
  audienceOverride: boolean,
  toneOverride: boolean,
): string {
  const parts: string[] = [];
  if (audienceOverride) {
    parts.push(`audience=${audience} (caller override)`);
  } else {
    parts.push(`audience=${audience} (domain=${facts.run.intent?.domain ?? 'unknown'})`);
  }
  if (toneOverride) {
    parts.push(`tone=${tone} (caller override)`);
  } else {
    parts.push(`tone=${tone} (riskTier=${facts.run.riskTier}, audience=${audience})`);
  }
  return parts.join(', ');
}
