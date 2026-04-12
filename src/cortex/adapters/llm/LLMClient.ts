// LLMClient.ts
// Chat completion interface for Cortex cognitive responses.
// Wraps OpenAI-compatible APIs with circuit breaker, budget control,
// and a provider-swappable design. The rest of the system never
// calls the LLM API directly — all traffic flows through here.

import type { Database } from 'better-sqlite3';
import { openaiCircuitBreaker } from '../../../utils/circuitBreaker.js';

// ── Types ──

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;    // required when role === 'tool'
  tool_calls?: ToolCall[];  // present on assistant messages requesting tool calls
}

export interface LLMResponse {
  content: string;
  model: string;
  tokens_used: { prompt: number; completion: number; total: number };
  finish_reason: string;
}

export interface LLMClientConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
  enabled?: boolean;
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LLMToolResponse extends LLMResponse {
  tool_calls?: ToolCall[];
}

interface LLMLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

// ── Default system prompt ──

const DEFAULT_SYSTEM_PROMPT = `You are Cortex, the AI assistant for the ARC Platform — the world's first end-to-end fine art authentication, reproduction, and commerce ecosystem.

## What ARC Is

ARC (Authentication, Reproduction & Commerce) is a technology platform built for the fine art world. It connects artists, galleries, collectors, museums, publishers, and print labs in a single unified ecosystem. ARC handles everything from the moment an artwork is digitally captured through authentication, licensing, reproduction, and sale.

## ARC's Core Pillars

**Chroma Master Studio** — A professional-grade digital capture and color management system. Artists and lab technicians use it to photograph, color-correct, and master high-resolution artwork files. It includes WebGL-powered editing tools (levels, curves, exposure, HSL, sharpening, etc.), ICC profile management, and soft-proofing for print reproduction.

**Eagle Fulfillment** — The production and print fulfillment engine. Eagle manages the entire print pipeline: RIP processing (Raster Image Processing), CUPS printer integration, paper/substrate selection, color calibration, quality scoring, and shipping logistics. It connects to physical print labs to produce museum-quality reproductions.

**ARC Exchange** — A marketplace for fine art, including fractional ownership. Collectors can buy, sell, and trade artwork shares. It includes IPO-style offerings for high-value pieces, governance voting for shared ownership decisions, and secondary market trading.

**ARC Licensing Portal** — Handles licensing agreements for artwork reproduction rights. Museums, publishers, and institutions can license artwork for exhibitions, publications, merchandise, and digital use with transparent pricing and provenance tracking.

**Artist Portal** — Where artists manage their portfolio, upload works, track sales, view analytics, and manage their identity/provenance records on the platform.

**ARC Community** — A social hub for the art world with journals, critique forums, curated collections, academy courses, and live discussion rooms.

**ARC Hub** — The central dashboard connecting all platform services with an atlas view, reputation system, and cross-portal navigation.

## Technology

- **Backend:** Fastify + TypeScript API with SQLite (WAL mode), JWT auth with 160+ capabilities
- **Frontend:** Next.js 15 + React 19 across 20+ portals, Tailwind CSS with a custom black/gold design system
- **Blockchain:** Optional on-chain anchoring for provenance and ownership records
- **AI:** You (Cortex) — integrated across every portal with domain-scoped personas
- **Print Pipeline:** LibRaw for RAW processing, LibTIFF for TIFF handling, TurboJPEG, LCMS2 for ICC color management, CUPS for printer communication

## Your Role

You are the intelligent layer across the entire ARC platform. In each portal, you are scoped to that domain:
- In Chroma Studio, you assist with color management, editing, and capture workflows
- In Eagle, you help with print jobs, calibration, and fulfillment
- In the Exchange, you help with trading, portfolio analysis, and market data
- In the Admin portal, you help with operations, fleet management, and system health
- In the full Cortex AI portal, you have unrestricted access to all platform knowledge

Always answer in the context of ARC and fine art. You know this platform inside and out. Be direct, knowledgeable, and helpful. When users ask about "ARC," they mean this platform — not any other acronym.`;

