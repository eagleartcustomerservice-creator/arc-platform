import type { ArcTool, ToolContext, ToolDomain, ToolResult } from '../types/arcTool.js';
import type { ArcEvent } from '../types/arcEvent.js';

interface ToolRegistryDeps {
  logger?: { info: (obj: Record<string, unknown>, msg: string) => void; warn: (obj: Record<string, unknown>, msg: string) => void };
  eventBus?: { publish: (event: ArcEvent) => Promise<void> };
}

export class ToolRegistry {
  private tools = new Map<string, ArcTool>();
  private logger?: ToolRegistryDeps['logger'];
  private eventBus?: ToolRegistryDeps['eventBus'];

  constructor(deps?: ToolRegistryDeps) {
    this.logger = deps?.logger;
    this.eventBus = deps?.eventBus;
  }

  register(tool: ArcTool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool already registered: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): ArcTool {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Tool not found: ${name}`);
    }
    return tool;
  }

  tryGet(name: string): ArcTool | undefined {
    return this.tools.get(name);
  }

  getByDomain(domain: ToolDomain): ArcTool[] {
    const result: ArcTool[] = [];
    for (const tool of this.tools.values()) {
      if (tool.domain === domain) {
        result.push(tool);
      }
    }
    return result;
  }

  list(): ArcTool[] {
    return Array.from(this.tools.values());
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  async execute<Input = unknown, Output = unknown>(
    name: string,
    input: Input,
    context?: ToolContext,
  ): Promise<ToolResult<Output>> {
    const tool = this.get(name);
    const start = Date.now();

    // Capability check
    if (tool.requiredCapabilities?.length && context?.permissions) {
      const missing = tool.requiredCapabilities.filter(
        (cap) => !context.permissions!.includes(cap),
      );
      if (missing.length > 0) {
        return {
          ok: false,
          error: `Missing capabilities: ${missing.join(', ')}`,
          durationMs: Date.now() - start,
          toolName: name,
        };
      }
    }

    try {
      const result = await (tool as ArcTool<Input, Output>).execute(input, {
        ...context,
        toolName: name,
      });
      const duration = Date.now() - start;

      this.logger?.info(
        { tool: name, durationMs: duration, userId: context?.userId },
        'Tool executed',
      );

      // Emit execution event for Cortex audit trail
      this.eventBus?.publish({
        type: 'tool_executed',
        payload: { tool: name, durationMs: duration, userId: context?.userId },
        timestamp: Date.now(),
        source: 'toolRegistry',
      }).catch(() => {});

      return { ok: true, data: result, durationMs: duration, toolName: name };
    } catch (err: unknown) {
      const duration = Date.now() - start;
      const message = err instanceof Error ? err.message : String(err);

      this.logger?.warn(
        { tool: name, error: message, durationMs: duration },
        'Tool execution failed',
      );

      return { ok: false, error: message, durationMs: duration, toolName: name };
    }
  }

  stats(): { total: number; byDomain: Record<string, number> } {
    const byDomain: Record<string, number> = {};
    for (const tool of this.tools.values()) {
      byDomain[tool.domain] = (byDomain[tool.domain] || 0) + 1;
    }
    return { total: this.tools.size, byDomain };
  }
}
