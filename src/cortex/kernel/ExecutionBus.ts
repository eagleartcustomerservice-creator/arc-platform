/**
 * ExecutionBus — middleware-based capability execution pipeline.
 *
 * Chains: PolicyGate → Handler → AuditRecord
 *
 * All capability invocations flow through the bus, which applies
 * middleware in order. This ensures consistent policy enforcement,
 * audit recording, and error handling across all modules.
 */

import { randomUUID } from 'node:crypto';
import type { CapabilityDefinition, ExecutionContext } from './CapabilityRegistry.js';

// ── Types ──

export interface BusRequest {
  capability: string;
  input: Record<string, unknown>;
  caller: string;
  trace_id?: string;
}

export interface BusResponse {
  ok: boolean;
  request_id: string;
  capability: string;
  output: Record<string, unknown>;
  latency_ms: number;
  middleware_applied: string[];
  error?: string;
}

export type Middleware = (
  req: BusRequest,
  cap: CapabilityDefinition,
  context: ExecutionContext,
  next: () => Promise<Record<string, unknown>>,
) => Promise<Record<string, unknown>>;

// ── Bus ──

export class ExecutionBus {
  private readonly middlewares: { name: string; fn: Middleware }[] = [];

  /**
   * Add a middleware to the execution pipeline.
   * Middlewares execute in registration order.
   */
  use(name: string, middleware: Middleware): void {
    this.middlewares.push({ name, fn: middleware });
  }

  /**
   * Execute a capability through the middleware chain.
   */
  async execute(
    req: BusRequest,
    cap: CapabilityDefinition,
  ): Promise<BusResponse> {
    const start = performance.now();
    const requestId = randomUUID();
    const appliedMiddleware: string[] = [];

    const context: ExecutionContext = {
      request_id: requestId,
      caller: req.caller,
      timestamp: new Date().toISOString(),
      trace_id: req.trace_id,
    };

    try {
      // Build middleware chain (last middleware calls the handler)
      const handler = async () => cap.handler(req.input, context);

      let chain = handler;
      for (let i = this.middlewares.length - 1; i >= 0; i--) {
        const mw = this.middlewares[i];
        const next = chain;
        chain = async () => {
          appliedMiddleware.push(mw.name);
          return mw.fn(req, cap, context, next);
        };
      }

      const output = await chain();
      const latency = Math.round((performance.now() - start) * 100) / 100;

      return {
        ok: true,
        request_id: requestId,
        capability: req.capability,
        output,
        latency_ms: latency,
        middleware_applied: appliedMiddleware,
      };
    } catch (err: unknown) {
      const latency = Math.round((performance.now() - start) * 100) / 100;
      return {
        ok: false,
        request_id: requestId,
        capability: req.capability,
        output: {},
        latency_ms: latency,
        middleware_applied: appliedMiddleware,
        error: (err as Error).message,
      };
    }
  }

  /**
   * List registered middleware names in execution order.
   */
  listMiddleware(): string[] {
    return this.middlewares.map((m) => m.name);
  }
}