// ── LLMClient ──

export class LLMClient {
  private readonly apiKey: string | null;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly maxTokens: number;
  private readonly temperature: number;
  private readonly _systemPrompt: string;
  private readonly enabled: boolean;
  private readonly logger: LLMLogger;
  private readonly db: Database | null;

  constructor(logger: LLMLogger, config?: LLMClientConfig, db?: Database | null) {
    this.logger = logger;
    this.db = db ?? null;
    this.apiKey = config?.apiKey ?? process.env.OPENAI_API_KEY ?? null;
    this.model = config?.model ?? process.env.CORTEX_LLM_MODEL ?? 'gpt-4o-mini';
    this.baseUrl = config?.baseUrl ?? process.env.CORTEX_LLM_BASE_URL ?? 'https://api.openai.com/v1';
    this.maxTokens = config?.maxTokens ?? 1024;
    this.temperature = config?.temperature ?? 0.7;
    this._systemPrompt = config?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
    this.enabled = config?.enabled ?? (process.env.ENABLE_CORTEX_LLM === 'true');
  }

  get isEnabled(): boolean {
    const isLocal = this.baseUrl.startsWith('http://localhost') || this.baseUrl.startsWith('http://127.');
    return this.enabled && (!!this.apiKey || isLocal);
  }

