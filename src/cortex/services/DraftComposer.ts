export interface DraftComposeInput {
  tone?: string;
  from?: string;
  subject?: string;
  snippet?: string;
}

function extractNameHint(from?: string): string | undefined {
  if (!from || from.trim().length === 0) return undefined;
  const trimmed = from.trim();
  const noAngle = trimmed.replace(/<[^>]+>/g, '').trim();
  if (!noAngle) return undefined;
  const first = noAngle.split(/[,\s]+/).filter(Boolean)[0];
  if (!first) return undefined;
  return first.replace(/[^a-zA-Z'-]/g, '');
}

export class DraftComposer {
  composeSchedulingAsk(nameHint?: string): string {
    const name = nameHint && nameHint.trim().length > 0 ? `${nameHint}, ` : '';
    return `Hi ${name}\n\nCan you share two time options next week that work for you?\n\nThanks,\nMarshall`;
  }

  composeAcknowledgement(): string {
    return `Got it - thanks. I'll review and follow up shortly.\n\nBest,\nMarshall`;
  }

  composeFromSummary(input: DraftComposeInput): string {
    const tone = (input.tone ?? 'concise').toLowerCase();
    const snippet = (input.snippet ?? '').toLowerCase();
    const subject = (input.subject ?? '').toLowerCase();
    const text = `${subject}\n${snippet}`;
    const nameHint = extractNameHint(input.from);

    const scheduleLike = /\b(schedule|meeting|availability|calendar|time option|next week)\b/.test(text);
    if (scheduleLike) {
      return this.composeSchedulingAsk(nameHint);
    }

    const base = this.composeAcknowledgement();
    if (tone === 'friendly') {
      return base.replace('Got it - thanks.', 'Thanks for reaching out.');
    }
    if (tone === 'firm') {
      return base.replace("I'll review and follow up shortly.", 'I will review and follow up shortly.');
    }
    return base;
  }
}

