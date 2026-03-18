# ARC Hub — Phase 1 Implementation Plan: The Trunk

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the ARC Hub portal — the central trunk connecting all 18 existing portal branches — with an Intelligence Feed, Platform Atlas, and Global Command Bar.

**Architecture:** New Next.js 15 portal at `web/arc-hub/` (port 3050) consuming existing backend APIs plus new hub-specific aggregation endpoints. Role-adaptive shell with integrated Cortex AI panel. No new database tables required — reads from existing `domain_events`, `people`, and `master_assets` tables.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind v4, `@arc/shared` workspace dependency, Fastify 5 backend routes, SSE for real-time feed.

**Constraints:**
- Do NOT modify any existing portal code
- Follow all established patterns exactly (auth, shell, theme, config)
- Port 3050 — positioned before all other portals (the trunk comes first)

---

## File Structure

### New Files — Frontend (`web/arc-hub/`)

```
web/arc-hub/
├── app/
│   ├── globals.css
│   ├── layout.tsx
│   ├── loading.tsx
│   ├── page.tsx                    ← Intelligence Feed (home)
│   ├── login/
│   │   └── page.tsx
│   ├── atlas/
│   │   ├── page.tsx                ← Platform Atlas
│   │   └── loading.tsx
│   └── search/
│       └── page.tsx                ← Search results
├── components/
│   ├── HubShell.tsx                ← Main shell (sidebar + topbar + cortex)
│   ├── HubSidebar.tsx              ← Role-adaptive sidebar nav
│   ├── HubTopBar.tsx               ← Top bar with search trigger
│   ├── CommandBar.tsx              ← Cmd+K global search overlay
│   ├── CommandBarResults.tsx       ← Search result items
│   ├── IntelligenceFeed.tsx        ← Real-time activity stream
│   ├── FeedCard.tsx                ← Individual feed event card
│   ├── PlatformAtlas.tsx           ← Portal map grid
│   ├── PortalCard.tsx              ← Single portal status card
│   └── CortexPanel.tsx             ← Integrated Cortex AI panel
├── hooks/
│   ├── useFeed.ts                  ← Feed polling + SSE subscription
│   ├── useCommandBar.ts            ← Command bar state + search
│   └── useAtlas.ts                 ← Portal health polling
├── lib/
│   ├── feedTypes.ts                ← Feed event type definitions
│   ├── atlasConfig.ts              ← Portal registry (names, ports, descriptions)
│   └── searchTypes.ts              ← Search result type definitions
├── next.config.ts
├── package.json
├── postcss.config.mjs
└── tsconfig.json
```

### New Files — Backend (`src/`)

```
src/routes/hub.ts                   ← Hub API routes (feed, search, atlas)
src/services/hubFeedService.ts      ← Feed aggregation from domain_events
src/services/hubSearchService.ts    ← Universal cross-table search
tests/hub/hubFeed.test.ts           ← Feed service tests
tests/hub/hubSearch.test.ts         ← Search service tests
tests/hub/hubRoutes.test.ts         ← Route integration tests
```

### Modified Files

```
src/auth/capabilities.ts            ← Add HUB_* capabilities
src/auth/roleMap.ts                 ← Grant hub caps to roles
src/routes/routeMap.ts              ← Register hub route auth entries
src/server.ts                       ← Register hub routes plugin
scripts/dev-all.mjs                 ← Add port 3050 + Hub entry
web/package.json                    ← Add arc-hub workspace + scripts
```

---

## Chunk 1: Portal Scaffold & Shell

### Task 1: Create Portal Configuration Files

**Files:**
- Create: `web/arc-hub/package.json`
- Create: `web/arc-hub/next.config.ts`
- Create: `web/arc-hub/tsconfig.json`
- Create: `web/arc-hub/postcss.config.mjs`
- Create: `web/arc-hub/app/globals.css`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "@arc/arc-hub",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "predev": "node -e \"const fs=require('node:fs');fs.rmSync('.next-dev',{recursive:true,force:true});\"",
    "dev": "next dev -p 3050",
    "prebuild": "node -e \"const fs=require('node:fs');fs.rmSync('.next',{recursive:true,force:true});fs.rmSync('.next-dev',{recursive:true,force:true});\"",
    "build": "next build",
    "start": "node ../scripts/start-standalone.mjs arc-hub 3050",
    "lint": "eslint app --ext .ts,.tsx --no-eslintrc --config ../.eslintrc.portals.cjs --max-warnings=0",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "next": "^15.1.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "@arc/shared": "*"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^5.6.0",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0",
    "postcss": "^8.5.0"
  }
}
```

- [ ] **Step 2: Create next.config.ts**

```typescript
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import path from 'node:path';

const baseConfig: NextConfig = {
  transpilePackages: ['@arc/shared'],
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '..'),
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
    NEXT_PUBLIC_PORTAL: 'arc-hub',
  },
};

const nextConfig = (phase: string): NextConfig => ({
  ...baseConfig,
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
});

export default nextConfig;
```

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./app/*", "./*"],
      "@arc/shared/*": ["../shared/*"]
    },
    "allowJs": true,
    "noEmit": true
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules", "**/__tests__/**"]
}
```

- [ ] **Step 4: Create postcss.config.mjs**

```javascript
/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};

export default config;
```

- [ ] **Step 5: Create globals.css**

```css
@import '@arc/shared/theme/arc-theme.css';

/* Hub-specific overrides (if needed in future) */
```

- [ ] **Step 6: Commit scaffold config**

```bash
git add web/arc-hub/package.json web/arc-hub/next.config.ts web/arc-hub/tsconfig.json web/arc-hub/postcss.config.mjs web/arc-hub/app/globals.css
git commit -m "feat(hub): scaffold ARC Hub portal configuration files"
```

---

### Task 2: Create Root Layout & Login Page

**Files:**
- Create: `web/arc-hub/app/layout.tsx`
- Create: `web/arc-hub/app/login/page.tsx`
- Create: `web/arc-hub/app/loading.tsx`

- [ ] **Step 1: Create root layout**

```tsx
import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import { Providers } from '@arc/shared/auth/Providers';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import { HubShell } from '../components/HubShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Hub — Cultural Infrastructure Command Center',
  description:
    'The central trunk of the ARC platform. Intelligence feed, platform atlas, and universal search across all portals.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-arc-gold-1 focus:text-arc-black focus:rounded-[var(--arc-radius-button)] focus:text-sm focus:font-semibold"
        >
          Skip to content
        </a>
        <SkeletonStyles />
        <Providers>
          <HubShell>{children}</HubShell>
        </Providers>
      </body>
    </html>
  );
}
```

- [ ] **Step 2: Create login page**

```tsx
'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_ID = process.env.NEXT_PUBLIC_HUB_PERSON_ID || 'admin1';
const DEV_PW = process.env.NEXT_PUBLIC_HUB_PASSWORD || 'Admin!2026';

export default function HubLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/');
  }

  return (
    <LoginPage
      portal="Hub"
      onLogin={handleLogin}
      identifierLabel="ARC ID"
      identifierPlaceholder="admin1"
      theme="gold"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [{ label: `Quick Sign In (${DEV_ID})`, identifier: DEV_ID, password: DEV_PW }]
          : []
      }
    />
  );
}
```

- [ ] **Step 3: Create root loading skeleton**

```tsx
export default function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Loading Hub...</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Commit layout and login**

```bash
git add web/arc-hub/app/layout.tsx web/arc-hub/app/login/page.tsx web/arc-hub/app/loading.tsx
git commit -m "feat(hub): root layout, login page, and loading skeleton"
```

---

### Task 3: Create HubShell Components

**Files:**
- Create: `web/arc-hub/lib/atlasConfig.ts`
- Create: `web/arc-hub/components/HubSidebar.tsx`
- Create: `web/arc-hub/components/HubTopBar.tsx`
- Create: `web/arc-hub/components/HubShell.tsx`

- [ ] **Step 1: Create portal registry (atlasConfig.ts)**

This file defines all 18 portals with metadata. Used by both the sidebar (quick links) and the Atlas page.

```typescript
export interface PortalDef {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  path: string;
  domain: 'core' | 'creative' | 'production' | 'intelligence' | 'exchange' | 'public';
  icon: string; // emoji shorthand — replaced with SVG in components
  /** Minimum capability required to access this portal (null = public) */
  requiredCap: string | null;
}

