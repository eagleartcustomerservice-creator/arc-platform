interface InfoPanelProps {
  title: string;
  items: { label: string; value: string | number }[];
  className?: string;
}

export function InfoPanel({ title, items, className = '' }: InfoPanelProps) {
  return (
    <div className={`bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 ${className}`}>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {items.map((item) => (
          <div key={item.label}>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">{item.label}</p>
            <p className="text-sm font-medium text-arc-text-1 tabular-nums mt-0.5">{item.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
