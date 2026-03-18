/**
 * AI Chat Service
 *
 * LLM-backed assistant that can answer natural-language questions by
 * executing real SQL queries via OpenAI function calling (tools).
 *
 * Architecture:
 *   1. User sends a message
 *   2. System prompt + tool definitions + conversation history → LLM
 *   3. LLM may call tools (search_users, get_platform_stats, etc.)
 *   4. Backend executes SQL for each tool call, returns results
 *   5. LLM summarises results in natural language
 *   6. Max 3 tool-call iterations per request
 *
 * Provider-swappable: baseUrl defaults to OpenAI but can point at any
 * compatible chat completions endpoint.
 */

import { randomUUID } from 'crypto';
import { openaiCircuitBreaker } from '../utils/circuitBreaker.js';
import { checkBudget, recordUsage } from './aiCostControl.js';

// ── Types ─────────────────────────────────────────────────────────

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface ToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export interface ChatResult {
  message: string;
  conversationId: string;
  messageId: string;
  toolCalls?: Array<{ name: string; args: any; result: any }>;
  usage?: { inputTokens: number; outputTokens: number; costUsd: number };
}

// ── Tool Definitions ──────────────────────────────────────────────

const TOOL_DEFINITIONS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'search_users',
      description:
        'Search for users (people) on the platform by name, email, status, or role. Returns matching user records.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name to search for (partial match)' },
          email: { type: 'string', description: 'Email to search for (partial match)' },
          status: {
            type: 'string',
            enum: ['active', 'suspended', 'pending', 'banned'],
            description: 'Filter by account status',
          },
          role: {
            type: 'string',
            enum: ['admin', 'artist', 'collector', 'partner', 'viewer'],
            description: 'Filter by role',
          },
          limit: { type: 'number', description: 'Max results (default 10)', default: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_masters',
      description:
        'Search for master assets (artworks) by title, status, or creator. Returns matching master records.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Title to search for (partial match)' },
          status: { type: 'string', description: 'Filter by status (e.g. active, archived)' },
          creator: { type: 'string', description: 'Creator name to filter by (partial match)' },
          limit: { type: 'number', description: 'Max results (default 10)', default: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_transactions',
      description: 'Search financial transactions by type, amount range, or recent time period.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'Transaction type filter' },
          min_amount: { type: 'number', description: 'Minimum amount in USD' },
          max_amount: { type: 'number', description: 'Maximum amount in USD' },
          days: { type: 'number', description: 'Look back N days (default 30)', default: 30 },
          limit: { type: 'number', description: 'Max results (default 10)', default: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_platform_stats',
      description:
        'Get aggregate platform statistics: total users, masters, tokens, revenue, bookings, etc.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_bookings',
      description: 'Search Chroma capture session bookings by status or recent time period.',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['confirmed', 'intake_complete', 'in_progress', 'completed', 'cancelled', 'no_show'],
            description: 'Booking status filter',
          },
          days: { type: 'number', description: 'Look back N days (default 30)', default: 30 },
          limit: { type: 'number', description: 'Max results (default 10)', default: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_print_orders',
      description: 'Search print/fulfillment orders by status or recent time period.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', description: 'Order status filter' },
          days: { type: 'number', description: 'Look back N days (default 30)', default: 30 },
          limit: { type: 'number', description: 'Max results (default 10)', default: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_revenue_analytics',
      description: 'Get revenue analytics grouped by time period (daily, weekly, monthly).',
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            enum: ['daily', 'weekly', 'monthly'],
            description: 'Grouping period (default monthly)',
            default: 'monthly',
          },
          days: { type: 'number', description: 'Look back N days (default 90)', default: 90 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigate',
      description:
        'Navigate the user to a page in the admin portal. Returns the URL to navigate to. Use when the user asks to go to a specific page.',
      parameters: {
        type: 'object',
        properties: {
          destination: {
            type: 'string',
            description:
              'Page keyword: users, masters, tokens, financials, bookings, print, monitoring, capture, settings, marketplace',
          },
        },
        required: ['destination'],
      },
    },
  },
];