export const PORTALS: PortalDef[] = [
  // ── Core ──
  { id: 'marketplace', name: 'Marketplace', shortName: 'Market', description: 'Discover, collect, and trade verified artwork', port: 3100, path: '/marketplace', domain: 'core', icon: 'storefront', requiredCap: null },
  { id: 'artist-portal', name: 'Artist Portal', shortName: 'Artist', description: 'Creator dashboard — earnings, production, analytics', port: 3200, path: '/artist', domain: 'core', icon: 'palette', requiredCap: 'cap:ops.master_assets.read' },
  { id: 'arc-portal', name: 'ARC Portal', shortName: 'ARC Ops', description: 'Platform operations — verification, licensing, admin', port: 3300, path: '/arc', domain: 'core', icon: 'shield', requiredCap: 'cap:ops.control_tower.read' },
  { id: 'admin', name: 'Admin', shortName: 'Admin', description: 'System administration and EFOS operations', port: 3600, path: '/admin', domain: 'core', icon: 'settings', requiredCap: 'cap:admin.dashboard.read' },

  // ── Creative ──
  { id: 'chroma-portal', name: 'Chroma Studio', shortName: 'Studio', description: 'Museum-grade digital capture and color management', port: 3500, path: '/chroma', domain: 'creative', icon: 'camera', requiredCap: 'cap:cms.sessions.read' },
  { id: 'chroma', name: 'Chroma Public', shortName: 'Capture', description: 'Public capture booking and intake', port: 3900, path: '/chroma-pub', domain: 'creative', icon: 'aperture', requiredCap: null },
  { id: 'licensing-portal', name: 'Licensing Portal', shortName: 'Licensing', description: 'Enterprise licensing deals and contracts', port: 4200, path: '/licensing', domain: 'creative', icon: 'contract', requiredCap: null },

  // ── Production ──
  { id: 'eagle-portal', name: 'Eagle Production', shortName: 'Eagle', description: 'Print production management and fulfillment', port: 3700, path: '/eagle', domain: 'production', icon: 'printer', requiredCap: 'cap:eagle.print_jobs.read' },
  { id: 'eagle-customer', name: 'Eagle Customer', shortName: 'Print', description: 'Print job submission and tracking', port: 3800, path: '/eagle-customer', domain: 'production', icon: 'package', requiredCap: null },
  { id: 'eagle-public', name: 'Eagle Public', shortName: 'Print Shop', description: 'Public print ordering storefront', port: 4000, path: '/eagle-public', domain: 'production', icon: 'shop', requiredCap: null },
  { id: 'developer-portal', name: 'Developer Portal', shortName: 'Dev', description: 'API documentation and developer console', port: 4100, path: '/developer', domain: 'production', icon: 'code', requiredCap: null },

  // ── Intelligence ──
  { id: 'cortex-dashboard', name: 'Cortex Dashboard', shortName: 'Cortex', description: 'Cognitive core control and observability', port: 3950, path: '/cortex', domain: 'intelligence', icon: 'brain', requiredCap: 'cap:cortex.read' },
  { id: 'cortex', name: 'Cortex AI', shortName: 'Chat', description: 'Cortex AI conversational interface', port: 3960, path: '/cortex-ai', domain: 'intelligence', icon: 'chat', requiredCap: 'cap:cortex.read' },
  { id: 'cortex-lab', name: 'Cortex Lab', shortName: 'Lab', description: 'AI experimentation environment', port: 3965, path: '/cortex-lab', domain: 'intelligence', icon: 'flask', requiredCap: 'cap:cortex.read' },

  // ── Exchange ──
  { id: 'gallery-exchange', name: 'Gallery Exchange', shortName: 'Gallery', description: 'Fractional art trading platform', port: 4300, path: '/exchange', domain: 'exchange', icon: 'chart', requiredCap: null },
  { id: 'arc-exchange', name: 'ARC Exchange', shortName: 'Exchange', description: 'ARC token marketplace and trading', port: 4400, path: '/arc-exchange', domain: 'exchange', icon: 'exchange', requiredCap: null },

  // ── Public ──
  { id: 'public-portal', name: 'Public Portal', shortName: 'Public', description: 'Public-facing information and trust center', port: 3400, path: '/public', domain: 'public', icon: 'globe', requiredCap: null },
];

export const DOMAIN_LABELS: Record<string, string> = {
  core: 'Core Platform',
  creative: 'Creative Suite',
  production: 'Production & Dev',
  intelligence: 'Intelligence',
  exchange: 'Exchange',
  public: 'Public',
};

