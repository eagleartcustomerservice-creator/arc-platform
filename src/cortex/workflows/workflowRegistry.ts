// workflowRegistry.ts
// Central registry of all workflow definitions available to the Cortex engine.

import type { WorkflowDefinition } from './workflowTypes.js';

export class WorkflowRegistry {
  private workflows = new Map<string, WorkflowDefinition>();

  register(workflow: WorkflowDefinition): void {
    this.workflows.set(workflow.name, workflow);
  }

  get(name: string): WorkflowDefinition {
    const workflow = this.workflows.get(name);
    if (!workflow) {
      throw new Error(`Workflow not found: ${name}`);
    }
    return workflow;
  }

  tryGet(name: string): WorkflowDefinition | undefined {
    return this.workflows.get(name);
  }

  has(name: string): boolean {
    return this.workflows.has(name);
  }

  list(): WorkflowDefinition[] {
    return Array.from(this.workflows.values());
  }

  count(): number {
    return this.workflows.size;
  }
}

export const workflowRegistry = new WorkflowRegistry();