// ── Navigation URL Map ────────────────────────────────────────────

const NAV_MAP: Record<string, string> = {
  users: '/users',
  people: '/users',
  masters: '/masters',
  artworks: '/masters',
  tokens: '/tokens',
  financials: '/financials',
  finance: '/financials',
  transactions: '/financials',
  revenue: '/financials',
  bookings: '/bookings',
  booking: '/bookings',
  print: '/print-orders',
  orders: '/print-orders',
  fulfillment: '/print-orders',
  monitoring: '/monitoring',
  health: '/monitoring',
  capture: '/capture',
  sessions: '/capture',
  settings: '/settings',
  marketplace: '/marketplace',
  dashboard: '/',
  home: '/',
};

// ── System Prompt ─────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are the ARC Platform AI Assistant — a helpful, concise admin assistant for the ARC digital art management platform.

The ARC platform has three divisions:
- **Chroma** — Digital capture studio (photography, scanning, digitization of physical artworks)
- **ARC** — Verification, certification, and licensing of digital art assets
- **Eagle** — Print fulfillment and production

You have access to tools that query the platform's real database. Use them to answer questions accurately.

Guidelines:
- Be concise. Use bullet points for lists.
- When showing numbers, format them nicely (commas, currency signs).
- When users ask to navigate somewhere, use the navigate tool.
- If you're unsure about data, say so rather than guessing.
- For sensitive actions (deleting, suspending), explain what would happen but don't execute destructive operations.
- When showing search results, present them as clean summaries — not raw JSON.
- If a tool returns no results, say so clearly.
- You can call multiple tools in one response if needed.`;

// ── Cost Model ────────────────────────────────────────────────────

// GPT-4o pricing (as of 2024): ~$2.50/1M input, ~$10/1M output tokens
const COST_PER_INPUT_TOKEN = 2.5 / 1_000_000;
const COST_PER_OUTPUT_TOKEN = 10.0 / 1_000_000;

// ── Service ───────────────────────────────────────────────────────

export class AIChatService {
  private db: any;
  private apiKey: string;
  private logger: any;
  private baseUrl: string;
  private model: string;

  constructor(
    db: any,
    apiKey: string,
    logger?: any,
    baseUrl = 'https://api.openai.com/v1',
    model = 'gpt-4o',
  ) {
    this.db = db;
    this.apiKey = apiKey;
    this.logger = logger || console;
    this.baseUrl = baseUrl;
    this.model = model;
  }

  // ── Full (non-streaming) chat ─────────────────────────────────

  async chat(personId: string, conversationId: string | null, message: string): Promise<ChatResult> {
    // Budget check
    const budget = checkBudget(this.db, personId);
    if (!budget.allowed) {
      return {
        message: `Your monthly AI budget ($${budget.monthly_budget_usd}) has been exhausted. Current spend: $${budget.current_spend_usd.toFixed(2)}. Budget resets next month.`,
        conversationId: conversationId || '',
        messageId: '',
      };
    }

    // Create or fetch conversation
    const convId = conversationId || this.createConversation(personId);

    // Save user message
    const userMsgId = this.saveMessage(convId, 'user', message);

    // Build messages array (system + last N messages)
    const messages = this.buildMessages(convId);

    // Tool call loop (max 3 iterations)
    let toolCallsLog: Array<{ name: string; args: any; result: any }> = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let assistantContent = '';

    for (let iter = 0; iter < 3; iter++) {
      const response = await this.callLLM(messages);

      totalInputTokens += response.usage?.prompt_tokens || 0;
      totalOutputTokens += response.usage?.completion_tokens || 0;

      const choice = response.choices?.[0];
      if (!choice) throw new Error('No response from LLM');

      const assistantMsg = choice.message;

      // If the LLM wants to call tools
      if (assistantMsg.tool_calls && assistantMsg.tool_calls.length > 0) {
        // Add the assistant message (with tool_calls) to context
        messages.push({
          role: 'assistant',
          content: assistantMsg.content,
          tool_calls: assistantMsg.tool_calls,
        });

        // Execute each tool call
        for (const tc of assistantMsg.tool_calls) {
          const args = JSON.parse(tc.function.arguments || '{}');
          const result = this.executeTool(tc.function.name, args);
          toolCallsLog.push({ name: tc.function.name, args, result });

          // Add tool result to messages
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
        // Continue loop — LLM will see tool results and respond
        continue;
      }

      // No tool calls — final response
      assistantContent = assistantMsg.content || '';
      break;
    }

    // Calculate cost
    const costUsd =
      totalInputTokens * COST_PER_INPUT_TOKEN + totalOutputTokens * COST_PER_OUTPUT_TOKEN;

    // Record usage
    recordUsage(this.db, {
      personId,
      service: 'chat',
      model: this.model,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      costUsd,
    });

    // Save assistant message
    const assistantMsgId = this.saveMessage(
      convId,
      'assistant',
      assistantContent,
      toolCallsLog.length > 0 ? JSON.stringify(toolCallsLog) : undefined,
      undefined,
      totalInputTokens,
      totalOutputTokens,
      costUsd,
    );

    // Update conversation stats
    this.updateConversationStats(convId, totalInputTokens + totalOutputTokens, costUsd);

    return {
      message: assistantContent,
      conversationId: convId,
      messageId: assistantMsgId,
      toolCalls: toolCallsLog.length > 0 ? toolCallsLog : undefined,
      usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens, costUsd },
    };
  }

  // ── Streaming chat (SSE) ──────────────────────────────────────

  async *chatStream(
    personId: string,
    conversationId: string | null,
    message: string,
  ): AsyncGenerator<string, void, unknown> {
    // Budget check
    const budget = checkBudget(this.db, personId);
    if (!budget.allowed) {
      yield JSON.stringify({
        type: 'error',
        content: `Your monthly AI budget ($${budget.monthly_budget_usd}) has been exhausted. Current spend: $${budget.current_spend_usd.toFixed(2)}.`,
      });
      return;
    }

    // Create or fetch conversation
    const convId = conversationId || this.createConversation(personId);
    yield JSON.stringify({ type: 'conversation_id', content: convId });

    // Save user message
    this.saveMessage(convId, 'user', message);

    // Build messages array
    const messages = this.buildMessages(convId);

    let toolCallsLog: Array<{ name: string; args: any; result: any }> = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    // Tool-call loop (non-streaming for tool calls)
    for (let iter = 0; iter < 3; iter++) {
      // First, try a non-streaming call to check for tool calls
      const probeResponse = await this.callLLM(messages);
      totalInputTokens += probeResponse.usage?.prompt_tokens || 0;
      totalOutputTokens += probeResponse.usage?.completion_tokens || 0;

      const choice = probeResponse.choices?.[0];
      if (!choice) break;

      const assistantMsg = choice.message;

      if (assistantMsg.tool_calls && assistantMsg.tool_calls.length > 0) {
        // Execute tools
        messages.push({
          role: 'assistant',
          content: assistantMsg.content,
          tool_calls: assistantMsg.tool_calls,
        });

        for (const tc of assistantMsg.tool_calls) {
          const args = JSON.parse(tc.function.arguments || '{}');
          const result = this.executeTool(tc.function.name, args);
          toolCallsLog.push({ name: tc.function.name, args, result });

          yield JSON.stringify({ type: 'tool_call', name: tc.function.name, args, result });

          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
        continue; // Let LLM summarise
      }

      // No tool calls — now stream the final response
      // We already have the non-streaming response, so stream its content
      const content = assistantMsg.content || '';

      // Stream character by character in chunks
      const chunkSize = 4;
      for (let i = 0; i < content.length; i += chunkSize) {
        const chunk = content.slice(i, i + chunkSize);
        yield JSON.stringify({ type: 'token', content: chunk });
      }

      // Save and finalize
      const costUsd =
        totalInputTokens * COST_PER_INPUT_TOKEN + totalOutputTokens * COST_PER_OUTPUT_TOKEN;

      recordUsage(this.db, {
        personId,
        service: 'chat',
        model: this.model,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        costUsd,
      });

      const assistantMsgId = this.saveMessage(
        convId,
        'assistant',
        content,
        toolCallsLog.length > 0 ? JSON.stringify(toolCallsLog) : undefined,
        undefined,
        totalInputTokens,
        totalOutputTokens,
        costUsd,
      );

      this.updateConversationStats(convId, totalInputTokens + totalOutputTokens, costUsd);

      yield JSON.stringify({
        type: 'done',
        messageId: assistantMsgId,
        conversationId: convId,
        usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens, costUsd },
      });

      return;
    }

    // If we exhausted iterations (unlikely), send what we have
    yield JSON.stringify({ type: 'done', conversationId: convId });
  }

  // ── LLM Call ──────────────────────────────────────────────────

  private async callLLM(messages: any[]): Promise<any> {
    const cb = openaiCircuitBreaker(this.logger);

    const response = await cb.exec(() =>
      fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools: TOOL_DEFINITIONS,
          tool_choice: 'auto',
          temperature: 0.3,
          max_tokens: 2000,
        }),
      }),
    );

    if (!response.ok) {
      const body = await response.text();
      this.logger.error({ status: response.status, body }, 'LLM API error');
      throw new Error(`LLM API error: ${response.status} — ${body.slice(0, 200)}`);
    }

    return response.json();
  }

  // ── Tool Execution ────────────────────────────────────────────

  private executeTool(name: string, args: any): any {
    try {
      switch (name) {
        case 'search_users':
          return this.toolSearchUsers(args);
        case 'search_masters':
          return this.toolSearchMasters(args);
        case 'search_transactions':
          return this.toolSearchTransactions(args);
        case 'get_platform_stats':
          return this.toolGetPlatformStats();
        case 'search_bookings':
          return this.toolSearchBookings(args);
        case 'search_print_orders':
          return this.toolSearchPrintOrders(args);
        case 'get_revenue_analytics':
          return this.toolGetRevenueAnalytics(args);
        case 'navigate':
          return this.toolNavigate(args);
        default:
          return { error: `Unknown tool: ${name}` };
      }
    } catch (err: any) {
      this.logger.error({ tool: name, error: err.message }, 'Tool execution failed');
      return { error: err.message };
    }
  }

  // ── Tool Implementations ──────────────────────────────────────

  private toolSearchUsers(args: {
    name?: string;
    email?: string;
    status?: string;
    role?: string;
    limit?: number;
  }): any {
    const conditions: string[] = [];
    const params: any[] = [];

    if (args.name) {
      conditions.push('p.full_name LIKE ?');
      params.push(`%${args.name}%`);
    }
    if (args.email) {
      conditions.push('p.email LIKE ?');
      params.push(`%${args.email}%`);
    }
    if (args.status) {
      conditions.push('p.identity_type = ?');
      params.push(args.status);
    }
    if (args.role) {
      conditions.push('p.identity_type = ?');
      params.push(args.role);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(args.limit || 10, 25);

    const users = this.db
      .prepare(
        `SELECT p.person_id, p.full_name, p.email, p.identity_type, p.created_at
         FROM people p ${where}
         ORDER BY p.created_at DESC LIMIT ?`,
      )
      .all(...params, limit);

    const count = this.db
      .prepare(`SELECT COUNT(*) as total FROM people p ${where}`)
      .get(...params);

    return { users, total: count?.total || 0, showing: users.length };
  }

  private toolSearchMasters(args: {
    title?: string;
    status?: string;
    creator?: string;
    limit?: number;
  }): any {
    const conditions: string[] = [];
    const params: any[] = [];

    if (args.title) {
      conditions.push('m.title LIKE ?');
      params.push(`%${args.title}%`);
    }
    if (args.status) {
      conditions.push('m.state = ?');
      params.push(args.status);
    }
    if (args.creator) {
      conditions.push('p.full_name LIKE ?');
      params.push(`%${args.creator}%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(args.limit || 10, 25);

    const masters = this.db
      .prepare(
        `SELECT m.master_id, m.title, m.state, m.asset_kind, m.created_at,
                p.full_name as creator_name
         FROM master_assets m
         LEFT JOIN people p ON m.creator_person_id = p.person_id
         ${where}
         ORDER BY m.created_at DESC LIMIT ?`,
      )
      .all(...params, limit);

    const count = this.db
      .prepare(
        `SELECT COUNT(*) as total
         FROM master_assets m
         LEFT JOIN people p ON m.creator_person_id = p.person_id
         ${where}`,
      )
      .get(...params);

    return { masters, total: count?.total || 0, showing: masters.length };
  }

  private toolSearchTransactions(args: {
    type?: string;
    min_amount?: number;
    max_amount?: number;
    days?: number;
    limit?: number;
  }): any {
    const conditions: string[] = [];
    const params: any[] = [];
    const days = args.days || 30;

    conditions.push('ft.created_at >= datetime("now", ?)');
    params.push(`-${days} days`);

    if (args.type) {
      conditions.push('ft.transaction_type = ?');
      params.push(args.type);
    }
    if (args.min_amount != null) {
      conditions.push('ft.amount_usd >= ?');
      params.push(args.min_amount);
    }
    if (args.max_amount != null) {
      conditions.push('ft.amount_usd <= ?');
      params.push(args.max_amount);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(args.limit || 10, 25);

    const transactions = this.db
      .prepare(
        `SELECT ft.transaction_id, ft.transaction_type, ft.amount_usd, ft.status, ft.created_at,
                ft.description
         FROM financial_transactions ft
         ${where}
         ORDER BY ft.created_at DESC LIMIT ?`,
      )
      .all(...params, limit);

    const summary = this.db
      .prepare(
        `SELECT COUNT(*) as total, COALESCE(SUM(ft.amount_usd), 0) as total_amount
         FROM financial_transactions ft
         ${where}`,
      )
      .get(...params);

    return {
      transactions,
      total: summary?.total || 0,
      total_amount_usd: summary?.total_amount || 0,
      showing: transactions.length,
    };
  }

  private toolGetPlatformStats(): any {
    const users = this.db.prepare('SELECT COUNT(*) as total FROM people').get();
    const activeUsers = this.db
      .prepare("SELECT COUNT(*) as total FROM people WHERE status = 'active'")
      .get();
    const masters = this.db.prepare('SELECT COUNT(*) as total FROM master_assets').get();
    const tokens = this.db.prepare('SELECT COUNT(*) as total FROM tokens').get();

    // Revenue (last 30 days)
    const revenue = this.db
      .prepare(
        `SELECT COALESCE(SUM(amount_usd), 0) as total
         FROM financial_transactions
         WHERE created_at >= datetime('now', '-30 days')`,
      )
      .get();

    // Bookings (last 30 days) — use try/catch in case table doesn't exist yet
    let bookings = { total: 0 };
    try {
      bookings = this.db
        .prepare(
          `SELECT COUNT(*) as total FROM chroma_bookings
           WHERE created_at >= datetime('now', '-30 days')`,
        )
        .get();
    } catch {
      /* table may not exist */
    }

    // Print orders (last 30 days)
    let printOrders = { total: 0 };
    try {
      printOrders = this.db
        .prepare(
          `SELECT COUNT(*) as total FROM print_jobs
           WHERE created_at >= datetime('now', '-30 days')`,
        )
        .get();
    } catch {
      /* table may not exist */
    }

    return {
      total_users: users?.total || 0,
      active_users: activeUsers?.total || 0,
      total_masters: masters?.total || 0,
      total_tokens: tokens?.total || 0,
      revenue_last_30_days_usd: revenue?.total || 0,
      bookings_last_30_days: bookings?.total || 0,
      print_orders_last_30_days: printOrders?.total || 0,
    };
  }

  private toolSearchBookings(args: { status?: string; days?: number; limit?: number }): any {
    const conditions: string[] = [];
    const params: any[] = [];
    const days = args.days || 30;

    conditions.push('b.created_at >= datetime("now", ?)');
    params.push(`-${days} days`);

    if (args.status) {
      conditions.push('b.status = ?');
      params.push(args.status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const limit = Math.min(args.limit || 10, 25);

    const bookings = this.db
      .prepare(
        `SELECT b.booking_id, b.status, b.slot_start, b.slot_end, b.price_cents,
                b.created_at, s.name as service_name, p.full_name as customer_name
         FROM chroma_bookings b
         LEFT JOIN chroma_services s ON b.service_id = s.service_id
         LEFT JOIN people p ON b.person_id = p.person_id
         ${where}
         ORDER BY b.slot_start DESC LIMIT ?`,
      )
      .all(...params, limit);

    const count = this.db
      .prepare(`SELECT COUNT(*) as total FROM chroma_bookings b ${where}`)
      .get(...params);

    return { bookings, total: count?.total || 0, showing: bookings.length };
  }

  private toolSearchPrintOrders(args: { status?: string; days?: number; limit?: number }): any {
    const conditions: string[] = [];
    const params: any[] = [];
    const days = args.days || 30;

    conditions.push('pj.created_at >= datetime("now", ?)');
    params.push(`-${days} days`);

    if (args.status) {
      conditions.push('pj.status = ?');
      params.push(args.status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const limit = Math.min(args.limit || 10, 25);

    const orders = this.db
      .prepare(
        `SELECT pj.job_id, pj.status, pj.quantity, pj.created_at,
                p.full_name as customer_name
         FROM print_jobs pj
         LEFT JOIN people p ON pj.person_id = p.person_id
         ${where}
         ORDER BY pj.created_at DESC LIMIT ?`,
      )
      .all(...params, limit);

    const count = this.db
      .prepare(`SELECT COUNT(*) as total FROM print_jobs pj ${where}`)
      .get(...params);

    return { orders, total: count?.total || 0, showing: orders.length };
  }

  private toolGetRevenueAnalytics(args: { period?: string; days?: number }): any {
    const days = args.days || 90;
    const period = args.period || 'monthly';

    let strftimeFmt: string;
    switch (period) {
      case 'daily':
        strftimeFmt = '%Y-%m-%d';
        break;
      case 'weekly':
        strftimeFmt = '%Y-W%W';
        break;
      case 'monthly':
      default:
        strftimeFmt = '%Y-%m';
        break;
    }

    const data = this.db
      .prepare(
        `SELECT strftime('${strftimeFmt}', created_at) as period,
                COUNT(*) as transaction_count,
                COALESCE(SUM(amount_usd), 0) as total_usd,
                COALESCE(AVG(amount_usd), 0) as avg_usd
         FROM financial_transactions
         WHERE created_at >= datetime('now', ?)
         GROUP BY period
         ORDER BY period DESC`,
      )
      .all(`-${days} days`);

    const totals = this.db
      .prepare(
        `SELECT COUNT(*) as total_transactions,
                COALESCE(SUM(amount_usd), 0) as total_revenue_usd
         FROM financial_transactions
         WHERE created_at >= datetime('now', ?)`,
      )
      .get(`-${days} days`);

    return {
      period_type: period,
      lookback_days: days,
      periods: data,
      total_transactions: totals?.total_transactions || 0,
      total_revenue_usd: totals?.total_revenue_usd || 0,
    };
  }

  private toolNavigate(args: { destination: string }): any {
    const key = (args.destination || '').toLowerCase().trim();
    const url = NAV_MAP[key];

    if (url) {
      return { url, description: `Navigate to ${args.destination}` };
    }

    // Fuzzy match
    const match = Object.keys(NAV_MAP).find((k) => k.includes(key) || key.includes(k));
    if (match) {
      return { url: NAV_MAP[match], description: `Navigate to ${match}` };
    }

    return {
      error: `Unknown destination: ${args.destination}`,
      available: Object.keys(NAV_MAP),
    };
  }

  // ── Conversation Management ───────────────────────────────────

  createConversation(personId: string, title?: string): string {
    const conversationId = `conv_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    this.db
      .prepare(
        `INSERT INTO ai_conversations (conversation_id, person_id, title, model)
         VALUES (?, ?, ?, ?)`,
      )
      .run(conversationId, personId, title || 'New conversation', this.model);
    return conversationId;
  }

  getConversation(conversationId: string): any {
    return this.db
      .prepare('SELECT * FROM ai_conversations WHERE conversation_id = ?')
      .get(conversationId);
  }

  listConversations(personId: string, limit = 20, offset = 0): any[] {
    return this.db
      .prepare(
        `SELECT conversation_id, title, model, message_count, total_tokens, total_cost_usd,
                created_at, updated_at
         FROM ai_conversations
         WHERE person_id = ?
         ORDER BY updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(personId, limit, offset);
  }

  getConversationMessages(conversationId: string): any[] {
    return this.db
      .prepare(
        `SELECT message_id, role, content, tool_calls_json, tool_results_json,
                input_tokens, output_tokens, cost_usd, created_at
         FROM ai_messages
         WHERE conversation_id = ?
         ORDER BY created_at ASC`,
      )
      .all(conversationId);
  }

  deleteConversation(conversationId: string, personId: string): boolean {
    // Verify ownership
    const conv = this.db
      .prepare('SELECT person_id FROM ai_conversations WHERE conversation_id = ?')
      .get(conversationId);
    if (!conv || conv.person_id !== personId) return false;

    this.db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(conversationId);
    this.db.prepare('DELETE FROM ai_conversations WHERE conversation_id = ?').run(conversationId);
    return true;
  }

  // ── Private Helpers ───────────────────────────────────────────

  private buildMessages(conversationId: string): any[] {
    // System prompt + last 20 messages
    const messages: any[] = [{ role: 'system', content: SYSTEM_PROMPT }];

    const recentMessages = this.db
      .prepare(
        `SELECT role, content, tool_calls_json
         FROM ai_messages
         WHERE conversation_id = ?
         ORDER BY created_at DESC
         LIMIT 20`,
      )
      .all(conversationId)
      .reverse(); // Oldest first

    for (const msg of recentMessages) {
      const m: any = { role: msg.role, content: msg.content };
      if (msg.tool_calls_json) {
        try {
          m.tool_calls = JSON.parse(msg.tool_calls_json);
        } catch {
          /* ignore parse errors */
        }
      }
      messages.push(m);
    }

    return messages;
  }

  private saveMessage(
    conversationId: string,
    role: string,
    content: string | null,
    toolCallsJson?: string,
    toolResultsJson?: string,
    inputTokens = 0,
    outputTokens = 0,
    costUsd = 0,
  ): string {
    const messageId = `msg_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

    this.db
      .prepare(
        `INSERT INTO ai_messages (message_id, conversation_id, role, content, tool_calls_json,
         tool_results_json, input_tokens, output_tokens, cost_usd)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        messageId,
        conversationId,
        role,
        content,
        toolCallsJson || null,
        toolResultsJson || null,
        inputTokens,
        outputTokens,
        costUsd,
      );

    return messageId;
  }

  private updateConversationStats(
    conversationId: string,
    tokensUsed: number,
    costUsd: number,
  ): void {
    this.db
      .prepare(
        `UPDATE ai_conversations
         SET message_count = message_count + 2,
             total_tokens = total_tokens + ?,
             total_cost_usd = total_cost_usd + ?,
             updated_at = datetime('now')
         WHERE conversation_id = ?`,
      )
      .run(tokensUsed, costUsd, conversationId);
  }
}

export default AIChatService;
