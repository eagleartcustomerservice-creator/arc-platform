'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HealthPulse } from './HealthPulse';

const NAV = [
  { group: 'System', items: [
    { href: '/status',    label: 'DBMS State',     icon: '◈', badge: 'LIVE' },
    { href: '/chains',    label: 'Process Chains',  icon: '⟳', badge: '3'   },
    { href: '/sidecar',   label: 'Sidecar Health',  icon: '⊞', badge: 'OK'  },
  ]},
  { group: 'Fleet', items: [
    { href: '/dispatch',   label: 'Dispatch Jobs', icon: '↗', badge: null   },
    { href: '/factory',    label: 'Factory Jobs',  icon: '⚙', badge: 'T4'   },
    { href: '/roles',      label: 'Role Chain',    icon: '◎', badge: 'T1–T3' },
    { href: '/compliance', label: 'Compliance',    icon: '✦', badge: 'LOG'  },
  ]},
  { group: 'Intelligence', items: [
    { href: '/pyramid',   label: 'Pyramid Pipeline', icon: '△', badge: 'T0–T6' },
    { href: '/canvas',    label: 'Canvas Inbox',     icon: '◻', badge: null    },
    { href: '/kb',        label: 'Knowledge Base',   icon: '◧', badge: 'KB'    },
    { href: '/integrity', label: 'Integrity',         icon: '⊕', badge: '4/4'  },
  ]},
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <div style={{
      width: 220, minWidth: 220,
      background: 'var(--ef-panel)',
      borderRight: '1px solid var(--ef-border)',
      display: 'flex', flexDirection: 'column',
      height: '100vh', overflow: 'hidden',
    }}>
      <div style={{ padding: '20px 16px 14px', borderBottom: '1px solid var(--ef-border)' }}>
        <div style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--ef-muted)', marginBottom: 4 }}>
          Enterprise Fleet
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ef-text-1)' }}>
          EF Control
        </div>
      </div>

      <HealthPulse />

      <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        {NAV.map(({ group, items }) => (
          <div key={group}>
            <div style={{ padding: '8px 16px 4px', fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#2d3748' }}>
              {group}
            </div>
            {items.map(({ href, label, icon, badge }) => {
              const active = pathname === href;
              return (
                <Link key={href} href={href} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 16px',
                  color: active ? 'var(--ef-text-1)' : 'var(--ef-muted)',
                  borderLeft: `2px solid ${active ? 'var(--ef-accent)' : 'transparent'}`,
                  background: active ? '#13141e' : 'transparent',
                  textDecoration: 'none',
                  fontSize: 12,
                  transition: 'all 0.15s',
                }}>
                  <span style={{ width: 14, textAlign: 'center', opacity: 0.7 }}>{icon}</span>
                  <span style={{ flex: 1 }}>{label}</span>
                  {badge && (
                    <span style={{
                      fontSize: 9, padding: '1px 5px', borderRadius: 3,
                      background: 'var(--ef-border)', color: 'var(--ef-muted)',
                    }}>
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );
}