/** Build portal URL from current environment */
export function portalUrl(portal: PortalDef): string {
  if (typeof window === 'undefined') return `http://localhost:${portal.port}`;
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:${portal.port}`;
}
```

- [ ] **Step 2: Create HubSidebar**

```tsx
'use client';

import { usePathname } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { PORTALS, DOMAIN_LABELS, portalUrl, type PortalDef } from '../lib/atlasConfig';

const NAV_ITEMS = [
  { href: '/', label: 'Intelligence Feed', icon: ActivityIcon },
  { href: '/atlas', label: 'Platform Atlas', icon: AtlasIcon },
];

export function HubSidebar({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  const { actor } = useAuth();
  const caps = new Set(actor?.caps ?? []);

  // Filter portals user can access
  const accessible = PORTALS.filter(
    (p) => !p.requiredCap || caps.has(p.requiredCap),
  );

  // Group by domain
  const grouped = accessible.reduce<Record<string, PortalDef[]>>((acc, p) => {
    (acc[p.domain] ??= []).push(p);
    return acc;
  }, {});

  return (
    <nav className="flex flex-col flex-1 overflow-y-auto py-3 px-2">
      {/* Hub navigation */}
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
                active
                  ? 'bg-arc-gold-dim text-arc-gold-1'
                  : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-arc-gold-1' : 'text-arc-text-3'}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </a>
          );
        })}
      </div>

      {/* Portal quick links — grouped by domain */}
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
                className="flex items-center gap-3 px-3 py-1.5 rounded-[var(--arc-radius-button)] text-sm text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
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

/* ── Inline SVG Icons ────────────────────────────────────── */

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
```

- [ ] **Step 3: Create HubTopBar**

```tsx
'use client';

import useAuth from '@arc/shared/hooks/useAuth';

interface HubTopBarProps {
  onToggleSidebar: () => void;
  onOpenCommandBar: () => void;
  sidebarCollapsed: boolean;
}

export function HubTopBar({ onToggleSidebar, onOpenCommandBar, sidebarCollapsed }: HubTopBarProps) {
  const { actor, logout } = useAuth();

  return (
    <div className="flex items-center justify-between w-full gap-4">
      {/* Left: hamburger + brand */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1 transition-colors lg:hidden"
          aria-label="Toggle sidebar"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
          </svg>
        </button>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-arc-text-1 tracking-tight">ARC</span>
          <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em]">
            Hub
          </span>
        </div>
      </div>

      {/* Center: command bar trigger */}
      <button
        onClick={onOpenCommandBar}
        className="hidden md:flex items-center gap-2 flex-1 max-w-lg mx-auto px-4 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-3 hover:border-arc-gold-border hover:text-arc-text-2 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <span className="text-sm">Search across all portals...</span>
        <kbd className="ml-auto text-[10px] font-mono bg-arc-bg-3 px-1.5 py-0.5 rounded border border-arc-border-1">
          ⌘K
        </kbd>
      </button>

      {/* Right: user + actions */}
      <div className="flex items-center gap-3 shrink-0">
        {process.env.NODE_ENV !== 'production' && (
          <span className="text-[0.625rem] font-bold uppercase tracking-widest px-2 py-0.5 rounded-[var(--arc-radius-small)] bg-arc-info-dim text-arc-info">
            dev
          </span>
        )}

        {actor && (
          <div className="flex items-center gap-2 pl-3 border-l border-arc-border-1">
            <div className="w-7 h-7 rounded-full bg-arc-bg-3 border border-arc-border-2 flex items-center justify-center">
              <span className="text-[0.6875rem] font-semibold text-arc-text-2">
                {(actor.full_name ?? actor.actor_person_id ?? '?').charAt(0).toUpperCase()}
              </span>
            </div>
            <span className="text-[0.8125rem] text-arc-text-2 hidden sm:block">
              {actor.full_name ?? actor.actor_person_id}
            </span>
            <button
              onClick={() => logout()}
              className="ml-1 p-1 rounded text-arc-text-3 hover:text-arc-danger transition-colors"
              title="Sign out"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create HubShell**

```tsx
'use client';

import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { HubSidebar } from './HubSidebar';
import { HubTopBar } from './HubTopBar';
import { CommandBar } from './CommandBar';

const PUBLIC_ROUTES = new Set(['/login']);

export function HubShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoading, isAuthenticated } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [commandBarOpen, setCommandBarOpen] = useState(false);

  const isPublic = PUBLIC_ROUTES.has(pathname);

  // Auth redirect
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublic) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, isPublic, router]);

  // Cmd+K shortcut
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandBarOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setCommandBarOpen(false);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const handleOpenCommandBar = useCallback(() => setCommandBarOpen(true), []);
  const handleCloseCommandBar = useCallback(() => setCommandBarOpen(false), []);

  // Public routes render without shell
  if (isPublic) return <>{children}</>;

  // Loading state
  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-arc-black">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-arc-black">
      {/* Sidebar */}
      <aside
        className={[
          'fixed inset-y-0 left-0 z-40',
          'bg-arc-bg-1 border-r border-arc-border-1',
          'flex flex-col transition-[width] duration-[var(--arc-transition-base)]',
          'hidden lg:flex',
          collapsed ? 'w-[var(--arc-nav-collapsed)]' : 'w-[var(--arc-nav-width)]',
        ].join(' ')}
      >
        {/* Logo */}
        <div className="h-[var(--arc-topbar-height)] flex items-center px-4 border-b border-arc-border-1 shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="text-lg font-bold text-arc-text-1 tracking-tight shrink-0">ARC</span>
            {!collapsed && (
              <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em] truncate">
                Hub
              </span>
            )}
          </div>
        </div>

        <HubSidebar collapsed={collapsed} />

        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="h-10 flex items-center justify-center border-t border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            className={`w-4 h-4 transition-transform duration-[var(--arc-transition-base)] ${collapsed ? 'rotate-180' : ''}`}
            fill="none" stroke="currentColor" viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      </aside>

      {/* Main area */}
      <div
        className={[
          'flex-1 flex flex-col min-h-screen transition-[margin] duration-[var(--arc-transition-base)]',
          collapsed ? 'lg:ml-[var(--arc-nav-collapsed)]' : 'lg:ml-[var(--arc-nav-width)]',
        ].join(' ')}
      >
        {/* Top bar */}
        <header className="sticky top-0 z-50 h-[var(--arc-topbar-height)] bg-arc-bg-1/80 backdrop-blur-xl border-b border-arc-border-1 flex items-center px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
          <HubTopBar
            onToggleSidebar={() => setCollapsed(!collapsed)}
            onOpenCommandBar={handleOpenCommandBar}
            sidebarCollapsed={collapsed}
          />
        </header>

        {/* Content */}
        <main id="main-content" className="flex-1 px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
          {children}
        </main>
      </div>

      {/* Command Bar overlay */}
      {commandBarOpen && <CommandBar onClose={handleCloseCommandBar} />}
    </div>
  );
}
```

- [ ] **Step 5: Commit shell components**

```bash
git add web/arc-hub/lib/atlasConfig.ts web/arc-hub/components/HubSidebar.tsx web/arc-hub/components/HubTopBar.tsx web/arc-hub/components/HubShell.tsx
git commit -m "feat(hub): HubShell with role-adaptive sidebar, topbar, and command bar trigger"
```

---

## Chunk 2: Backend Hub Services

### Task 4: Add Hub Capabilities & Auth Wiring

**Files:**
- Modify: `src/auth/capabilities.ts`
- Modify: `src/auth/roleMap.ts`
- Modify: `src/routes/routeMap.ts`

- [ ] **Step 1: Add hub capabilities**

In `src/auth/capabilities.ts`, add these entries to the `CAPABILITIES` object:

```typescript
// Hub
HUB_FEED_READ: 'cap:hub.feed.read',
HUB_SEARCH: 'cap:hub.search',
HUB_ATLAS_READ: 'cap:hub.atlas.read',
```

- [ ] **Step 2: Grant hub caps to roles**

In `src/auth/roleMap.ts`, add the three hub capabilities to the following roles:
- `admin` — already gets all caps via `Object.values(CAPABILITIES)`
- `operator` — add all three
- `auditor` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `artist` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `lab_technician` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `collector` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `curator` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `institutional` — add `HUB_FEED_READ` and `HUB_ATLAS_READ`
- `user` — add `HUB_FEED_READ`

Note: `HUB_SEARCH` is granted to `operator` and `admin` only (they can search across all domains). Other roles use the feed.

- [ ] **Step 3: Add route map entries**

In `src/routes/routeMap.ts`, add to the `_routes` array:

```typescript
// Hub
{ method: 'GET', path: '/hub/feed', auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
{ method: 'GET', path: '/hub/feed/stream', auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
{ method: 'GET', path: '/hub/atlas', auth: { type: 'cap', cap: CAPABILITIES.HUB_ATLAS_READ } },
{ method: 'GET', path: '/hub/search', auth: { type: 'cap', cap: CAPABILITIES.HUB_SEARCH } },
```

- [ ] **Step 4: Commit auth wiring**

```bash
git add src/auth/capabilities.ts src/auth/roleMap.ts src/routes/routeMap.ts
git commit -m "feat(hub): add hub capabilities, role grants, and route map entries"
```

---

### Task 5: Create Hub Feed Service

**Files:**
- Create: `src/services/hubFeedService.ts`
- Create: `tests/hub/hubFeed.test.ts`

- [ ] **Step 1: Write the feed service test**

```typescript
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubFeedService } from '../../src/services/hubFeedService.js';

describe('HubFeedService', () => {
  let db: any;
  let service: HubFeedService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    // Create required tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
    `);

    service = new HubFeedService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM people');
  });

  it('returns empty feed when no events exist', () => {
    const result = service.getFeed({ limit: 20, offset: 0 });
    assert.equal(result.items.length, 0);
    assert.equal(result.total, 0);
  });

  it('returns feed items with actor enrichment', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run(
      'artist1', 'artist', 'Jane Doe', new Date().toISOString(),
    );
    db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'evt-1', 'token.minted', new Date().toISOString(), 'token', 'tok-1', 'artist1', '{"amount":1}', '2026-03-10',
    );

    const result = service.getFeed({ limit: 20, offset: 0 });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].actor_name, 'Jane Doe');
    assert.equal(result.items[0].event_type, 'token.minted');
  });

  it('respects limit and offset', () => {
    for (let i = 0; i < 30; i++) {
      db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
        `evt-${i}`, 'order.created', new Date(Date.now() - i * 1000).toISOString(), 'order', `ord-${i}`, '{}', '2026-03-10',
      );
    }

    const page1 = service.getFeed({ limit: 10, offset: 0 });
    assert.equal(page1.items.length, 10);
    assert.equal(page1.total, 30);

    const page2 = service.getFeed({ limit: 10, offset: 10 });
    assert.equal(page2.items.length, 10);
  });

  it('filters by event type', () => {
    db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run('evt-a', 'token.minted', new Date().toISOString(), 'token', 't1', '{}', '2026-03-10');
    db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run('evt-b', 'order.created', new Date().toISOString(), 'order', 'o1', '{}', '2026-03-10');

    const result = service.getFeed({ limit: 20, offset: 0, eventType: 'token.minted' });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].event_type, 'token.minted');
  });

  it('filters by time range (since)', () => {
    const old = new Date(Date.now() - 86400000 * 2).toISOString();
    const recent = new Date().toISOString();
    db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run('evt-old', 'order.created', old, 'order', 'o1', '{}', '2026-03-08');
    db.prepare(`INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run('evt-new', 'order.created', recent, 'order', 'o2', '{}', '2026-03-10');

    const since = new Date(Date.now() - 86400000).toISOString();
    const result = service.getFeed({ limit: 20, offset: 0, since });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].event_id, 'evt-new');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test tests/hub/hubFeed.test.ts
```

Expected: FAIL — `Cannot find module '../../src/services/hubFeedService.js'`

- [ ] **Step 3: Implement HubFeedService**

```typescript
import type Database from 'better-sqlite3';

export interface FeedItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_identity_type: string | null;
  event_data: Record<string, unknown>;
}

