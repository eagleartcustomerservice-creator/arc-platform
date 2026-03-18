# ARC Developer Portal Rebuild — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the developer portal from static placeholders into a fully interactive, two-mode portal (public docs + authenticated dashboard) wired to all existing backend endpoints.

**Architecture:** Two-mode layout controlled by auth state. Public mode uses a top header nav for docs/reference/status. Authenticated mode uses a sidebar shell with dashboard, API key management, webhooks, billing, and support. All data flows through the shared `request()` API client to existing `/v1/api/` endpoints. Static API reference data defined as TypeScript objects at build time.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind v4 (arc-theme.css), Recharts, shared component library (@arc/shared), Vitest

**Spec:** `docs/superpowers/specs/2026-03-10-developer-portal-rebuild-design.md`

---

## Chunk 1: Foundation

### Task 1: API Helper & Types

Create a developer portal API helper that normalizes the `{ success, data }` envelope used by developer portal endpoints (differs from the standard `{ ok, data }` used elsewhere).

**Files:**
- Create: `web/developer-portal/lib/api.ts`
- Create: `web/developer-portal/lib/types.ts`

- [ ] **Step 1: Create types file**

```typescript
// web/developer-portal/lib/types.ts
// Mirrors backend types from src/services/developerPortal.ts

export type DeveloperType = 'individual' | 'startup' | 'enterprise';
export type AccountStatus = 'active' | 'suspended' | 'terminated';
export type TierCode = 'free' | 'starter' | 'professional' | 'enterprise';
export type KeyType = 'live' | 'test';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_response' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface DeveloperAccount {
  developer_id: string;
  user_id: string;
  company_name?: string;
  website?: string;
  developer_type: DeveloperType;
  account_status: AccountStatus;
  tier: TierCode;
  monthly_quota: number;
  monthly_price_cents: number;
  support_level: string;
  created_at: number;
  updated_at: number;
}

export interface ApiKey {
  key_id: string;
  developer_id: string;
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  is_active: boolean;
  scopes?: string;
  last_used_at?: number;
  expires_at?: number;
  created_at: number;
  revoked_at?: number;
}

export interface ApiKeyWithSecret {
  key_id: string;
  api_key: string;
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  scopes?: string[];
  created_at: number;
}

export interface ApiUsageMonthly {
  usage_id: string;
  developer_id: string;
  year: number;
  month: number;
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  total_bandwidth_bytes: number;
  avg_response_time_ms: number;
  unique_endpoints: number;
  quota_remaining: number;
  overage_requests: number;
  overage_cost_cents: number;
}

export interface WebhookEndpoint {
  endpoint_id: string;
  developer_id: string;
  url: string;
  description?: string;
  is_active: boolean;
  events: string[];
  api_version: string;
  retry_policy: string;
  max_retries: number;
  timeout_seconds: number;
  last_success_at?: number;
  last_failure_at?: number;
  failure_count: number;
  created_at: number;
  updated_at: number;
}

export interface WebhookDelivery {
  delivery_id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  payload: string;
  status: 'pending' | 'success' | 'failed' | 'retrying';
  http_status_code?: number;
  response_body?: string;
  error_message?: string;
  attempt_number: number;
  delivered_at?: number;
  created_at: number;
}

export interface WebhookEventType {
  event_type: string;
  category: string;
  description: string;
  payload_schema: string;
}

export interface SubscriptionPlan {
  plan_id: string;
  plan_code: TierCode;
  plan_name: string;
  monthly_price_cents: number;
  annual_price_cents: number;
  monthly_quota: number;
  rate_limit_per_second: number;
  features: string[];
  support_level: string;
  is_available: boolean;
}

export interface DeveloperSubscription {
  subscription_id: string;
  developer_id: string;
  plan_id: string;
  billing_interval: 'monthly' | 'annual';
  status: 'active' | 'past_due' | 'cancelled' | 'suspended';
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  cancelled_at?: number;
  created_at: number;
  updated_at: number;
}

export interface SupportTicket {
  ticket_id: string;
  developer_id: string;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  category: string;
  assigned_to?: string;
  resolution_notes?: string;
  first_response_at?: number;
  resolved_at?: number;
  closed_at?: number;
  created_at: number;
  updated_at: number;
}

export interface DeveloperStats {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  avg_response_time_ms: number;
  quota_usage_percent: number;
  active_api_keys: number;
  active_webhooks: number;
}

export interface OnboardingProgress {
  created_api_key: boolean;
  made_first_request: boolean;
  integrated_webhook: boolean;
  downloaded_sdk: boolean;
  upgraded_plan: boolean;
  completion_percent: number;
}

export interface DeveloperDashboard {
  developer: DeveloperAccount;
  stats: DeveloperStats;
  usage: ApiUsageMonthly | null;
  subscription: DeveloperSubscription | null;
  onboarding: OnboardingProgress;
  rate_limit: { allowed: boolean; quotaRemaining: number };
}
```

- [ ] **Step 2: Create API helper**

