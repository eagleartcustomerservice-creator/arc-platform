/**
 * Cortex Workflow Loader — YAML-based workflow store.
 *
 * Uses the `yaml` npm package for full YAML spec compliance.
 * Workflows are loaded from disk and cached in memory.
 *
 * File convention: wf.chroma_intake_certify_publish → chroma_intake_certify_publish.yaml
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { WorkflowSpec } from './types.js';

export interface WorkflowStore {
  load(workflowId: string): WorkflowSpec;
  register(spec: WorkflowSpec): void;
  listIds(): string[];
}

export class FileSystemWorkflowStore implements WorkflowStore {
  private cache = new Map<string, WorkflowSpec>();

  constructor(private readonly workflowsDirAbs: string) {}

  /**
   * Load a workflow by ID from disk (cached after first load).
   */
  load(workflowId: string): WorkflowSpec {
    const cached = this.cache.get(workflowId);
    if (cached) return cached;

    // Map wf id to filename: wf.chroma_intake_certify_publish → chroma_intake_certify_publish.yaml
    const file = workflowId.replace(/^wf\./, '') + '.yaml';
    const filePath = join(this.workflowsDirAbs, file);

    let raw: string;
    try {
      raw = readFileSync(filePath, 'utf-8');
    } catch {
      throw new Error(`CORTEX_WORKFLOW_NOT_FOUND:${workflowId} (${filePath})`);
    }

    const parsed = YAML.parse(raw) as WorkflowSpec;

    if (!parsed?.workflow_id || !parsed?.steps?.length) {
      throw new Error(`CORTEX_WORKFLOW_INVALID:${workflowId}`);
    }
    if (parsed.workflow_id !== workflowId) {
      throw new Error(`CORTEX_WORKFLOW_ID_MISMATCH: expected=${workflowId} got=${parsed.workflow_id}`);
    }

    this.cache.set(workflowId, parsed);
    return parsed;
  }

  /**
   * Register a workflow spec directly (for testing or programmatic specs).
   */
  register(spec: WorkflowSpec): void {
    this.cache.set(spec.workflow_id, spec);
  }

  /**
   * List all registered/cached workflow IDs.
   */
  listIds(): string[] {
    return Array.from(this.cache.keys());
  }
}
