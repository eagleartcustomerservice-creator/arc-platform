// intentRouter.ts
// Classifies incoming events or textual commands into supported intent categories.
// Handles human commands, system triggers, API calls and scheduled events.

import type { EventPayload } from '../domain/intent.js';
import type { ToolRegistry } from '../governance/ToolRegistry.js';

export type IntentCategory =
  | 'system_operation'
  | 'asset_verification'
  | 'licensing_operation'
  | 'security_event'
  | 'market_analysis'
  | 'user_request';

export interface Intent {
  category: IntentCategory;
  parameters?: Record<string, any>;
}

export interface RoutedIntent {
  category: IntentCategory;
  sub_category: string;
  confidence: number;
  entities: Record<string, string>;
  suggested_verb: string | null;
  suggested_workflow: string | null;
  parameters: Record<string, any>;
  source: EventPayload['source'];
}

// ── Classification patterns ──

interface ClassificationPattern {
  category: IntentCategory;
  sub_category: string;
  keywords: RegExp[];
  weight: number;
}

const PATTERNS: ClassificationPattern[] = [
  // asset_verification
  { category: 'asset_verification', sub_category: 'certification', keywords: [/certif/i, /authenti/i, /passport/i], weight: 1.0 },
  { category: 'asset_verification', sub_category: 'fingerprint', keywords: [/fingerprint/i, /hash/i, /checksum/i], weight: 0.9 },
  { category: 'asset_verification', sub_category: 'verification', keywords: [/verify/i, /validat/i, /check/i], weight: 0.8 },
  { category: 'asset_verification', sub_category: 'provenance', keywords: [/provenance/i, /origin/i, /chain.?of.?custody/i], weight: 0.9 },

  // licensing_operation
  { category: 'licensing_operation', sub_category: 'grant', keywords: [/licen/i, /grant/i, /entitlement/i], weight: 1.0 },
  { category: 'licensing_operation', sub_category: 'revoke', keywords: [/revoke/i, /revocation/i, /terminate/i], weight: 0.9 },
  { category: 'licensing_operation', sub_category: 'contract', keywords: [/contract/i, /rights/i, /agreement/i], weight: 0.8 },

  // security_event
  { category: 'security_event', sub_category: 'fraud', keywords: [/fraud/i, /suspicious/i, /counterfeit/i], weight: 1.0 },
  { category: 'security_event', sub_category: 'breach', keywords: [/breach/i, /unauthorized/i, /intrusion/i], weight: 1.0 },
  { category: 'security_event', sub_category: 'anomaly', keywords: [/anomal/i, /violation/i, /unusual/i], weight: 0.9 },

  // market_analysis
  { category: 'market_analysis', sub_category: 'valuation', keywords: [/valuat/i, /pricing/i, /apprais/i], weight: 1.0 },
  { category: 'market_analysis', sub_category: 'trends', keywords: [/trend/i, /demand/i, /market/i, /analytics/i], weight: 0.8 },

  // system_operation
  { category: 'system_operation', sub_category: 'deployment', keywords: [/deploy/i, /migrat/i, /release/i], weight: 1.0 },
  { category: 'system_operation', sub_category: 'maintenance', keywords: [/backup/i, /maintenance/i, /cleanup/i], weight: 0.9 },
  { category: 'system_operation', sub_category: 'health', keywords: [/health/i, /monitor/i, /diagnos/i, /status/i], weight: 0.8 },

  // user_request
  { category: 'user_request', sub_category: 'crud', keywords: [/create/i, /update/i, /delete/i, /remove/i], weight: 0.7 },
  { category: 'user_request', sub_category: 'query', keywords: [/list/i, /get/i, /search/i, /find/i, /fetch/i], weight: 0.6 },
  { category: 'user_request', sub_category: 'upload', keywords: [/upload/i, /import/i, /ingest/i], weight: 0.7 },

  // goal-originated events
  { category: 'system_operation', sub_category: 'goal_ready', keywords: [/goal_task_ready/i, /goal.*ready/i], weight: 1.0 },
  { category: 'system_operation', sub_category: 'goal_stalled', keywords: [/goal_stalled/i, /goal.*stall/i], weight: 1.0 },
  { category: 'system_operation', sub_category: 'goal_completed', keywords: [/goal_completed/i, /goal.*complete/i], weight: 1.0 },
];

// ── Category → verb mapping ──

const VERB_MAP: Record<string, string> = {
  'asset_verification:certification': 'asset.certify',
  'asset_verification:fingerprint': 'compliance.hash.verify',
  'asset_verification:verification': 'asset.view',
  'asset_verification:provenance': 'asset.provenance.read',
  'licensing_operation:grant': 'license.grant.issue',
  'licensing_operation:revoke': 'license.grant.revoke',
  'licensing_operation:contract': 'license.contract.generate',
  'security_event:fraud': 'ops.incident.create',
  'security_event:breach': 'ops.incident.create',
  'security_event:anomaly': 'ops.incident.create',
  'market_analysis:valuation': 'analytics.market.compute',
  'market_analysis:trends': 'analytics.market.read',
  'system_operation:deployment': 'ops.migrations.run',
  'system_operation:maintenance': 'ops.health.check',
  'system_operation:health': 'system.health',
  'user_request:crud': 'asset.record.update',
  'user_request:query': 'system.query.read',
  'user_request:upload': 'asset.ingest',
};