```typescript
// web/developer-portal/lib/api.ts
// Wraps request() to handle developer portal's { success, data } envelope

import { request } from '@arc/shared/lib/api-client';
import type {
  DeveloperAccount, ApiKey, ApiKeyWithSecret, ApiUsageMonthly,
  WebhookEndpoint, WebhookEventType, SubscriptionPlan,
  DeveloperSubscription, SupportTicket, DeveloperDashboard,
  OnboardingProgress, DeveloperStats, TierCode, KeyType,
  TicketPriority, TicketStatus,
} from './types';

interface DevResponse<T> {
  success: boolean;
  data: T;
  error?: string;
  message?: string;
}

async function devRequest<T>(path: string, opts: {
  method?: string;
  body?: unknown;
} = {}): Promise<T> {
  const res = await request<DevResponse<T> & { statusCode?: number; error?: string; message?: string }>(`/api${path}`, {
    ...opts,
    unwrapData: false,
  });
  // Handle Fastify schema validation errors: { statusCode: 400, error: 'Bad Request', message: '...' }
  if ('statusCode' in res && res.statusCode && res.statusCode >= 400) {
    throw new Error(res.message || res.error || 'Request failed');
  }
  // Handle developer portal envelope errors: { success: false, error: '...' }
  if (res.success === false) throw new Error(res.error || 'Request failed');
  return res.data;
}

// Developer Accounts
export const devApi = {
  createDeveloper: (userId: string, developerType: string, companyName?: string, website?: string) =>
    devRequest<DeveloperAccount>('/developers', {
      method: 'POST',
      body: { user_id: userId, developer_type: developerType, company_name: companyName, website },
    }),

  getDeveloper: (developerId: string) =>
    devRequest<DeveloperAccount>(`/developers/${developerId}`),

  /** Look up developer account by user_id (person_id). Fetches developer by ID,
   *  but since getDeveloper expects developer_id not user_id, we use the dashboard
   *  endpoint which is keyed by developer_id. For initial lookup by person_id,
   *  the frontend must store the developer_id after first creation or use a
   *  lookup approach. See useDeveloper hook for the resolution pattern. */

  updateTier: (developerId: string, tier: TierCode) =>
    devRequest<DeveloperAccount>(`/developers/${developerId}/tier`, {
      method: 'PATCH',
      body: { tier },
    }),

  getStats: (developerId: string) =>
    devRequest<DeveloperStats>(`/developers/${developerId}/stats`),

  getOnboarding: (developerId: string) =>
    devRequest<OnboardingProgress>(`/developers/${developerId}/onboarding`),

  getDashboard: (developerId: string) =>
    devRequest<DeveloperDashboard>(`/developers/${developerId}/dashboard`),

  // API Keys
  createKey: (developerId: string, keyName: string, keyType: KeyType = 'test', scopes?: string[]) =>
    devRequest<ApiKeyWithSecret>(`/developers/${developerId}/keys`, {
      method: 'POST',
      body: { key_name: keyName, key_type: keyType, scopes },
    }),

  listKeys: (developerId: string) =>
    devRequest<ApiKey[]>(`/developers/${developerId}/keys`),

  revokeKey: (developerId: string, keyId: string) =>
    devRequest<void>(`/developers/${developerId}/keys/${keyId}`, { method: 'DELETE' }),

  // Usage
  getCurrentUsage: (developerId: string) =>
    devRequest<ApiUsageMonthly>(`/developers/${developerId}/usage/current`),

  getMonthlyUsage: (developerId: string, year: number, month: number) =>
    devRequest<ApiUsageMonthly>(`/developers/${developerId}/usage/${year}/${month}`),

  getRateLimit: (developerId: string) =>
    devRequest<{ allowed: boolean; quotaRemaining: number }>(`/developers/${developerId}/rate-limit`),

  // Webhooks
  createWebhook: (developerId: string, url: string, events: string[], description?: string) =>
    devRequest<string>(`/developers/${developerId}/webhooks`, {
      method: 'POST',
      body: { url, events, description },
    }),

  listWebhooks: (developerId: string) =>
    devRequest<WebhookEndpoint[]>(`/developers/${developerId}/webhooks`),

  getWebhook: (endpointId: string) =>
    devRequest<WebhookEndpoint>(`/webhooks/${endpointId}`),

  deleteWebhook: (endpointId: string) =>
    devRequest<void>(`/webhooks/${endpointId}`, { method: 'DELETE' }),

  getEventTypes: () =>
    devRequest<WebhookEventType[]>('/webhooks/events/types'),

  // Plans & Subscriptions
  getPlans: () =>
    devRequest<SubscriptionPlan[]>('/plans'),

  createSubscription: (developerId: string, planCode: string, billingInterval: 'monthly' | 'annual' = 'monthly') =>
    devRequest<DeveloperSubscription>(`/developers/${developerId}/subscription`, {
      method: 'POST',
      body: { plan_code: planCode, billing_interval: billingInterval },
    }),

  getSubscription: (developerId: string) =>
    devRequest<DeveloperSubscription>(`/developers/${developerId}/subscription`),

  // Support
  createTicket: (developerId: string, subject: string, description: string, category: string, priority: TicketPriority = 'normal') =>
    devRequest<SupportTicket>(`/developers/${developerId}/tickets`, {
      method: 'POST',
      body: { subject, description, category, priority },
    }),

  listTickets: (developerId: string, status?: TicketStatus) =>
    devRequest<SupportTicket[]>(`/developers/${developerId}/tickets${status ? `?status=${status}` : ''}`),

  getTicket: (ticketId: string) =>
    devRequest<SupportTicket>(`/tickets/${ticketId}`),

  updateTicketStatus: (ticketId: string, status: TicketStatus) =>
    devRequest<SupportTicket>(`/tickets/${ticketId}/status`, {
      method: 'PATCH',
      body: { status },
    }),
};
```

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/lib/api.ts web/developer-portal/lib/types.ts
git commit -m "feat(developer-portal): add API helper and type definitions"
```

---

### Task 2: Layout Rewrite & Auth Integration

Replace the existing layout.tsx with the two-mode architecture. Add Providers, SkeletonStyles, and DeveloperShell.

**Files:**
- Rewrite: `web/developer-portal/app/layout.tsx`
- Create: `web/developer-portal/components/DeveloperShell.tsx`
- Create: `web/developer-portal/components/PublicHeader.tsx`
- Modify: `web/developer-portal/app/globals.css`

- [ ] **Step 1: Update globals.css to add developer portal accent**

```css
/* web/developer-portal/app/globals.css */
@import "../../shared/theme/arc-theme.css";

:root {
  --dev-accent: #4A7FB5;
  --dev-accent-dim: rgba(74, 127, 181, 0.1);
}
```

- [ ] **Step 2: Create PublicHeader component**

```typescript
// web/developer-portal/components/PublicHeader.tsx
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/', label: 'Overview' },
  { href: '/docs', label: 'Docs' },
  { href: '/api-reference', label: 'API Reference' },
  { href: '/sdks', label: 'SDKs' },
  { href: '/webhooks', label: 'Webhooks' },
  { href: '/status', label: 'Status' },
  { href: '/pricing', label: 'Pricing' },
];

