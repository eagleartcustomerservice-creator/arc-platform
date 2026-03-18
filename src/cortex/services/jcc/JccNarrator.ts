import type {
  JccBriefing,
  JccNarratorInput,
  JccFacts,
  JccAudienceMode,
  JccTone,
  JccImpact,
  JccSeverity,
  JccTimeSensitivity,
  JccEvidenceItem,
  JccRecommendedAction,
  JccOption,
  JccConfidence,
  JccConfidenceLevel,
  JccTechnicalAppendix,
} from '../../domain/jcc.js';

const JCC_VERSION = '1.0.0';
const MAX_EVIDENCE_ITEMS = 6;

export class JccNarrator {
  buildBriefing(input: JccNarratorInput): JccBriefing {
    const { facts, audience, tone, includeTechnicalAppendix } = input;
    const evidence = this.buildEvidence(facts);
    return {
      jcc_version: JCC_VERSION,
      audience_mode: audience,
      tone,
      headline: this.buildHeadline(facts, tone, audience),
      summary: this.buildSummary(facts, audience, tone),
      impact: this.buildImpact(facts, audience),
      evidence,
      recommended_actions: this.buildRecommendedActions(facts, audience),
      options: this.buildOptions(facts, audience),
      confidence: this.buildConfidence(facts, evidence),
      technical_appendix: this.buildTechnicalAppendix(facts, audience, includeTechnicalAppendix),
    };
  }

  // ── Headline ──
  // Founder mode: business-impact language, no run IDs.
  // Engineer mode: include run ID for traceability.
  private buildHeadline(facts: JccFacts, tone: JccTone, audience: JccAudienceMode): string {
    const status = facts.run.status;
    const actionCount = facts.actions.length;
    const failedCount = facts.actions.filter((a) => a.status === 'failed').length;
    const domain = facts.run.intent?.domain ?? 'system';
    const isFounderLike = audience === 'founder' || audience === 'investor';

    let prefix = '';
    if (tone === 'urgent') prefix = 'ACTION REQUIRED: ';
    else if (tone === 'assertive' && failedCount > 0) prefix = 'ATTENTION: ';

    if (status === 'failed' || failedCount > 0) {
      if (isFounderLike) {
        const msg = failedCount === actionCount
          ? `${domain} operations failed — immediate attention needed`
          : `${domain} operations partially failed (${failedCount}/${actionCount})`;
        return (prefix + msg).slice(0, 120);
      }
      const msg = failedCount === actionCount
        ? `Run ${facts.runId.slice(0, 8)} failed — all ${actionCount} actions unsuccessful`
        : `Run ${facts.runId.slice(0, 8)} — ${failedCount}/${actionCount} actions failed`;
      return (prefix + msg).slice(0, 120);
    }

    if (status === 'awaiting_confirmation') {
      if (isFounderLike) {
        return (prefix + `Decision needed: ${domain} operation awaiting your confirmation`).slice(0, 120);
      }
      return (prefix + `Run ${facts.runId.slice(0, 8)} awaiting confirmation`).slice(0, 120);
    }

    if (status === 'completed') {
      if (isFounderLike) {
        return (`${domain} operation completed successfully`).slice(0, 120);
      }
      return (`Run ${facts.runId.slice(0, 8)} completed — ${actionCount} action${actionCount !== 1 ? 's' : ''} executed`).slice(0, 120);
    }

    if (isFounderLike) {
      return (`${domain} operation in progress`).slice(0, 120);
    }
    return (`Run ${facts.runId.slice(0, 8)} — status: ${status}`).slice(0, 120);
  }