// ── Workflow mapping ──

const WORKFLOW_MAP: Partial<Record<IntentCategory, string>> = {
  asset_verification: 'wf.asset_certification',
  licensing_operation: 'wf.license_issuance',
  security_event: 'wf.incident_response',
};

// ── Entity extraction patterns ──

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const MASTER_ID_RE = /(?:master[_\s]?id|asset)[:\s]*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
const PERSON_ID_RE = /(?:person[_\s]?id|creator|artist|user)[:\s]*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
const WORKFLOW_ID_RE = /\b(wf\.[a-z_]+)\b/gi;
const TOOL_ID_RE = /\b([a-z]+\.[a-z]+\.[a-z_.]+)\b/g;

export class IntentRouter {
  private readonly registry: ToolRegistry | null;

  constructor(registry?: ToolRegistry) {
    this.registry = registry ?? null;
  }

  /**
   * Analyze an incoming event payload and return a classified intent.
   */
  public route(payload: EventPayload): RoutedIntent {
    const text = this.extractText(payload);
    const { category, sub_category, confidence } = this.classify(text, payload);
    const entities = this.extractEntities(text);
    const verbKey = `${category}:${sub_category}`;
    const suggested_verb = this.mapToGovernanceVerb({ category, sub_category }) ?? null;

    return {
      category,
      sub_category,
      confidence,
      entities,
      suggested_verb,
      suggested_workflow: WORKFLOW_MAP[category] ?? null,
      parameters: { ...payload.data },
      source: payload.source,
    };
  }

  /**
   * Classify text into intent category + sub-category.
   */
  public classify(text: string, payload?: EventPayload): {
    category: IntentCategory;
    sub_category: string;
    confidence: number;
  } {
    if (!text || text.trim().length === 0) {
      return { category: 'system_operation', sub_category: 'unknown', confidence: 0.1 };
    }

    // Score each pattern
    let bestScore = 0;
    let bestPattern: ClassificationPattern | null = null;

    for (const pattern of PATTERNS) {
      let matchCount = 0;
      for (const kw of pattern.keywords) {
        if (kw.test(text)) matchCount++;
      }
      if (matchCount === 0) continue;

      const score = (matchCount / pattern.keywords.length) * pattern.weight;
      if (score > bestScore) {
        bestScore = score;
        bestPattern = pattern;
      }
    }

    if (!bestPattern) {
      // Source-based fallback
      if (payload?.source === 'schedule') {
        return { category: 'system_operation', sub_category: 'scheduled', confidence: 0.3 };
      }
      if (payload?.source === 'webhook') {
        return { category: 'system_operation', sub_category: 'webhook', confidence: 0.3 };
      }
      return { category: 'user_request', sub_category: 'unknown', confidence: 0.2 };
    }

    // Confidence: base from match score, boosted by source alignment
    let confidence = Math.min(bestScore, 1.0);
    if (payload?.source === 'system' && bestPattern.category === 'system_operation') {
      confidence = Math.min(confidence + 0.15, 1.0);
    }
    if (payload?.source === 'user' && bestPattern.category === 'user_request') {
      confidence = Math.min(confidence + 0.1, 1.0);
    }

    return {
      category: bestPattern.category,
      sub_category: bestPattern.sub_category,
      confidence: Math.round(confidence * 100) / 100,
    };
  }

  /**
   * Extract entity IDs from text (UUIDs, workflow IDs, tool IDs).
   */
  public extractEntities(text: string): Record<string, string> {
    const entities: Record<string, string> = {};

    // Master / asset IDs
    const masterMatches = [...text.matchAll(MASTER_ID_RE)];
    if (masterMatches.length > 0) {
      entities.master_id = masterMatches[0][1];
    }

    // Person IDs
    const personMatches = [...text.matchAll(PERSON_ID_RE)];
    if (personMatches.length > 0) {
      entities.person_id = personMatches[0][1];
    }

    // Workflow IDs
    const wfMatches = [...text.matchAll(WORKFLOW_ID_RE)];
    if (wfMatches.length > 0) {
      entities.workflow_id = wfMatches[0][1];
    }

    // Tool IDs (dotted identifiers)
    const toolMatches = [...text.matchAll(TOOL_ID_RE)];
    for (const m of toolMatches) {
      if (this.registry?.get(m[1])) {
        entities.tool_id = m[1];
        break;
      }
    }

    // Fallback: capture any UUID not already matched
    if (!entities.master_id && !entities.person_id) {
      const allUuids = [...text.matchAll(UUID_RE)];
      if (allUuids.length > 0) {
        entities.entity_id = allUuids[0][0];
      }
    }

    return entities;
  }

  /**
   * Map a routed intent to the closest governance verb.
   */
  public mapToGovernanceVerb(intent: { category: IntentCategory; sub_category: string }): string | null {
    return VERB_MAP[`${intent.category}:${intent.sub_category}`] ?? null;
  }

  // ── Internal ──

  private extractText(payload: EventPayload): string {
    const parts: string[] = [];

    if (payload.type) parts.push(payload.type);

    if (payload.data) {
      for (const key of ['text', 'message', 'description', 'command', 'title', 'subject', 'query']) {
        if (typeof payload.data[key] === 'string') {
          parts.push(payload.data[key] as string);
        }
      }
    }

    return parts.join(' ');
  }
}
