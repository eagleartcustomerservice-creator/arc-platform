import type { FastifyBaseLogger } from 'fastify';

export type GmailMessageHeader = {
  id: string;
  threadId: string;
  snippet?: string;
};

export interface GmailThreadStub {
  threadId: string;
  messageId: string;
  from: string;
  subject: string;
  dateIso: string;
  snippet: string;
}

export type GmailDraftResult = {
  draftId: string;
  threadId?: string;
  messageId?: string;
};

type GmailListMessagesResponse = {
  messages?: Array<{ id: string; threadId: string }>;
};

type GmailMessageResponse = {
  id: string;
  threadId: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name: string; value: string }>;
  };
};

type GmailThreadResponse = {
  id: string;
  messages?: GmailMessageResponse[];
};

type GmailTokenProvider = {
  getAccessToken: () => Promise<string>;
  isConfigured?: () => boolean;
  configStatus?: () => { configured: boolean; missing: string[] };
};

export interface GmailClientConfig {
  userId?: string;
  enabled?: boolean;
}

function headerValue(headers: Array<{ name: string; value: string }> | undefined, key: string): string {
  if (!headers) return '';
  const lower = key.toLowerCase();
  const found = headers.find((entry) => entry.name.toLowerCase() === lower);
  return found?.value ?? '';
}