  // ── Summary ──
  // Founder mode gets "bottom line upfront" + business framing.
  // Each audience gets a tailored template. 2-6 sentences, no code.
  private buildSummary(facts: JccFacts, audience: JccAudienceMode, tone: JccTone): string {
    const { run, actions, receipts } = facts;
    const succeeded = actions.filter((a) => a.status === 'executed').length;
    const failed = actions.filter((a) => a.status === 'failed').length;
    const total = actions.length;
    const domain = run.intent?.domain ?? 'unknown';

    if (audience === 'founder') {
      return this.founderSummary(domain, succeeded, failed, total, tone, run.riskTier);
    }

    const statusLine = `Cortex processed "${run.transcript}" (${domain}). ${succeeded}/${total} actions succeeded${failed > 0 ? `, ${failed} failed` : ''}.`;

    const templates: Record<Exclude<JccAudienceMode, 'founder'>, string> = {
      ops: `${statusLine} Operational status: risk tier ${run.riskTier}, mode "${run.mode}".`,
      artist: `${statusLine} Your creative workflow ${failed > 0 ? 'encountered an issue — we are working on it' : 'is on track'}.`,
      investor: `${statusLine} Portfolio impact: ${failed > 0 ? 'monitoring required — no capital at risk' : 'nominal, all systems green'}.`,
      engineer: `${statusLine} Risk tier: ${run.riskTier}, run status: ${run.status}. ${receipts.length} receipt${receipts.length !== 1 ? 's' : ''} recorded.`,
    };

    let summary = templates[audience];
    if (tone === 'urgent' && failed > 0) {
      summary += ' Immediate review recommended.';
    }
    return summary;
  }

  private founderSummary(
    domain: string,
    succeeded: number,
    failed: number,
    total: number,
    tone: JccTone,
    riskTier: number,
  ): string {
    const parts: string[] = [];

    // Bottom line upfront
    if (failed === 0 && total > 0) {
      parts.push(`All ${domain} operations completed successfully — no action needed from you.`);
    } else if (failed > 0 && failed === total) {
      parts.push(`${domain} operations failed across the board.`);
      parts.push('This will impact downstream workflows unless resolved.');
    } else if (failed > 0) {
      parts.push(`${domain} operations partially completed: ${succeeded}/${total} succeeded, ${failed} need attention.`);
    } else {
      parts.push(`${domain} operation is in progress.`);
    }

    // Time sensitivity / risk framing
    if (riskTier === 2) {
      parts.push('This is a high-risk operation — outcomes should be verified before proceeding.');
    } else if (failed > 0 && tone === 'urgent') {
      parts.push('Not urgent today, but becomes urgent if failures persist beyond the next retry window.');
    }

    // Tradeoff hint for partial failures
    if (failed > 0 && succeeded > 0) {
      parts.push('Main risk is silent drift on the failed actions; secondary risk is user-facing trust if left unresolved.');
    }

    return parts.join(' ');
  }

  // ── Impact ──
  private buildImpact(facts: JccFacts, audience: JccAudienceMode): JccImpact {
    const failed = facts.actions.filter((a) => a.status === 'failed').length;
    const riskTier = facts.run.riskTier;
    const severity: JccSeverity = this.deriveSeverity(riskTier, failed, facts.actions.length);
    const isFounderLike = audience === 'founder' || audience === 'investor';

    const domains = new Set<string>();
    for (const a of facts.actions) domains.add(a.provider);
    const whoIsAffected = isFounderLike
      ? this.founderAffectedParties(domains, failed)
      : Array.from(domains).map((d) => `${d} service consumers`);
    if (whoIsAffected.length === 0) whoIsAffected.push('system operators');

    const timeSensitivity: JccTimeSensitivity =
      severity === 'critical' || severity === 'high' ? 'now'
        : severity === 'medium' ? 'today'
          : severity === 'low' ? 'this_week'
            : 'backlog';

    return {
      severity,
      what_it_means: isFounderLike
        ? this.founderImpactDescription(severity, failed, facts.actions.length)
        : this.technicalImpactDescription(severity, failed, facts.actions.length),
      who_is_affected: whoIsAffected,
      time_sensitivity: timeSensitivity,
    };
  }

  private founderAffectedParties(domains: Set<string>, failed: number): string[] {
    const parties: string[] = [];
    if (domains.has('gmail') || domains.has('mail')) parties.push('communications pipeline');
    if (domains.has('efos')) parties.push('quality operations');
    if (domains.has('system')) parties.push('platform infrastructure');
    if (parties.length === 0) parties.push('operations');
    if (failed > 0) parties.push('downstream customer experience');
    return parties;
  }

  private founderImpactDescription(severity: JccSeverity, failed: number, total: number): string {
    if (severity === 'critical') return `Critical failure: ${failed}/${total} operations down. This will delay fulfillment unless we intervene now.`;
    if (severity === 'high') return `${failed > 0 ? `${failed}/${total} operations failed` : 'High-risk execution completed'} — escalation recommended before this compounds.`;
    if (severity === 'medium') return `Partial execution: ${failed}/${total} actions need attention. Not blocking yet, but becomes blocking if unresolved today.`;
    if (severity === 'low') return 'Operations completed at elevated risk tier. Worth monitoring but no action needed right now.';
    return 'All operations completed successfully. No immediate action required.';
  }

