/**
 * Compliance — license compliance monitoring
 */

'use client';

const COMPLIANCE_ITEMS = [
  { label: 'Active licenses verified', value: '521', status: 'PASS', detail: 'All active licenses have valid on-chain anchors' },
  { label: 'Contract signatures valid', value: '100%', status: 'PASS', detail: 'All signed contracts pass cryptographic verification' },
  { label: 'Territory restrictions enforced', value: '521/521', status: 'PASS', detail: 'No out-of-territory usage detected' },
  { label: 'Edition caps respected', value: '342/342', status: 'PASS', detail: 'All limited edition licenses within cap limits' },
  { label: 'Expired licenses flagged', value: '3', status: 'WARN', detail: '3 licenses expired in the last 30 days — renewal pending' },
  { label: 'Revenue share audited', value: '47', status: 'PASS', detail: '47 revenue-share licenses audited this quarter' },
];

const STATUS_STYLES: Record<string, string> = {
  PASS: 'bg-arc-success/10 text-arc-success border-arc-success/20',
  WARN: 'bg-arc-warning/10 text-arc-warning border-arc-warning/20',
  FAIL: 'bg-arc-danger/10 text-arc-danger border-arc-danger/20',
};

export default function CompliancePage() {
  return (
    <div className="p-10">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Compliance</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">License Compliance</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Automated compliance monitoring for all active licensing agreements.
          Every check is backed by on-chain verification.
        </p>
      </div>

      <div className="space-y-3">
        {COMPLIANCE_ITEMS.map((item) => (
          <div key={item.label} className={`flex items-center gap-4 p-5 rounded-[var(--arc-radius-small)] border ${STATUS_STYLES[item.status]}`}>
            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-current/10">
              {item.status === 'PASS' ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01" /></svg>
              )}
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium">{item.label}</div>
              <div className="text-xs opacity-70 mt-0.5">{item.detail}</div>
            </div>
            <div className="text-lg font-bold tabular-nums">{item.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
