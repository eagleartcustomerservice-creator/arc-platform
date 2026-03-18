import type { FastifyBaseLogger } from 'fastify';
import { GmailClient } from './GmailClient.js';
import type { ActionExecutionResult } from '../../domain/actions.js';
import type { CortexEmailQueueItem } from '../../storage/cortexRepo.js';

export class GmailAdapter {
  constructor(
    private readonly client: GmailClient,
    private readonly logger: FastifyBaseLogger,
  ) {}

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  getConfigStatus(): { configured: boolean; missing: string[] } {
    return this.client.configStatus();
  }

  async refreshUnreadQueue(limit = 20, query?: string): Promise<{
    items: CortexEmailQueueItem[];
    simulated: boolean;
    reason?: string;
  }> {
    const result = await this.client.listUnread(query, limit);
    const normalized: CortexEmailQueueItem[] = result.threads.map((thread) => ({
      provider: 'gmail',
      providerMessageId: thread.messageId,
      providerThreadId: thread.threadId,
      from: thread.from,
      subject: thread.subject,
      dateIso: thread.dateIso,
      snippet: thread.snippet,
      riskHint: null,
      labels: [],
    }));
    return {
      items: normalized,
      simulated: result.simulated,
      reason: result.reason,
    };
  }

  async execute(actionId: string, input: Record<string, unknown>, dryRun: boolean): Promise<ActionExecutionResult> {
    if (dryRun) {
      return {
        ok: true,
        output: {
          simulated: true,
          provider: 'gmail',
          actionId,
        },
      };
    }

    switch (actionId) {
      case 'gmail.list_unread': {
        const query = typeof input.query === 'string' ? input.query : undefined;
        const limit = typeof input.limit === 'number' ? input.limit : 20;
        const result = await this.client.listUnread(query, limit);
        return {
          ok: true,
          output: {
            provider: 'gmail',
            ...result,
          },
        };
      }
      case 'gmail.refresh_unread': {
        const query = typeof input.query === 'string' ? input.query : undefined;
        const limit = typeof input.limit === 'number' ? input.limit : 20;
        const refreshed = await this.refreshUnreadQueue(limit, query);
        return {
          ok: true,
          output: {
            provider: 'gmail',
            simulated: refreshed.simulated,
            reason: refreshed.reason,
            items: refreshed.items,
            count: refreshed.items.length,
          },
        };
      }
      case 'gmail.get_thread':
      case 'gmail.summarize_thread': {
        const threadId = typeof input.thread_id === 'string' ? input.thread_id : '';
        const result = await this.client.getThread(threadId);
        return {
          ok: Boolean(result.thread) || result.simulated,
          output: {
            provider: 'gmail',
            ...result,
          },
        };
      }
      case 'gmail.create_draft_reply': {
        const threadId = typeof input.thread_id === 'string' ? input.thread_id : undefined;
        const body = typeof input.body === 'string' ? input.body : '';
        const subjectOverride = typeof input.subject_override === 'string' ? input.subject_override : undefined;
        const result = await this.client.createDraftReply(threadId, body, subjectOverride);
        return {
          ok: Boolean(result.draft),
          output: {
            provider: 'gmail',
            ...result,
          },
        };
      }
      case 'gmail.send_draft': {
        const draftId = typeof input.draft_id === 'string' ? input.draft_id : '';
        const result = await this.client.sendDraft(draftId);
        return {
          ok: result.simulated || Boolean(result.messageId),
          output: {
            provider: 'gmail',
            ...result,
          },
        };
      }
      default:
        this.logger.warn({ actionId }, 'Unsupported Gmail action');
        return {
          ok: false,
          output: {},
          error: 'UNSUPPORTED_GMAIL_ACTION',
        };
    }
  }
}