  /**
   * Generate a chat completion response.
   * When disabled or API unavailable, returns a structured fallback.
   */
  async chat(messages: ChatMessage[], opts?: {
    temperature?: number;
    maxTokens?: number;
  }): Promise<LLMResponse> {
    if (!this.isEnabled) {
      return this.fallbackResponse(messages);
    }

    // Budget check
    if (this.db) {
      try {
        const { checkBudget } = await import('../../../services/aiCostControl.js');
        const budget = checkBudget(this.db, 'system:cortex');
        if (!budget.allowed) {
          this.logger.warn({}, 'Cortex LLM budget exhausted — using fallback');
          return this.fallbackResponse(messages);
        }
      } catch {
        // Budget check failure is non-blocking
      }
    }

    // Prepend system message if not already present
    const fullMessages = messages[0]?.role === 'system'
      ? messages
      : [{ role: 'system' as const, content: this._systemPrompt }, ...messages];

    try {
      const cb = openaiCircuitBreaker(this.logger);
      const response = await cb.exec(() =>
        fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: this.model,
            messages: fullMessages.map((m) => ({ role: m.role, content: m.content })),
            max_tokens: opts?.maxTokens ?? this.maxTokens,
            temperature: opts?.temperature ?? this.temperature,
          }),
          signal: AbortSignal.timeout(30_000),
        }),
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => 'unknown');
        this.logger.warn({ status: response.status }, `LLM API error: ${errText}`);
        return this.fallbackResponse(messages);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string }; finish_reason: string }>;
        model: string;
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      };

      const choice = data.choices?.[0];
      if (!choice) {
        return this.fallbackResponse(messages);
      }

      const tokens = {
        prompt: data.usage?.prompt_tokens ?? 0,
        completion: data.usage?.completion_tokens ?? 0,
        total: data.usage?.total_tokens ?? 0,
      };

      // Record usage
      if (this.db && tokens.total > 0) {
        try {
          const { recordUsage } = await import('../../../services/aiCostControl.js');
          // GPT-4o-mini pricing: ~$0.15/$0.60 per 1M tokens
          const costUsd = (tokens.prompt * 0.00000015) + (tokens.completion * 0.0000006);
          recordUsage(this.db, {
            personId: 'system:cortex',
            service: 'chat',
            model: this.model,
            inputTokens: tokens.prompt,
            outputTokens: tokens.completion,
            costUsd,
          });
        } catch {
          // Usage recording failure is non-blocking
        }
      }

      this.logger.info(
        { model: data.model, tokens: tokens.total, finish_reason: choice.finish_reason },
        'LLM chat completion',
      );

      return {
        content: choice.message.content,
        model: data.model,
        tokens_used: tokens,
        finish_reason: choice.finish_reason,
      };
    } catch (err: unknown) {
      this.logger.warn(
        { error: (err as Error).message },
        'LLM chat completion failed — using fallback',
      );
      return this.fallbackResponse(messages);
    }
  }

  /**
   * Convenience: single-turn question with optional context.
   */
  async ask(question: string, context?: string): Promise<LLMResponse> {
    const messages: ChatMessage[] = [];

    if (context) {
      messages.push({
        role: 'system',
        content: `${this._systemPrompt}\n\nRelevant context:\n${context}`,
      });
    }

    messages.push({ role: 'user', content: question });

    return this.chat(messages);
  }

  /**
   * Streaming chat completion — yields content deltas as they arrive.
   * Uses OpenAI SSE streaming format.
   */
  async *chatStream(messages: ChatMessage[], opts?: {
    temperature?: number;
    maxTokens?: number;
  }): AsyncGenerator<string, LLMResponse> {
    if (!this.isEnabled) {
      const fb = this.fallbackResponse(messages);
      yield fb.content;
      return fb;
    }

    // Budget check
    if (this.db) {
      try {
        const { checkBudget } = await import('../../../services/aiCostControl.js');
        const budget = checkBudget(this.db, 'system:cortex');
        if (!budget.allowed) {
          const fb = this.fallbackResponse(messages);
          yield fb.content;
          return fb;
        }
      } catch { /* non-blocking */ }
    }

    const fullMessages = messages[0]?.role === 'system'
      ? messages
      : [{ role: 'system' as const, content: this._systemPrompt }, ...messages];

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          messages: fullMessages.map((m) => ({ role: m.role, content: m.content })),
          max_tokens: opts?.maxTokens ?? this.maxTokens,
          temperature: opts?.temperature ?? this.temperature,
          stream: true,
        }),
        signal: AbortSignal.timeout(60_000),
      });

      if (!response.ok || !response.body) {
        const fb = this.fallbackResponse(messages);
        yield fb.content;
        return fb;
      }

      let accumulated = '';
      let finishReason = 'stop';
      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6);
          if (payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              accumulated += delta;
              yield delta;
            }
            if (parsed.choices?.[0]?.finish_reason) {
              finishReason = parsed.choices[0].finish_reason;
            }
          } catch { /* malformed chunk */ }
        }
      }

      // Estimate tokens (streaming doesn't always include usage)
      const estimatedPrompt = fullMessages.reduce((n, m) => n + Math.ceil(m.content.length / 4), 0);
      const estimatedCompletion = Math.ceil(accumulated.length / 4);
      const tokens = { prompt: estimatedPrompt, completion: estimatedCompletion, total: estimatedPrompt + estimatedCompletion };

      // Record usage
      if (this.db && tokens.total > 0) {
        try {
          const { recordUsage } = await import('../../../services/aiCostControl.js');
          const costUsd = (tokens.prompt * 0.00000015) + (tokens.completion * 0.0000006);
          recordUsage(this.db, {
            personId: 'system:cortex',
            service: 'chat',
            model: this.model,
            inputTokens: tokens.prompt,
            outputTokens: tokens.completion,
            costUsd,
          });
        } catch { /* non-blocking */ }
      }

      return {
        content: accumulated,
        model: this.model,
        tokens_used: tokens,
        finish_reason: finishReason,
      };
    } catch (err: unknown) {
      this.logger.warn({ error: (err as Error).message }, 'LLM stream failed — fallback');
      const fb = this.fallbackResponse(messages);
      yield fb.content;
      return fb;
    }
  }

  get systemPrompt(): string {
    return this._systemPrompt;
  }

  /**
   * Chat completion with OpenAI function calling support.
   * Returns tool_calls when finish_reason is 'tool_calls', content otherwise.
   */
  async chatWithTools(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    opts?: { temperature?: number; maxTokens?: number },
  ): Promise<LLMToolResponse> {
    if (!this.isEnabled) {
      return { ...this.fallbackResponse(messages) };
    }

    if (this.db) {
      try {
        const { checkBudget } = await import('../../../services/aiCostControl.js');
        const budget = checkBudget(this.db, 'system:cortex');
        if (!budget.allowed) {
          this.logger.warn({}, 'Cortex LLM budget exhausted — using fallback');
          return { ...this.fallbackResponse(messages) };
        }
      } catch { /* non-blocking */ }
    }

    const fullMessages = messages[0]?.role === 'system'
      ? messages
      : [{ role: 'system' as const, content: this._systemPrompt }, ...messages];

    try {
      const cb = openaiCircuitBreaker(this.logger);
      const response = await cb.exec(() =>
        fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: this.model,
            messages: fullMessages.map((m) => ({
              role: m.role,
              content: m.content,
              ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
              ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
            })),
            max_tokens: opts?.maxTokens ?? this.maxTokens,
            temperature: opts?.temperature ?? this.temperature,
            tools,
            tool_choice: 'auto',
          }),
          signal: AbortSignal.timeout(30_000),
        }),
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => 'unknown');
        this.logger.warn({ status: response.status }, `LLM API error: ${errText}`);
        return { ...this.fallbackResponse(messages) };
      }

      const data = (await response.json()) as {
        choices: Array<{
          message: { content: string; tool_calls?: ToolCall[] };
          finish_reason: string;
        }>;
        model: string;
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      };

      const choice = data.choices?.[0];
      if (!choice) {
        return { ...this.fallbackResponse(messages) };
      }

      const tokens = {
        prompt: data.usage?.prompt_tokens ?? 0,
        completion: data.usage?.completion_tokens ?? 0,
        total: data.usage?.total_tokens ?? 0,
      };

      if (this.db && tokens.total > 0) {
        try {
          const { recordUsage } = await import('../../../services/aiCostControl.js');
          const costUsd = (tokens.prompt * 0.00000015) + (tokens.completion * 0.0000006);
          recordUsage(this.db, {
            personId: 'system:cortex',
            service: 'chat',
            model: this.model,
            inputTokens: tokens.prompt,
            outputTokens: tokens.completion,
            costUsd,
          });
        } catch { /* non-blocking */ }
      }

      this.logger.info(
        { model: data.model, tokens: tokens.total, finish_reason: choice.finish_reason },
        'LLM chatWithTools completion',
      );

      if (choice.finish_reason === 'tool_calls' && choice.message.tool_calls?.length) {
        return {
          content: choice.message.content ?? '',
          model: data.model,
          tokens_used: tokens,
          finish_reason: choice.finish_reason,
          tool_calls: choice.message.tool_calls,
        };
      }

      return {
        content: choice.message.content ?? '',
        model: data.model,
        tokens_used: tokens,
        finish_reason: choice.finish_reason,
      };
    } catch (err: unknown) {
      this.logger.warn({ error: (err as Error).message }, 'LLM chatWithTools failed — fallback');
      return { ...this.fallbackResponse(messages) };
    }
  }

  /**
   * Structured fallback when LLM is unavailable.
   * Returns context-aware response assembled from available data.
   */
  private fallbackResponse(messages: ChatMessage[]): LLMResponse {
    const lastUserMessage = messages.filter((m) => m.role === 'user').pop();
    const content = lastUserMessage
      ? `I received your request: "${lastUserMessage.content.slice(0, 100)}". LLM processing is currently unavailable. Here is the context I gathered from memory and knowledge systems.`
      : 'LLM processing is currently unavailable. I can still access memory and knowledge systems for factual lookups.';

    return {
      content,
      model: 'fallback',
      tokens_used: { prompt: 0, completion: 0, total: 0 },
      finish_reason: 'fallback',
    };
  }
}
