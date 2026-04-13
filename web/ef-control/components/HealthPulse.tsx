'use client';
import { usePolling } from '../lib/usePolling';
import { efApi, DBMSState } from '../lib/ef-api';

const stateColor: Record<DBMSState, string> = {
  healthy: 'var(--ef-green)',
  flagged: 'var(--ef-yellow)',
  degraded: 'var(--ef-orange)',
  locked: 'var(--ef-red)',
};

export function HealthPulse() {
  const { data, error } = usePolling(efApi.status, 5000);

  const state: DBMSState = data?.state ?? 'healthy';
  const color = error ? 'var(--ef-muted)' : stateColor[state];
  const label = error ? 'OFFLINE' : state.toUpperCase();

  return (
    <div style={{
      margin: '12px 16px',
      padding: '8px 12px',
      background: '#0f1a10',
      border: '1px solid #1a3a1a',
      borderRadius: 6,
      display: 'flex',
      alignItems: 'center',
      gap: 8,
    }}>
      <div style={{
        width: 7, height: 7, borderRadius: '50%',
        background: color,
        boxShadow: `0 0 6px ${color}88`,
        animation: 'ef-pulse 2s infinite',
      }} />
      <span style={{ fontSize: 11, color, letterSpacing: '0.08em' }}>{label}</span>
      <style>{`@keyframes ef-pulse { 0%,100%{opacity:1} 50%{opacity:.4} }`}</style>
    </div>
  );
}
