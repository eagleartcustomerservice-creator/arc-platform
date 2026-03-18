'use client';

import React from 'react';
import Link from 'next/link';
import { adminNavigation } from './navigation';

// ── Inline style helpers (dark theme) ─────────────────────────

const card = (): React.CSSProperties => ({
  border: '1px solid #27272a',
  borderRadius: 10,
  backgroundColor: '#18181b',
  padding: '20px 24px',
  textDecoration: 'none',
  color: '#e4e4e7',
  transition: 'border-color 0.15s, background-color 0.15s',
});

export default function AdminHome() {
  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '40px 24px' }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, color: '#fafafa' }}>
          ARC Admin Portal
        </h1>
        <p style={{ margin: '8px 0 0', color: '#a1a1aa', fontSize: 15 }}>
          EFOS operations, recommendations, change requests, and system oversight
        </p>
        <p style={{ margin: '4px 0 0', color: '#71717a', fontSize: 13, fontFamily: "'JetBrains Mono', monospace" }}>
          localhost:3600
        </p>
      </div>

      {/* Navigation grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: 16,
        }}
      >
        {adminNavigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            style={card()}
            onMouseOver={(e) => {
              e.currentTarget.style.borderColor = '#3f3f46';
              e.currentTarget.style.backgroundColor = '#1f1f23';
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.borderColor = '#27272a';
              e.currentTarget.style.backgroundColor = '#18181b';
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>{item.icon}</span>
              <span style={{ fontSize: 15, fontWeight: 600, color: '#fafafa' }}>
                {item.title}
              </span>
              {item.badge && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    padding: '2px 8px',
                    borderRadius: 999,
                    backgroundColor: item.badge === 'Live' ? '#166534' : '#1e3a5f',
                    color: item.badge === 'Live' ? '#4ade80' : '#60a5fa',
                    border: `1px solid ${item.badge === 'Live' ? '#22c55e33' : '#3b82f633'}`,
                  }}
                >
                  {item.badge}
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa', lineHeight: 1.5 }}>
              {item.description}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