  private technicalImpactDescription(severity: JccSeverity, failed: number, total: number): string {
    if (severity === 'critical') return `Critical: ${failed}/${total} high-risk actions failed. Manual intervention required.`;
    if (severity === 'high') return `${failed > 0 ? `${failed}/${total} actions failed` : 'High-risk tier'} — escalation may be needed.`;
    if (severity === 'medium') return `${failed}/${total} actions failed. Partial execution — review results before proceeding.`;
    if (severity === 'low') return 'All actions completed at elevated risk tier. Monitor for unexpected outcomes.';
    return 'All actions completed successfully. No immediate action required.';
  }

  private deriveSeverity(riskTier: number, failedCount: number, totalCount: number): JccSeverity {
    if (riskTier === 2 && failedCount > 0) return 'critical';
    if (riskTier === 2) return 'high';
    if (failedCount > 0 && failedCount === totalCount) return 'high';
    if (failedCount > 0) return 'medium';
    if (riskTier === 1) return 'low';
    return 'info';
  }

  // ── Evidence ──
  // Human-readable signals capped at MAX_EVIDENCE_ITEMS (spec: 3-6 max).
  private buildEvidence(facts: JccFacts): JccEvidenceItem[] {
    const evidence: JccEvidenceItem[] = [];

    for (const action of facts.actions) {
      const status = action.status === 'executed' ? 'completed successfully' : action.status;
      evidence.push({
        signal: `${action.actionId} ${status} via ${action.provider} (policy: ${action.policyOutcome})`,
        source: action.provider,
        pointer: action.actionRunId,
      });
    }

    for (const receipt of facts.receipts) {
      evidence.push({
        signal: receipt.summary,
        source: receipt.actionId,
        pointer: receipt.receiptId,
      });
    }

    return evidence.slice(0, MAX_EVIDENCE_ITEMS);
  }

  // ── Recommended Actions ──
  // All actions use imperative verbs and include success criteria.
  private buildRecommendedActions(facts: JccFacts, audience: JccAudienceMode): JccRecommendedAction[] {
    const recommendations: JccRecommendedAction[] = [];
    const failedActions = facts.actions.filter((a) => a.status === 'failed');
    const blockedActions = facts.actions.filter((a) => a.status === 'blocked');
    const isFounderLike = audience === 'founder' || audience === 'investor';

    for (const action of failedActions) {
      recommendations.push({
        action: `Retry "${action.actionId}" to restore normal operation`,
        owner: isFounderLike ? 'ops team' : 'engineering',
        effort: 'low',
        risk: action.riskTier === 2 ? 'high — verify before re-executing' : 'low',
        success_criteria: `"${action.actionId}" returns status "executed" with no error`,
      });
    }

    for (const action of blockedActions) {
      recommendations.push({
        action: `Unblock "${action.actionId}" — currently held by policy: ${action.policyReason}`,
        owner: 'ops team',
        effort: 'medium',
        risk: 'medium — requires policy review',
        success_criteria: `"${action.actionId}" transitions to "executed" or is explicitly denied`,
      });
    }

    if (facts.run.riskTier === 2 && failedActions.length === 0) {
      recommendations.push({
        action: 'Verify high-risk execution outcomes match expectations',
        owner: isFounderLike ? 'you (or delegate to ops)' : 'ops team',
        effort: 'low',
        risk: 'low',
        success_criteria: 'All tier-2 action outputs reviewed and confirmed correct',
      });
    }

    // Cap at 3 for founder (spec: 1-3 recommended next actions)
    return isFounderLike ? recommendations.slice(0, 3) : recommendations;
  }