export interface FeedResult {
  items: FeedItem[];
  total: number;
}

export interface FeedQuery {
  limit: number;
  offset: number;
  eventType?: string;
  since?: string;
  actorId?: string;
}

export class HubFeedService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getFeed(query: FeedQuery): FeedResult {
    const { limit, offset, eventType, since, actorId } = query;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (eventType) {
      conditions.push('e.event_type = ?');
      params.push(eventType);
    }
    if (since) {
      conditions.push('e.occurred_at > ?');
      params.push(since);
    }
    if (actorId) {
      conditions.push('e.actor_id = ?');
      params.push(actorId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt FROM domain_events e ${where}`,
    ).get(...params) as { cnt: number } | undefined;
    const total = countRow?.cnt ?? 0;

    const rows = this.db.prepare(`
      SELECT
        e.event_id,
        e.event_type,
        e.occurred_at,
        e.aggregate_type,
        e.aggregate_id,
        e.actor_id,
        e.event_data,
        p.full_name AS actor_name,
        p.identity_type AS actor_identity_type
      FROM domain_events e
      LEFT JOIN people p ON e.actor_id = p.person_id
      ${where}
      ORDER BY e.occurred_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as any[];

    const items: FeedItem[] = rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      aggregate_type: r.aggregate_type,
      aggregate_id: r.aggregate_id,
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      actor_identity_type: r.actor_identity_type,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));

    return { items, total };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test tests/hub/hubFeed.test.ts
```

Expected: All 5 tests PASS

- [ ] **Step 5: Commit feed service**

```bash
git add src/services/hubFeedService.ts tests/hub/hubFeed.test.ts
git commit -m "feat(hub): HubFeedService with pagination, filtering, and actor enrichment"
```

---

### Task 6: Create Hub Search Service

**Files:**
- Create: `src/services/hubSearchService.ts`
- Create: `tests/hub/hubSearch.test.ts`

- [ ] **Step 1: Write the search service test**

```typescript
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubSearchService } from '../../src/services/hubSearchService.js';

