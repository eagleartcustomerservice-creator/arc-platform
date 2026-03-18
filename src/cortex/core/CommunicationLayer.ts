import type { CortexMemoryEngine } from './MemoryEngine.js';

/* ────────────────────────── types ────────────────────────── */

export type PersonaName = 'curator' | 'analyst' | 'advisor' | 'system';

export interface Persona {
  name: PersonaName;
  tone: string;
  verbosity: 'concise' | 'moderate' | 'verbose';
}

export interface ComposeRequest {
  intent: string;
  context: Record<string, unknown>;
  persona?: PersonaName;
  format?: 'text' | 'markdown' | 'structured';
}

export interface ComposeResponse {
  message: string;
  persona: PersonaName;
  context_used: string[];
}

/* ────────────────────────── personas ────────────────────────── */

const PERSONAS: Record<PersonaName, Persona> = {
  curator: {
    name: 'curator',
    tone: 'Art-historical, descriptive, contextual — emphasizing provenance, aesthetic qualities, and cultural significance.',
    verbosity: 'verbose',
  },
  analyst: {
    name: 'analyst',
    tone: 'Data-driven, metrics-focused, structured — presenting findings with numerical evidence and comparisons.',
    verbosity: 'moderate',
  },
  advisor: {
    name: 'advisor',
    tone: 'Recommendation-oriented, actionable, strategic — focusing on next steps and opportunities.',
    verbosity: 'moderate',
  },
  system: {
    name: 'system',
    tone: 'Neutral, technical, direct — providing factual information without embellishment.',
    verbosity: 'concise',
  },
};

/* ────────────────────────── CommunicationLayer ────────────────────────── */

export class CommunicationLayer {
  private currentPersona: PersonaName = 'system';

  constructor(private readonly memoryEngine: CortexMemoryEngine) {}

  setPersona(name: PersonaName): void {
    this.currentPersona = name;
  }

  getPersona(): Persona {
    return PERSONAS[this.currentPersona];
  }

  composeResponse(request: ComposeRequest): ComposeResponse {
    const persona = request.persona ?? this.currentPersona;
    const contextKeys: string[] = [];

    // Gather relevant memory context
    if (request.context.context_key) {
      const mem = this.memoryEngine.recall(request.context.context_key as string, { limit: 5 });
      if (mem.length > 0) contextKeys.push('short_term_memory');
    }

    const message = this.formatByPersona(persona, request.intent, request.context, request.format ?? 'text');

    return { message, persona, context_used: contextKeys };
  }

  curatorDescribe(masterId: string, features: Record<string, unknown>): string {
    const style = features.style as Record<string, unknown> | undefined;
    const medium = features.medium as Record<string, unknown> | undefined;
    const quality = features.quality as Record<string, unknown> | undefined;
    const palette = features.palette as Record<string, unknown> | undefined;

    const parts: string[] = [];
    parts.push(`Artwork ${masterId}`);

    if (style?.genre) parts.push(`represents the ${style.genre} tradition`);
    if (style?.period) parts.push(`from the ${style.period} period`);
    if (medium?.medium) parts.push(`executed in ${medium.medium}`);
    if (medium?.materials && Array.isArray(medium.materials) && medium.materials.length > 0) {
      parts.push(`utilizing ${(medium.materials as string[]).join(', ')}`);
    }
    if (palette?.color_harmony) parts.push(`with a ${palette.color_harmony} color harmony`);
    if (palette?.temperature) parts.push(`and ${palette.temperature} tonal temperature`);
    if (quality?.tier) parts.push(`— assessed at ${quality.tier} quality tier`);

    return parts.join(' ') + '.';
  }

  analystReport(data: Record<string, unknown>): string {
    const lines: string[] = ['## Analysis Report', ''];

    for (const [key, value] of Object.entries(data)) {
      const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      if (typeof value === 'number') {
        lines.push(`- **${label}:** ${value.toFixed(2)}`);
      } else if (typeof value === 'object' && value !== null) {
        lines.push(`- **${label}:**`);
        for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
          lines.push(`  - ${sk}: ${sv}`);
        }
      } else {
        lines.push(`- **${label}:** ${value}`);
      }
    }

    return lines.join('\n');
  }

  advisorRecommend(context: Record<string, unknown>): string {
    const parts: string[] = ['## Recommendations', ''];

    if (context.aix_score !== undefined) {
      const score = context.aix_score as number;
      if (score >= 80) {
        parts.push('- **Authenticity:** Strong AIx score. This asset is well-positioned for premium listing.');
      } else if (score >= 50) {
        parts.push('- **Authenticity:** Moderate AIx score. Consider enhancing provenance documentation to improve confidence.');
      } else {
        parts.push('- **Authenticity:** Low AIx score. Manual review and additional verification recommended before proceeding.');
      }
    }

    if (context.momentum_score !== undefined) {
      const score = context.momentum_score as number;
      if (score >= 70) {
        parts.push('- **Market Position:** High artist momentum — favorable conditions for new listings.');
      } else if (score >= 40) {
        parts.push('- **Market Position:** Moderate artist momentum — consider targeted promotion to collectors.');
      } else {
        parts.push('- **Market Position:** Low artist momentum — focus on portfolio building and community engagement.');
      }
    }

    if (context.liquidity_score !== undefined) {
      const score = context.liquidity_score as number;
      if (score >= 60) {
        parts.push('- **Liquidity:** Good secondary market activity — pricing is well-supported.');
      } else {
        parts.push('- **Liquidity:** Limited secondary activity — consider fractional ownership to increase accessibility.');
      }
    }

    if (parts.length === 2) {
      parts.push('- No specific recommendations at this time. Continue monitoring market conditions.');
    }

    return parts.join('\n');
  }

  private formatByPersona(
    persona: PersonaName,
    intent: string,
    context: Record<string, unknown>,
    format: 'text' | 'markdown' | 'structured',
  ): string {
    const personaDef = PERSONAS[persona];

    switch (persona) {
      case 'curator':
        return this.curatorFormat(intent, context);
      case 'analyst':
        return this.analystFormat(intent, context, format);
      case 'advisor':
        return this.advisorFormat(intent, context);
      default:
        return this.systemFormat(intent, context, personaDef);
    }
  }

  private curatorFormat(intent: string, context: Record<string, unknown>): string {
    if (context.features) {
      return this.curatorDescribe(
        (context.master_id as string) ?? 'unknown',
        context.features as Record<string, unknown>,
      );
    }
    return `From a curatorial perspective: ${intent}`;
  }

  private analystFormat(intent: string, context: Record<string, unknown>, format: string): string {
    if (format === 'markdown' || format === 'structured') {
      return this.analystReport(context);
    }
    const metrics = Object.entries(context)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => `${k}: ${(v as number).toFixed(2)}`)
      .join(', ');
    return metrics ? `Analysis for "${intent}": ${metrics}` : `Analysis: ${intent}`;
  }

  private advisorFormat(intent: string, context: Record<string, unknown>): string {
    return this.advisorRecommend(context);
  }

  private systemFormat(intent: string, context: Record<string, unknown>, persona: Persona): string {
    const keys = Object.keys(context).join(', ');
    return keys ? `[${persona.name}] ${intent} — context: ${keys}` : `[${persona.name}] ${intent}`;
  }
}
