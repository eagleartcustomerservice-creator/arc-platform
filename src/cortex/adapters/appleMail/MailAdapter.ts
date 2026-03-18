import type { FastifyBaseLogger } from 'fastify';
import { ShortcutsRunner } from '../shortcuts/ShortcutsRunner.js';
import type { ActionExecutionResult } from '../../domain/actions.js';

export class MailAdapter {
  constructor(
    private readonly shortcuts: ShortcutsRunner,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async execute(actionId: string, input: Record<string, unknown>, dryRun: boolean): Promise<ActionExecutionResult> {
    if (dryRun) {
      return {
        ok: true,
        output: {
          simulated: true,
          provider: 'mail',
          actionId,
        },
      };
    }

    switch (actionId) {
      case 'mail.get_selected_message':
        return this.executeShortcut(actionId, input);
      case 'mail.get_inbox_messages':
        return this.executeShortcut(actionId, input);
      case 'mail.create_draft_reply':
        return this.executeShortcut(actionId, input);
      case 'mail.move_message':
        return this.executeShortcut(actionId, input);
      case 'mail.flag_message':
        return this.executeShortcut(actionId, input);
      case 'mail.mark_read':
        return this.executeShortcut(actionId, input);
      default:
        this.logger.warn({ actionId }, 'Unsupported Apple Mail action');
        return {
          ok: false,
          output: {},
          error: 'UNSUPPORTED_MAIL_ACTION',
        };
    }
  }

  private async executeShortcut(actionId: string, input: Record<string, unknown>): Promise<ActionExecutionResult> {
    const result = await this.shortcuts.run({
      action: actionId,
      payload: input,
    });
    return {
      ok: result.ok,
      output: {
        provider: 'mail',
        shortcut: result.shortcutName,
        action: result.action,
        result: result.result,
        ...(result.output || {}),
      },
      error: result.error,
    };
  }
}
