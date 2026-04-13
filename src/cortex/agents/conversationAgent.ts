// conversationAgent.ts
// Cognitive conversation agent for Cortex.
// Assembles context from knowledge graph, semantic memory, and short-term memory,
// constructs a prompt, and generates responses via the LLM client.
// Falls back to structured context summaries when the LLM is unavailable.

import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from './index.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { KnowledgeEngine } from '../knowledge/knowledgeEngine.js';
import type { LLMClient, ToolDefinition, ToolCall } from '../adapters/llm/LLMClient.js';
import type { CmsAutomationBridge } from '../intelligence/CmsAutomationBridge.js';
import type { LicensingAdvisor } from '../intelligence/LicensingAdvisor.js';
import type { RevenueAnalytics } from '../intelligence/RevenueAnalytics.js';

interface AgentLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export interface IntelligenceModules {
  cmsAutomation?: CmsAutomationBridge | null;
  licensingAdvisor?: LicensingAdvisor | null;
  revenueAnalytics?: RevenueAnalytics | null;
}

const PERSONAL_CONTEXT_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_calendar_events',
      description: 'Get calendar events. Use when the user asks about their schedule, upcoming events, or appointments.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Start date YYYY-MM-DD (default: today)' },
          days: { type: 'integer', description: 'Number of days to look ahead (default: 7)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_transactions',
      description: 'Get financial transactions. Use when the user asks about spending, transactions, or budget details.',
      parameters: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'Month in YYYY-MM format (default: current month)' },
          account_id: { type: 'string', description: 'Filter by account ID' },
          category: { type: 'string', description: 'Filter by category name' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_emails',
      description: 'Get email summaries from inbox. Use when the user asks about emails, messages, or their inbox.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'integer', description: 'Max number of emails to return (default: 10)' },
          unread_only: { type: 'boolean', description: 'Return only unread emails (default: true)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_routine_tasks',
      description: "Get daily routine tasks. Use when the user asks about their tasks, to-do list, or daily routine.",
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Date in YYYY-MM-DD format (default: today)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_contacts',
      description: 'Look up contacts by name or keyword.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Name or keyword to search for' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_notes',
      description: 'Get notes from the personal notes store. Use when the user asks about their notes, memos, or saved thoughts.',
      parameters: {
        type: 'object',
        properties: {
          tag: { type: 'string', description: 'Filter by tag (optional)' },
          pinned_only: { type: 'boolean', description: 'Return only pinned notes (default: false)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_notes',
      description: 'Search notes by keyword. Use when the user asks to find a specific note or mentions a topic from their notes.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search term to look for in note titles and bodies' },
        },
        required: ['query'],
      },
    },
  },
];

// ─── Action Layer ─────────────────────────────────────────────────────────────

interface PendingAction {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  tier: 'confirm' | 'always_confirm';
}

const AUTO_EXECUTE_TOOLS = new Set(['mark_habit_done', 'create_note']);

const CONFIRM_TOOLS = new Set([
  'create_event', 'log_transaction', 'update_budget', 'create_block', 'create_contact',
  'update_note', 'pin_note',
]);

const ALWAYS_CONFIRM_TOOLS = new Set([
  'delete_event', 'send_email', 'reply_email', 'trash_thread', 'delete_note',
]);

function buildActionSummary(tool: string, args: Record<string, unknown>): string {
  switch (tool) {
    case 'create_event':
      return `Create event: ${args.title} — ${args.date} at ${args.time}${args.duration_min ? ` (${args.duration_min}min)` : ''}`;
    case 'delete_event':
      return `Delete event ID: ${args.event_id}`;
    case 'log_transaction':
      return `Log ${args.type ?? 'expense'}: $${args.amount} — ${args.category}${args.description ? ` (${args.description})` : ''}`;
    case 'update_budget':
      return `Update ${args.category} budget to $${args.amount}`;
    case 'mark_habit_done':
      return `Mark habit done: ${args.habit_title}${args.date ? ` on ${args.date}` : ' (today)'}`;
    case 'create_block':
      return `Add routine block: ${args.title} — ${args.date} at ${args.time}${args.duration_min ? ` (${args.duration_min}min)` : ''}`;
    case 'send_email':
      return `Send email to ${args.to} — Subject: "${args.subject}"`;
    case 'reply_email':
      return `Reply to thread ${args.thread_id}`;
    case 'trash_thread':
      return `Move thread ${args.thread_id} to trash`;
    case 'create_contact':
      return `Add contact: ${args.name}${args.email ? ` (${args.email})` : ''}`;
    case 'create_note': {
      const body = typeof args.body === 'string' ? args.body.slice(0, 40) : '';
      const tags = Array.isArray(args.tags) ? ` [${(args.tags as string[]).join(', ')}]` : '';
      return `Save note: "${args.title ?? body}"${tags}`;
    }
    case 'update_note': {
      const preview = typeof args.body === 'string' ? `: "${args.body.slice(0, 40)}"` : '';
      return `Update note ${args.note_id}${preview}`;
    }
    case 'pin_note':
      return `${args.pinned ? 'Pin' : 'Unpin'} note ${args.note_id}`;
    case 'delete_note':
      return `Delete note ${args.note_id}`;
    default:
      return `Execute ${tool}`;
  }
}

