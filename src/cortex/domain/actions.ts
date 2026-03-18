import type { CortexRiskTier } from './policy.js';

export type CortexProvider = 'gmail' | 'mail' | 'system';

export interface ActionSpec {
  name: string;
  args: Record<string, unknown>;
  idempotencyKey: string;
}

export interface ActionDefinition {
  actionId: string;
  provider: CortexProvider;
  riskTier: CortexRiskTier;
  description: string;
  reversible: boolean;
  requiresExplicitApproval: boolean;
}

export interface ActionExecutionRequest {
  actionId: string;
  input: Record<string, unknown>;
  riskTier: CortexRiskTier;
}

export interface ActionExecutionResult {
  ok: boolean;
  output: Record<string, unknown>;
  error?: string;
}

export interface ActionReceipt {
  receiptId: string;
  runId: string;
  actionRunId: string;
  actionId: string;
  ok: boolean;
  summary: string;
  output: Record<string, unknown>;
  error?: string;
  createdAt: string;
}

export const CORTEX_ACTION_CATALOG: ActionDefinition[] = [
  {
    actionId: 'gmail.list_unread',
    provider: 'gmail',
    riskTier: 0,
    description: 'List unread Gmail threads',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'gmail.refresh_unread',
    provider: 'gmail',
    riskTier: 0,
    description: 'Refresh unread Gmail queue entries',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'gmail.propose_draft_reply',
    provider: 'gmail',
    riskTier: 0,
    description: 'Generate Gmail draft suggestion text without creating a draft',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'gmail.create_draft_reply',
    provider: 'gmail',
    riskTier: 1,
    description: 'Create Gmail draft reply',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'gmail.send_draft',
    provider: 'gmail',
    riskTier: 2,
    description: 'Send Gmail draft',
    reversible: false,
    requiresExplicitApproval: true,
  },
  {
    actionId: 'mail.get_selected_message',
    provider: 'mail',
    riskTier: 0,
    description: 'Read selected Apple Mail message',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'mail.create_draft_reply',
    provider: 'mail',
    riskTier: 1,
    description: 'Create Apple Mail draft reply',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'mail.move_message',
    provider: 'mail',
    riskTier: 1,
    description: 'Move Apple Mail message to mailbox',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'mail.flag_message',
    provider: 'mail',
    riskTier: 1,
    description: 'Flag or unflag Apple Mail message',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'mail.mark_read',
    provider: 'mail',
    riskTier: 1,
    description: 'Mark Apple Mail message read or unread',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'sys.open_app',
    provider: 'system',
    riskTier: 0,
    description: 'Open a macOS app',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'sys.get_clipboard_text',
    provider: 'system',
    riskTier: 0,
    description: 'Get clipboard text',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'sys.set_clipboard_text',
    provider: 'system',
    riskTier: 0,
    description: 'Set clipboard text',
    reversible: true,
    requiresExplicitApproval: false,
  },
  {
    actionId: 'sys.notify',
    provider: 'system',
    riskTier: 0,
    description: 'Show local notification',
    reversible: true,
    requiresExplicitApproval: false,
  },
];