export function PublicHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 border-b border-arc-border-1 bg-arc-bg-1/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-lg font-bold tracking-tight text-arc-gold-1">ARC</span>
            <span className="inline-flex items-center rounded-full border border-arc-info bg-arc-info-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-info">
              Developer
            </span>
          </Link>
          <nav className="hidden md:flex items-center gap-1" aria-label="Developer portal navigation">
            {NAV.map(({ href, label }) => {
              const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`px-3 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-colors ${
                    isActive
                      ? 'bg-arc-bg-3 text-arc-text-1'
                      : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
        <Link
          href="/login"
          className="rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-4 py-2 text-sm font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors"
        >
          Sign In
        </Link>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Create DeveloperShell component**

The authenticated shell with sidebar navigation. Follows ChromaShell pattern.

```typescript
// web/developer-portal/components/DeveloperShell.tsx
'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { PublicHeader } from './PublicHeader';

// Authenticated routes that live under public-looking prefixes
const AUTHENTICATED_ROUTES = ['/webhooks/manage'];

const PUBLIC_ROUTES = ['/', '/docs', '/api-reference', '/sdks', '/webhooks', '/status', '/pricing', '/login'];

function isPublicRoute(pathname: string): boolean {
  // Check authenticated overrides first
  if (AUTHENTICATED_ROUTES.some(r => pathname === r || pathname.startsWith(r + '/'))) return false;
  return PUBLIC_ROUTES.some(r => pathname === r || pathname.startsWith(r + '/'));
}

const SIDEBAR_SECTIONS = [
  {
    title: 'Dashboard',
    items: [
      { href: '/dashboard', label: 'Overview', icon: 'grid' },
      { href: '/dashboard/analytics', label: 'Usage & Analytics', icon: 'chart' },
    ],
  },
  {
    title: 'Manage',
    items: [
      { href: '/keys', label: 'API Keys', icon: 'key' },
      { href: '/webhooks/manage', label: 'Webhooks', icon: 'webhook' },
      { href: '/subscription', label: 'Subscription & Billing', icon: 'credit-card' },
    ],
  },
  {
    title: 'Reference',
    items: [
      { href: '/api-reference', label: 'API Docs', icon: 'book' },
      { href: '/sdks', label: 'SDKs', icon: 'package' },
      { href: '/docs', label: 'Guides', icon: 'file-text' },
    ],
  },
  {
    title: 'Support',
    items: [
      { href: '/support', label: 'Tickets', icon: 'message-circle' },
      { href: '/status', label: 'Status', icon: 'activity' },
      { href: '/settings', label: 'Account Settings', icon: 'settings' },
    ],
  },
];

const ICON_MAP: Record<string, string> = {
  grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  chart: 'M3 3v18h18M9 17V9m4 8V5m4 12v-4',
  key: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  webhook: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 6v4l3 3',
  'credit-card': 'M1 4h22v16H1zM1 10h22',
  book: 'M4 19.5A2.5 2.5 0 016.5 17H20M4 19.5A2.5 2.5 0 014 17V5a2.5 2.5 0 012.5-2.5H20v17H6.5z',
  package: 'M16.5 9.4l-9-5.19M21 16V8l-9-5.19L3 8v8l9 5.19L21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12',
  'file-text': 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8m8 4H8m2-8H8',
  'message-circle': 'M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6z',
};

function SidebarIcon({ name }: { name: string }) {
  const d = ICON_MAP[name] || ICON_MAP.grid;
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 flex h-screen w-60 flex-shrink-0 flex-col border-r border-arc-border-1 bg-arc-bg-1">
      <div className="flex h-16 items-center px-5 border-b border-arc-border-1">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <span className="text-lg font-bold tracking-tight text-arc-gold-1">ARC</span>
          <span className="inline-flex items-center rounded-full border border-arc-info bg-arc-info-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-info">
            Developer
          </span>
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Developer sidebar">
        {SIDEBAR_SECTIONS.map((section) => (
          <div key={section.title} className="mb-6">
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
              {section.title}
            </p>
            {section.items.map((item) => {
              const isActive = item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`mb-0.5 flex items-center gap-3 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-arc-bg-3 text-arc-text-1'
                      : 'text-arc-text-2 hover:bg-arc-bg-2 hover:text-arc-text-1'
                  }`}
                >
                  <SidebarIcon name={item.icon} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}

export function DeveloperShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  // Public routes get the public header
  if (isPublicRoute(pathname)) {
    return (
      <>
        <PublicHeader />
        <main>{children}</main>
      </>
    );
  }

  // Auth loading
  if (isLoading || !isAuthenticated) return null;

  // Authenticated routes get sidebar
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col min-w-0">
        <main className="flex-1 px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Rewrite layout.tsx**

```typescript
// web/developer-portal/app/layout.tsx
import type { Metadata } from 'next';
import { Providers } from '@arc/shared/auth/Providers';
import { SkeletonStyles } from '@arc/shared/components';
import { DeveloperShell } from '../components/DeveloperShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Developer Portal',
  description: 'API docs, SDK integration guides, webhook operations, and platform status',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-arc-gold-1 focus:px-4 focus:py-2 focus:text-arc-black">
          Skip to content
        </a>
        <SkeletonStyles />
        <Providers>
          <DeveloperShell>{children}</DeveloperShell>
        </Providers>
      </body>
    </html>
  );
}
```

- [ ] **Step 5: Create login page**

```typescript
// web/developer-portal/app/login/page.tsx
'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth/LoginPage';
import { useAuth } from '@arc/shared/hooks/useAuth';

const DEV_ID = 'person_admin';
const DEV_PASSWORD = 'ArcAdmin2025!Secure';

export default function DevLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/dashboard');
  }

  return (
    <LoginPage
      portal="Developer"
      onLogin={handleLogin}
      identifierLabel="Person ID or Email"
      identifierPlaceholder="person_dev"
      theme="cyan"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [{ label: `Quick Sign In (${DEV_ID})`, identifier: DEV_ID, password: DEV_PASSWORD }]
          : []
      }
    />
  );
}
```

- [ ] **Step 6: Verify build compiles**

Run: `cd web && npx -w developer-portal next build 2>&1 | tail -20`

Expected: Build succeeds (or only warns about missing pages that we'll create next)

- [ ] **Step 7: Commit**

```bash
git add web/developer-portal/app/layout.tsx web/developer-portal/app/globals.css \
  web/developer-portal/app/login/page.tsx \
  web/developer-portal/components/DeveloperShell.tsx \
  web/developer-portal/components/PublicHeader.tsx
git commit -m "feat(developer-portal): two-mode layout with auth, shell, and login"
```

---

## Chunk 2: Public Pages

### Task 3: Landing Page Rebuild

Replace the existing homepage with a professional landing page.

**Files:**
- Rewrite: `web/developer-portal/app/page.tsx`

- [ ] **Step 1: Rewrite landing page**

Build a hero section with gradient, feature cards (Production API, SDK Support, Webhook Delivery), quickstart code snippet, and plan overview CTA. Use arc design tokens. Include "Get Started" button linking to `/login` and "Read Docs" linking to `/docs`.

Key elements:
- Hero with title "ARC Developer Platform", subtitle about building on trust/licensing/marketplace infrastructure
- 3 feature cards matching current data (99.99% SLA, TS+Python SDKs, <5s P95 webhooks)
- Code snippet showing a curl example of `GET /v1/masters/:id`
- CTA section for pricing plans

- [ ] **Step 2: Verify page renders**

Run: `cd web && npx -w developer-portal next dev -p 4100` and open http://localhost:4100

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/app/page.tsx
git commit -m "feat(developer-portal): rebuild landing page with hero and feature cards"
```

---

### Task 4: Pricing Page

**Files:**
- Create: `web/developer-portal/app/pricing/page.tsx`

- [ ] **Step 1: Create pricing page with plan comparison**

Build a PlanComparisonTable as an inline component on this page. Show all 4 plans (Free, Starter, Professional, Enterprise) with:
- Monthly/annual pricing toggle
- Feature matrix (quota, rate limit, API keys, support level, features list)
- Current plan highlighted (if authenticated)
- CTA buttons ("Get Started" for free, "Subscribe" for paid)

Plan data matches backend seed:
- Free: $0, 1K req/mo, 1 req/s, 1 key, community support
- Starter: $29/mo, 10K req/mo, 5 req/s, 5 keys, email support
- Professional: $99/mo, 100K req/mo, 20 req/s, unlimited keys, priority support
- Enterprise: Custom, unlimited, 100 req/s, unlimited, dedicated support

Note: Display prices are marketing prices, not the raw cents from DB.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/pricing/page.tsx
git commit -m "feat(developer-portal): add pricing page with plan comparison"
```

---

### Task 5: Status Page Rebuild

**Files:**
- Rewrite: `web/developer-portal/app/status/page.tsx`

- [ ] **Step 1: Rebuild status page**

Replace static content with a page that fetches from the backend health endpoints (`/health/live`, `/health/ready`) using `fetch` with `{ public: true }`. Show:
- Overall status indicator (operational / degraded / outage)
- Service cards: Core API, Webhook Delivery, Authentication, Marketplace
- Each card: name, status badge (operational/degraded/down), response time
- Uptime percentage (static 99.99% for now, real monitoring is a future addition)
- Last checked timestamp with auto-refresh every 60s

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/status/page.tsx
git commit -m "feat(developer-portal): rebuild status page with health checks"
```

---

### Task 6: SDKs Page Rebuild

**Files:**
- Rewrite: `web/developer-portal/app/sdks/page.tsx`

- [ ] **Step 1: Rebuild SDKs page**

Replace with detailed SDK cards for TypeScript and Python:
- Install command with copy button (`npm i @arc/sdk` / `pip install arc-sdk`)
- Quickstart code example (initialize client, make first request)
- Feature list (typed responses, auto-retry, token refresh)
- Version badge
- Links to GitHub repo (placeholder `#`)
- Requirements (Node 18+, Python 3.9+)

Use `CodeBlock` pattern: `<pre>` with monospace font, copy button, syntax highlighting via CSS classes.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/sdks/page.tsx
git commit -m "feat(developer-portal): rebuild SDKs page with install guides"
```

---

### Task 7: Webhooks Documentation Page Rebuild

**Files:**
- Rewrite: `web/developer-portal/app/webhooks/page.tsx`

- [ ] **Step 1: Rebuild webhooks docs page**

Replace with comprehensive webhook documentation:
- Event type catalog grouped by category (Artwork, Marketplace, Licensing, Blockchain, ARC TV) — matches the 13 seeded event types
- Each event: name, description, example payload in JSON
- Security section: HMAC-SHA256 signature verification guide with code examples (Node + Python)
- Retry policy explanation (exponential backoff, max 3 retries)
- Best practices (respond 2xx quickly, process async, handle duplicates)

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/webhooks/page.tsx
git commit -m "feat(developer-portal): rebuild webhooks docs with event catalog"
```

---

### Task 8: Docs Index + Guide Pages

**Files:**
- Rewrite: `web/developer-portal/app/docs/page.tsx`
- Create: `web/developer-portal/app/docs/[slug]/page.tsx`
- Create: `web/developer-portal/lib/guides.ts`

- [ ] **Step 1: Create guides data file**

```typescript
// web/developer-portal/lib/guides.ts
// Static guide content — rendered at build time

export interface Guide {
  slug: string;
  title: string;
  category: string;
  description: string;
  sections: Array<{
    heading: string;
    content: string; // HTML string
    code?: { language: string; snippet: string };
  }>;
}

export const GUIDE_CATEGORIES = [
  { id: 'authentication', title: 'Authentication', description: 'API key setup, headers, scopes, and token rotation' },
  { id: 'core-resources', title: 'Core Resources', description: 'Master assets, certificates, and licensing workflows' },
  { id: 'operations', title: 'Operational APIs', description: 'Marketplace, governance, exhibitions, and print services' },
  { id: 'reliability', title: 'Reliability', description: 'Idempotency, retries, error handling, and webhook replay' },
];

export const GUIDES: Guide[] = [
  // Authentication guides
  {
    slug: 'api-key-setup',
    title: 'API Key Setup',
    category: 'authentication',
    description: 'Generate and configure your first API key',
    sections: [
      {
        heading: 'Creating an API Key',
        content: 'Navigate to the API Keys section in your developer dashboard. Click "Create API Key" and choose between a test key (for development) or a live key (for production).',
        code: {
          language: 'bash',
          snippet: `curl -X POST https://api.arc.io/v1/api/developers/{dev_id}/keys \\
  -H "Authorization: Bearer {token}" \\
  -H "Content-Type: application/json" \\
  -d '{"key_name": "My App", "key_type": "test"}'`,
        },
      },
      {
        heading: 'Using Your API Key',
        content: 'Include your API key in the Authorization header of every request. The key prefix (arc_live_ or arc_test_) indicates the environment.',
        code: {
          language: 'bash',
          snippet: `curl https://api.arc.io/v1/masters/{master_id} \\
  -H "Authorization: Bearer arc_live_sk_..."`,
        },
      },
      {
        heading: 'Key Scopes',
        content: 'API keys can be scoped to limit access. Available scopes include read-only access, write access, and webhook management. If no scopes are specified, the key has full access within your tier.',
      },
    ],
  },
  {
    slug: 'authentication-headers',
    title: 'Authentication Headers',
    category: 'authentication',
    description: 'Required headers for all API requests',
    sections: [
      {
        heading: 'Required Headers',
        content: 'Every authenticated request must include the Authorization header with a Bearer token. For write operations, include Content-Type: application/json.',
        code: {
          language: 'bash',
          snippet: `Authorization: Bearer arc_live_sk_...
Content-Type: application/json
X-Request-Id: optional-unique-id`,
        },
      },
    ],
  },
  // Core Resources guides
  {
    slug: 'master-assets',
    title: 'Working with Master Assets',
    category: 'core-resources',
    description: 'Create, retrieve, and manage canonical master assets',
    sections: [
      {
        heading: 'What is a Master Asset?',
        content: 'A master asset represents a canonical, authenticated artwork in the ARC system. It includes metadata, provenance chain, trust status, and associated media files.',
      },
      {
        heading: 'Retrieving a Master Asset',
        content: 'Fetch a master asset by its ID to get full metadata, trust status, and provenance.',
        code: {
          language: 'typescript',
          snippet: `const asset = await arc.masters.get('mst_abc123');
console.log(asset.title, asset.state, asset.fingerprint_hash);`,
        },
      },
    ],
  },
  {
    slug: 'licensing-deals',
    title: 'Licensing Deals',
    category: 'core-resources',
    description: 'Create and manage licensing agreements',
    sections: [
      {
        heading: 'Creating a License',
        content: 'Licensing deals allow rights holders to grant usage permissions for their assets. Deals go through a draft → approval → active lifecycle.',
      },
    ],
  },
  // Operations guides
  {
    slug: 'marketplace-integration',
    title: 'Marketplace Integration',
    category: 'operations',
    description: 'Search, list, and purchase artwork through the marketplace API',
    sections: [
      {
        heading: 'Searching the Marketplace',
        content: 'The marketplace API provides full-text search across listed artworks with filters for medium, price range, artist, and certification status.',
        code: {
          language: 'typescript',
          snippet: `const results = await arc.marketplace.search({
  query: 'landscape',
  medium: 'photography',
  min_price: 100,
  max_price: 5000,
});`,
        },
      },
    ],
  },
  // Reliability guides
  {
    slug: 'error-handling',
    title: 'Error Handling',
    category: 'reliability',
    description: 'Handle API errors gracefully with retry strategies',
    sections: [
      {
        heading: 'Response Envelope',
        content: 'All API responses follow a standard envelope format. Successful responses include a success flag and data payload. Error responses include an error message and optional reason.',
        code: {
          language: 'json',
          snippet: `// Success
{ "success": true, "data": { ... } }

// Error
{ "success": false, "error": "Resource not found" }`,
        },
      },
      {
        heading: 'Retry Strategy',
        content: 'For 5xx errors, implement exponential backoff starting at 1 second with a maximum of 3 retries. Never retry 4xx errors — these indicate client-side issues that require correction.',
      },
    ],
  },
  {
    slug: 'idempotency',
    title: 'Idempotency Keys',
    category: 'reliability',
    description: 'Safely retry write operations with idempotency keys',
    sections: [
      {
        heading: 'Using Idempotency Keys',
        content: 'For any POST or PATCH request, include an X-Idempotency-Key header with a unique identifier. If the same key is sent again, the server returns the original response without re-executing the operation.',
        code: {
          language: 'bash',
          snippet: `curl -X POST https://api.arc.io/v1/orders \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "X-Idempotency-Key: order_abc_123_v1" \\
  -d '{"listing_id": "lst_xyz"}'`,
        },
      },
    ],
  },
];

export function getGuidesByCategory(category: string): Guide[] {
  return GUIDES.filter(g => g.category === category);
}

export function getGuideBySlug(slug: string): Guide | undefined {
  return GUIDES.find(g => g.slug === slug);
}
```

- [ ] **Step 2: Rebuild docs index page**

Render `GUIDE_CATEGORIES` as cards, each showing the category title, description, and list of guides within it. Each guide links to `/docs/{slug}`.

- [ ] **Step 3: Create docs/[slug]/page.tsx**

Dynamic route that looks up guide by slug from `GUIDES` array. Renders title, description, and sections with headings, content paragraphs, and code blocks. Returns 404 for unknown slugs using `notFound()` from `next/navigation`.

Use `generateStaticParams()` to pre-render all guide pages at build time.

- [ ] **Step 4: Commit**

```bash
git add web/developer-portal/lib/guides.ts \
  web/developer-portal/app/docs/page.tsx \
  web/developer-portal/app/docs/\[slug\]/page.tsx
git commit -m "feat(developer-portal): docs index and guide pages with static content"
```

---

## Chunk 3: API Reference

### Task 9: API Reference Engine

The centerpiece — three-panel Stripe-style API reference.

**Files:**
- Create: `web/developer-portal/lib/apiReference.ts` (endpoint catalog data)
- Create: `web/developer-portal/components/CodeBlock.tsx`
- Create: `web/developer-portal/components/ApiReferencePanel.tsx`
- Rewrite: `web/developer-portal/app/api-reference/page.tsx`

- [ ] **Step 1: Create CodeBlock component**

Tabbed code viewer supporting cURL, Node (TypeScript), and Python. Each tab shows a `<pre><code>` block with monospace font and copy-to-clipboard button. Uses JetBrains Mono. CSS-based syntax highlighting (keyword colors for strings, comments, keywords).

- [ ] **Step 2: Create API reference data file**

```typescript
// web/developer-portal/lib/apiReference.ts

export interface ApiEndpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  title: string;
  description: string;
  parameters?: Array<{
    name: string;
    in: 'path' | 'query' | 'body';
    type: string;
    required: boolean;
    description: string;
  }>;
  requestBody?: {
    fields: Array<{
      name: string;
      type: string;
      required: boolean;
      description: string;
    }>;
  };
  responses: Array<{
    status: number;
    description: string;
    example: string; // JSON string
  }>;
  codeExamples: {
    curl: string;
    node: string;
    python: string;
  };
}

export interface ApiCategory {
  id: string;
  title: string;
  description: string;
  endpoints: ApiEndpoint[];
}

export const API_CATEGORIES: ApiCategory[] = [
  {
    id: 'authentication',
    title: 'Authentication',
    description: 'Login, token management, and session handling',
    endpoints: [
      {
        method: 'POST',
        path: '/v1/auth/login',
        title: 'Login',
        description: 'Authenticate with email/ID and password. Returns JWT access and refresh tokens.',
        requestBody: {
          fields: [
            { name: 'identifier', type: 'string', required: true, description: 'Person ID or email address' },
            { name: 'password', type: 'string', required: true, description: 'Account password' },
          ],
        },
        responses: [
          {
            status: 200,
            description: 'Authentication successful',
            example: JSON.stringify({ ok: true, data: { token: 'eyJ...', refresh_token: 'eyJ...', expires_in: 3600, actor: { actor_person_id: 'person_abc', full_name: 'Jane Developer' } } }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"identifier": "dev@example.com", "password": "..."}'`,
          node: `import { api } from '@arc/sdk';

const { token, actor } = await api.auth.login('dev@example.com', '...');
console.log('Logged in as', actor.full_name);`,
          python: `from arc_sdk import ArcClient

client = ArcClient()
auth = client.auth.login("dev@example.com", "...")
print(f"Logged in as {auth.actor.full_name}")`,
        },
      },
    ],
  },
  {
    id: 'master-assets',
    title: 'Master Assets',
    description: 'Canonical artwork records with metadata, trust status, and provenance',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/masters/:master_id',
        title: 'Get Master Asset',
        description: 'Retrieve a canonical master asset by ID including metadata, trust status, and provenance chain.',
        parameters: [
          { name: 'master_id', in: 'path', type: 'string', required: true, description: 'UUID of the master asset' },
        ],
        responses: [
          {
            status: 200,
            description: 'Master asset found',
            example: JSON.stringify({ ok: true, data: { master_id: 'mst_abc123', title: 'Sunset Over Mountains', state: 'activated', creator_person_id: 'person_xyz', fingerprint_hash: 'sha256:...', created_at: '2026-01-15T10:30:00Z' } }, null, 2),
          },
          { status: 404, description: 'Master asset not found', example: JSON.stringify({ ok: false, error: 'Master asset not found' }, null, 2) },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/masters/mst_abc123 \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const asset = await request('/masters/mst_abc123');
console.log(asset.title, asset.state);`,
          python: `asset = client.masters.get("mst_abc123")
print(asset.title, asset.state)`,
        },
      },
    ],
  },
  {
    id: 'licensing',
    title: 'Licensing',
    description: 'License agreements, client management, and usage tracking',
    endpoints: [
      {
        method: 'POST',
        path: '/v1/licensing/deals',
        title: 'Create Licensing Deal',
        description: 'Create a new licensing deal draft for the approval workflow.',
        requestBody: {
          fields: [
            { name: 'master_id', type: 'string', required: true, description: 'Master asset to license' },
            { name: 'licensee_id', type: 'string', required: true, description: 'Person/org receiving the license' },
            { name: 'license_type', type: 'string', required: true, description: 'Type of license (commercial, editorial, personal)' },
          ],
        },
        responses: [
          { status: 201, description: 'Deal created', example: JSON.stringify({ ok: true, data: { deal_id: 'deal_xyz', status: 'draft' } }, null, 2) },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/licensing/deals \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{"master_id": "mst_abc", "licensee_id": "person_xyz", "license_type": "commercial"}'`,
          node: `const deal = await request('/licensing/deals', {
  method: 'POST',
  body: { master_id: 'mst_abc', licensee_id: 'person_xyz', license_type: 'commercial' },
});`,
          python: `deal = client.licensing.create_deal(
    master_id="mst_abc",
    licensee_id="person_xyz",
    license_type="commercial"
)`,
        },
      },
    ],
  },
  {
    id: 'marketplace',
    title: 'Marketplace',
    description: 'Search, discover, and purchase artwork',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/marketplace/search',
        title: 'Search Marketplace',
        description: 'Full-text search across listed artworks with filters.',
        parameters: [
          { name: 'q', in: 'query', type: 'string', required: false, description: 'Search query' },
          { name: 'medium', in: 'query', type: 'string', required: false, description: 'Filter by medium' },
          { name: 'min_price', in: 'query', type: 'number', required: false, description: 'Minimum price in USD' },
          { name: 'max_price', in: 'query', type: 'number', required: false, description: 'Maximum price in USD' },
        ],
        responses: [
          { status: 200, description: 'Search results', example: JSON.stringify({ ok: true, data: [{ listing_id: 'lst_abc', title: 'Sunset', price_usd: 250 }], pagination: { total: 42, page: 1, per_page: 20 } }, null, 2) },
        ],
        codeExamples: {
          curl: `curl "https://api.arc.io/v1/marketplace/search?q=landscape&medium=photography" \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const results = await request('/marketplace/search?q=landscape&medium=photography');`,
          python: `results = client.marketplace.search(q="landscape", medium="photography")`,
        },
      },
    ],
  },
  {
    id: 'webhooks',
    title: 'Webhooks',
    description: 'Event subscriptions and delivery management',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/api/webhooks/events/types',
        title: 'List Event Types',
        description: 'Get all available webhook event types with descriptions and payload schemas.',
        responses: [
          { status: 200, description: 'Event types list', example: JSON.stringify({ success: true, data: [{ event_type: 'artwork.created', category: 'artwork', description: 'New artwork published' }] }, null, 2) },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/api/webhooks/events/types \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const types = await devApi.getEventTypes();`,
          python: `types = client.webhooks.list_event_types()`,
        },
      },
    ],
  },
  {
    id: 'blockchain',
    title: 'Blockchain',
    description: 'NFT minting, token status, and on-chain verification',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/blockchain/status',
        title: 'Blockchain Status',
        description: 'Check blockchain network connectivity and gas metrics.',
        responses: [
          { status: 200, description: 'Blockchain health', example: JSON.stringify({ ok: true, data: { connected: true, block_height: 19234567, gas_gwei: 12 } }, null, 2) },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/blockchain/status`,
          node: `const status = await request('/blockchain/status', { public: true });`,
          python: `status = client.blockchain.status()`,
        },
      },
    ],
  },
];

