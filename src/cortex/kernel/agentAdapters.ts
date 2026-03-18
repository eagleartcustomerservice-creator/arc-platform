/**
 * Agent Adapters — bridges DomainAgent → ToolExecutor for kernel routing.
 *
 * Wraps each DomainAgent.handle(RoutedIntent) call as a ToolExecutor
 * so agent dispatches flow through the full governance pipeline.
 */

import type { ToolDefinition } from '../governance/types.js';
import type { ToolExecutor } from '../governance/CortexToolInvoker.js';
import type { DomainAgent } from '../agents/index.js';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { CortexKernel } from './CortexKernel.js';

/**
 * Wrap a DomainAgent as a ToolExecutor.
 * Builds a RoutedIntent from the tool input fields and delegates to agent.handle().
 */
export function agentToExecutor(
  agent: DomainAgent,
  category: RoutedIntent['category'],
  subCategory: string,
): ToolExecutor {
  return async (
    _tool: ToolDefinition,
    input: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const intent: RoutedIntent = {
      category,
      sub_category: subCategory,
      confidence: (input.confidence as number) ?? 0.8,
      entities: (input.entities as Record<string, string>) ?? {},
      suggested_verb: null,
      suggested_workflow: null,
      parameters: (input.parameters as Record<string, unknown>) ?? {},
      source: 'system',
    };

    const result = await agent.handle(intent);
    if (!result.success) {
      throw new Error(`Agent ${result.agent} failed: ${result.summary}`);
    }
    return result as unknown as Record<string, unknown>;
  };
}

/**
 * Register all agent executors on the kernel.
 */
export function registerAgentExecutors(
  kernel: CortexKernel,
  agents: {
    fraud: DomainAgent;
    verification: DomainAgent;
    licensing: DomainAgent;
  },
): void {
  kernel.registerExecutor(
    'analytics.fraud.assess',
    agentToExecutor(agents.fraud, 'security_event', 'fraud_assessment'),
  );
  kernel.registerExecutor(
    'analytics.verification.assess',
    agentToExecutor(agents.verification, 'asset_verification', 'verification_assessment'),
  );
  kernel.registerExecutor(
    'analytics.licensing.assess',
    agentToExecutor(agents.licensing, 'licensing_operation', 'licensing_assessment'),
  );
}
