import type { CortexRunRow, CortexActionRow, CortexReceiptRow } from '../../storage/cortexRepo.js';
import type { JccFacts } from '../../domain/jcc.js';

export class FactsCollector {
  collect(runDetail: {
    run: CortexRunRow;
    actions: CortexActionRow[];
    receipts: CortexReceiptRow[];
  }): JccFacts {
    return {
      runId: runDetail.run.runId,
      run: runDetail.run,
      actions: runDetail.actions,
      receipts: runDetail.receipts,
      systemMetrics: {
        currentMode: runDetail.run.mode,
        recentFailureRate: this.computeFailureRate(runDetail.actions),
      },
      timestamp: new Date().toISOString(),
    };
  }

  private computeFailureRate(actions: CortexActionRow[]): number {
    if (actions.length === 0) return 0;
    const failed = actions.filter((a) => a.status === 'failed').length;
    return failed / actions.length;
  }
}
