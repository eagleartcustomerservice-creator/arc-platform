import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFile, unlink } from 'node:fs/promises';
import type { FastifyBaseLogger } from 'fastify';
import { CORTEX_SHORTCUTS, REQUIRED_SHORTCUTS } from './ShortcutCatalog.js';

const execFileAsync = promisify(execFile);
const SHORTCUT_GENERIC_FAILURE = 'There was a problem running the shortcut.';

export interface ShortcutRunResult {
  ok: boolean;
  action: string;
  shortcutName: string;
  result: Record<string, unknown>;
  output: Record<string, unknown>;
  rawOutput: string;
  error?: string;
}

export interface ShortcutActionInput {
  action: string;
  payload: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

function safeJsonParse(raw: string): Record<string, unknown> | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export class ShortcutsRunner {
  constructor(
    private readonly logger: FastifyBaseLogger,
    private readonly shortcutName: string = CORTEX_SHORTCUTS.run,
  ) {}

  listRequiredShortcuts(): string[] {
    return REQUIRED_SHORTCUTS;
  }

  async run(
    actionOrInput: string | ShortcutActionInput,
    payload?: Record<string, unknown>,
    meta?: Record<string, unknown>,
  ): Promise<ShortcutRunResult> {
    const input: ShortcutActionInput =
      typeof actionOrInput === 'string'
        ? {
            action: actionOrInput,
            payload: payload ?? {},
            meta: meta ?? {},
          }
        : actionOrInput;

    const requestEnvelope = {
      action: input.action,
      payload: input.payload,
      meta: input.meta ?? {},
    };

    const transport = await this.runShortcut(this.shortcutName, requestEnvelope);
    if (!transport.ok) {
      const fallback = await this.runLocalFallback(input, transport.error);
      if (fallback) return fallback;
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: transport.error ?? 'SHORTCUT_EXECUTION_FAILED',
        },
        rawOutput: transport.rawOutput,
        error: transport.error ?? 'SHORTCUT_EXECUTION_FAILED',
      };
    }

    const parsedOk = transport.output.ok;
    const parsedAction = typeof transport.output.action === 'string' ? transport.output.action : input.action;
    const parsedResult =
      transport.output.result && typeof transport.output.result === 'object' && !Array.isArray(transport.output.result)
        ? (transport.output.result as Record<string, unknown>)
        : {};
    const parsedError = typeof transport.output.error === 'string' ? transport.output.error : undefined;
    const ok = typeof parsedOk === 'boolean' ? parsedOk : true;

    if (!ok) {
      const fallback = await this.runLocalFallback(input, parsedError);
      if (fallback) return fallback;
    }

