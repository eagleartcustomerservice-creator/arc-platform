import { createHash } from 'node:crypto';

export interface RiskFactors {
  calibrationAgeDays: number;
  incidentRecurrence: number;
  driftSeverity: number;
  nozzleHealth: number;
  profileMismatch: number;
}

export interface RiskAssessment {
  overallScore: number;
  grade: 'low' | 'moderate' | 'high' | 'critical';
  factors: RiskFactors;
  weightedBreakdown: Record<string, number>;
  assessmentHash: string;
}

const WEIGHTS = {
  calibrationAge: 0.25,
  incidentRecurrence: 0.20,
  driftSeverity: 0.25,
  nozzleHealth: 0.15,
  profileMismatch: 0.15,
} as const;

const THRESHOLDS = {
  calibrationAgeDaysMax: 90,
  incidentRecurrenceMax: 10,
  driftSeverityMax: 1.0,
  nozzleHealthMin: 0.0,
  profileMismatchMax: 1.0,
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeCalibrationAge(days: number): number {
  return clamp(days / THRESHOLDS.calibrationAgeDaysMax, 0, 1);
}

function normalizeIncidentRecurrence(count: number): number {
  return clamp(count / THRESHOLDS.incidentRecurrenceMax, 0, 1);
}

function normalizeDriftSeverity(severity: number): number {
  return clamp(severity / THRESHOLDS.driftSeverityMax, 0, 1);
}

function normalizeNozzleHealth(health: number): number {
  return 1 - clamp(health, 0, 1);
}

function normalizeProfileMismatch(mismatch: number): number {
  return clamp(mismatch / THRESHOLDS.profileMismatchMax, 0, 1);
}

function gradeFromScore(score: number): RiskAssessment['grade'] {
  if (score >= 0.75) return 'critical';
  if (score >= 0.50) return 'high';
  if (score >= 0.25) return 'moderate';
  return 'low';
}

export function computeRiskScore(factors: RiskFactors): RiskAssessment {
  const calNorm = normalizeCalibrationAge(factors.calibrationAgeDays);
  const incNorm = normalizeIncidentRecurrence(factors.incidentRecurrence);
  const driftNorm = normalizeDriftSeverity(factors.driftSeverity);
  const nozzleNorm = normalizeNozzleHealth(factors.nozzleHealth);
  const profileNorm = normalizeProfileMismatch(factors.profileMismatch);

  const weightedBreakdown: Record<string, number> = {
    calibration_age: +(calNorm * WEIGHTS.calibrationAge).toFixed(4),
    incident_recurrence: +(incNorm * WEIGHTS.incidentRecurrence).toFixed(4),
    drift_severity: +(driftNorm * WEIGHTS.driftSeverity).toFixed(4),
    nozzle_health: +(nozzleNorm * WEIGHTS.nozzleHealth).toFixed(4),
    profile_mismatch: +(profileNorm * WEIGHTS.profileMismatch).toFixed(4),
  };

  const overallScore = +(
    calNorm * WEIGHTS.calibrationAge +
    incNorm * WEIGHTS.incidentRecurrence +
    driftNorm * WEIGHTS.driftSeverity +
    nozzleNorm * WEIGHTS.nozzleHealth +
    profileNorm * WEIGHTS.profileMismatch
  ).toFixed(4);

  const payload = JSON.stringify({ factors, weightedBreakdown, overallScore });
  const assessmentHash = createHash('sha256').update(payload, 'utf8').digest('hex');

  return {
    overallScore,
    grade: gradeFromScore(overallScore),
    factors,
    weightedBreakdown,
    assessmentHash,
  };
}

export { WEIGHTS as RISK_WEIGHTS, THRESHOLDS as RISK_THRESHOLDS };
