import type { FastifyBaseLogger } from 'fastify';
import type { IntentContext, IntentSpec } from '../../domain/intent.js';

function normalize(text: string): string {
  return text.trim().toLowerCase();
}

function extractOpenAppName(rawText: string): string {
  const match = rawText.match(/open\s+app\s+(.+)$/i);
  if (!match?.[1]) return '';
  return match[1].trim().replace(/^["']|["']$/g, '');
}

function extractClipboardText(rawText: string): string {
  const setMatch =
    rawText.match(/set\s+clipboard\s+to\s+([\s\S]+)$/i) ??
    rawText.match(/copy\s+to\s+clipboard\s+([\s\S]+)$/i);
  if (!setMatch?.[1]) return '';
  return setMatch[1].trim().replace(/^["']|["']$/g, '');
}

function extractMailboxName(rawText: string): string {
  const match = rawText.match(/move(?:\s+selected)?(?:\s+(?:email|message))?\s+to\s+(.+)$/i);
  if (!match?.[1]) return '';
  return match[1].trim().replace(/^["']|["']$/g, '');
}

function extractCount(rawText: string): number | null {
  const match = rawText.match(/(\d+)\s*(?:threads?|emails?|messages?)/i);
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(1, Math.min(Math.floor(parsed), 20));
}

function inferTone(normalizedText: string): string | undefined {
  if (normalizedText.includes('concise')) return 'concise';
  if (normalizedText.includes('friendly')) return 'friendly';
  if (normalizedText.includes('firm')) return 'firm';
  return undefined;
}

export class LLMService {
  constructor(private readonly logger: FastifyBaseLogger) {}

  parseIntent(text: string, context?: IntentContext): IntentSpec {
    const normalizedText = normalize(text);
    const providerHint = normalizedText.includes('gmail')
      ? 'gmail'
      : normalizedText.includes('apple mail') || normalizedText.includes('mail')
        ? 'apple_mail'
        : 'auto';
    const target = normalizedText.includes('selected')
      ? 'selected'
      : normalizedText.includes('inbox')
        ? 'inbox'
        : 'none';
    const entities: Record<string, unknown> = {
      frontmost_app: context?.frontmostApp,
      clipboard: context?.clipboardText,
      timestamp: context?.timestampIso,
    };

    if (!normalizedText) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'custom',
        constraints: {},
        domain: 'unknown',
        kind: 'custom',
        confidence: 0,
        entities,
      };
    }

    if (normalizedText.startsWith('enable execute')) {
      const minutesMatch = normalizedText.match(/(\d+)\s*minute/);
      entities.minutes = minutesMatch ? Number(minutesMatch[1]) : 2;
      entities.mode = 'execute';
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'set_mode',
        constraints: {},
        domain: 'system',
        kind: 'set_mode',
        confidence: 0.96,
        entities,
      };
    }

    if (normalizedText.includes('listen mode') || normalizedText === 'listen') {
      entities.mode = 'listen';
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'set_mode',
        constraints: {},
        domain: 'system',
        kind: 'set_mode',
        confidence: 0.94,
        entities,
      };
    }

    if (normalizedText.includes('draft mode')) {
      entities.mode = 'draft';
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'set_mode',
        constraints: {},
        domain: 'system',
        kind: 'set_mode',
        confidence: 0.94,
        entities,
      };
    }

    if (normalizedText.includes('status')) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'status',
        constraints: {},
        domain: 'system',
        kind: 'status',
        confidence: 0.9,
        entities,
      };
    }

    if (normalizedText.includes('open app ')) {
      entities.app_name = extractOpenAppName(text);
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'open_app',
        constraints: {},
        domain: 'system',
        kind: 'open_app',
        confidence: 0.9,
        entities,
      };
    }

    if (
      normalizedText.includes('get clipboard') ||
      normalizedText.includes('clipboard text') ||
      normalizedText.includes('what is on my clipboard')
    ) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'get_clipboard_text',
        constraints: {},
        domain: 'system',
        kind: 'get_clipboard_text',
        confidence: 0.88,
        entities,
      };
    }

    if (normalizedText.includes('set clipboard to') || normalizedText.includes('copy to clipboard')) {
      entities.text = extractClipboardText(text);
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'set_clipboard_text',
        constraints: {},
        domain: 'system',
        kind: 'set_clipboard_text',
        confidence: 0.88,
        entities,
      };
    }

    if (normalizedText.includes('summarize selected')) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target: 'selected',
        goal: 'summarize_selected_email',
        constraints: {},
        domain: 'email',
        kind: 'summarize_selected_email',
        confidence: 0.88,
        entities,
      };
    }

    if (normalizedText.includes('move') && normalizedText.includes('selected') && normalizedText.includes(' to ')) {
      entities.mailbox_name = extractMailboxName(text);
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target: 'selected',
        goal: 'move_selected_email',
        constraints: {},
        domain: 'email',
        kind: 'move_selected_email',
        confidence: 0.87,
        entities,
      };
    }

    if (normalizedText.includes('flag') && normalizedText.includes('selected')) {
      entities.flag = !normalizedText.includes('unflag');
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target: 'selected',
        goal: 'flag_selected_email',
        constraints: {},
        domain: 'email',
        kind: 'flag_selected_email',
        confidence: 0.87,
        entities,
      };
    }

    if (normalizedText.includes('mark') && normalizedText.includes('selected')) {
      if (normalizedText.includes('unread')) {
        entities.read = false;
      } else if (normalizedText.includes('read')) {
        entities.read = true;
      }

      if (typeof entities.read === 'boolean') {
        return {
          rawText: text,
          normalizedText,
          providerHint,
          target: 'selected',
          goal: 'mark_selected_email',
          constraints: {},
          domain: 'email',
          kind: 'mark_selected_email',
          confidence: 0.87,
          entities,
        };
      }
    }

    if (normalizedText.includes('reply') && normalizedText.includes('selected')) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target: 'selected',
        goal: 'draft_reply',
        constraints: {},
        domain: 'email',
        kind: 'draft_reply_selected_email',
        confidence: 0.9,
        entities,
      };
    }

    if (normalizedText.includes('inbox')) {
      const count = extractCount(text);
      const tone = inferTone(normalizedText);
      const wantsDraftLoop =
        normalizedText.includes('handle my inbox') ||
        /handle[\w\s]+inbox/.test(normalizedText) ||
        normalizedText.includes('process my inbox') ||
        normalizedText.includes('draft replies') ||
        normalizedText.includes('auto draft') ||
        normalizedText.includes('draft queue');
      if (wantsDraftLoop) {
        entities.auto_draft = true;
      }
      if (count !== null) {
        entities.inbox_limit = count;
        entities.draft_limit = count;
      }
      if (tone) {
        entities.tone = tone;
      }
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target: 'inbox',
        goal: 'inbox_scan',
        constraints: {},
        domain: 'email',
        kind: 'inbox_scan',
        confidence: 0.85,
        entities,
      };
    }

    if (normalizedText.includes('send')) {
      const draftMatch = normalizedText.match(/draft\s+([a-z0-9_-]+)/i);
      if (draftMatch?.[1]) {
        entities.draft_id = draftMatch[1];
      }
      if (normalizedText.includes('send now')) {
        entities.voice_phrase = 'send now';
      }
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'send_email',
        constraints: {},
        domain: 'email',
        kind: 'send_email',
        confidence: 0.8,
        entities,
      };
    }

    if (normalizedText.includes('draft')) {
      return {
        rawText: text,
        normalizedText,
        providerHint,
        target,
        goal: 'draft_email',
        constraints: {},
        domain: 'email',
        kind: 'draft_email',
        confidence: 0.8,
        entities,
      };
    }

    // ── EFOS Provenance-Native Intent Parsing ──
    const efosResult = this.parseEfosIntent(text, normalizedText, providerHint, target, entities);
    if (efosResult) return efosResult;

    this.logger.info({ text }, 'LLM intent parse fallback to custom');
    return {
      rawText: text,
      normalizedText,
      providerHint,
      target,
      goal: 'custom',
      constraints: {},
      domain: 'unknown',
      kind: 'custom',
      confidence: 0.45,
      entities,
    };
  }

  private parseEfosIntent(
    rawText: string,
    normalizedText: string,
    providerHint: IntentSpec['providerHint'],
    target: IntentSpec['target'],
    entities: Record<string, unknown>,
  ): IntentSpec | null {
    // Extract printer ID from text (e.g. "printer-1", "printer_abc", "EPSON-P9570")
    const printerMatch = rawText.match(/(?:printer|device)[- _]?([a-zA-Z0-9_-]+)/i);
    if (printerMatch?.[1]) {
      entities.printer_id = printerMatch[0];
    }

    // Extract job ID
    const jobMatch = rawText.match(/(?:job)[- _]?([a-zA-Z0-9_-]+)/i);
    if (jobMatch?.[1]) {
      entities.job_id = jobMatch[0];
    }

    // Extract certificate ID
    const certMatch = rawText.match(/(?:certificate|cert)[- _]?([a-zA-Z0-9_-]+)/i);
    if (certMatch?.[1]) {
      entities.certificate_id = certMatch[0];
    }

    // Extract incident ID
    const incidentMatch = rawText.match(/(?:incident)[- _]?([a-zA-Z0-9_-]+)/i);
    if (incidentMatch?.[1]) {
      entities.incident_id = incidentMatch[0];
    }

    const makeResult = (kind: IntentSpec['kind'], goal: string, confidence: number): IntentSpec => ({
      rawText,
      normalizedText,
      providerHint,
      target,
      goal,
      constraints: {},
      domain: 'efos',
      kind,
      confidence,
      entities,
    });

    if (normalizedText.includes('diagnose') && normalizedText.includes('drift')) {
      return makeResult('diagnose_drift', 'diagnose_drift', 0.88);
    }
    if (normalizedText.includes('analyze') && normalizedText.includes('color')) {
      return makeResult('analyze_color', 'analyze_color', 0.85);
    }
    if ((normalizedText.includes('recommend') || normalizedText.includes('maintenance')) && (normalizedText.includes('printer') || normalizedText.includes('calibrat'))) {
      return makeResult('recommend_maintenance', 'recommend_maintenance', 0.85);
    }
    if (normalizedText.includes('explain') && normalizedText.includes('incident')) {
      return makeResult('explain_incident', 'explain_incident', 0.85);
    }
    if (normalizedText.includes('fleet') && (normalizedText.includes('status') || normalizedText.includes('overview'))) {
      return makeResult('printer_fleet', 'printer_fleet', 0.88);
    }
    if (normalizedText.includes('predict') && normalizedText.includes('eta')) {
      return makeResult('predict_eta', 'predict_eta', 0.85);
    }
    if (normalizedText.includes('risk') && (normalizedText.includes('assess') || normalizedText.includes('score'))) {
      return makeResult('risk_assessment', 'risk_assessment', 0.85);
    }
    if (normalizedText.includes('raise') && normalizedText.includes('incident')) {
      return makeResult('raise_incident', 'raise_incident', 0.88);
    }
    if (normalizedText.includes('case') && normalizedText.includes('file')) {
      return makeResult('build_case_file', 'build_case_file', 0.85);
    }
    if (normalizedText.includes('propose') && normalizedText.includes('change')) {
      return makeResult('propose_change', 'propose_change', 0.85);
    }
    if (normalizedText.includes('generate') && (normalizedText.includes('poq') || normalizedText.includes('proof') || normalizedText.includes('certificate'))) {
      return makeResult('generate_poq', 'generate_poq', 0.88);
    }
    if (normalizedText.includes('verify') && (normalizedText.includes('poq') || normalizedText.includes('proof') || normalizedText.includes('certificate'))) {
      return makeResult('verify_poq', 'verify_poq', 0.88);
    }

    return null;
  }
}