function firstEmailAddress(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const angleMatch = trimmed.match(/<([^>]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim();
  const plainMatch = trimmed.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plainMatch?.[0] ?? '';
}

function ensureReplySubject(subject: string): string {
  const trimmed = subject.trim();
  if (!trimmed) return 'Re:';
  if (/^re\s*:/i.test(trimmed)) return trimmed;
  return `Re: ${trimmed}`;
}

function toIsoDate(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return new Date().toISOString();
  return new Date(parsed).toISOString();
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

export class GmailClient {
  constructor(
    private readonly cfg: GmailClientConfig = {},
    private readonly tokenProvider?: GmailTokenProvider,
    private readonly logger?: FastifyBaseLogger,
  ) {}

  configStatus(): { configured: boolean; missing: string[] } {
    if (this.cfg.enabled === false) {
      return {
        configured: false,
        missing: ['GMAIL_OAUTH_DISABLED'],
      };
    }

    if (!this.tokenProvider) {
      return {
        configured: false,
        missing: ['GMAIL_TOKEN_PROVIDER_MISSING'],
      };
    }

    if (this.tokenProvider.configStatus) {
      return this.tokenProvider.configStatus();
    }

    if (this.tokenProvider.isConfigured) {
      return {
        configured: this.tokenProvider.isConfigured(),
        missing: this.tokenProvider.isConfigured() ? [] : ['GMAIL_TOKEN_PROVIDER_NOT_CONFIGURED'],
      };
    }

    return {
      configured: true,
      missing: [],
    };
  }

  isConfigured(): boolean {
    return this.configStatus().configured;
  }

  private userId(): string {
    const userId = this.cfg.userId?.trim();
    return userId && userId.length > 0 ? userId : 'me';
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.tokenProvider) {
      throw new Error('GMAIL_TOKEN_PROVIDER_MISSING');
    }

    const token = await this.tokenProvider.getAccessToken();
    const url = `https://gmail.googleapis.com/gmail/v1/users/${this.userId()}${path}`;

    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`GMAIL_HTTP_${res.status}: ${txt}`);
    }

    return (await res.json()) as T;
  }

  private async gmailRequest<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ ok: boolean; data?: T; error?: string }> {
    try {
      const data = await this.request<T>(method, path, body);
      return { ok: true, data };
    } catch (error: any) {
      const message = String(error?.message ?? error ?? 'GMAIL_REQUEST_FAILED');
      this.logger?.warn?.({ err: message, method, path }, 'Gmail request failed');
      return { ok: false, error: message };
    }
  }

  async listUnread(
    query?: string,
    limit = 20,
  ): Promise<{ simulated: boolean; threads: GmailThreadStub[]; reason?: string }> {
    if (!this.isConfigured()) {
      return {
        simulated: true,
        threads: [],
        reason: 'GMAIL_OAUTH_NOT_CONFIGURED',
      };
    }

    const q = query && query.trim().length > 0 ? `is:unread ${query.trim()}` : 'is:unread';
    const maxResults = Math.max(1, Math.min(Math.floor(limit), 50));
    const list = await this.gmailRequest<GmailListMessagesResponse>(
      'GET',
      `/messages?q=${encodeURIComponent(q)}&maxResults=${maxResults}`,
    );

    if (!list.ok) {
      return {
        simulated: true,
        threads: [],
        reason: list.error ?? 'GMAIL_LIST_UNREAD_FAILED',
      };
    }

    const refs = list.data?.messages ?? [];
    const threads: GmailThreadStub[] = [];
    for (const ref of refs) {
      const msg = await this.getMessage(ref.id);
      const headers = msg.payload?.headers;
      threads.push({
        threadId: msg.threadId,
        messageId: msg.id,
        from: headerValue(headers, 'From'),
        subject: headerValue(headers, 'Subject'),
        dateIso: toIsoDate(headerValue(headers, 'Date')),
        snippet: msg.snippet ?? '',
      });
    }

    return {
      simulated: false,
      threads,
    };
  }

  async getMessage(id: string): Promise<GmailMessageResponse> {
    return await this.request<GmailMessageResponse>(
      'GET',
      `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`,
    );
  }

  async getThread(
    threadId: string,
  ): Promise<{ simulated: boolean; thread: GmailThreadStub | null; reason?: string }> {
    const normalized = threadId.trim();
    if (!normalized) {
      return {
        simulated: true,
        thread: null,
        reason: 'THREAD_ID_REQUIRED',
      };
    }

    if (!this.isConfigured()) {
      return {
        simulated: true,
        thread: null,
        reason: 'GMAIL_OAUTH_NOT_CONFIGURED',
      };
    }

    const data = await this.gmailRequest<GmailThreadResponse>(
      'GET',
      `/threads/${encodeURIComponent(normalized)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`,
    );
    if (!data.ok || !data.data) {
      return {
        simulated: true,
        thread: null,
        reason: data.error ?? 'GMAIL_GET_THREAD_FAILED',
      };
    }

    const last = data.data.messages?.at(-1);
    if (!last) {
      return {
        simulated: true,
        thread: null,
        reason: 'THREAD_EMPTY',
      };
    }

    const headers = last.payload?.headers;
    return {
      simulated: false,
      thread: {
        threadId: last.threadId,
        messageId: last.id,
        from: headerValue(headers, 'From'),
        subject: headerValue(headers, 'Subject'),
        dateIso: toIsoDate(headerValue(headers, 'Date')),
        snippet: last.snippet ?? '',
      },
    };
  }

  async createDraft(body: { message: { raw: string; threadId?: string } }): Promise<GmailDraftResult> {
    const data = await this.request<{ id: string; message?: { id?: string; threadId?: string } }>(
      'POST',
      '/drafts',
      body,
    );
    return {
      draftId: data.id,
      messageId: data.message?.id,
      threadId: data.message?.threadId,
    };
  }

  async createDraftReply(
    threadId: string | undefined,
    body: string,
    subjectOverride?: string,
  ): Promise<{ simulated: boolean; draft: GmailDraftResult | null; reason?: string }> {
    const normalizedBody = body.trim();
    if (!normalizedBody) {
      return {
        simulated: true,
        draft: null,
        reason: 'BODY_REQUIRED',
      };
    }

    if (!this.isConfigured()) {
      return {
        simulated: true,
        draft: null,
        reason: 'GMAIL_OAUTH_NOT_CONFIGURED',
      };
    }

    const normalizedThread = threadId?.trim();
    if (!normalizedThread) {
      return {
        simulated: true,
        draft: null,
        reason: 'THREAD_ID_REQUIRED',
      };
    }

    const threadData = await this.gmailRequest<GmailThreadResponse>(
      'GET',
      `/threads/${encodeURIComponent(normalizedThread)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID`,
    );
    if (!threadData.ok || !threadData.data) {
      return {
        simulated: true,
        draft: null,
        reason: threadData.error ?? 'GMAIL_GET_THREAD_FAILED',
      };
    }

    const last = threadData.data.messages?.at(-1);
    if (!last) {
      return {
        simulated: true,
        draft: null,
        reason: 'THREAD_EMPTY',
      };
    }

    const headers = last.payload?.headers;
    const to = firstEmailAddress(headerValue(headers, 'From'));
    const messageId = headerValue(headers, 'Message-ID');
    const subject = ensureReplySubject(subjectOverride ?? headerValue(headers, 'Subject'));
    if (!to) {
      return {
        simulated: true,
        draft: null,
        reason: 'RECIPIENT_UNRESOLVED',
      };
    }

    const lines = [`To: ${to}`, `Subject: ${subject}`];
    if (messageId) {
      lines.push(`In-Reply-To: ${messageId}`);
      lines.push(`References: ${messageId}`);
    }
    lines.push('', normalizedBody, '');

    try {
      const draft = await this.createDraft({
        message: {
          raw: base64UrlEncode(lines.join('\r\n')),
          threadId: normalizedThread,
        },
      });
      return {
        simulated: false,
        draft,
      };
    } catch (error: any) {
      return {
        simulated: true,
        draft: null,
        reason: String(error?.message ?? error ?? 'GMAIL_CREATE_DRAFT_FAILED'),
      };
    }
  }

  async sendDraft(draftId: string): Promise<{ simulated: boolean; messageId?: string; reason?: string }> {
    const normalized = draftId.trim();
    if (!normalized) {
      return {
        simulated: true,
        reason: 'DRAFT_ID_REQUIRED',
      };
    }

    if (!this.isConfigured()) {
      return {
        simulated: true,
        reason: 'GMAIL_OAUTH_NOT_CONFIGURED',
      };
    }

    const result = await this.gmailRequest<{ id?: string }>('POST', '/drafts/send', { id: normalized });
    if (!result.ok) {
      return {
        simulated: true,
        reason: result.error ?? 'GMAIL_SEND_DRAFT_FAILED',
      };
    }
    return {
      simulated: false,
      messageId: result.data?.id,
    };
  }
}