export function getAllEndpoints(): ApiEndpoint[] {
  return API_CATEGORIES.flatMap(c => c.endpoints);
}

export function getCategoryById(id: string): ApiCategory | undefined {
  return API_CATEGORIES.find(c => c.id === id);
}
```

Note to implementer: This is a starter set. Add more endpoints from the route map as needed to cover the full API surface. Each category should have 3-8 endpoints for a comprehensive reference.

- [ ] **Step 3: Create ApiReferencePanel component**

Three-panel layout:
- Left panel (w-64): scrollable endpoint list grouped by category. Each endpoint shows method badge (color-coded: GET=green, POST=blue, PATCH=yellow, DELETE=red) + path. Clicking selects it.
- Center panel (flex-1): selected endpoint detail — title, description, parameters table, request body fields, response status codes with example JSON.
- Right panel (w-80): CodeBlock component showing cURL/Node/Python tabs for the selected endpoint.

State: `selectedEndpoint` controlled by URL hash or React state. Default to first endpoint.

- [ ] **Step 4: Rewrite api-reference/page.tsx**

```typescript
// web/developer-portal/app/api-reference/page.tsx
import { ApiReferencePanel } from '../../components/ApiReferencePanel';
import { API_CATEGORIES } from '../../lib/apiReference';

export default function ApiReferencePage() {
  return <ApiReferencePanel categories={API_CATEGORIES} />;
}
```

- [ ] **Step 5: Verify three-panel layout renders correctly**

Run dev server and check that:
- Left panel scrolls independently
- Clicking an endpoint updates center + right panels
- Code tabs switch between cURL/Node/Python
- Method badges have correct colors
- Mobile: panels stack vertically

- [ ] **Step 6: Commit**

```bash
git add web/developer-portal/lib/apiReference.ts \
  web/developer-portal/components/CodeBlock.tsx \
  web/developer-portal/components/ApiReferencePanel.tsx \
  web/developer-portal/app/api-reference/page.tsx