describe('HubSearchService', () => {
  let db: any;
  let service: HubSearchService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        creator_person_id TEXT NOT NULL,
        title TEXT NOT NULL,
        era_id TEXT,
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    service = new HubSearchService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM people');
    db.exec('DELETE FROM master_assets');
  });

  it('returns empty results for no matches', () => {
    const result = service.search('nonexistent', 10);
    assert.equal(result.length, 0);
  });

  it('finds people by name', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run(
      'p1', 'artist', 'Claude Monet', new Date().toISOString(),
    );

    const result = service.search('Monet', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'person');
    assert.equal(result[0].title, 'Claude Monet');
  });

  it('finds assets by title', () => {
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'm1', 'p1', 'Water Lilies', 'mastered', 'active_circulation', 'abc123', new Date().toISOString(), new Date().toISOString(),
    );

    const result = service.search('Water', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'asset');
    assert.equal(result[0].title, 'Water Lilies');
  });

  it('returns combined results across tables', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run(
      'p1', 'artist', 'Art Walker', new Date().toISOString(),
    );
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'm1', 'p1', 'Art Deco Study', 'captured', 'active_circulation', 'hash1', new Date().toISOString(), new Date().toISOString(),
    );

    const result = service.search('Art', 10);
    assert.equal(result.length, 2);
    const types = result.map((r: any) => r.type).sort();
    assert.deepEqual(types, ['asset', 'person']);
  });

  it('respects result limit', () => {
    for (let i = 0; i < 20; i++) {
      db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run(
        `p${i}`, 'artist', `Artist Test ${i}`, new Date().toISOString(),
      );
    }

    const result = service.search('Artist', 5);
    assert.equal(result.length, 5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
NODE_ENV=test node --test tests/hub/hubSearch.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement HubSearchService**

```typescript
import type Database from 'better-sqlite3';

export interface SearchResult {
  type: 'person' | 'asset';
  id: string;
  title: string;
  subtitle: string;
  meta?: Record<string, unknown>;
}

export class HubSearchService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  search(query: string, limit: number): SearchResult[] {
    if (!query || query.trim().length < 2) return [];

    const pattern = `%${query.trim()}%`;
    const halfLimit = Math.max(Math.ceil(limit / 2), 5);

    // Search people
    const people = this.db.prepare(`
      SELECT person_id, full_name, identity_type
      FROM people
      WHERE full_name LIKE ? OR person_id LIKE ?
      LIMIT ?
    `).all(pattern, pattern, halfLimit) as any[];

    // Search assets
    const assets = this.db.prepare(`
      SELECT master_id, title, creator_person_id, state
      FROM master_assets
      WHERE title LIKE ?
      LIMIT ?
    `).all(pattern, halfLimit) as any[];

    const results: SearchResult[] = [];

    for (const p of people) {
      results.push({
        type: 'person',
        id: p.person_id,
        title: p.full_name ?? p.person_id,
        subtitle: p.identity_type ?? 'user',
      });
    }

    for (const a of assets) {
      results.push({
        type: 'asset',
        id: a.master_id,
        title: a.title,
        subtitle: `${a.state} — ${a.creator_person_id}`,
      });
    }

    return results.slice(0, limit);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
NODE_ENV=test node --test tests/hub/hubSearch.test.ts
```

Expected: All 5 tests PASS

- [ ] **Step 5: Commit search service**

```bash
git add src/services/hubSearchService.ts tests/hub/hubSearch.test.ts
git commit -m "feat(hub): HubSearchService with cross-table search across people and assets"
```

---

### Task 7: Create Hub Routes & Register in Server

**Files:**
- Create: `src/routes/hub.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create hub routes**

```typescript
import { FastifyPluginAsync } from 'fastify';
import { HubFeedService } from '../services/hubFeedService.js';
import { HubSearchService } from '../services/hubSearchService.js';

const hubRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const feedService = new HubFeedService(db);
  const searchService = new HubSearchService(db);

  // ── Feed (paginated) ──────────────────────────────────────
  fastify.get('/hub/feed', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const eventType = q.event_type as string | undefined;
    const since = q.since as string | undefined;

    const result = feedService.getFeed({ limit, offset, eventType, since });
    return reply.send({
      ok: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  });

  // ── Feed SSE stream ───────────────────────────────────────
  fastify.get('/hub/feed/stream', async (request, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write('data: {"type":"connected"}\n\n');

    // Poll every 5s for new events
    let lastCheck = new Date().toISOString();
    const interval = setInterval(() => {
      try {
        const result = feedService.getFeed({ limit: 10, offset: 0, since: lastCheck });
        lastCheck = new Date().toISOString();
        for (const item of result.items.reverse()) {
          reply.raw.write(`event: feed\ndata: ${JSON.stringify(item)}\n\n`);
        }
      } catch {
        // DB might be busy — skip this tick
      }
    }, 5000);

    request.raw.on('close', () => {
      clearInterval(interval);
      reply.raw.end();
    });
  });

  // ── Atlas (portal health) ─────────────────────────────────
  fastify.get('/hub/atlas', async (request, reply) => {
    // Return basic platform metrics from existing tables
    const counts = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM people) AS total_users,
        (SELECT COUNT(*) FROM master_assets) AS total_assets,
        (SELECT COUNT(*) FROM domain_events WHERE partition_key = ?) AS events_today
    `).get(new Date().toISOString().slice(0, 10)) as any;

    return reply.send({
      ok: true,
      data: {
        total_users: counts?.total_users ?? 0,
        total_assets: counts?.total_assets ?? 0,
        events_today: counts?.events_today ?? 0,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // ── Search ────────────────────────────────────────────────
  fastify.get('/hub/search', async (request, reply) => {
    const q = request.query as any;
    const query = (q.q || q.query || '') as string;
    const limit = Math.min(Number(q.limit) || 20, 50);

    const results = searchService.search(query, limit);
    return reply.send({
      ok: true,
      data: results,
      timestamp: new Date().toISOString(),
    });
  });
};

export default hubRoutes;
```

- [ ] **Step 2: Register in server.ts**

In `src/server.ts`, add the import at the top with other route imports:

```typescript
import hubRoutes from './routes/hub.js';
```

Then in the v1 route registration block (around lines 620-860), add:

```typescript
await v1.register(hubRoutes);
```

- [ ] **Step 3: Verify backend builds**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app
```

Expected: Build succeeds with no errors

- [ ] **Step 4: Commit routes**

```bash
git add src/routes/hub.ts src/server.ts
git commit -m "feat(hub): hub API routes — feed, feed/stream SSE, atlas metrics, universal search"
```

---

## Chunk 3: Core Frontend Features

### Task 8: Intelligence Feed (Home Page)

**Files:**
- Create: `web/arc-hub/lib/feedTypes.ts`
- Create: `web/arc-hub/hooks/useFeed.ts`
- Create: `web/arc-hub/components/FeedCard.tsx`
- Create: `web/arc-hub/components/IntelligenceFeed.tsx`
- Create: `web/arc-hub/app/page.tsx`

- [ ] **Step 1: Create feed type definitions**

```typescript
export interface FeedItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_identity_type: string | null;
  event_data: Record<string, unknown>;
}

export interface FeedResponse {
  ok: boolean;
  data: {
    items: FeedItem[];
    total: number;
  };
  timestamp: string;
}

/** Human-readable labels for event types */
export const EVENT_LABELS: Record<string, string> = {
  'token.minted': 'Token Minted',
  'order.created': 'Order Placed',
  'order.completed': 'Order Completed',
  'listing.created': 'New Listing',
  'listing.sold': 'Listing Sold',
  'lab.job_claimed': 'Lab Job Claimed',
  'lab.job_completed': 'Lab Job Completed',
  'asset.captured': 'Asset Captured',
  'asset.mastered': 'Asset Mastered',
  'verification.completed': 'Verification Complete',
  'payout.initiated': 'Payout Initiated',
  'license.created': 'License Created',
};

export const EVENT_COLORS: Record<string, string> = {
  'token.minted': 'text-arc-gold-1',
  'order.created': 'text-arc-info',
  'order.completed': 'text-arc-success',
  'listing.created': 'text-arc-gold-2',
  'listing.sold': 'text-arc-success',
  'asset.captured': 'text-arc-info',
  'verification.completed': 'text-arc-success',
  'payout.initiated': 'text-arc-warning',
};
```

- [ ] **Step 2: Create feed hook**

```typescript
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { FeedItem, FeedResponse } from '../lib/feedTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseFeedOptions {
  /** Items per page (default 50) */
  pageSize?: number;
  /** Auto-refresh interval in ms (default 30000). Set 0 to disable. */
  refreshInterval?: number;
  /** Filter by event type */
  eventType?: string;
}

interface UseFeedResult {
  items: FeedItem[];
  total: number;
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => void;
  refresh: () => void;
}

export function useFeed(options: UseFeedOptions = {}): UseFeedResult {
  const { pageSize = 50, refreshInterval = 30000, eventType } = options;
  const [items, setItems] = useState<FeedItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchFeed = useCallback(async (reset = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const currentOffset = reset ? 0 : offset;
    setIsLoading(true);
    setError(null);

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(currentOffset),
      });
      if (eventType) params.set('event_type', eventType);

      const res = await fetch(`${API_BASE}/v1/hub/feed?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });

      if (!res.ok) throw new Error(`Feed fetch failed: ${res.status}`);

      const json: FeedResponse = await res.json();
      if (json.ok && json.data) {
        if (reset || currentOffset === 0) {
          setItems(json.data.items);
        } else {
          setItems((prev) => [...prev, ...json.data.items]);
        }
        setTotal(json.data.total);
        if (reset) setOffset(0);
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [offset, pageSize, eventType]);

  // Initial load
  useEffect(() => {
    fetchFeed(true);
  }, [eventType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-refresh
  useEffect(() => {
    if (!refreshInterval) return;
    const id = setInterval(() => fetchFeed(true), refreshInterval);
    return () => clearInterval(id);
  }, [refreshInterval, fetchFeed]);

  const loadMore = useCallback(() => {
    const nextOffset = offset + pageSize;
    setOffset(nextOffset);
    fetchFeed(false);
  }, [offset, pageSize, fetchFeed]);

  const refresh = useCallback(() => {
    setOffset(0);
    fetchFeed(true);
  }, [fetchFeed]);

  return {
    items,
    total,
    isLoading,
    error,
    hasMore: items.length < total,
    loadMore,
    refresh,
  };
}
```

- [ ] **Step 3: Create FeedCard component**

```tsx
'use client';

import { EVENT_LABELS, EVENT_COLORS, type FeedItem } from '../lib/feedTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function FeedCard({ item }: { item: FeedItem }) {
  const label = EVENT_LABELS[item.event_type] ?? item.event_type.replace(/\./g, ' ');
  const color = EVENT_COLORS[item.event_type] ?? 'text-arc-text-2';

  return (
    <div className="flex items-start gap-3 px-4 py-3 border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
      {/* Event type indicator */}
      <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${color.replace('text-', 'bg-')}`} />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className={`text-sm font-medium ${color}`}>{label}</span>
          <span className="text-[10px] text-arc-text-3">{timeAgo(item.occurred_at)}</span>
        </div>

        {item.actor_name && (
          <p className="text-sm text-arc-text-2 truncate">
            {item.actor_name}
            {item.actor_identity_type && (
              <span className="text-arc-text-3"> ({item.actor_identity_type})</span>
            )}
          </p>
        )}

        <p className="text-xs text-arc-text-3 truncate mt-0.5">
          {item.aggregate_type}/{item.aggregate_id}
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create IntelligenceFeed component**

```tsx
'use client';

import { useFeed } from '../hooks/useFeed';
import { FeedCard } from './FeedCard';

export function IntelligenceFeed() {
  const { items, total, isLoading, error, hasMore, loadMore, refresh } = useFeed();

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-arc-text-1">Intelligence Feed</h2>
          <span className="text-[10px] text-arc-text-3 bg-arc-bg-3 px-1.5 py-0.5 rounded-full">
            {total} events
          </span>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40"
        >
          Refresh
        </button>
      </div>

      {/* Feed items */}
      <div className="max-h-[calc(100vh-16rem)] overflow-y-auto">
        {error && (
          <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim">
            {error}
          </div>
        )}

        {items.length === 0 && !isLoading && (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-arc-text-3">No activity yet.</p>
            <p className="text-xs text-arc-text-3 mt-1">Platform events will appear here in real time.</p>
          </div>
        )}

        {items.map((item) => (
          <FeedCard key={item.event_id} item={item} />
        ))}

        {isLoading && (
          <div className="px-4 py-4 flex justify-center">
            <div className="w-5 h-5 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {hasMore && !isLoading && (
          <button
            onClick={loadMore}
            className="w-full py-3 text-xs text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-bg-2 transition-colors"
          >
            Load more
          </button>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Create home page**

```tsx
'use client';

import { useState, useEffect } from 'react';
import { IntelligenceFeed } from '../components/IntelligenceFeed';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface AtlasMetrics {
  total_users: number;
  total_assets: number;
  events_today: number;
}

export default function HubHomePage() {
  const [metrics, setMetrics] = useState<AtlasMetrics | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    fetch(`${API_BASE}/v1/hub/atlas`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setMetrics(j.data); })
      .catch(() => {}); // Non-critical
  }, []);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">
          Command Center
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Real-time intelligence across the ARC cultural infrastructure.
        </p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Total Users" value={metrics?.total_users ?? '—'} />
        <KpiCard label="Registered Assets" value={metrics?.total_assets ?? '—'} />
        <KpiCard label="Events Today" value={metrics?.events_today ?? '—'} />
      </div>

      {/* Feed */}
      <IntelligenceFeed />
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-5 py-4">
      <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-bold text-arc-text-1 mt-1 font-display">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
    </div>
  );
}
```

- [ ] **Step 6: Commit intelligence feed**

```bash
git add web/arc-hub/lib/feedTypes.ts web/arc-hub/hooks/useFeed.ts web/arc-hub/components/FeedCard.tsx web/arc-hub/components/IntelligenceFeed.tsx web/arc-hub/app/page.tsx
git commit -m "feat(hub): Intelligence Feed — real-time activity stream with KPI dashboard"
```

---

### Task 9: Platform Atlas Page

**Files:**
- Create: `web/arc-hub/hooks/useAtlas.ts`
- Create: `web/arc-hub/components/PortalCard.tsx`
- Create: `web/arc-hub/components/PlatformAtlas.tsx`
- Create: `web/arc-hub/app/atlas/page.tsx`
- Create: `web/arc-hub/app/atlas/loading.tsx`

- [ ] **Step 1: Create atlas hook**

```typescript
'use client';

