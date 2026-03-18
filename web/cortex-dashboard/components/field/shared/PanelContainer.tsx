'use client';

interface PanelContainerProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function PanelContainer({ title, children, className = '' }: PanelContainerProps) {
  return (
    <div className={`rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 backdrop-blur-sm overflow-hidden ${className}`}>
      {title && (
        <div className="flex items-center gap-2 border-b border-arc-border-1 px-4 py-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">{title}</h3>
        </div>
      )}
      <div className="p-4">
        {children}
      </div>
    </div>
  );
}