git commit -m "feat(developer-portal): three-panel Stripe-style API reference"
```

---

## Chunk 4: Authenticated Pages — Onboarding & Dashboard

### Task 10: Onboarding Wizard

**Files:**
- Create: `web/developer-portal/app/onboarding/page.tsx`
- Create: `web/developer-portal/components/OnboardingWizard.tsx`

- [ ] **Step 1: Create OnboardingWizard component**

Full-page centered wizard with 5 steps:
1. **Create API Key** — form with key name input, type toggle (test/live). On submit, calls `devApi.createKey()`. Shows the raw key in a highlighted box with copy button + warning.
2. **Make First Request** — shows a pre-filled curl command using the key just created. "I've made my first request" button.
3. **Set Up Webhook** — URL input + event type checkboxes. Calls `devApi.createWebhook()`.
4. **Install SDK** — tab selector (TypeScript/Python) with install command + copy button. "I've installed the SDK" button.
5. **Choose Plan** — plan cards (Free highlighted as current). Links to `/subscription` for upgrade.

Progress bar at top. Steps unlock sequentially. Completed steps show checkmark. "Skip" link on each step. On all 5 complete → redirect to `/dashboard`.

Fetch current progress via `devApi.getOnboarding()` on mount to resume where they left off.

- [ ] **Step 2: Create onboarding page**

```typescript
// web/developer-portal/app/onboarding/page.tsx
'use client';
import { OnboardingWizard } from '../../components/OnboardingWizard';
export default function OnboardingPage() {
  return <OnboardingWizard />;
}
```

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/app/onboarding/page.tsx \
  web/developer-portal/components/OnboardingWizard.tsx
git commit -m "feat(developer-portal): 5-step onboarding wizard"
```

