// workflowEngine.ts
// Executes multi-stage workflow pipelines with tool invocation, memory recording,
// and step-by-step error handling.

import type { ToolRegistry } from '../../core/tools/toolRegistry.js';
import type { ToolResult } from '../../core/types/arcTool.js';
import { workflowRegistry, WorkflowRegistry } from './workflowRegistry.js';
import type { WorkflowRunResult, WorkflowStepContext } from './workflowTypes.js';
import { MemoryService, memoryService } from '../memory/memoryService.js';

interface WorkflowEngineLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export interface WorkflowEngineDeps {
  toolRegistry?: ToolRegistry;
  workflowRegistry?: WorkflowRegistry;
  memoryService?: MemoryService;
  logger?: WorkflowEngineLogger;
}

export class WorkflowEngine {
  private readonly tools: ToolRegistry | null;
  private readonly registry: WorkflowRegistry;
  private readonly memory: MemoryService;
  private readonly logger: WorkflowEngineLogger | null;

  constructor(deps?: WorkflowEngineDeps) {
    this.tools = deps?.toolRegistry ?? null;
    this.registry = deps?.workflowRegistry ?? workflowRegistry;
    this.memory = deps?.memoryService ?? memoryService;
    this.logger = deps?.logger ?? null;
  }

  async run(workflowName: string, params: Record<string, unknown> = {}): Promise<WorkflowRunResult> {
    const workflow = this.registry.get(workflowName);
    const results: Record<string, ToolResult> = {};
    let stepsCompleted = 0;

    const context: WorkflowStepContext = {
      workflowName,
      assetId: params.assetId as string | undefined,
      personId: params.personId as string | undefined,
      params,
      results,
    };

    // Record workflow start in memory
    this.memory.recordWorkflowStep(workflowName, '__start', 'running', { inputs: params });

    this.logger?.info(
      { workflow: workflowName, steps: workflow.steps.length },
      'Workflow started',
    );

    for (const step of workflow.steps) {
      // Record step start
      this.memory.recordWorkflowStep(workflowName, step.id, 'running');

      try {
        // Execute tool if specified
        if (step.tool && this.tools) {
          if (!this.tools.has(step.tool)) {
            this.logger?.warn(
              { workflow: workflowName, step: step.id, tool: step.tool },
              'Tool not found, skipping step',
            );
            this.memory.recordWorkflowStep(workflowName, step.id, 'failed');
            return {
              workflowName,
              success: false,
              stepsCompleted,
              stepsTotal: workflow.steps.length,
              failedStep: step.id,
              error: `Tool not found: ${step.tool}`,
              results,
            };
          }

          const result = await this.tools.execute(step.tool, params);
          results[step.id] = result;

          if (!result.ok) {
            this.logger?.warn(
              { workflow: workflowName, step: step.id, error: result.error },
              'Workflow step tool execution failed',
            );
            this.memory.recordWorkflowStep(workflowName, step.id, 'failed', {
              outputs: { error: result.error },
            });
            return {
              workflowName,
              success: false,
              stepsCompleted,
              stepsTotal: workflow.steps.length,
              failedStep: step.id,
              error: result.error,
              results,
            };
          }
        }

        // Execute custom action if specified
        if (step.action) {
          await step.action(context);
        }

        stepsCompleted++;
        this.memory.recordWorkflowStep(workflowName, step.id, 'completed');

        this.logger?.info(
          { workflow: workflowName, step: step.id, progress: `${stepsCompleted}/${workflow.steps.length}` },
          'Workflow step completed',
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger?.error(
          { workflow: workflowName, step: step.id, error: message },
          'Workflow step threw exception',
        );
        this.memory.recordWorkflowStep(workflowName, step.id, 'failed', {
          outputs: { error: message },
        });
        return {
          workflowName,
          success: false,
          stepsCompleted,
          stepsTotal: workflow.steps.length,
          failedStep: step.id,
          error: message,
          results,
        };
      }
    }

    // Record workflow completion
    this.memory.recordWorkflowStep(workflowName, '__complete', 'completed', {
      outputs: { stepsCompleted },
    });

    this.logger?.info(
      { workflow: workflowName, stepsCompleted },
      'Workflow completed successfully',
    );

    return {
      workflowName,
      success: true,
      stepsCompleted,
      stepsTotal: workflow.steps.length,
      results,
    };
  }
}

export const workflowEngine = new WorkflowEngine();