import { useState, useEffect } from 'react';
import { PORTALS, portalUrl, type PortalDef } from '../lib/atlasConfig';

export interface PortalStatus extends PortalDef {
  status: 'online' | 'offline' | 'unknown';
  url: string;
}

export function useAtlas(): { portals: PortalStatus[]; isLoading: boolean } {
  const [portals, setPortals] = useState<PortalStatus[]>(
    PORTALS.map((p) => ({ ...p, status: 'unknown' as const, url: '' })),
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function checkAll() {
      const results = await Promise.all(
        PORTALS.map(async (p) => {
          const url = portalUrl(p);
          let status: 'online' | 'offline' = 'offline';
          try {
            const res = await fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(3000) });
            // no-cors returns opaque response — if it didn't throw, the server is responding
            status = 'online';
          } catch {
            status = 'offline';
          }
          return { ...p, status, url };
        }),
      );
      setPortals(results);
      setIsLoading(false);
    }

    checkAll();
    const id = setInterval(checkAll, 60000); // Re-check every minute
    return () => clearInterval(id);
  }, []);

  return { portals, isLoading };
}
```

- [ ] **Step 2: Create PortalCard**

```tsx
'use client';

import type { PortalStatus } from '../hooks/useAtlas';

const STATUS_COLORS = {
  online: 'bg-arc-success',
  offline: 'bg-arc-danger',
  unknown: 'bg-arc-text-3 animate-pulse',
};

