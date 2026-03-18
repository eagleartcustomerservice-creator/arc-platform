'use client';

import { usePathname } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { PORTALS, DOMAIN_LABELS, portalUrl, type PortalDef } from '../lib/atlasConfig';

const NAV_ITEMS = [
  { href: '/', label: 'Intelligence Feed', icon: ActivityIcon },
  { href: '/atlas', label: 'Platform Atlas', icon: AtlasIcon },
  { href: '/market', label: 'Market Intelligence', icon: MarketIcon },
  { href: '/discover', label: 'Discovery', icon: DiscoverIcon },
  { href: '/collector', label: 'My Portfolio', icon: CollectorIcon },
];

const COMMUNITY_ITEMS = [
  { href: '/workspaces', label: 'Workspaces', icon: WorkspacesIcon },
  { href: '/forums', label: 'Forums', icon: ForumsIcon },
  { href: '/reputation', label: 'Reputation', icon: ReputationIcon },
];

const GROWTH_ITEMS = [
  { href: '/invitations', label: 'Invitations', icon: InvitationsIcon },
  { href: '/founding', label: 'Founding Artists', icon: FoundingIcon },
  { href: '/licensing', label: 'Licensing', icon: LicensingIcon },
  { href: '/cultural', label: 'Cultural Signal', icon: CulturalIcon },
];

const ENGINE_ITEMS = [
  { href: '/provenance', label: 'Provenance', icon: ProvenanceIcon },
  { href: '/intelligence', label: 'Intelligence', icon: IntelligenceIcon },
  { href: '/negotiations', label: 'Negotiations', icon: NegotiationsIcon },
  { href: '/developers', label: 'Developers', icon: DeveloperIcon },
  { href: '/archive', label: 'Archive', icon: ArchiveIcon },
];

export function HubSidebar({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  const { actor } = useAuth();
  const caps = new Set(actor?.caps ?? []);

  const accessible = PORTALS.filter((p) => !p.requiredCap || caps.has(p.requiredCap));
  const grouped = accessible.reduce<Record<string, PortalDef[]>>((acc, p) => {
    (acc[p.domain] ??= []).push(p);
    return acc;
  }, {});

  return (
    <nav className="flex flex-col flex-1 overflow-y-auto py-3 px-2">
      <div className="space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <a
              key={item.href}
              href={item.href}
              className={[
                'flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium',
                'transition-all duration-[var(--arc-transition-fast)]',
                active ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-arc-gold-1' : 'text-arc-text-3'}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </a>
          );
        })}
      </div>

      {!collapsed && (
        <div className="mt-4">
          <div className="px-3 pb-1.5">
            <span className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
              Community
            </span>
          </div>
          <div className="space-y-0.5">
            {COMMUNITY_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={[
                    'flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium',
                    'transition-all duration-[var(--arc-transition-fast)]',
                    active ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                  ].join(' ')}
                >
                  <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-arc-gold-1' : 'text-arc-text-3'}`} />
                  <span className="truncate">{item.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {!collapsed && (
        <div className="mt-4">
          <div className="px-3 pb-1.5">
            <span className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
              Growth
            </span>
          </div>
          <div className="space-y-0.5">
            {GROWTH_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={[
                    'flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium',
                    'transition-all duration-[var(--arc-transition-fast)]',
                    active ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                  ].join(' ')}
                >
                  <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-arc-gold-1' : 'text-arc-text-3'}`} />
                  <span className="truncate">{item.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {!collapsed && (
        <div className="mt-4">
          <div className="px-3 pb-1.5">
            <span className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
              Engine
            </span>
          </div>
          <div className="space-y-0.5">
            {ENGINE_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={[
                    'flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium',
                    'transition-all duration-[var(--arc-transition-fast)]',
                    active ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                  ].join(' ')}
                >
                  <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-arc-gold-1' : 'text-arc-text-3'}`} />
                  <span className="truncate">{item.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {!collapsed && Object.entries(grouped).map(([domain, portals]) => (
        <div key={domain} className="mt-4">
          <div className="px-3 pb-1.5">
            <span className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
              {DOMAIN_LABELS[domain] ?? domain}
            </span>
          </div>
          <div className="space-y-0.5">
            {portals.map((p) => (
              <a
                key={p.id}
                href={portalUrl(p)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-3 py-1.5 rounded-[var(--arc-radius-button)] text-sm text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors group"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-arc-success shrink-0" />
                <span className="truncate">{p.shortName}</span>
                <ExternalIcon className="w-3 h-3 ml-auto text-arc-text-3 opacity-0 group-hover:opacity-100" />
              </a>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function ActivityIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
    </svg>
  );
}

function AtlasIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
    </svg>
  );
}

function ExternalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
    </svg>
  );
}

function MarketIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  );
}

function DiscoverIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" />
    </svg>
  );
}

function CollectorIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3" />
    </svg>
  );
}

function WorkspacesIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
    </svg>
  );
}

function ForumsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155" />
    </svg>
  );
}

function ReputationIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
    </svg>
  );
}

function InvitationsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
    </svg>
  );
}

function FoundingIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.996.178-1.768.882-1.768 1.87C3.482 7.56 6.78 8.25 12 8.25c5.22 0 8.518-.69 8.518-2.143 0-.989-.772-1.693-1.768-1.87M12 12.75c3.313 0 6-1.007 6-2.25S15.313 8.25 12 8.25 6 9.257 6 10.5s2.687 2.25 6 2.25z" />
    </svg>
  );
}

function LicensingIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
    </svg>
  );
}

function CulturalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6" />
    </svg>
  );
}

function ProvenanceIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.864 4.243A7.5 7.5 0 0119.5 10.5c0 2.92-.556 5.709-1.568 8.268M5.742 6.364A7.465 7.465 0 004.5 10.5a7.464 7.464 0 01-1.15 3.993m1.989 3.559A11.209 11.209 0 008.25 10.5a3.75 3.75 0 117.5 0c0 .527-.021 1.049-.064 1.565M12 10.5a14.94 14.94 0 01-3.6 9.75m6.633-4.596a18.666 18.666 0 01-2.485 5.33" />
    </svg>
  );
}

function IntelligenceIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
    </svg>
  );
}

function NegotiationsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
    </svg>
  );
}

function DeveloperIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5" />
    </svg>
  );
}

function ArchiveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
    </svg>
  );
}
