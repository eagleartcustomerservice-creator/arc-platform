import type { ReactNode } from 'react';

interface PanelProps {
  title: string;
  tag?: string;
  children: ReactNode;
}

export function Panel({ title, tag, children }: PanelProps) {
  return (
    <div style={{
      background: 'var(--ef-panel)',
      border: '1px solid var(--ef-border)',
      borderRadius: 8,
      overflow: 'hidden',
    }}>
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid var(--ef-border)',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}>
        <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ef-text-2)' }}>
          {title}
        </span>
        {tag && (
          <span style={{
            marginLeft: 'auto',
            fontSize: 9,
            padding: '2px 6px',
            borderRadius: 3,
            background: '#13141e',
            color: 'var(--ef-muted)',
            border: '1px solid var(--ef-border)',
          }}>
            {tag}
          </span>
        )}
      </div>
      <div style={{ padding: '14px 16px' }}>{children}</div>
    </div>
  );
}