---

### Task 11: Dashboard Overview

**Files:**
- Create: `web/developer-portal/app/dashboard/page.tsx`
- Create: `web/developer-portal/components/UsageChart.tsx`
- Create: `web/developer-portal/hooks/useDeveloper.ts`

- [ ] **Step 1: Create useDeveloper hook**

Custom hook that resolves the current user's developer account. The backend `getDeveloper` expects a `developer_id` (not `person_id`), so the hook stores the `developer_id` in localStorage after first creation/lookup. On mount, it checks localStorage first; if not found, it uses the dashboard endpoint which can be queried.

**Important:** The backend has no "lookup developer by user_id" endpoint. The `developer_id` is returned when creating an account (`POST /api/developers`) and must be stored client-side. The hook checks localStorage for a cached `developer_id`, falling back to redirect to onboarding if not found.

```typescript
// web/developer-portal/hooks/useDeveloper.ts
'use client';
import { useState, useEffect } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { devApi } from '../lib/api';
import type { DeveloperAccount } from '../lib/types';

const DEV_ID_KEY = 'arc_developer_id';

export function useDeveloper() {
  const { actor } = useAuth();
  const router = useRouter();
  const [developer, setDeveloper] = useState<DeveloperAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!actor) return;
    const storedDevId = localStorage.getItem(DEV_ID_KEY);
    if (!storedDevId) {
      // No developer account known — redirect to onboarding
      setIsLoading(false);
      router.replace('/onboarding');
      return;
    }
    devApi.getDeveloper(storedDevId)
      .then(dev => {
        if (!dev || dev.account_status === 'suspended') {
          localStorage.removeItem(DEV_ID_KEY);
          router.replace('/onboarding');
          return;
        }
        setDeveloper(dev);
      })
      .catch(() => {
        localStorage.removeItem(DEV_ID_KEY);
        router.replace('/onboarding');
      })
      .finally(() => setIsLoading(false));
  }, [actor, router]);

  return { developer, isLoading };
}

/** Call after creating a developer account to store the ID for future lookups */
export function storeDeveloperId(developerId: string) {
  localStorage.setItem(DEV_ID_KEY, developerId);
}

/** Clear stored developer ID (on logout) */
export function clearDeveloperId() {
  localStorage.removeItem(DEV_ID_KEY);
}
```

