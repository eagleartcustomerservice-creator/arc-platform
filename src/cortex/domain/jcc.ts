import type { CortexRunRow, CortexActionRow, CortexReceiptRow } from '../storage/cortexRepo.js';

// ── Audience & Tone Enums ──

export type JccAudienceMode = 'founder' | 'ops' | 'artist' | 'investor' | 'engineer';

export type JccTone = 'calm' | 'assertive' | 'urgent' | 'empathetic';

export type JccSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type JccTimeSensitivity = 'now' | 'today' | 'this_week' | 'backlog';

export type JccConfidenceLevel = 'high' | 'medium' | 'low';

// ── Composite Types ──

export interface JccImpact {
  severity: JccSeverity;
  what_it_means: string;
  who_is_affected: string[];
  time_sensitivity: JccTimeSensitivity;
}

export interface JccEvidenceItem {
  signal: string;
  source: string;
  pointer?: string;
}

export interface JccRecommendedAction {
  action: string;
  owner: string;
  effort: string;
  risk: string;
  success_criteria: string;
}

export interface JccOption {
  option: string;
  pros: string[];
  cons: string[];
  when_to_choose: string;
}

export interface JccConfidence {
  level: JccConfidenceLevel;
  reason: string;
}

export interface JccTechnicalAppendixItem {
  type: string;
  title: string;
  content: string;
}

export interface JccTechnicalAppendix {
  included: boolean;
  items: JccTechnicalAppendixItem[];
}

// ── Full Briefing Envelope ──

export interface JccBriefing {
  jcc_version: string;
  audience_mode: JccAudienceMode;
  tone: JccTone;
  headline: string;
  summary: string;
  impact: JccImpact;
  evidence: JccEvidenceItem[];
  recommended_actions: JccRecommendedAction[];
  options: JccOption[];
  confidence: JccConfidence;
  technical_appendix: JccTechnicalAppendix;
}

// ── Pipeline Input Types ──

export interface JccFacts {
  runId: string;
  run: CortexRunRow;
  actions: CortexActionRow[];
  receipts: CortexReceiptRow[];
  systemMetrics?: {
    currentMode: string;
    recentFailureRate: number;
  };
  timestamp: string;
}

export interface JccNarratorInput {
  facts: JccFacts;
  audience: JccAudienceMode;
  tone: JccTone;
  includeTechnicalAppendix?: boolean;
}

export interface ClassificationResult {
  audience: JccAudienceMode;
  tone: JccTone;
  reason: string;
}

export interface VerificationViolation {
  rule: string;
  description: string;
  repaired: boolean;
}

export interface VerificationResult {
  valid: boolean;
  briefing: JccBriefing;
  violations: VerificationViolation[];
  repaired: boolean;
}

export interface JccResult {
  briefing: JccBriefing;
  verification: VerificationResult;
  schemaValid: boolean;
  schemaErrors?: unknown[];
}
