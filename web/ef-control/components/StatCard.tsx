interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  valueColor?: string;
}

export function StatCard({ label, value, sub, valueColor = 'var(--ef-text-1)' }: StatCardProps) {
  return (
    <div style={{
      background: 'var(--ef-panel)',
      border: '1px solid var(--ef-border)',
      borderRadius: 8,
      padding: '14px 16px',
    }}>
      <div style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ef-muted)', marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 600, color: valueColor, lineHeight: 1 }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 10, color: 'var(--ef-muted)', marginTop: 4 }}>{sub}</div>
      )}
    </div>
  );
}
