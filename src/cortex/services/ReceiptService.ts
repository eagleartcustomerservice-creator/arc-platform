import { CortexRepo } from '../storage/cortexRepo.js';

export class ReceiptService {
  constructor(private readonly repo: CortexRepo) {}

  record(input: {
    runId: string;
    actionRunId: string;
    actionId: string;
    ok: boolean;
    output: Record<string, unknown>;
    error?: string;
    summary?: string;
  }): string {
    const summary = input.summary ?? this.buildSummary(input.actionId, input.ok, input.error);
    return this.repo.createReceipt({
      runId: input.runId,
      actionRunId: input.actionRunId,
      actionId: input.actionId,
      ok: input.ok,
      summary,
      output: input.output,
      errorText: input.error ?? null,
    });
  }

  private buildSummary(actionId: string, ok: boolean, error?: string): string {
    if (ok) return `${actionId} completed`;
    if (error) return `${actionId} failed: ${error}`;
    return `${actionId} failed`;
  }
}
