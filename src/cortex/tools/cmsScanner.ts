// cmsScanner.ts
// Tool to scan artwork assets in the CMS for compliance, metadata, etc.

import type { CmsAutomationBridge } from '../intelligence/CmsAutomationBridge.js';

function safeQuery<T>(fn: () => T | Promise<T>, fallback: T): Promise<T> {
  try {
    const result = fn();
    return result instanceof Promise ? result.catch(() => fallback) : Promise.resolve(result);
  } catch { return Promise.resolve(fallback); }
}

interface CmsScanDeps {
  cmsAutomation: CmsAutomationBridge;
}

export async function runCMSscan(
  assetId: string,
  deps?: CmsScanDeps,
): Promise<any> {
  if (!deps?.cmsAutomation) {
    return { assetId, status: 'no_bridge', failures: [] };
  }

  const bridge = deps.cmsAutomation;

  const [batchResult, correction] = await Promise.all([
    safeQuery(() => bridge.batchAnalyze({ limit: 50 }), { total_sessions: 0, failing_sessions: 0, failures: [] }),
    safeQuery(() => bridge.suggestCorrection(assetId), { session_id: assetId, issues: [], suggested_ops: {} }),
  ]);

  return {
    assetId,
    status: (batchResult as any).failures?.length ? 'issues_found' : 'clean',
    sessions: (batchResult as any).sessions ?? [],
    failures: (batchResult as any).failures ?? [],
    suggestions: (correction as any).issues ?? [],
  };
}