- [ ] **Step 2: Create UsageChart component**

Recharts `AreaChart` showing request volume over time. Accepts `data` prop with `{ date: string; requests: number }[]`. Uses arc color tokens (arc-info for fill, arc-border-1 for grid).

- [ ] **Step 3: Create dashboard page**

Fetches `devApi.getDashboard(developerId)` and renders:
- Page header: "Dashboard" + developer company name
- Onboarding banner (if < 100% complete) — progress bar with step pills, dismissable
- KPI row (4 cards): Total Requests, Success Rate, Avg Latency, Quota Used
- Usage chart (last 7 days or current month data)
- Quick actions row: "+ Create API Key", "Add Webhook", "View Docs"
- Rate limit status badge

Uses shared `KpiCard`, `Card`, `Button`, `Skeleton` components.

- [ ] **Step 4: Commit**

```bash
git add web/developer-portal/app/dashboard/page.tsx \
  web/developer-portal/components/UsageChart.tsx \
  web/developer-portal/hooks/useDeveloper.ts
git commit -m "feat(developer-portal): dashboard overview with KPIs and usage chart"
```

---

### Task 12: Usage & Analytics Page

**Files:**
- Create: `web/developer-portal/app/dashboard/analytics/page.tsx`

- [ ] **Step 1: Create analytics page**

Fetches current + historical usage via `devApi.getCurrentUsage()` and `devApi.getMonthlyUsage()` for past 6 months. Renders:
- Month selector (dropdown or tabs for last 6 months)
- Usage breakdown cards: Total Requests, Successful (2xx), Failed (4xx/5xx), Bandwidth
- Quota usage bar with percentage + remaining count. Yellow at 80%, red at 95%.
- Overage section (if overage_requests > 0): overage count + cost
- Monthly comparison chart (BarChart with 6 months)
- Average response time trend (LineChart)

Uses shared `BarChart`, `LineChart`, `KpiCard`, `Card` components.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/dashboard/analytics/page.tsx
git commit -m "feat(developer-portal): usage analytics page with charts"
```

---

## Chunk 5: Authenticated Pages — Management

### Task 13: API Keys Page

**Files:**
- Create: `web/developer-portal/app/keys/page.tsx`
- Create: `web/developer-portal/components/KeyCreationDialog.tsx`

- [ ] **Step 1: Create KeyCreationDialog component**

Modal dialog (uses shared `Dialog`) for creating API keys:
- Key name input (required)
- Key type toggle: Test / Live (default: test)
- Scopes multi-select (optional)
- "Create Key" button → calls `devApi.createKey()`
- On success: shows the raw API key in a highlighted monospace box with:
  - Copy button (copies to clipboard)
  - Warning text: "Save this key now. It won't be shown again."
  - "Done" button closes dialog and refreshes list

- [ ] **Step 2: Create API Keys page**

Fetches `devApi.listKeys(developerId)`. Renders:
- Page header: "API Keys" + "Create API Key" button (opens KeyCreationDialog)
- Empty state if no keys: card with "Create your first API key to start making requests" + CTA
- Keys table (DataTable) with columns:
  - Name
  - Key (prefix + last 4: `arc_live_...a1b2`)
  - Type badge (Live = green, Test = blue)
  - Scopes (comma-separated or "Full access")
  - Last Used (relative time or "Never")
  - Created (date)
  - Actions: Revoke button (opens ConfirmDialog → calls `devApi.revokeKey()`)
- Revoked keys shown with strikethrough + "Revoked" badge, sorted to bottom

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/app/keys/page.tsx \
  web/developer-portal/components/KeyCreationDialog.tsx
git commit -m "feat(developer-portal): API keys page with create/revoke"
```

---

### Task 14: Webhooks Management Page

**Files:**
- Create: `web/developer-portal/app/webhooks/manage/page.tsx`
- Create: `web/developer-portal/components/WebhookEventPicker.tsx`

- [ ] **Step 1: Create WebhookEventPicker component**

Fetches event types from `devApi.getEventTypes()`. Renders checkboxes grouped by category (Artwork, Marketplace, Licensing, Blockchain, ARC TV). Each checkbox shows event name + description. "Select All" toggle per category. Returns selected event type strings.

- [ ] **Step 2: Create webhooks management page**

Fetches `devApi.listWebhooks(developerId)`. Renders:
- Page header: "Webhooks" + "Add Endpoint" button
- Empty state if no webhooks: card with CTA
- Webhooks list (cards, not table — each webhook gets a card):
  - URL (monospace)
  - Status badge (Active / Inactive)
  - Subscribed events as pills
  - Failure count (if > 0, warning badge)
  - Last success / last failure timestamps
  - Actions: Delete (ConfirmDialog)
- "Add Endpoint" opens a form section (inline or dialog):
  - URL input (required)
  - Description input (optional)
  - WebhookEventPicker for event selection
  - "Create Webhook" button → calls `devApi.createWebhook()`
  - On success: shows signing secret once with copy button + warning

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/app/webhooks/manage/page.tsx \
  web/developer-portal/components/WebhookEventPicker.tsx
