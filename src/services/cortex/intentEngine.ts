/**
 * Cortex Intent Engine — keyword-based intent classification.
 *
 * Converts natural language or structured requests into system-recognized intents.
 * Each intent maps to a known ARC operation that the WorkflowCatalog can resolve
 * into a deterministic WorkflowSpec.
 *
 * Process chain:
 *   User Input → Keyword Matching → Entity Extraction → IntentResult
 *
 * This is the simple, deterministic path. For dynamic capability-based planning,
 * use CortexPlanner.plan() which does capability extraction + topological sort.
 */

// ── Intent Names ──

export type ArcIntent =
  | 'ARC_ASSET_CERTIFY'
  | 'ARC_ASSET_INGEST'
  | 'ARC_DERIVATIVE_GENERATE'
  | 'ARC_LICENSE_DELIVERY'
  | 'ARC_DATASET_PACKAGE'
  | 'ARC_MINT_PROVENANCE'
  | 'ARC_PRINT_DEPLOY'
  | 'ARC_CMS_PUBLISH'
  | 'ARC_FULL_INTAKE_PUBLISH'
  | 'ARC_HEALTH_CHECK'
  | 'UNKNOWN';

export interface IntentResult {
  intent: ArcIntent;
  confidence: number;
  entities: Record<string, string>;
  raw_text: string;
}

// ── Classification patterns ──
// Ordered most specific → least specific. First match wins for compound patterns.

interface IntentPattern {
  intent: ArcIntent;
  patterns: RegExp[];
  confidence: number;
  compound?: boolean;
}

const INTENT_PATTERNS: IntentPattern[] = [
  // Compound intents (most specific first)
  {
    intent: 'ARC_FULL_INTAKE_PUBLISH',
    patterns: [/ingest.*certif.*publish/i, /full.*intake.*publish/i, /complete.*pipeline/i],
    confidence: 0.95,
    compound: true,
  },
  {
    intent: 'ARC_ASSET_CERTIFY',
    patterns: [
      /certif(?:y|icate)/i,
      /ingest.*certif/i,
      /register.*artwork/i,
      /chroma.*cert/i,
      /issue.*cert/i,
    ],
    confidence: 0.92,
  },
  {
    intent: 'ARC_ASSET_INGEST',
    patterns: [/ingest/i, /intake/i, /import.*asset/i, /register.*asset/i, /upload.*master/i],
    confidence: 0.90,
  },
  {
    intent: 'ARC_DERIVATIVE_GENERATE',
    patterns: [/derivative/i, /render/i, /generate.*output/i, /create.*derivative/i],
    confidence: 0.90,
  },
  {
    intent: 'ARC_LICENSE_DELIVERY',
    patterns: [/licen(?:s|c)/i, /grant.*license/i, /deliver.*license/i, /license.*deliver/i],
    confidence: 0.90,
  },
  {
    intent: 'ARC_MINT_PROVENANCE',
    patterns: [/mint/i, /provenance.*anchor/i, /blockchain.*anchor/i, /nft/i],
    confidence: 0.88,
  },
  {
    intent: 'ARC_DATASET_PACKAGE',
    patterns: [/dataset/i, /package.*data/i, /data.*bundle/i],
    confidence: 0.85,
  },
  {
    intent: 'ARC_PRINT_DEPLOY',
    patterns: [/print.*deploy/i, /deploy.*print/i, /fulfil/i, /print.*job/i],
    confidence: 0.88,
  },
  {
    intent: 'ARC_CMS_PUBLISH',
    patterns: [/cms.*publish/i, /publish.*page/i, /create.*page/i],
    confidence: 0.85,
  },
  {
    intent: 'ARC_HEALTH_CHECK',
    patterns: [/health/i, /status.*check/i, /diagnos/i, /system.*health/i],
    confidence: 0.80,
  },
];

// ── Entity extraction patterns ──

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ASSET_ID_RE = /(?:asset[_\s]?id|master[_\s]?id)[:\s=]*([0-9a-f-]{36})/gi;
const PERSON_ID_RE = /(?:artist|creator|person[_\s]?id|user)[:\s=]*([0-9a-f-]{36})/gi;

export class IntentEngine {
  /**
   * Detect the operational intent from natural text.
   */
  detectIntent(input: string): IntentResult {
    const text = input.toLowerCase();
    const entities = this.extractEntities(input);

    for (const pattern of INTENT_PATTERNS) {
      for (const re of pattern.patterns) {
        if (re.test(text)) {
          return {
            intent: pattern.intent,
            confidence: pattern.confidence,
            entities,
            raw_text: input,
          };
        }
      }
    }

    return {
      intent: 'UNKNOWN',
      confidence: 0.0,
      entities,
      raw_text: input,
    };
  }

  /**
   * Check if intent text matches multiple operations (compound request).
   */
  detectCompound(input: string): ArcIntent[] {
    const text = input.toLowerCase();
    const matched: ArcIntent[] = [];

    for (const pattern of INTENT_PATTERNS) {
      if (pattern.compound) continue; // skip compound patterns
      for (const re of pattern.patterns) {
        if (re.test(text) && !matched.includes(pattern.intent)) {
          matched.push(pattern.intent);
          break;
        }
      }
    }

    return matched;
  }

  /**
   * Extract entity IDs from request text.
   */
  extractEntities(input: string): Record<string, string> {
    const entities: Record<string, string> = {};

    const assetMatches = [...input.matchAll(ASSET_ID_RE)];
    if (assetMatches.length > 0) {
      entities.asset_id = assetMatches[0][1];
    }

    const personMatches = [...input.matchAll(PERSON_ID_RE)];
    if (personMatches.length > 0) {
      entities.person_id = personMatches[0][1];
    }

    // Fallback: any UUID not yet captured
    if (!entities.asset_id && !entities.person_id) {
      const allUuids = [...input.matchAll(UUID_RE)];
      if (allUuids.length > 0) {
        entities.entity_id = allUuids[0][0];
      }
    }

    return entities;
  }

  /**
   * List all known intents.
   */
  getKnownIntents(): ArcIntent[] {
    return INTENT_PATTERNS.map((p) => p.intent);
  }
}
