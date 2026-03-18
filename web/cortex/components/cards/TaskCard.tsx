'use client';

interface TaskCardProps {
  data: Record<string, unknown>;
}

const STATUS_COLORS: Record<string, string> = {
  running: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-400',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  failed: 'border-red-500/30 bg-red-500/10 text-red-400',
  pending: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  queued: 'border-arc-border-2 bg-arc-bg-3 text-arc-text-2',
};

export function TaskCard({ data }: TaskCardProps) {
  const status = String(data.status ?? 'unknown');
  const colorCls = STATUS_COLORS[status] ?? 'border-arc-border-2 bg-arc-bg-3 text-arc-text-2';
  const progress = typeof data.progress === 'number' ? data.progress : null;

  return (
    <div className="rounded-xl border border-arc-border-2 bg-arc-bg-1 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Task Execution</span>
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${colorCls}`}>
          {status}
        </span>
      </div>
      <p className="text-sm font-medium text-arc-text-1">
        {String(data.description ?? data.task_id ?? data.execution_id ?? '—')}
      </p>
      {data.agent != null && (
        <p className="mt-1 text-[11px] text-arc-text-3">Agent: {String(data.agent)}</p>
      )}
      {progress !== null && (
        <div className="mt-2">
          <div className="flex items-center justify-between text-[10px] text-arc-text-3">
            <span>Progress</span>
            <span>{Math.round(progress * 100)}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-arc-bg-3">
            <div
              className="h-full rounded-full bg-cyan-500 transition-all"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
