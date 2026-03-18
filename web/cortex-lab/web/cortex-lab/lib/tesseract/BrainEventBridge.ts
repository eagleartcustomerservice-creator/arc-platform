import type { PulseCommand } from './types';
import { MODULE_NEURONS } from './topologyConfig';
import { VERTEX_COUNT } from './DodecahedronGeometry';

interface CortexEvent {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

interface EventMapping {
  from: number;
  to: number;
  color: [number, number, number];
}

const MODULE_IDX: Record<string, number> = {};
MODULE_NEURONS.forEach((m, i) => { MODULE_IDX[m.id] = i; });

const M = MODULE_IDX; // shorthand

// Colors by domain
const GREEN: [number, number, number] = [110, 231, 183]; // success / completion
const RED: [number, number, number] = [239, 68, 68];     // failure / block
const GOLD: [number, number, number] = [214, 177, 94];   // certification / auth
const CYAN: [number, number, number] = [103, 232, 249];  // intelligence / progress
const PEACH: [number, number, number] = [253, 186, 116]; // production / EFOS
const LAVENDER: [number, number, number] = [196, 181, 253]; // learning / governance
const BLUSH: [number, number, number] = [239, 134, 142]; // moderation / warning
const SILVER: [number, number, number] = [200, 200, 210]; // neutral / system

const EVENT_MAP: Record<string, EventMapping> = {
  // ── Original SSE mappings ──────────────────────────────────
  'agent:dispatched':    { from: M['fraud-detection'] ?? 0,       to: M['cortex-ai-engine'] ?? 0,      color: GOLD },
  'task:completed':      { from: M['print-state-machine'] ?? 0,   to: M['derivative-factory'] ?? 0,    color: GREEN },
  'task:failed':         { from: M['print-state-machine'] ?? 0,   to: M['quality-scoring'] ?? 0,       color: RED },
  'goal:progress':       { from: M['cortex-ai-engine'] ?? 0,      to: M['recommendation-engine'] ?? 0, color: CYAN },
  'goal:completed':      { from: M['cortex-ai-engine'] ?? 0,      to: M['etl-orchestrator'] ?? 0,      color: GREEN },
  'learning:experience': { from: M['hybrid-search'] ?? 0,         to: M['cortex-ai-engine'] ?? 0,      color: LAVENDER },

  // ── EFOS sublimation events ────────────────────────────────
  'sublimation:job_completed': { from: M['sublimation-pipeline'] ?? 0, to: M['fsma-engine'] ?? 0,       color: PEACH },
  'sublimation:job_failed':    { from: M['fsma-engine'] ?? 0,          to: M['pm-ctc-engine'] ?? 0,     color: RED },
  'sublimation:calibrated':    { from: M['stcc-engine'] ?? 0,          to: M['pm-ctc-engine'] ?? 0,     color: GREEN },
  'sublimation:node_assigned': { from: M['gso-io-engine'] ?? 0,        to: M['fsma-engine'] ?? 0,       color: SILVER },
  'sublimation:watermark':     { from: M['epcv-watermark'] ?? 0,       to: M['certificate-pdf'] ?? 0,   color: GOLD },

  // ── Moderation & governance events ─────────────────────────
  'moderation:scan_blocked':   { from: M['avms-scan-gateway'] ?? 0,    to: M['vgs-risk-engine'] ?? 0,   color: BLUSH },
  'moderation:scan_approved':  { from: M['avms-scan-gateway'] ?? 0,    to: M['vision-analysis'] ?? 0,   color: GREEN },
  'governance:trust_penalty':  { from: M['vgs-risk-engine'] ?? 0,      to: M['fraud-detection'] ?? 0,   color: RED },

  // ── Authorship & registry events ───────────────────────────
  'authorship:certified':      { from: M['ave-authorship'] ?? 0,       to: M['gar-registry'] ?? 0,      color: GOLD },
  'registry:artwork_verified': { from: M['gar-registry'] ?? 0,         to: M['passport-service'] ?? 0,  color: GREEN },

  // ── Market intelligence & curation events ──────────────────
  'amie:valuation_updated':    { from: M['amie-intelligence'] ?? 0,    to: M['recommendation-engine'] ?? 0, color: LAVENDER },
  'ace:exhibition_generated':  { from: M['ace-curator'] ?? 0,          to: M['amie-intelligence'] ?? 0,     color: CYAN },

  // ── Exchange events ────────────────────────────────────────
  'exchange.order_placed':        { from: M['order-matching-engine'] ?? 0, to: M['rights-engine'] ?? 0,       color: CYAN },
  'exchange.order_matched':       { from: M['order-matching-engine'] ?? 0, to: M['etl-orchestrator'] ?? 0,    color: GREEN },
  'exchange.order_cancelled':     { from: M['order-matching-engine'] ?? 0, to: M['cortex-ai-engine'] ?? 0,    color: SILVER },
  'exchange.trade_settled':       { from: M['etl-orchestrator'] ?? 0,      to: M['passport-service'] ?? 0,    color: GREEN },
  'exchange.halt_triggered':      { from: M['order-matching-engine'] ?? 0, to: M['fraud-detection'] ?? 0,     color: RED },
  'exchange.halt_lifted':         { from: M['fraud-detection'] ?? 0,       to: M['order-matching-engine'] ?? 0, color: GREEN },
  'exchange.position_opened':     { from: M['rights-engine'] ?? 0,        to: M['order-matching-engine'] ?? 0, color: CYAN },
  'exchange.position_closed':     { from: M['order-matching-engine'] ?? 0, to: M['rights-engine'] ?? 0,       color: PEACH },
  'exchange.margin_call':         { from: M['fraud-detection'] ?? 0,       to: M['order-matching-engine'] ?? 0, color: RED },
  'exchange.surveillance_alert':  { from: M['fraud-detection'] ?? 0,       to: M['vgs-risk-engine'] ?? 0,     color: BLUSH },

  // ── Licensing events ───────────────────────────────────────
  'licensing.deal_created':       { from: M['rights-engine'] ?? 0,         to: M['recommendation-engine'] ?? 0, color: CYAN },
  'licensing.deal_signed':        { from: M['rights-engine'] ?? 0,         to: M['certificate-pdf'] ?? 0,     color: GOLD },
  'licensing.deal_expired':       { from: M['rights-engine'] ?? 0,         to: M['cortex-ai-engine'] ?? 0,    color: SILVER },
  'licensing.deal_terminated':    { from: M['rights-engine'] ?? 0,         to: M['fraud-detection'] ?? 0,     color: RED },
  'licensing.royalty_accrued':    { from: M['etl-orchestrator'] ?? 0,      to: M['rights-engine'] ?? 0,       color: PEACH },
  'licensing.royalty_paid':       { from: M['rights-engine'] ?? 0,         to: M['passport-service'] ?? 0,    color: GREEN },
  'licensing.usage_reported':     { from: M['recommendation-engine'] ?? 0, to: M['rights-engine'] ?? 0,       color: LAVENDER },
  'licensing.violation_detected': { from: M['fraud-detection'] ?? 0,       to: M['rights-engine'] ?? 0,       color: RED },

  // ── Community events ───────────────────────────────────────
  'community.post_created':       { from: M['hybrid-search'] ?? 0,        to: M['recommendation-engine'] ?? 0, color: CYAN },
  'community.reaction_added':     { from: M['recommendation-engine'] ?? 0, to: M['hybrid-search'] ?? 0,       color: PEACH },
  'community.follow_created':     { from: M['hybrid-search'] ?? 0,        to: M['amie-intelligence'] ?? 0,    color: CYAN },
  'community.follow_removed':     { from: M['amie-intelligence'] ?? 0,    to: M['hybrid-search'] ?? 0,        color: SILVER },
  'community.badge_earned':       { from: M['cortex-ai-engine'] ?? 0,     to: M['passport-service'] ?? 0,     color: GOLD },
  'community.message_sent':       { from: M['hybrid-search'] ?? 0,        to: M['cortex-ai-engine'] ?? 0,     color: SILVER },
  'community.event_created':      { from: M['ace-curator'] ?? 0,          to: M['recommendation-engine'] ?? 0, color: CYAN },
  'community.gallery_published':  { from: M['ace-curator'] ?? 0,          to: M['deep-zoom-tiles'] ?? 0,      color: GREEN },

  // ── Creator events ─────────────────────────────────────────
  'creator.work_published':           { from: M['fingerprint-service'] ?? 0, to: M['metadata-extractor'] ?? 0, color: GREEN },
  'creator.work_updated':             { from: M['metadata-extractor'] ?? 0,  to: M['quality-scoring'] ?? 0,    color: CYAN },
  'creator.verification_completed':   { from: M['ave-authorship'] ?? 0,      to: M['passport-service'] ?? 0,   color: GOLD },
  'creator.payout_initiated':         { from: M['etl-orchestrator'] ?? 0,    to: M['passport-service'] ?? 0,   color: PEACH },
  'creator.payout_completed':         { from: M['passport-service'] ?? 0,    to: M['etl-orchestrator'] ?? 0,   color: GREEN },
  'creator.profile_updated':          { from: M['hybrid-search'] ?? 0,       to: M['passport-service'] ?? 0,   color: SILVER },
  'creator.analytics_milestone':      { from: M['amie-intelligence'] ?? 0,   to: M['cortex-ai-engine'] ?? 0,   color: GOLD },

  // ── EFOS / Sublimation domain events ───────────────────────
  'efos.job_submitted':           { from: M['print-state-machine'] ?? 0, to: M['sublimation-pipeline'] ?? 0, color: PEACH },
  'efos.calibration_passed':      { from: M['stcc-engine'] ?? 0,         to: M['sublimation-pipeline'] ?? 0, color: GREEN },
  'efos.calibration_failed':      { from: M['stcc-engine'] ?? 0,         to: M['pm-ctc-engine'] ?? 0,        color: RED },
  'efos.sublimation_started':     { from: M['sublimation-pipeline'] ?? 0, to: M['fsma-engine'] ?? 0,         color: PEACH },
  'efos.sublimation_completed':   { from: M['sublimation-pipeline'] ?? 0, to: M['epcv-watermark'] ?? 0,      color: GREEN },
  'efos.sublimation_failed':      { from: M['sublimation-pipeline'] ?? 0, to: M['pm-ctc-engine'] ?? 0,       color: RED },
  'efos.watermark_applied':       { from: M['epcv-watermark'] ?? 0,       to: M['certificate-pdf'] ?? 0,     color: GOLD },
  'efos.node_assigned':           { from: M['gso-io-engine'] ?? 0,        to: M['sublimation-pipeline'] ?? 0, color: SILVER },

  // ── Trust / Moderation domain events ───────────────────────
  'trust.scan_completed':     { from: M['avms-scan-gateway'] ?? 0, to: M['cortex-ai-engine'] ?? 0,  color: SILVER },
  'trust.scan_blocked':       { from: M['avms-scan-gateway'] ?? 0, to: M['vgs-risk-engine'] ?? 0,   color: RED },
  'trust.scan_approved':      { from: M['avms-scan-gateway'] ?? 0, to: M['vision-analysis'] ?? 0,   color: GREEN },
  'trust.risk_scored':        { from: M['vgs-risk-engine'] ?? 0,   to: M['fraud-detection'] ?? 0,   color: LAVENDER },
  'trust.certificate_issued': { from: M['ave-authorship'] ?? 0,    to: M['gar-registry'] ?? 0,      color: GOLD },
  'trust.artwork_registered': { from: M['gar-registry'] ?? 0,      to: M['passport-service'] ?? 0,  color: GREEN },
  'trust.penalty_applied':    { from: M['vgs-risk-engine'] ?? 0,   to: M['fraud-detection'] ?? 0,   color: RED },
  'trust.provenance_logged':  { from: M['passport-service'] ?? 0,  to: M['gar-registry'] ?? 0,      color: GOLD },

  // ── Cortex AI Engine events ────────────────────────────────
  'cortex.execution_started':   { from: M['cortex-ai-engine'] ?? 0,     to: M['etl-orchestrator'] ?? 0,      color: CYAN },
  'cortex.execution_completed': { from: M['etl-orchestrator'] ?? 0,     to: M['cortex-ai-engine'] ?? 0,      color: GREEN },
  'cortex.execution_failed':    { from: M['etl-orchestrator'] ?? 0,     to: M['cortex-ai-engine'] ?? 0,      color: RED },
  'cortex.execution_cancelled': { from: M['cortex-ai-engine'] ?? 0,     to: M['etl-orchestrator'] ?? 0,      color: SILVER },
  'cortex.goal_created':        { from: M['cortex-ai-engine'] ?? 0,     to: M['recommendation-engine'] ?? 0, color: CYAN },
  'cortex.goal_started':        { from: M['cortex-ai-engine'] ?? 0,     to: M['turnaround-prediction'] ?? 0, color: PEACH },
  'cortex.goal_progress':       { from: M['turnaround-prediction'] ?? 0, to: M['cortex-ai-engine'] ?? 0,     color: CYAN },
  'cortex.goal_completed':      { from: M['cortex-ai-engine'] ?? 0,     to: M['etl-orchestrator'] ?? 0,      color: GREEN },
  'cortex.goal_failed':         { from: M['cortex-ai-engine'] ?? 0,     to: M['fraud-detection'] ?? 0,       color: RED },
  'cortex.agent_dispatched':    { from: M['cortex-ai-engine'] ?? 0,     to: M['turnaround-prediction'] ?? 0, color: GOLD },
  'cortex.agent_completed':     { from: M['turnaround-prediction'] ?? 0, to: M['cortex-ai-engine'] ?? 0,     color: GREEN },
  'cortex.tool_invoked':        { from: M['cortex-ai-engine'] ?? 0,     to: M['fingerprint-service'] ?? 0,   color: PEACH },
  'cortex.workflow_started':    { from: M['cortex-ai-engine'] ?? 0,     to: M['etl-orchestrator'] ?? 0,      color: CYAN },
  'cortex.workflow_completed':  { from: M['etl-orchestrator'] ?? 0,     to: M['cortex-ai-engine'] ?? 0,      color: GREEN },
  'cortex.policy_decision':     { from: M['vgs-risk-engine'] ?? 0,      to: M['cortex-ai-engine'] ?? 0,      color: LAVENDER },
  'cortex.learning_recorded':   { from: M['hybrid-search'] ?? 0,        to: M['cortex-ai-engine'] ?? 0,      color: LAVENDER },
};

const INTENSITY_BOOST = 0.6;
const INTENSITY_DECAY = 0.3;

export class BrainEventBridge {
  onPulse: ((cmd: PulseCommand) => void) | null = null;
  private intensities = new Float32Array(VERTEX_COUNT);

  handleEvent(event: CortexEvent): void {
    const mapping = EVENT_MAP[event.type];
    if (!mapping) return;
    if (this.onPulse) {
      this.onPulse({ fromVertex: mapping.from, toVertex: mapping.to, color: mapping.color, speed: 0.4 });
    }
    this.intensities[mapping.from] = Math.min(1, this.intensities[mapping.from] + INTENSITY_BOOST);
    this.intensities[mapping.to] = Math.min(1, this.intensities[mapping.to] + INTENSITY_BOOST * 0.5);
  }

  tick(dt: number): void {
    for (let i = 0; i < VERTEX_COUNT; i++) {
      if (this.intensities[i] > 0) {
        this.intensities[i] = Math.max(0, this.intensities[i] - INTENSITY_DECAY * dt);
      }
    }
  }

  getIntensities(): Float32Array {
    return this.intensities;
  }
}
