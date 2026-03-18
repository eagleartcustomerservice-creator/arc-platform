'use client';

interface FleetCardProps {
  data: Record<string, unknown>;
}

const GRADE_COLORS: Record<string, string> = {
  A: 'text-emerald-400',
  B: 'text-cyan-400',
  C: 'text-amber-400',
  D: 'text-orange-400',
  F: 'text-red-400',
};

export function FleetCard({ data }: FleetCardProps) {
  const grade = String(data.risk_grade ?? '—');
  const gradeCls = GRADE_COLORS[grade] ?? 'text-arc-text-2';

  return (
    <div className="rounded-xl border border-arc-border-2 bg-arc-bg-1 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Fleet Printer</span>
        {data.risk_grade != null && (
          <span className={`text-lg font-bold ${gradeCls}`}>{String(grade)}</span>
        )}
      </div>
      <p className="text-sm font-medium text-arc-text-1">
        {String(data.printer_name ?? data.printer_id ?? '—')}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        {data.drift_de !== undefined && (
          <div>
            <span className="text-[10px] text-arc-text-3">Drift dE</span>
            <p className="text-sm font-medium text-arc-text-1">{String(data.drift_de)}</p>
          </div>
        )}
        {data.calibration_age !== undefined && (
          <div>
            <span className="text-[10px] text-arc-text-3">Cal. Age</span>
            <p className="text-sm font-medium text-arc-text-1">{String(data.calibration_age)}</p>
          </div>
        )}
        {data.job_count !== undefined && (
          <div>
            <span className="text-[10px] text-arc-text-3">Jobs</span>
            <p className="text-sm font-medium text-arc-text-1">{String(data.job_count)}</p>
          </div>
        )}
        {data.uptime !== undefined && (
          <div>
            <span className="text-[10px] text-arc-text-3">Uptime</span>
            <p className="text-sm font-medium text-arc-text-1">{String(data.uptime)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