export function PortalCard({ portal }: { portal: PortalStatus }) {
  return (
    <a
      href={portal.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">
          {portal.name}
        </h3>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[portal.status]}`} />
          <span className="text-[10px] text-arc-text-3">{portal.status}</span>
        </div>
      </div>

      <p className="text-xs text-arc-text-3 leading-relaxed mb-3">
        {portal.description}
      </p>

      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono text-arc-text-3">
          :{portal.port}
        </span>
        <span className="text-[10px] text-arc-gold-1 opacity-0 group-hover:opacity-100 transition-opacity">
          Open portal →
        </span>
      </div>
    </a>
  );
}
```

- [ ] **Step 3: Create PlatformAtlas**

```tsx
'use client';

import { useAtlas } from '../hooks/useAtlas';
import { PortalCard } from './PortalCard';
import { DOMAIN_LABELS } from '../lib/atlasConfig';

export function PlatformAtlas() {
  const { portals, isLoading } = useAtlas();

  // Group by domain
  const grouped = portals.reduce<Record<string, typeof portals>>((acc, p) => {
    (acc[p.domain] ??= []).push(p);
    return acc;
  }, {});

  const onlineCount = portals.filter((p) => p.status === 'online').length;

  return (
    <div className="space-y-8">
      {/* Summary */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-arc-success" />
          <span className="text-sm text-arc-text-2">
            {onlineCount}/{portals.length} portals online
          </span>
        </div>
        {isLoading && (
          <span className="text-xs text-arc-text-3 animate-pulse">Checking status...</span>
        )}
      </div>

      {/* Domain sections */}
      {Object.entries(grouped).map(([domain, domainPortals]) => (
        <div key={domain}>
          <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
            {DOMAIN_LABELS[domain] ?? domain}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {domainPortals.map((p) => (
              <PortalCard key={p.id} portal={p} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Create atlas page and loading**

`web/arc-hub/app/atlas/page.tsx`:
```tsx
import { PlatformAtlas } from '../../components/PlatformAtlas';

export default function AtlasPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Platform Atlas</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Interactive map of the ARC infrastructure — every portal, its status, and a direct link.
        </p>
      </div>
      <PlatformAtlas />
    </div>
  );
}
```

`web/arc-hub/app/atlas/loading.tsx`:
```tsx
export default function AtlasLoading() {
  return (
    <div className="space-y-6">
      <div>
        <div className="h-6 w-48 bg-arc-bg-2 rounded animate-pulse" />
        <div className="h-4 w-80 bg-arc-bg-2 rounded animate-pulse mt-2" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-36 rounded-[var(--arc-radius-card)] bg-arc-bg-2 animate-pulse" />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit atlas**

```bash
git add web/arc-hub/hooks/useAtlas.ts web/arc-hub/components/PortalCard.tsx web/arc-hub/components/PlatformAtlas.tsx web/arc-hub/app/atlas/page.tsx web/arc-hub/app/atlas/loading.tsx
git commit -m "feat(hub): Platform Atlas — interactive portal map with live health checks"
```

---

### Task 10: Global Command Bar

**Files:**
- Create: `web/arc-hub/lib/searchTypes.ts`
- Create: `web/arc-hub/hooks/useCommandBar.ts`
- Create: `web/arc-hub/components/CommandBarResults.tsx`
- Create: `web/arc-hub/components/CommandBar.tsx`
- Create: `web/arc-hub/app/search/page.tsx`

- [ ] **Step 1: Create search type definitions**

```typescript
export interface SearchResult {
  type: 'person' | 'asset';
  id: string;
  title: string;
  subtitle: string;
  meta?: Record<string, unknown>;
}

export interface SearchResponse {
  ok: boolean;
  data: SearchResult[];
  timestamp: string;
}
```

- [ ] **Step 2: Create command bar hook**

```typescript
'use client';

import { useState, useCallback, useRef } from 'react';
import type { SearchResult, SearchResponse } from '../lib/searchTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseCommandBarResult {
  query: string;
  setQuery: (q: string) => void;
  results: SearchResult[];
  isSearching: boolean;
  selectedIndex: number;
  setSelectedIndex: (i: number) => void;
  moveSelection: (dir: 1 | -1) => void;
}

export function useCommandBar(): UseCommandBarResult {
  const [query, setQueryState] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setQuery = useCallback((q: string) => {
    setQueryState(q);
    setSelectedIndex(0);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    if (q.trim().length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const token = localStorage.getItem('arc_access_token');
        const res = await fetch(
          `${API_BASE}/v1/hub/search?q=${encodeURIComponent(q.trim())}&limit=20`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: controller.signal,
          },
        );
        const json: SearchResponse = await res.json();
        if (json.ok) setResults(json.data);
      } catch (err: unknown) {
        if ((err as Error).name !== 'AbortError') setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 250);
  }, []);

  const moveSelection = useCallback(
    (dir: 1 | -1) => {
      setSelectedIndex((prev) => {
        const next = prev + dir;
        if (next < 0) return results.length - 1;
        if (next >= results.length) return 0;
        return next;
      });
    },
    [results.length],
  );

  return { query, setQuery, results, isSearching, selectedIndex, setSelectedIndex, moveSelection };
}
```

- [ ] **Step 3: Create CommandBarResults**

```tsx
'use client';

import type { SearchResult } from '../lib/searchTypes';

interface Props {
  results: SearchResult[];
  selectedIndex: number;
  onSelect: (result: SearchResult) => void;
  onHover: (index: number) => void;
}

const TYPE_ICONS: Record<string, string> = {
  person: '👤',
  asset: '🎨',
};

export function CommandBarResults({ results, selectedIndex, onSelect, onHover }: Props) {
  if (results.length === 0) return null;

  return (
    <div className="max-h-80 overflow-y-auto">
      {results.map((result, i) => (
        <button
          key={`${result.type}-${result.id}`}
          type="button"
          className={[
            'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
            i === selectedIndex ? 'bg-arc-gold-dim' : 'hover:bg-arc-bg-3',
          ].join(' ')}
          onClick={() => onSelect(result)}
          onMouseEnter={() => onHover(i)}
        >
          <span className="text-base shrink-0">{TYPE_ICONS[result.type] ?? '📄'}</span>
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-medium truncate ${i === selectedIndex ? 'text-arc-gold-1' : 'text-arc-text-1'}`}>
              {result.title}
            </p>
            <p className="text-xs text-arc-text-3 truncate">{result.subtitle}</p>
          </div>
          <span className="text-[10px] text-arc-text-3 uppercase shrink-0">{result.type}</span>
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Create CommandBar overlay**

```tsx
'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useCommandBar } from '../hooks/useCommandBar';
import { CommandBarResults } from './CommandBarResults';
import type { SearchResult } from '../lib/searchTypes';

interface CommandBarProps {
  onClose: () => void;
}

export function CommandBar({ onClose }: CommandBarProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const { query, setQuery, results, isSearching, selectedIndex, setSelectedIndex, moveSelection } = useCommandBar();

  // Auto-focus
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function handleSelect(result: SearchResult) {
    onClose();
    if (result.type === 'person') {
      router.push(`/profile/${result.id}`);
    } else if (result.type === 'asset') {
      router.push(`/asset/${result.id}`);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1);
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="fixed top-[20%] left-1/2 -translate-x-1/2 z-[61] w-full max-w-xl">
        <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-1 shadow-[var(--arc-shadow-panel)] overflow-hidden">
          {/* Search input */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-arc-border-1">
            <svg className="w-5 h-5 text-arc-text-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search people, assets, portals..."
              className="flex-1 bg-transparent text-sm text-arc-text-1 placeholder:text-arc-text-3 outline-none"
            />
            {isSearching && (
              <div className="w-4 h-4 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin shrink-0" />
            )}
            <kbd className="text-[10px] font-mono text-arc-text-3 bg-arc-bg-3 px-1.5 py-0.5 rounded border border-arc-border-1">
              esc
            </kbd>
          </div>

          {/* Results */}
          <CommandBarResults
            results={results}
            selectedIndex={selectedIndex}
            onSelect={handleSelect}
            onHover={setSelectedIndex}
          />

          {/* Empty states */}
          {query.length >= 2 && !isSearching && results.length === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-arc-text-3">No results for &ldquo;{query}&rdquo;</p>
            </div>
          )}

          {query.length < 2 && (
            <div className="px-4 py-6 text-center">
              <p className="text-xs text-arc-text-3">Type at least 2 characters to search across the platform.</p>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center gap-4 px-4 py-2 border-t border-arc-border-1 bg-arc-bg-2/50">
            <span className="text-[10px] text-arc-text-3">↑↓ navigate</span>
            <span className="text-[10px] text-arc-text-3">↵ select</span>
            <span className="text-[10px] text-arc-text-3">esc close</span>
          </div>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 5: Create search results page (for deep-linking)**

```tsx
'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { SearchResult, SearchResponse } from '../../lib/searchTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export default function SearchPage() {
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (q.length < 2) return;
    setIsLoading(true);
    const token = localStorage.getItem('arc_access_token');
    fetch(`${API_BASE}/v1/hub/search?q=${encodeURIComponent(q)}&limit=50`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((j: SearchResponse) => { if (j.ok) setResults(j.data); })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [q]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-arc-text-1">
        Search: &ldquo;{q}&rdquo;
      </h1>

      {isLoading && <p className="text-sm text-arc-text-3">Searching...</p>}

      {!isLoading && results.length === 0 && q.length >= 2 && (
        <p className="text-sm text-arc-text-3">No results found.</p>
      )}

      <div className="space-y-2">
        {results.map((r) => (
          <div
            key={`${r.type}-${r.id}`}
            className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-4 py-3"
          >
            <p className="text-sm font-medium text-arc-text-1">{r.title}</p>
            <p className="text-xs text-arc-text-3">{r.subtitle} — {r.type}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Commit command bar**

```bash
git add web/arc-hub/lib/searchTypes.ts web/arc-hub/hooks/useCommandBar.ts web/arc-hub/components/CommandBarResults.tsx web/arc-hub/components/CommandBar.tsx web/arc-hub/app/search/page.tsx
git commit -m "feat(hub): Global Command Bar (Cmd+K) with universal search and keyboard navigation"
```

---

## Chunk 4: Integration & Polish

### Task 11: Cortex Panel Integration

**Files:**
- Create: `web/arc-hub/components/CortexPanel.tsx`

- [ ] **Step 1: Create CortexPanel**

The Hub gets a dedicated Cortex panel (not the collapsible rail used by other portals). This panel lives in the right side of the shell and provides chat + insight feed.

```tsx
'use client';

import { useState } from 'react';
import { useStreamingChat, type ChatMessage } from '@arc/shared/hooks/useStreamingChat';
import { useEventStream } from '@arc/shared/hooks/useEventStream';

type Tab = 'chat' | 'insights';

export function CortexPanel() {
  const [tab, setTab] = useState<Tab>('chat');
  const [collapsed, setCollapsed] = useState(true);

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="fixed right-4 bottom-4 z-40 w-12 h-12 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center hover:bg-arc-gold-1 hover:text-arc-black transition-colors shadow-[var(--arc-shadow-gold-glow)]"
        title="Open Cortex (⌘⇧K)"
      >
        <svg className="w-5 h-5 text-arc-gold-1 group-hover:text-arc-black" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
        </svg>
      </button>
    );
  }

  return (
    <div className="fixed right-4 bottom-4 z-40 w-[380px] h-[600px] max-h-[80vh] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-1 shadow-[var(--arc-shadow-panel)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-arc-border-1 bg-arc-bg-2 shrink-0">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
          </svg>
          <span className="text-sm font-semibold text-arc-text-1">Cortex</span>
        </div>
        <div className="flex items-center gap-1">
          {(['chat', 'insights'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`text-xs px-2.5 py-1 rounded-[var(--arc-radius-small)] transition-colors ${
                tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:text-arc-text-2'
              }`}
            >
              {t === 'chat' ? 'Chat' : 'Insights'}
            </button>
          ))}
          <button
            onClick={() => setCollapsed(true)}
            className="ml-2 p-1 rounded text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
        </div>
      </div>

      {/* Content */}
      {tab === 'chat' ? <CortexChatTab /> : <CortexInsightsTab />}
    </div>
  );
}

function CortexChatTab() {
  const { messages, isStreaming, currentStream, sendMessage } = useStreamingChat();
  const [input, setInput] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;
    sendMessage(input.trim());
    setInput('');
  }

  return (
    <>
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {messages.length === 0 && !isStreaming && (
          <p className="text-xs text-arc-text-3 text-center pt-8">Ask Cortex about your platform.</p>
        )}
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] px-3 py-2 rounded-xl text-sm ${
              msg.role === 'user'
                ? 'bg-arc-bg-3 text-arc-text-1'
                : 'bg-arc-gold-dim border border-arc-gold-border text-arc-text-1'
            }`}>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}
        {isStreaming && currentStream && (
          <div className="flex justify-start">
            <div className="max-w-[85%] px-3 py-2 rounded-xl bg-arc-gold-dim border border-arc-gold-border text-sm">
              <p className="whitespace-pre-wrap">{currentStream}</p>
              <span className="inline-block w-1.5 h-4 bg-arc-gold-1 animate-pulse ml-0.5" />
            </div>
          </div>
        )}
      </div>
      <form onSubmit={handleSubmit} className="shrink-0 border-t border-arc-border-1 px-3 py-2 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Cortex..."
          disabled={isStreaming}
          className="flex-1 bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 outline-none focus:border-arc-gold-border"
        />
        <button type="submit" disabled={isStreaming || !input.trim()} className="p-2 rounded-lg bg-arc-gold-dim text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black transition-colors disabled:opacity-30">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
          </svg>
        </button>
      </form>
    </>
  );
}

function CortexInsightsTab() {
  const { events, connected } = useEventStream({ autoConnect: true });

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3">
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-arc-success' : 'bg-arc-danger animate-pulse'}`} />
        <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">
          {connected ? 'Live' : 'Reconnecting...'}
        </span>
      </div>
      {events.length === 0 ? (
        <p className="text-xs text-arc-text-3 text-center pt-8">No insights yet.</p>
      ) : (
        events.slice(0, 30).map((evt, i) => (
          <div key={`${evt.timestamp}-${i}`} className="mb-2 px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1">
            <p className="text-xs font-medium text-arc-text-2">{evt.type}</p>
            <p className="text-[10px] text-arc-text-3 mt-0.5">{new Date(evt.timestamp).toLocaleTimeString()}</p>
          </div>
        ))
      )}
    </div>
  );
}
```

- [ ] **Step 2: Wire CortexPanel into HubShell**

In `web/arc-hub/components/HubShell.tsx`, add after the `CommandBar` conditional at the bottom of the return:

```tsx
import { CortexPanel } from './CortexPanel';

// At the bottom of the shell return, before closing </div>:
<CortexPanel />
```

- [ ] **Step 3: Commit Cortex panel**

```bash
git add web/arc-hub/components/CortexPanel.tsx web/arc-hub/components/HubShell.tsx
git commit -m "feat(hub): Cortex AI panel with streaming chat and live insights feed"
```

---

### Task 12: Wire into Dev Scripts & Workspace

**Files:**
- Modify: `web/package.json`
- Modify: `scripts/dev-all.mjs`

- [ ] **Step 1: Add workspace to web/package.json**

Add `"arc-hub"` to the `workspaces` array (after `"shared"`):

```json
"workspaces": [
  "shared",
  "arc-hub",
  "admin",
  ...
]
```

Add dev/start scripts:
```json
"dev:hub": "npm -w arc-hub run dev",
"start:hub": "npm -w arc-hub run start",
```

Add `arc-hub` to the `build`, `lint`, and `type-check` scripts (chain with `&&`).

- [ ] **Step 2: Update dev-all.mjs**

In `scripts/dev-all.mjs`:

1. Add `3050` to the `OUR_PORTS` array (line 60):
```javascript
const OUR_PORTS = [3000, 3050, 3100, ...];
```

2. Add to the `URLS` array (line 122, right after API):
```javascript
{ name: 'Hub', url: 'http://localhost:3050' },
```

3. Add to the `commands` array (line 184, right after API):
```javascript
'npm -w arc-hub run dev',
```

4. Add `Hub` to the `--names` string (line 209):
```
'API,Hub,Market,Artist,...'
```

5. Add a color for Hub to `--prefix-colors` (line 210) — use `#D6B15E` (ARC gold):
```
'cyan,#D6B15E,blue,green,...'
```

- [ ] **Step 3: Install dependencies**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm install
```

- [ ] **Step 4: Verify portal starts**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm -w arc-hub run dev &
sleep 5
curl -s http://localhost:3050 | head -20
kill %1
```

Expected: Next.js starts on port 3050, HTML response received.

- [ ] **Step 5: Commit workspace wiring**

```bash
git add web/package.json scripts/dev-all.mjs
git commit -m "feat(hub): wire ARC Hub into workspace, dev scripts, and build pipeline"
```

---

### Task 13: Type-Check & Final Verification

- [ ] **Step 1: Run type-check on hub portal**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm -w arc-hub run type-check
```

Expected: No TypeScript errors

- [ ] **Step 2: Run backend tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test tests/hub/hubFeed.test.ts tests/hub/hubSearch.test.ts
```

Expected: All tests pass

- [ ] **Step 3: Verify backend build**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app
```

Expected: Build succeeds

- [ ] **Step 4: Full integration test**

Start backend and hub portal together, verify:
1. Login page loads at `http://localhost:3050/login`
2. Login with dev credentials works
3. Home page shows KPI cards and feed
4. Atlas page shows portal cards
5. Cmd+K opens command bar
6. Search returns results
7. Cortex panel opens and accepts chat input

- [ ] **Step 5: Final commit**

```bash
git add -A web/arc-hub/
git commit -m "feat(hub): ARC Hub Phase 1 complete — Intelligence Feed, Platform Atlas, Command Bar, Cortex Panel"
```

---

## Phase 1 Summary

**What was built:**
- New `web/arc-hub/` portal (Next.js 15 on port 3050)
- HubShell with role-adaptive sidebar linking to all 18 portals
- Intelligence Feed home page with real-time event aggregation
- Platform Atlas with live health checks for every portal
- Global Command Bar (Cmd+K) with universal search
- Cortex AI panel with streaming chat and insight feed
- 3 new backend services (HubFeedService, HubSearchService, hub routes)
- 3 new capabilities, wired into all roles
- Full test coverage for backend services

**What was NOT modified:**
- No existing portal code was touched
- No database schema changes
- No changes to the shared component library

**Lines of code:** ~35 files, ~2,500 lines

---

## Next Phases (Future Plans)

- **Phase 2:** Market Intelligence Dashboard, Cultural Discovery Engine, Asset Intelligence Pages, Collector Intelligence
- **Phase 3:** Collaboration Workspaces, Knowledge Forums, Reputation Engine, Asset-Centric Conversations
- **Phase 4:** Invitation System, Founding Artist Program, Licensing Discovery Portal, Cultural Signal Strategy
- **Phase 5:** Living Provenance Engine, Cultural Intelligence Engine, Negotiation Engine, Developer Ecosystem, EFOS Archive