    return {
      ok,
      action: parsedAction,
      shortcutName: this.shortcutName,
      result: parsedResult,
      output: transport.output,
      rawOutput: transport.rawOutput,
      error: ok ? undefined : (parsedError ?? 'SHORTCUT_ACTION_FAILED'),
    };
  }

  private async runShortcut(
    shortcutName: string,
    payload: Record<string, unknown>,
  ): Promise<{ ok: boolean; output: Record<string, unknown>; rawOutput: string; error?: string }> {
    const enabled = process.env.CORTEX_SHORTCUTS_ENABLED === 'true';
    if (!enabled) {
      return {
        ok: false,
        output: {},
        rawOutput: '',
        error: 'SHORTCUTS_DISABLED',
      };
    }

    const inputText = JSON.stringify(payload);
    const inputPath = join(tmpdir(), `cortex-shortcut-input-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);

    try {
      await writeFile(inputPath, inputText, 'utf8');
      const { stdout } = await execFileAsync('shortcuts', ['run', shortcutName, '--input-path', inputPath], {
        timeout: 60_000,
        maxBuffer: 5 * 1024 * 1024,
      });

      const rawOutput = (stdout ?? '').trim();
      const jsonOutput = safeJsonParse(rawOutput);
      const output = jsonOutput ?? {
        ok: false,
        action: typeof payload.action === 'string' ? payload.action : shortcutName,
        result: {},
        error: 'SHORTCUT_OUTPUT_NOT_JSON',
        raw: rawOutput,
      };

      return {
        ok: true,
        output,
        rawOutput,
      };
    } catch (error: any) {
      const stderrText = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
      const message = stderrText || error?.message || 'SHORTCUT_EXECUTION_FAILED';
      this.logger.warn({ shortcutName, err: message }, 'Shortcuts command failed');
      return {
        ok: false,
        output: {},
        rawOutput: typeof error?.stdout === 'string' ? error.stdout : '',
        error: message,
      };
    } finally {
      await unlink(inputPath).catch(() => undefined);
    }
  }

  private async runLocalFallback(
    input: ShortcutActionInput,
    shortcutError?: string,
  ): Promise<ShortcutRunResult | null> {
    // Only engage fallback for known placeholder/transport failures.
    if (!this.shouldUseFallback(shortcutError)) return null;

    try {
      switch (input.action) {
        case 'sys.notify':
          return await this.fallbackNotify(input);
        case 'sys.open_app':
          return await this.fallbackOpenApp(input);
        case 'sys.get_clipboard_text':
          return await this.fallbackGetClipboardText(input);
        case 'sys.set_clipboard_text':
          return await this.fallbackSetClipboardText(input);
        case 'mail.get_selected_message':
          return await this.fallbackMailGetSelectedMessage(input);
        case 'mail.get_inbox_messages':
          return await this.fallbackMailGetInboxMessages(input);
        case 'mail.create_draft_reply':
          return await this.fallbackMailCreateDraftReply(input);
        case 'mail.move_message':
          return await this.fallbackMailMoveMessage(input);
        case 'mail.flag_message':
          return await this.fallbackMailFlagMessage(input);
        case 'mail.mark_read':
          return await this.fallbackMailMarkRead(input);
        default:
          return null;
      }
    } catch (error: any) {
      const message = String(error?.message ?? error ?? 'LOCAL_FALLBACK_FAILED');
      this.logger.warn({ action: input.action, err: message }, 'Local shortcuts fallback failed');
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: message,
        },
        rawOutput: '',
        error: message,
      };
    }
  }

  private shouldUseFallback(shortcutError?: string): boolean {
    if (!shortcutError || shortcutError.trim().length === 0) return true;
    return (
      shortcutError.includes('SHORTCUTS_DISABLED') ||
      shortcutError.includes(SHORTCUT_GENERIC_FAILURE) ||
      shortcutError.includes('Empty Shortcut') ||
      shortcutError.includes('Couldn’t communicate with a helper application') ||
      shortcutError.includes('Could not communicate with a helper application')
    );
  }

  private async fallbackNotify(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const title = typeof input.payload.title === 'string' ? input.payload.title : 'Cortex';
    const message = typeof input.payload.message === 'string' ? input.payload.message : 'Action completed';
    const delivered = false;
    const warning = 'NOTIFICATION_FALLBACK_NO_DELIVERY';

    const output = {
      ok: true,
      action: input.action,
      result: {
        notified: true,
        delivered,
        title,
        message,
        via: 'local_fallback',
        warning,
      },
    } satisfies Record<string, unknown>;

    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private async fallbackOpenApp(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const appName = typeof input.payload.appName === 'string' ? input.payload.appName.trim() : '';
    if (!appName) {
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'APP_NAME_REQUIRED',
        },
        rawOutput: '',
        error: 'APP_NAME_REQUIRED',
      };
    }

    await execFileAsync('open', ['-a', appName]);
    const output = {
      ok: true,
      action: input.action,
      result: {
        opened: true,
        appName,
        via: 'local_fallback',
      },
    } satisfies Record<string, unknown>;

    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private async fallbackGetClipboardText(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    let text = '';
    try {
      const { stdout } = await execFileAsync('pbpaste', [], {
        timeout: 10_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      text = (stdout ?? '').toString();
    } catch (error: any) {
      const raw = String(error?.stderr ?? error?.message ?? 'CLIPBOARD_READ_FAILED');
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'CLIPBOARD_READ_FAILED',
          raw,
        },
        rawOutput: raw,
        error: 'CLIPBOARD_READ_FAILED',
      };
    }

    const output = {
      ok: true,
      action: input.action,
      result: {
        text,
        via: 'local_fallback',
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private async fallbackSetClipboardText(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const text = typeof input.payload.text === 'string' ? input.payload.text : '';
    const textLiteral = this.toAppleScriptLiteral(text);
    try {
      await execFileAsync('osascript', ['-e', `set the clipboard to ${textLiteral}`], {
        timeout: 10_000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (error: any) {
      const raw = String(error?.stderr ?? error?.message ?? 'CLIPBOARD_WRITE_FAILED');
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'CLIPBOARD_WRITE_FAILED',
          raw,
        },
        rawOutput: raw,
        error: 'CLIPBOARD_WRITE_FAILED',
      };
    }

    const output = {
      ok: true,
      action: input.action,
      result: {
        updated: true,
        length: text.length,
        via: 'local_fallback',
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private toAppleScriptLiteral(value: string): string {
    const sanitized = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r\n/g, ' ')
      .replace(/\n/g, ' ')
      .replace(/\r/g, ' ');
    return `"${sanitized}"`;
  }

  private async fallbackMailGetSelectedMessage(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const jxaScript = `
function run() {
  const Mail = Application('Mail');
  const selected = Mail.selection();
  if (!selected || selected.length === 0) {
    return JSON.stringify({ ok: false, error: 'NO_SELECTED_MESSAGE' });
  }
  const msg = selected[0];
  const messageId = (typeof msg.messageId === 'function' ? msg.messageId() : (typeof msg.id === 'function' ? msg.id() : '')) || '';
  const sender = (typeof msg.sender === 'function' ? msg.sender() : '') || '';
  const subject = (typeof msg.subject === 'function' ? msg.subject() : '') || '';
  const dateSent = (typeof msg.dateSent === 'function' ? msg.dateSent() : '') || '';
  const dateIso = (dateSent instanceof Date && !isNaN(dateSent.getTime())) ? dateSent.toISOString() : String(dateSent);
  const body = (typeof msg.content === 'function' ? msg.content() : '') || '';
  const snippet = String(body).replace(/\\s+/g, ' ').slice(0, 280);
  return JSON.stringify({
    ok: true,
    result: {
      messageId: String(messageId),
      from: String(sender),
      subject: String(subject),
      date: String(dateIso),
      bodySnippet: snippet
    }
  });
}
`;
    let stdout = '';
    try {
      const res = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', jxaScript], {
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      stdout = res.stdout ?? '';
    } catch (error: any) {
      const rawCandidate = [error?.stderr, error?.stdout, error?.message].find(
        (value) => typeof value === 'string' && value.trim().length > 0,
      );
      const raw = String(rawCandidate ?? 'MAIL_SELECTION_FAILED');
      const normalized = raw.includes("Application can't be found")
        ? 'MAIL_APP_UNAVAILABLE'
        : raw.includes('NO_SELECTED_MESSAGE')
          ? 'NO_SELECTED_MESSAGE'
          : 'MAIL_SELECTION_FAILED';
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: normalized,
          raw,
        },
        rawOutput: raw,
        error: normalized,
      };
    }
    const raw = (stdout ?? '').trim();
    const parsed = safeJsonParse(raw);
    if (!parsed) {
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'MAIL_SELECTION_PARSE_ERROR',
          raw,
        },
        rawOutput: raw,
        error: 'MAIL_SELECTION_PARSE_ERROR',
      };
    }
    return {
      ok: parsed.ok === true,
      action: input.action,
      shortcutName: this.shortcutName,
      result:
        parsed.result && typeof parsed.result === 'object' && !Array.isArray(parsed.result)
          ? (parsed.result as Record<string, unknown>)
          : {},
      output: parsed,
      rawOutput: raw,
      error: typeof parsed.error === 'string' ? parsed.error : undefined,
    };
  }

  private async fallbackMailCreateDraftReply(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const body = typeof input.payload.body === 'string' ? input.payload.body : '';
    try {
      const script = [
        'on run argv',
        'set requestedBody to ""',
        'if (count of argv) > 0 then set requestedBody to item 1 of argv',
        'tell application "Mail"',
        'set selMsgs to selection',
        'if (count of selMsgs) is 0 then error "NO_SELECTED_MESSAGE"',
        'set srcMsg to item 1 of selMsgs',
        'set replyMsg to reply srcMsg opening window true',
        'if requestedBody is not "" then',
        'set content of replyMsg to requestedBody & return & return & content of replyMsg',
        'end if',
        'save replyMsg',
        'end tell',
        'end run',
      ];
      const args = script.flatMap((line) => ['-e', line]);
      args.push('--');
      args.push(body);
      await execFileAsync('osascript', args, {
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (error: any) {
      const rawCandidate = [error?.stderr, error?.stdout, error?.message].find(
        (value) => typeof value === 'string' && value.trim().length > 0,
      );
      const raw = String(rawCandidate ?? 'MAIL_DRAFT_FAILED');
      const normalized =
        raw.includes('NO_SELECTED_MESSAGE')
          ? 'NO_SELECTED_MESSAGE'
          : raw.includes("Application can't be found")
            ? 'MAIL_APP_UNAVAILABLE'
            : 'MAIL_DRAFT_CREATE_FAILED';
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: normalized,
          raw,
        },
        rawOutput: raw,
        error: normalized,
      };
    }

    const parsed = {
      ok: true,
      result: {
        draftCreated: true,
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: parsed.result as Record<string, unknown>,
      output: parsed,
      rawOutput: JSON.stringify(parsed),
    };
  }

  private async fallbackMailGetInboxMessages(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const limitRaw = input.payload.limit;
    const parsedLimit = typeof limitRaw === 'number' && Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 20;
    const limit = Math.max(1, Math.min(parsedLimit, 100));
    const jxaScript = `
function normalizeDate(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  try {
    const parsed = new Date(String(value));
    if (!isNaN(parsed.getTime())) return parsed.toISOString();
  } catch (_err) {}
  return new Date().toISOString();
}

function run(argv) {
  const limit = Math.max(1, Math.min(parseInt(argv[0] || '20', 10) || 20, 100));
  const Mail = Application('Mail');
  const inbox = Mail.inbox();
  const messages = inbox.messages();
  const count = Math.min(limit, messages.length);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const msg = messages[i];
    const messageId = (typeof msg.messageId === 'function' ? msg.messageId() : (typeof msg.id === 'function' ? msg.id() : '')) || '';
    const sender = (typeof msg.sender === 'function' ? msg.sender() : '') || '';
    const subject = (typeof msg.subject === 'function' ? msg.subject() : '') || '';
    const sent = (typeof msg.dateSent === 'function' ? msg.dateSent() : '') || '';
    const body = (typeof msg.content === 'function' ? msg.content() : '') || '';
    const snippet = String(body).replace(/\\s+/g, ' ').slice(0, 280);
    out.push({
      messageId: String(messageId),
      from: String(sender),
      subject: String(subject),
      dateIso: normalizeDate(sent),
      snippet
    });
  }
  return JSON.stringify({ ok: true, result: { messages: out } });
}
`;
    let stdout = '';
    try {
      const res = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', jxaScript, String(limit)], {
        timeout: 45_000,
        maxBuffer: 5 * 1024 * 1024,
      });
      stdout = res.stdout ?? '';
    } catch (error: any) {
      const failure = this.mailFailure(input.action, error, 'MAIL_INBOX_LIST_FAILED');
      return failure;
    }

    const raw = (stdout ?? '').trim();
    const parsed = safeJsonParse(raw);
    if (!parsed) {
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'MAIL_INBOX_PARSE_ERROR',
          raw,
        },
        rawOutput: raw,
        error: 'MAIL_INBOX_PARSE_ERROR',
      };
    }

    return {
      ok: parsed.ok === true,
      action: input.action,
      shortcutName: this.shortcutName,
      result:
        parsed.result && typeof parsed.result === 'object' && !Array.isArray(parsed.result)
          ? (parsed.result as Record<string, unknown>)
          : {},
      output: parsed,
      rawOutput: raw,
      error: typeof parsed.error === 'string' ? parsed.error : undefined,
    };
  }

  private async fallbackMailMoveMessage(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const mailboxName =
      typeof input.payload.mailbox_name === 'string'
        ? input.payload.mailbox_name.trim()
        : typeof input.payload.mailboxName === 'string'
          ? input.payload.mailboxName.trim()
          : '';

    if (!mailboxName) {
      return {
        ok: false,
        action: input.action,
        shortcutName: this.shortcutName,
        result: {},
        output: {
          ok: false,
          action: input.action,
          result: {},
          error: 'MAILBOX_NAME_REQUIRED',
        },
        rawOutput: '',
        error: 'MAILBOX_NAME_REQUIRED',
      };
    }

    try {
      const script = [
        'on run argv',
        'set targetName to item 1 of argv',
        'tell application "Mail"',
        'set selMsgs to selection',
        'if (count of selMsgs) is 0 then error "NO_SELECTED_MESSAGE"',
        'set srcMsg to item 1 of selMsgs',
        'set targetMailbox to missing value',
        'repeat with acct in accounts',
        'try',
        'set candidateMailbox to mailbox targetName of acct',
        'if candidateMailbox is not missing value then',
        'set targetMailbox to candidateMailbox',
        'exit repeat',
        'end if',
        'end try',
        'end repeat',
        'if targetMailbox is missing value then error "MAILBOX_NOT_FOUND"',
        'move srcMsg to targetMailbox',
        'end tell',
        'end run',
      ];
      const args = script.flatMap((line) => ['-e', line]);
      args.push('--', mailboxName);
      await execFileAsync('osascript', args, {
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (error: any) {
      return this.mailFailure(input.action, error, 'MAIL_MOVE_FAILED');
    }

    const output = {
      ok: true,
      result: {
        moved: true,
        mailboxName,
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private async fallbackMailFlagMessage(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const flag = input.payload.flag !== false;
    try {
      const script = [
        'on run argv',
        'set shouldFlag to (item 1 of argv) is "true"',
        'tell application "Mail"',
        'set selMsgs to selection',
        'if (count of selMsgs) is 0 then error "NO_SELECTED_MESSAGE"',
        'set srcMsg to item 1 of selMsgs',
        'set flagged status of srcMsg to shouldFlag',
        'end tell',
        'end run',
      ];
      const args = script.flatMap((line) => ['-e', line]);
      args.push('--', flag ? 'true' : 'false');
      await execFileAsync('osascript', args, {
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (error: any) {
      return this.mailFailure(input.action, error, 'MAIL_FLAG_FAILED');
    }

    const output = {
      ok: true,
      result: {
        flagged: flag,
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private async fallbackMailMarkRead(input: ShortcutActionInput): Promise<ShortcutRunResult> {
    const read = input.payload.read !== false;
    try {
      const script = [
        'on run argv',
        'set shouldRead to (item 1 of argv) is "true"',
        'tell application "Mail"',
        'set selMsgs to selection',
        'if (count of selMsgs) is 0 then error "NO_SELECTED_MESSAGE"',
        'set srcMsg to item 1 of selMsgs',
        'set read status of srcMsg to shouldRead',
        'end tell',
        'end run',
      ];
      const args = script.flatMap((line) => ['-e', line]);
      args.push('--', read ? 'true' : 'false');
      await execFileAsync('osascript', args, {
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (error: any) {
      return this.mailFailure(input.action, error, 'MAIL_MARK_READ_FAILED');
    }

    const output = {
      ok: true,
      result: {
        read,
      },
    } satisfies Record<string, unknown>;
    return {
      ok: true,
      action: input.action,
      shortcutName: this.shortcutName,
      result: output.result as Record<string, unknown>,
      output,
      rawOutput: JSON.stringify(output),
    };
  }

  private mailFailure(action: string, error: unknown, fallbackCode: string): ShortcutRunResult {
    const rawCandidate =
      typeof error === 'object' && error !== null
        ? [Reflect.get(error, 'stderr'), Reflect.get(error, 'stdout'), Reflect.get(error, 'message')].find(
            (value) => typeof value === 'string' && value.trim().length > 0,
          )
        : undefined;
    const raw = String(rawCandidate ?? fallbackCode);
    const normalized = raw.includes('NO_SELECTED_MESSAGE')
      ? 'NO_SELECTED_MESSAGE'
      : raw.includes('MAILBOX_NOT_FOUND')
        ? 'MAILBOX_NOT_FOUND'
        : raw.includes("Application can't be found")
          ? 'MAIL_APP_UNAVAILABLE'
          : fallbackCode;
    return {
      ok: false,
      action,
      shortcutName: this.shortcutName,
      result: {},
      output: {
        ok: false,
        action,
        result: {},
        error: normalized,
        raw,
      },
      rawOutput: raw,
      error: normalized,
    };
  }
}