  // ── Options ──
  // Founder mode gets tradeoff framing (speed vs correctness vs cost).
  private buildOptions(facts: JccFacts, audience: JccAudienceMode): JccOption[] {
    if (facts.run.status !== 'awaiting_confirmation') return [];

    const pendingActions = facts.actions.filter(
      (a) => a.policyOutcome === 'needs_confirmation' || a.status === 'pending_confirmation',
    );
    if (pendingActions.length === 0) return [];

    const isFounderLike = audience === 'founder' || audience === 'investor';

    if (isFounderLike) {
      return [
        {
          option: 'Approve and execute now',
          pros: ['Operations resume immediately', 'No downstream delay'],
          cons: ['Elevated risk requires your sign-off'],
          when_to_choose: 'Speed matters more than extra verification',
        },
        {
          option: 'Hold for review',
          pros: ['More time to assess risk', 'Can delegate to ops for deeper check'],
          cons: ['Delays the operation', 'May cascade to dependent workflows'],
          when_to_choose: 'Correctness and safety matter more than speed',
        },
        {
          option: 'Deny and cancel',
          pros: ['Zero risk', 'Clean rollback'],
          cons: ['Requested operation abandoned'],
          when_to_choose: 'The operation is no longer needed or the risk is unacceptable',
        },
      ];
    }

    return [
      {
        option: 'Confirm and execute',
        pros: ['Completes the requested operation', 'No further delay'],
        cons: ['Risk tier requires acknowledgment'],
        when_to_choose: 'When you have reviewed the pending actions and accept the risk',
      },
      {
        option: 'Deny and cancel',
        pros: ['No side effects', 'Safe default'],
        cons: ['Requested operation will not complete'],
        when_to_choose: 'When the operation is no longer needed or risk is unacceptable',
      },
    ];
  }

  // ── Confidence ──
  // High: ≥3 signals, no contradictions (>80% success). Medium: 1-2 signals
  // or partial observability. Low: inference-heavy, missing, or conflicting.
  private buildConfidence(facts: JccFacts, evidence: JccEvidenceItem[]): JccConfidence {
    const evidenceCount = evidence.length;
    const totalActions = facts.actions.length;
    const executedCount = facts.actions.filter((a) => a.status === 'executed').length;
    const failedCount = facts.actions.filter((a) => a.status === 'failed').length;
    const successRate = totalActions > 0 ? executedCount / totalActions : 0;
    const hasContradictions = executedCount > 0 && failedCount > 0;

    let level: JccConfidenceLevel;
    let reason: string;

    if (evidenceCount === 0) {
      level = 'low';
      reason = 'No evidence collected — inference-heavy assessment';
    } else if (evidenceCount >= 3 && !hasContradictions && successRate > 0.8) {
      level = 'high';
      reason = `${evidenceCount} signals confirm outcome; ${Math.round(successRate * 100)}% success rate, no contradictions`;
    } else if (hasContradictions) {
      level = 'low';
      reason = `Conflicting signals: ${executedCount} succeeded, ${failedCount} failed — root cause unconfirmed`;
    } else {
      level = 'medium';
      reason = `${evidenceCount} signal${evidenceCount !== 1 ? 's' : ''} with partial observability; ${Math.round(successRate * 100)}% success rate`;
    }

    return { level, reason };
  }

  // ── Technical Appendix ──
  // Founder mode: off by default unless include_tech=true.
  // Engineer/ops: on by default.
  private buildTechnicalAppendix(
    facts: JccFacts,
    audience: JccAudienceMode,
    requested?: boolean,
  ): JccTechnicalAppendix {
    // Founder/artist/investor: appendix off unless explicitly requested
    const autoInclude = audience === 'engineer' || audience === 'ops';
    if (!autoInclude && requested !== true) {
      return { included: false, items: [] };
    }

    const items = [];

    if (facts.actions.length > 0) {
      items.push({
        type: 'action_detail',
        title: 'Action I/O Summary',
        content: JSON.stringify(
          facts.actions.map((a) => ({
            actionRunId: a.actionRunId,
            actionId: a.actionId,
            provider: a.provider,
            status: a.status,
            policyOutcome: a.policyOutcome,
            input: a.input,
            output: a.output,
            errorText: a.errorText,
          })),
          null,
          2,
        ),
      });
    }

    if (facts.receipts.length > 0) {
      items.push({
        type: 'receipt_detail',
        title: 'Receipt Summary',
        content: JSON.stringify(
          facts.receipts.map((r) => ({
            receiptId: r.receiptId,
            actionId: r.actionId,
            ok: r.ok,
            summary: r.summary,
            errorText: r.errorText,
          })),
          null,
          2,
        ),
      });
    }

    return { included: items.length > 0, items };
  }
}
