'use client';

import type { AuthenticityStatus } from '../../lib/assetIntelTypes';

export function AuthenticityPanel({ scan }: { scan: AuthenticityStatus | null }) {
  if (!scan) {
    return (
      <div className="py-8 text-center">
        <p className="text-xs text-arc-text-3">No authenticity scan has been performed.</p>
      </div>
    );
  }

  const riskPct = Math.round(scan.risk_score * 100);
  const confidencePct = Math.round(scan.confidence * 100);
  const riskLevel = riskPct <= 10 ? 'Low' : riskPct <= 30 ? 'Medium' : riskPct <= 60 ? 'High' : 'Critical';
  const riskColor = riskPct <= 10 ? 'text-arc-success' : riskPct <= 30 ? 'text-arc-gold-1' : riskPct <= 60 ? 'text-arc-warning' : 'text-arc-danger';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4 text-center">
          <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-1">Risk Score</p>
          <p className={`text-2xl font-bold ${riskColor}`}>{riskPct}%</p>
          <p className={`text-xs font-medium mt-1 ${riskColor}`}>{riskLevel} Risk</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4 text-center">
          <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-1">Confidence</p>
          <p className="text-2xl font-bold text-arc-text-1">{confidencePct}%</p>
          <p className="text-xs text-arc-text-3 mt-1">Detection Confidence</p>
        </div>
      </div>

      <div className="text-xs text-arc-text-3 space-y-1">
        <div className="flex justify-between">
          <span>Scan Type</span>
          <span className="text-arc-text-2 uppercase">{scan.scan_type}</span>
        </div>
        <div className="flex justify-between">
          <span>Status</span>
          <span className="text-arc-success">{scan.status}</span>
        </div>
        <div className="flex justify-between">
          <span>Scanned</span>
          <span className="text-arc-text-2">{new Date(scan.scanned_at).toLocaleDateString()}</span>
        </div>
      </div>
    </div>
  );
}