git commit -m "feat(developer-portal): webhooks management with event picker"
```

---

### Task 15: Subscription & Billing Page

**Files:**
- Create: `web/developer-portal/app/subscription/page.tsx`

- [ ] **Step 1: Create subscription page**

Fetches `devApi.getPlans()` and `devApi.getSubscription(developerId)`. Renders:
- Current plan card (if subscribed): plan name, billing interval, period dates, status badge
- Plan comparison grid: all 4 plans side by side with:
  - Name + price (monthly/annual toggle)
  - Monthly quota
  - Rate limit
  - Max API keys
  - Support level
  - Features list
  - Current plan highlighted with gold border
  - Upgrade/downgrade buttons on non-current plans
- Upgrade calls `devApi.createSubscription()` with selected plan + billing interval
- Billing interval toggle (monthly/annual) with annual discount shown

Uses shared `Card`, `Button`, `Tabs` components.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/subscription/page.tsx
git commit -m "feat(developer-portal): subscription and billing page"
```

---

### Task 16: Support Tickets

**Files:**
- Create: `web/developer-portal/app/support/page.tsx`
- Create: `web/developer-portal/app/support/[ticketId]/page.tsx`

- [ ] **Step 1: Create support tickets list page**

Fetches `devApi.listTickets(developerId)`. Renders:
- Page header: "Support" + "New Ticket" button
- Filter tabs: All, Open, In Progress, Resolved, Closed
- Empty state if no tickets: card with "Need help? Open a ticket" + CTA
- Tickets table (DataTable):
  - Subject (link to detail page)
  - Category badge
  - Priority badge (color-coded: urgent=red, high=orange, normal=blue, low=gray)
  - Status badge (open=blue, in_progress=yellow, waiting=orange, resolved=green, closed=gray)
  - Created date
- "New Ticket" opens inline form or dialog:
  - Subject input (required)
  - Description textarea (required)
  - Category select: API, Billing, Technical, Feature Request, Bug Report
  - Priority select: Low, Normal, High, Urgent
  - "Submit" → calls `devApi.createTicket()`

- [ ] **Step 2: Create ticket detail page**

Fetches `devApi.getTicket(ticketId)`. Renders:
- Back link to `/support`
- Ticket header: subject, status badge, priority badge, created date
- Description section
- Status update buttons (if open/in_progress): Mark Resolved, Close
- Note: message thread is display-only since `support_ticket_messages` has no GET endpoint wired — show ticket description as the initial message

- [ ] **Step 3: Commit**

```bash
git add web/developer-portal/app/support/page.tsx \
  web/developer-portal/app/support/\[ticketId\]/page.tsx
git commit -m "feat(developer-portal): support tickets with list and detail views"
```

---

### Task 17: Settings Page

**Files:**
- Create: `web/developer-portal/app/settings/page.tsx`

- [ ] **Step 1: Create settings page**

Fetches `devApi.getDeveloper(developerId)`. Renders:
- Page header: "Account Settings"
- Profile section (read-only cards):
  - Developer ID (monospace, copyable)
  - Company Name (or "Not set")
  - Website (or "Not set")
  - Developer Type badge (Individual / Startup / Enterprise)
  - Account Status badge
  - Member Since date
- Current Tier section:
  - Current tier badge with description
  - "Change Plan" link to `/subscription`
- Danger Zone section (collapsed by default):
  - Red-bordered card: "This action cannot be undone"
  - Note: Account suspension is admin-only (no self-service suspend button)

Uses shared `Card`, `StatusBadge`, `Button` components.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/settings/page.tsx
git commit -m "feat(developer-portal): settings page with profile display"
```

---

## Chunk 6: Polish & Verification

### Task 18: Loading States

**Files:**
- Create: `web/developer-portal/app/dashboard/loading.tsx`
- Create: `web/developer-portal/app/keys/loading.tsx`
- Create: `web/developer-portal/app/webhooks/manage/loading.tsx`
- Create: `web/developer-portal/app/subscription/loading.tsx`
- Create: `web/developer-portal/app/support/loading.tsx`
- Create: `web/developer-portal/app/settings/loading.tsx`
- Create: `web/developer-portal/app/dashboard/analytics/loading.tsx`
- Create: `web/developer-portal/app/onboarding/loading.tsx`
- Create: `web/developer-portal/app/login/loading.tsx`

- [ ] **Step 1: Create loading.tsx for all authenticated pages**

Each loading.tsx exports a default component using shared skeleton components:

```typescript
// Pattern for all loading pages
import { SkeletonKpiRow, SkeletonTable } from '@arc/shared/components';

export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-48 rounded bg-arc-bg-2 animate-pulse" />
      <SkeletonKpiRow count={4} />
      <SkeletonTable rows={5} cols={4} />
    </div>
  );
}
```

Customize per page: dashboard uses KPI row + chart skeleton, keys uses table, webhooks uses card skeletons, etc.

- [ ] **Step 2: Commit**

```bash
git add web/developer-portal/app/*/loading.tsx web/developer-portal/app/dashboard/analytics/loading.tsx web/developer-portal/app/support/\[ticketId\]/loading.tsx
git commit -m "feat(developer-portal): add loading skeletons for all pages"
```

---

### Task 19: Build Verification & Type Check

- [ ] **Step 1: Run type check**

Run: `cd web && npx -w developer-portal tsc --noEmit 2>&1 | head -50`

Fix any TypeScript errors.

- [ ] **Step 2: Run build**

Run: `cd web && npx -w developer-portal next build 2>&1 | tail -30`

Fix any build errors.

- [ ] **Step 3: Run lint**

Run: `cd web && npx -w developer-portal eslint . 2>&1 | head -30`

Fix any lint errors.

- [ ] **Step 4: Manual smoke test**

Start dev server: `cd web && npx -w developer-portal next dev -p 4100`

Verify:
1. Public pages render without auth: `/`, `/docs`, `/api-reference`, `/sdks`, `/webhooks`, `/status`, `/pricing`
2. Login page renders at `/login`
3. After login, sidebar appears and `/dashboard` loads
4. All sidebar links navigate correctly
5. API keys CRUD works (create, copy, revoke)
6. Webhook create works with event picker
7. Support ticket create works

- [ ] **Step 5: Final commit**

```bash
git add -A web/developer-portal/
git commit -m "feat(developer-portal): complete portal rebuild — build verified"
```

---

## Summary

| Chunk | Tasks | Pages Created/Rebuilt |
|-------|-------|----------------------|
| 1: Foundation | 1-2 | layout, login |
| 2: Public Pages | 3-8 | landing, pricing, status, SDKs, webhooks docs, docs index, docs/[slug] |
| 3: API Reference | 9 | api-reference (three-panel) |
| 4: Onboarding & Dashboard | 10-12 | onboarding, dashboard, analytics |
| 5: Management Pages | 13-17 | keys, webhooks/manage, subscription, support, support/[id], settings |
| 6: Polish | 18-19 | loading states, verification |

**Total: 19 tasks, 17 pages, 9 new components, ~20 files created/rewritten**
