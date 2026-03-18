'use client';

import { LineChart } from '@arc/shared/components';
import type { QualityRecord } from '../../lib/assetIntelTypes';

export function QualityPanel({ records }: { records: QualityRecord[] }) {
  if (records.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No quality assessments recorded.</p>;
  }

  const latest = records[records.length - 1];
  const series = [{
    name: 'Quality Score',
    data: records.map((r, i) => ({ x: i, y: r.quality_score * 100, label: r.calculated_at.slice(0, 10) })),
    color: 'var(--arc-gold-1)',
  }];

  return (
    <div className="space-y-4">
      <LineChart series={series} height={180} showGrid showLabels showDots={records.length <= 20} />

      <div className="grid grid-cols-2 gap-3">
        {latest.sharpness != null && (
          <MetricBar label="Sharpness" value={latest.sharpness * 100} color="var(--arc-gold-1)" />
        )}
        {latest.glare_severity != null && (
          <MetricBar label="Glare Control" value={(1 - latest.glare_severity) * 100} color="var(--arc-success)" />
        )}
        {latest.dynamic_range != null && (
          <MetricBar label="Dynamic Range" value={latest.dynamic_range * 100} color="var(--arc-info)" />
        )}
        {latest.calibration_delta_e != null && (
          <MetricBar label="Calibration" value={latest.calibration_delta_e * 100} color="var(--arc-warning)" />
        )}
      </div>
    </div>
  );
}

function MetricBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-arc-text-3">{label}</span>
        <span className="text-xs font-medium text-arc-text-1">{Math.round(value)}%</span>
      </div>
      <div className="h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(value, 100)}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}