const PERSONAL_ACTION_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'create_event',
      description: 'Create a calendar event. Use when the user wants to schedule or add something to their calendar.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Event title' },
          date: { type: 'string', description: 'Date YYYY-MM-DD' },
          time: { type: 'string', description: 'Start time HH:MM (24h)' },
          duration_min: { type: 'integer', description: 'Duration in minutes (default: 60)' },
          color: { type: 'string', description: 'Color label (default: blue)' },
          notes: { type: 'string', description: 'Optional notes' },
        },
        required: ['title', 'date', 'time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_event',
      description: 'Delete a calendar event. First call get_calendar_events to find the event_id, then call this.',
      parameters: {
        type: 'object',
        properties: {
          event_id: { type: 'string', description: 'ID of the event to delete' },
        },
        required: ['event_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log_transaction',
      description: 'Log a financial transaction (expense or income). Use when the user wants to record spending or income.',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: 'Transaction amount (positive number)' },
          category: { type: 'string', description: 'Category (e.g. Groceries, Dining, Transport)' },
          description: { type: 'string', description: 'Optional description' },
          date: { type: 'string', description: 'Date YYYY-MM-DD (default: today)' },
          type: { type: 'string', description: 'expense or income (default: expense)' },
        },
        required: ['amount', 'category'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_budget',
      description: 'Update the spending cap for a budget category.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Budget category name (must match exactly)' },
          amount: { type: 'number', description: 'New budget amount' },
        },
        required: ['category', 'amount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_habit_done',
      description: "Mark a daily habit as complete. Use when the user says they've done something from their routine.",
      parameters: {
        type: 'object',
        properties: {
          habit_title: { type: 'string', description: 'Habit title (case-insensitive match)' },
          date: { type: 'string', description: 'Date YYYY-MM-DD (default: today)' },
        },
        required: ['habit_title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_block',
      description: 'Add a time block to the daily routine.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Block title' },
          date: { type: 'string', description: 'Date YYYY-MM-DD' },
          time: { type: 'string', description: 'Start time HH:MM (24h)' },
          duration_min: { type: 'integer', description: 'Duration in minutes (default: 30)' },
        },
        required: ['title', 'date', 'time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_email',
      description: 'Compose and send a new email.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Recipient email address' },
          subject: { type: 'string', description: 'Email subject line' },
          body: { type: 'string', description: 'Email body (plain text or HTML)' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reply_email',
      description: 'Reply to an existing email thread. First call get_emails to find the thread_id.',
      parameters: {
        type: 'object',
        properties: {
          thread_id: { type: 'string', description: 'ID of the thread to reply to' },
          body: { type: 'string', description: 'Reply body text' },
        },
        required: ['thread_id', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trash_thread',
      description: 'Move an email thread to trash. First call get_emails to find the thread_id.',
      parameters: {
        type: 'object',
        properties: {
          thread_id: { type: 'string', description: 'ID of the thread to trash' },
        },
        required: ['thread_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_contact',
      description: 'Add a new contact to the contacts list.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Full name' },
          email: { type: 'string', description: 'Email address' },
          phone: { type: 'string', description: 'Phone number' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_note',
      description: 'Save a note, memo, or quick thought. Use when the user says "save this", "note that", "remember this", or wants to capture information.',
      parameters: {
        type: 'object',
        properties: {
          body: { type: 'string', description: 'Note content' },
          title: { type: 'string', description: 'Optional title' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags' },
          pinned: { type: 'boolean', description: 'Pin the note (default: false)' },
        },
        required: ['body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_note',
      description: 'Edit an existing note. First call get_notes or search_notes to find the note_id, then call this.',
      parameters: {
        type: 'object',
        properties: {
          note_id: { type: 'string', description: 'ID of the note to update' },
          title: { type: 'string', description: 'New title' },
          body: { type: 'string', description: 'New body content' },
          tags: { type: 'array', items: { type: 'string' }, description: 'New tags (replaces existing)' },
        },
        required: ['note_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pin_note',
      description: 'Pin or unpin a note. First call get_notes or search_notes to find the note_id.',
      parameters: {
        type: 'object',
        properties: {
          note_id: { type: 'string', description: 'ID of the note to pin/unpin' },
          pinned: { type: 'boolean', description: 'true to pin, false to unpin' },
        },
        required: ['note_id', 'pinned'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_note',
      description: 'Delete a note permanently. First call get_notes or search_notes to find the note_id.',
      parameters: {
        type: 'object',
        properties: {
          note_id: { type: 'string', description: 'ID of the note to delete' },
        },
        required: ['note_id'],
      },
    },
  },
];

export class ConversationAgent {
  private readonly db: Database;
  private readonly logger: AgentLogger;
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly knowledgeEngine: KnowledgeEngine | null;
  private readonly llm: LLMClient | null;
  private readonly cmsAutomation: CmsAutomationBridge | null;
  private readonly licensingAdvisor: LicensingAdvisor | null;
  private readonly revenueAnalytics: RevenueAnalytics | null;

  constructor(
    db: Database,
    logger: AgentLogger,
    memoryEngine?: CortexMemoryEngine | null,
    knowledgeEngine?: KnowledgeEngine | null,
    llm?: LLMClient | null,
    intelligence?: IntelligenceModules,
  ) {
    this.db = db;
    this.logger = logger;
    this.memoryEngine = memoryEngine ?? null;
    this.knowledgeEngine = knowledgeEngine ?? null;
    this.llm = llm ?? null;
    this.cmsAutomation = intelligence?.cmsAutomation ?? null;
    this.licensingAdvisor = intelligence?.licensingAdvisor ?? null;
    this.revenueAnalytics = intelligence?.revenueAnalytics ?? null;
  }

  async handle(intent: RoutedIntent): Promise<AgentResult> {
    const actions: string[] = [];

    try {
      const entityId = intent.entities.master_id ?? intent.entities.person_id ?? intent.entities.entity_id;
      const inputText = intent.parameters?.text as string ?? intent.parameters?.message as string ?? '';
      const conversationHistory = intent.parameters?.conversation_history as Array<{ role: string; content: string }> | undefined;
      const contextFragments: string[] = [];

      // ── Pre-check: executing a previously confirmed action ──
      const confirmed = intent.parameters?.confirmed as boolean | undefined;
      const pendingActionParam = intent.parameters?.pendingAction as PendingAction | undefined;

      if (confirmed && pendingActionParam) {
        try {
          const result = await this.executeActionTool(pendingActionParam.tool, pendingActionParam.args);
          return {
            agent: 'conversation',
            success: true,
            actions: [`action_executed:${pendingActionParam.tool}`],
            summary: result,
          };
        } catch (err) {
          return {
            agent: 'conversation',
            success: false,
            actions: ['action_failed'],
            summary: `Action failed: ${(err as Error).message}`,
          };
        }
      }

      // ── Phase 1: Context Assembly ──

      // 1. Knowledge graph context
      if (entityId && this.knowledgeEngine) {
        try {
          const knowledge = this.knowledgeEngine.retrieve({
            entity_id: entityId,
            sources: ['graph', 'memory', 'events'],
            memory_limit: 10,
          });
          actions.push('queried_knowledge');

          if (knowledge.meta.total_facts > 0) {
            contextFragments.push(`[Knowledge Graph] ${knowledge.meta.total_facts} facts about entity ${entityId}.`);

            if (knowledge.graph.degree) {
              const d = knowledge.graph.degree;
              contextFragments.push(`Relations: ${d.in_degree} incoming, ${d.out_degree} outgoing.`);
            }

            if (knowledge.memory?.long_term.length) {
              for (const mem of knowledge.memory.long_term.slice(0, 5)) {
                contextFragments.push(`[Long-term] ${mem.summary}`);
              }
            }

            if (knowledge.events?.asset_history.length) {
              contextFragments.push(`${knowledge.events.asset_history.length} asset history events on record.`);
            }
          }
        } catch {
          // Knowledge retrieval failure is non-critical
        }
      }

      // 2. Semantic memory search — find related memories by meaning
      if (this.memoryEngine?.semantic && inputText.length > 3) {
        try {
          const semanticResults = await this.memoryEngine.semanticRecall(inputText, 5);
          if (semanticResults.length > 0) {
            actions.push('semantic_search');
            for (const mem of semanticResults.slice(0, 3)) {
              contextFragments.push(`[Memory] ${mem.summary} (relevance: ${(mem.similarity * 100).toFixed(0)}%)`);
            }
          }
        } catch {
          // Semantic search failure is non-critical
        }
      }

      // 3. Short-term conversation memory
      if (this.memoryEngine) {
        try {
          const contextKey = entityId ? `entity:${entityId}` : 'conversation:general';
          const ctx = this.memoryEngine.getContext(contextKey);
          if (ctx.short_term.length > 0) {
            // Include recent conversation turns for continuity
            const recentTurns = ctx.short_term
              .filter((m) => m.memory_type === 'conversation_turn')
              .slice(0, 3);
            for (const turn of recentTurns) {
              try {
                const payload = JSON.parse(turn.payload_json);
                if (payload.response_summary) {
                  contextFragments.push(`[Recent] ${payload.response_summary}`);
                }
              } catch { /* */ }
            }
            actions.push('queried_short_term_memory');
          }
          if (ctx.patterns.length > 0) {
            const topPattern = ctx.patterns.sort((a, b) => b.confidence - a.confidence)[0];
            contextFragments.push(`[Pattern] ${topPattern.description} (confidence: ${topPattern.confidence})`);
            actions.push('found_active_pattern');
          }
        } catch {
          // Memory query failure is non-critical
        }
      }

      // 4. Store explicit "remember" requests with embedding
      if (/\bremember\b/i.test(inputText) && this.memoryEngine) {
        const memoryText = inputText.replace(/\bremember\s*(that\s*)?/i, '').trim();
        if (memoryText.length > 3) {
          try {
            const result = await this.memoryEngine.memorizeWithEmbedding(
              'user_memory',
              memoryText,
              { source: 'user_request', entity_id: entityId ?? null },
              { entity_id: entityId, importance: 0.8 },
            );
            actions.push('stored_memory');
            if (result.vector) actions.push('embedded_memory');
            contextFragments.push(`[Stored] "${memoryText}"`);
          } catch {
            // Memory store failure is non-critical
          }
        }
      }

      // 5. DB lookup for entity queries
      if (intent.sub_category === 'query' && entityId) {
        try {
          const asset = this.db.prepare(
            `SELECT master_id, title, state, lifecycle_phase, created_at
             FROM master_assets WHERE master_id = ?`,
          ).get(entityId) as Record<string, unknown> | undefined;
          if (asset) {
            contextFragments.push(`[Asset] "${asset.title}" — state: ${asset.state}, phase: ${asset.lifecycle_phase}`);
            actions.push('queried_asset_record');
          }
        } catch {
          // Table may not exist in some environments
        }
      }

      // ── Phase 1.4: Domain Knowledge Base retrieval ──
      if (inputText.length > 3) {
        try {
          const kbChunks = await this.queryDomainKB(inputText);
          if (kbChunks.length > 0) {
            contextFragments.push(
              '[Domain Knowledge Base — use this as your primary source of truth for the question below]',
            );
            for (const chunk of kbChunks) {
              const header = `[KB: ${chunk.domain}${chunk.title ? ' — ' + chunk.title : ''}]`;
              contextFragments.push(`${header}\n${chunk.text}`);
            }
            actions.push(`kb_retrieval:${kbChunks.length}`);
          }
        } catch {
          // KB retrieval failure is non-critical
        }
      }

      // ── Phase 1.45: Personal context snapshot ──
      const personalSnapshot = await this.fetchPersonalSnapshot();
      if (personalSnapshot) {
        contextFragments.push(`[Personal Context]\n${personalSnapshot}`);
        actions.push('personal_snapshot');
      }

      // ── Phase 1.5: Intelligence Context ──
      await this.assembleIntelligenceContext(intent, entityId, contextFragments, actions);

      // ── Phase 1.6: Conversation History Context ──
      if (conversationHistory && conversationHistory.length > 1) {
        const priorTurns = conversationHistory.slice(0, -1); // exclude current message
        for (const turn of priorTurns.slice(-6)) {
          contextFragments.push(
            `[${turn.role === 'user' ? 'User' : 'Cortex'}] ${turn.content.slice(0, 300)}`,
          );
        }
        actions.push('session_context');
      }

      // ── Phase 2: LLM Response Generation ──

      let summary: string = '';
      let pendingAction: PendingAction | undefined;

      if (this.llm?.isEnabled && inputText.length > 0) {
        const contextBlock = contextFragments.length > 0
          ? contextFragments.join('\n')
          : 'No relevant context found in memory or knowledge systems.';

        try {
          // Build initial messages with system prompt + context + history + user message
          const systemContent = `${this.llm.systemPrompt}\n\nRelevant context:\n${contextBlock}`;
          const llmMessages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_call_id?: string; tool_calls?: ToolCall[] }> = [
            { role: 'system', content: systemContent },
            ...(conversationHistory?.slice(-6) ?? []).map((h) => ({
              role: h.role as 'user' | 'assistant',
              content: h.content,
            })),
            { role: 'user', content: inputText },
          ];

          const MAX_TOOL_ROUNDS = 5;
          let toolRound = 0;

          while (toolRound < MAX_TOOL_ROUNDS) {
            const allTools = [...PERSONAL_CONTEXT_TOOLS, ...PERSONAL_ACTION_TOOLS];
            const llmResponse = await this.llm.chatWithTools(llmMessages, allTools);

            if (!llmResponse.tool_calls?.length) {
              summary = llmResponse.content;
              actions.push('llm_response');
              if (llmResponse.tokens_used.total > 0) {
                actions.push(`tokens:${llmResponse.tokens_used.total}`);
              }
              break;
            }

            // Check for confirm-tier write tools first — intercept before executing
            const confirmCall = llmResponse.tool_calls.find(
              (tc) => CONFIRM_TOOLS.has(tc.function.name) || ALWAYS_CONFIRM_TOOLS.has(tc.function.name),
            );
            if (confirmCall) {
              let parsedArgs: Record<string, unknown>;
              try { parsedArgs = JSON.parse(confirmCall.function.arguments); } catch { parsedArgs = {}; }
              const tier: 'confirm' | 'always_confirm' = ALWAYS_CONFIRM_TOOLS.has(confirmCall.function.name)
                ? 'always_confirm'
                : 'confirm';
              pendingAction = {
                tool: confirmCall.function.name,
                args: parsedArgs,
                summary: buildActionSummary(confirmCall.function.name, parsedArgs),
                tier,
              };
              summary = "I've prepared that action for you. Does this look right?";
              actions.push(`pending_action:${confirmCall.function.name}`);
              break;
            }

            // All remaining tool calls are read tools or auto-execute tools
            llmMessages.push({ role: 'assistant', content: '', tool_calls: llmResponse.tool_calls });
            actions.push(`tool_round:${toolRound + 1}`);

            for (const tc of llmResponse.tool_calls) {
              let parsedArgs: Record<string, unknown>;
              try { parsedArgs = JSON.parse(tc.function.arguments); } catch { parsedArgs = {}; }

              let result: string;
              if (AUTO_EXECUTE_TOOLS.has(tc.function.name)) {
                result = await this.executeActionTool(tc.function.name, parsedArgs);
                actions.push(`auto_executed:${tc.function.name}`);
              } else {
                result = await this.executePersonalTool(tc.function.name, parsedArgs);
              }
              llmMessages.push({ role: 'tool', tool_call_id: tc.id, content: result });
            }
            toolRound++;
          }

          if (toolRound >= MAX_TOOL_ROUNDS) {
            const finalResponse = await this.llm.chat(llmMessages);
            summary = finalResponse.content;
            actions.push('tool_limit_reached');
          }
        } catch {
          summary = this.buildFallbackSummary(contextFragments, intent);
          actions.push('llm_fallback');
        }
      } else {
        summary = this.buildFallbackSummary(contextFragments, intent);
        if (contextFragments.length > 0) actions.push('context_response');
      }

      // ── Phase 3: Record Conversation Turn ──

      if (this.memoryEngine) {
        try {
          this.memoryEngine.remember(
            'conversation:latest',
            'conversation_turn',
            {
              intent_category: intent.category,
              sub_category: intent.sub_category,
              entity_id: entityId ?? null,
              user_input: inputText.slice(0, 200),
              actions,
              response_summary: summary.slice(0, 500),
            },
            1800, // 30 min TTL
          );
          actions.push('recorded_conversation');
        } catch {
          // Memory write failure is non-critical
        }
      }

      this.logger.info(
        { agent: 'conversation', entityId, actions_count: actions.length, has_llm: !!this.llm?.isEnabled },
        'ConversationAgent processed intent',
      );

      return {
        agent: 'conversation',
        success: true,
        actions,
        summary,
        data: {
          ...(entityId ? { entity_id: entityId } : {}),
          context_fragments: contextFragments.length,
          llm_used: actions.includes('llm_response'),
          ...(pendingAction ? { pendingAction } : {}),
        },
      };
    } catch (err: unknown) {
      this.logger.warn(
        { agent: 'conversation', error: (err as Error).message },
        'ConversationAgent failed',
      );
      return {
        agent: 'conversation',
        success: false,
        actions,
        summary: `Conversation processing failed: ${(err as Error).message}`,
      };
    }
  }

  /**
   * Query the domain knowledge base via the EF sidecar and return the top-K chunks.
   */
  private async queryDomainKB(
    text: string,
    topK = 5,
  ): Promise<Array<{ text: string; domain: string; title: string }>> {
    const sidecarUrl = process.env.PERSONAL_AI_URL;
    if (!sidecarUrl) return [];
    const res = await fetch(`${sidecarUrl}/kb/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: text, top_k: topK }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = await res.json() as { chunks?: Array<{ text: string; domain: string; title: string; score: number }> };
    if (!Array.isArray(data.chunks)) throw new Error('Invalid KB response: missing chunks array');
    return data.chunks;
  }

  /**
   * Assemble intelligence context from CMS, licensing, and revenue modules.
   */
  private async assembleIntelligenceContext(
    intent: RoutedIntent,
    entityId: string | undefined,
    contextFragments: string[],
    actions: string[],
  ): Promise<void> {
    const cat = intent.category;
    const sub = intent.sub_category;

    // CMS intents — quality analysis
    if (this.cmsAutomation && (cat === 'asset_verification' || sub === 'cms' || sub === 'quality')) {
      try {
        const batch = this.cmsAutomation.batchAnalyze({ limit: 10 });
        contextFragments.push(
          `[CMS] ${batch.total_sessions} sessions, ${batch.failing_sessions} failing.`,
        );
        if (entityId) {
          const corr = this.cmsAutomation.suggestCorrection(entityId);
          if (corr && corr.issues && corr.issues.length > 0) {
            contextFragments.push(
              `[CMS Corrections] ${corr.issues.map((s: any) => s.suggestion ?? s.metric).join('; ')}`,
            );
          }
        }
        actions.push('cms_intelligence');
      } catch { /* non-critical */ }
    }

    // Licensing intents — pipeline health and stalled deals
    if (this.licensingAdvisor && (cat === 'licensing_operation' || sub === 'licensing' || sub === 'deal')) {
      try {
        const health = this.licensingAdvisor.getPipelineHealth();
        contextFragments.push(
          `[Licensing] Pipeline: ${health.total_deals} deals, $${(health.total_pipeline_value_cents / 100).toFixed(0)} value.`,
        );
        const stalled = this.licensingAdvisor.findStalledDeals();
        if (stalled.length > 0) {
          contextFragments.push(
            `[Licensing] ${stalled.length} stalled deal(s): ${stalled.slice(0, 3).map((d: any) => d.deal_id ?? d.agreement_id).join(', ')}`,
          );
        }
        if (entityId) {
          const score = this.licensingAdvisor.scoreDeal(entityId);
          if (score) {
            contextFragments.push(`[Deal Score] ${entityId}: ${score.score}/100`);
          }
        }
        actions.push('licensing_intelligence');
      } catch { /* non-critical */ }
    }

    // Revenue intents — platform summary and forecasting
    if (this.revenueAnalytics && (cat === 'market_analysis' || sub === 'revenue' || sub === 'analytics')) {
      try {
        const summary = this.revenueAnalytics.getPlatformSummary();
        contextFragments.push(
          `[Revenue] $${(summary.total_revenue_cents / 100).toFixed(0)} total, ${summary.transaction_count} transactions.`,
        );
        if (entityId) {
          const forecast = this.revenueAnalytics.forecastRevenue(entityId);
          contextFragments.push(
            `[Forecast] ${entityId}: ${forecast.trend} — predicted $${((forecast.forecast?.[0]?.predicted_cents ?? 0) / 100).toFixed(0)}`,
          );
          const portfolio = this.revenueAnalytics.analyzePortfolio(entityId);
          if (portfolio.total_assets > 0) {
            contextFragments.push(
              `[Portfolio] ${portfolio.total_assets} assets, ${portfolio.active_listings} listings`,
            );
          }
        }
        actions.push('revenue_intelligence');
      } catch { /* non-critical */ }
    }

    // Entity-specific intelligence for edition analysis
    if (entityId && this.revenueAnalytics && sub === 'edition') {
      try {
        const edition = this.revenueAnalytics.analyzeEdition(entityId);
        if (edition) {
          contextFragments.push(
            `[Edition] ${entityId}: ${edition.sell_through}% sell-through → ${edition.recommendation}`,
          );
          actions.push('edition_intelligence');
        }
      } catch { /* non-critical */ }
    }
  }

  /**
   * Fetch daily personal context snapshot from the Python sidecar.
   * Returns null silently on any failure (chat proceeds without snapshot).
   */
  private async fetchPersonalSnapshot(): Promise<string | null> {
    const url = process.env.PERSONAL_AI_URL;
    if (!url) return null;
    try {
      const res = await fetch(`${url}/personal/context/snapshot`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) return null;
      const data = await res.json() as { snapshot: string };
      return data.snapshot ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Execute a personal data tool call via the Python sidecar.
   * Returns a string result for inclusion in LLM messages.
   */
  private async executePersonalTool(
    tool: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    const url = process.env.PERSONAL_AI_URL;
    if (!url) return '(sidecar not configured)';
    try {
      const res = await fetch(`${url}/personal/context/tool`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, args }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return `Tool execution failed: HTTP ${res.status}`;
      const data = await res.json() as { result?: string; error?: string };
      return data.error ? `Error: ${data.error}` : (data.result ?? '(no data)');
    } catch (err) {
      return `Tool execution failed: ${(err as Error).message}`;
    }
  }

  /**
   * Execute a write action via the personal action sidecar endpoint.
   * Returns a string result for inclusion in responses.
   */
  private async executeActionTool(tool: string, args: Record<string, unknown>): Promise<string> {
    const url = process.env.PERSONAL_AI_URL;
    if (!url) return '(action sidecar not configured)';
    try {
      const res = await fetch(`${url}/personal/action/tool`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, args }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return `Action failed: HTTP ${res.status}`;
      const data = await res.json() as { result?: string; error?: string };
      return data.error ? `Error: ${data.error}` : (data.result ?? '(no result)');
    } catch (err) {
      return `Action failed: ${(err as Error).message}`;
    }
  }

  /**
   * Build a structured response from context fragments when LLM is unavailable.
   */
  private buildFallbackSummary(contextFragments: string[], intent: RoutedIntent): string {
    if (contextFragments.length === 0) {
      return `Processed ${intent.category}/${intent.sub_category} request. No specific context available.`;
    }

    // For "remember" actions, confirm storage
    const stored = contextFragments.find((f) => f.startsWith('[Stored]'));
    if (stored) {
      const otherContext = contextFragments.filter((f) => !f.startsWith('[Stored]'));
      const parts = [stored.replace('[Stored] ', 'Memory stored: ')];
      if (otherContext.length > 0) {
        parts.push(`Additional context: ${otherContext.join(' ')}`);
      }
      return parts.join(' ');
    }

    // For queries, present findings
    return contextFragments
      .map((f) => f.replace(/^\[[\w-]+\]\s*/, ''))
      .join(' ');
  }
}
