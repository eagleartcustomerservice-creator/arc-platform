import type { ServiceContext } from './arcService.js';

export interface ToolContext extends ServiceContext {
  toolName?: string;
}

export type ToolDomain =
  | 'asset'
  | 'derivative'
  | 'licensing'
  | 'marketplace'
  | 'print'
  | 'identity'
  | 'fraud'
  | 'ops'
  | 'billing'
  | 'ai'
  | 'storage'
  | 'cms';

export interface ArcTool<Input = unknown, Output = unknown> {
  name: string;
  domain: ToolDomain;
  description: string;
  requiredCapabilities?: string[];
  execute(input: Input, context?: ToolContext): Promise<Output>;
}

export interface ToolResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  durationMs: number;
  toolName: string;
}
