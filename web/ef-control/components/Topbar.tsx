interface TopbarProps { section: string; pollSeconds?: number; }

export function Topbar({ section, pollSeconds = 5 }: TopbarProps) {
  return (
    <div style={{
      height: 48,
      background: 'var(--ef-panel)',
      borderBottom: '1px solid var(--ef-border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 20px',
      gap: 12,
      flexShrink: 0,
    }}>
      <span style={{ fontSize: 13, color: 'var(--ef-text-2)' }}>
        EF Control · <strong style={{ color: 'var(--ef-text-1)' }}>{section}</strong>
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ fontSize: 11, color: 'var(--ef-muted)', fontVariantNumeric: 'tabular-nums' }}>
        polling {pollSeconds}s
      </span>
    </div>
  );
}
