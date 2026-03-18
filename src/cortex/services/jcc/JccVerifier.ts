import type { JccBriefing, VerificationResult, VerificationViolation } from '../../domain/jcc.js';

const APPENDIX_ITEM_CAP_NON_ENGINEER = 2;

export function verifyBriefing(briefing: JccBriefing): VerificationResult {
  const violations: VerificationViolation[] = [];
  const b = structuredClone(briefing);

  // Rule 1: Evidence required for severity >= medium
  const severityRequiresEvidence = ['medium', 'high', 'critical'];
  if (severityRequiresEvidence.includes(b.impact.severity) && b.evidence.length === 0) {
    b.impact.severity = 'info';
    violations.push({
      rule: 'evidence_required_for_severity',
      description: `Severity was "${briefing.impact.severity}" but no evidence provided — downgraded to "info"`,
      repaired: true,
    });
  }

  // Rule 2: No recommendations without success_criteria
  for (const rec of b.recommended_actions) {
    if (!rec.success_criteria || rec.success_criteria.trim() === '') {
      rec.success_criteria = 'Verify outcome matches expected state';
      violations.push({
        rule: 'success_criteria_required',
        description: `Recommendation "${rec.action}" missing success_criteria — injected default`,
        repaired: true,
      });
    }
  }

  // Rule 3: Confidence cannot be high with 0 evidence
  if (b.confidence.level === 'high' && b.evidence.length === 0) {
    b.confidence.level = 'low';
    b.confidence.reason = 'No evidence available to support high confidence — downgraded';
    violations.push({
      rule: 'confidence_requires_evidence',
      description: 'Confidence was "high" with 0 evidence — downgraded to "low"',
      repaired: true,
    });
  }

  // Rule 4: Technical appendix prohibited for artist/investor
  const appendixProhibited = ['artist', 'investor'];
  if (
    appendixProhibited.includes(b.audience_mode) &&
    b.technical_appendix.included &&
    b.technical_appendix.items.length > 0
  ) {
    b.technical_appendix.included = false;
    b.technical_appendix.items = [];
    violations.push({
      rule: 'technical_appendix_audience_restriction',
      description: `Technical appendix cleared for audience "${b.audience_mode}"`,
      repaired: true,
    });
  }

  // Rule 5: Non-engineer audiences get appendix items capped at 2
  // (even when include_tech=true for founder/ops). Engineers get unlimited.
  if (
    b.audience_mode !== 'engineer' &&
    b.technical_appendix.items.length > APPENDIX_ITEM_CAP_NON_ENGINEER
  ) {
    b.technical_appendix.items = b.technical_appendix.items.slice(0, APPENDIX_ITEM_CAP_NON_ENGINEER);
    violations.push({
      rule: 'appendix_item_cap_non_engineer',
      description: `Technical appendix items truncated to ${APPENDIX_ITEM_CAP_NON_ENGINEER} for audience "${b.audience_mode}"`,
      repaired: true,
    });
  }

  return {
    valid: violations.length === 0,
    briefing: b,
    violations,
    repaired: violations.length > 0,
  };
}
