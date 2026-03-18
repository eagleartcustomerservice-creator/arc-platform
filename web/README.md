# ARC-Core Web Portals

Four role-based frontends, sharing a common component library and API client.

## Structure

```
web/
  package.json          # Workspace root (npm workspaces)
  tsconfig.base.json    # Shared TypeScript config
  shared/               # Shared code across all portals
    components/         # Button, Card, StatusBadge, LoadingSpinner
    hooks/              # useAuth, useApi, useMutation
    lib/                # api-client.ts, types.ts (typed API envelope)
  marketplace/          # Customer-facing marketplace (port 3100)
    app/                # Next.js App Router
  artist-portal/        # Artist dashboard & management (port 3200)
    app/
  admin/                # Admin / Control Tower (port 3300)
    app/
  lab-console/          # Lab technician & fulfillment (port 3400)
    app/
```

## Portals

| Portal | Port | Audience | Key Screens |
|--------|------|----------|-------------|
| **Marketplace** | 3100 | Collectors, buyers | Browse, search, cart, checkout, verify certificate |
| **Artist Portal** | 3200 | Artists, creators | Dashboard, works, editions, earnings, provenance |
| **Admin** | 3300 | Platform operators | Control tower, masters, tokens, financials, health |
| **Lab Console** | 3400 | Lab techs, fulfillment | Print queue, QC, shipping, fulfillment pipeline |

## Getting Started

```bash
# From web/ directory
npm install
npm run dev          # Starts all portals concurrently
npm run dev:market   # Marketplace only (port 3100)
npm run dev:artist   # Artist portal only (port 3200)
npm run dev:admin    # Admin only (port 3300)
npm run dev:lab      # Lab console only (port 3400)
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3000` | Arc-core backend URL |

## Tech Stack

- **Framework**: Next.js 15 (App Router, React 19)
- **Styling**: Tailwind CSS v4
- **Auth**: JWT via shared `useAuth` hook (localStorage persistence, auto-refresh)
- **API**: Typed fetch client (`@arc/shared/lib/api-client`) with 401 auto-retry
- **Build**: `output: 'standalone'` for Docker-optimized deployments
- **Monorepo**: npm workspaces, `transpilePackages` for `@arc/shared`

## Shared Library

### API Client (`@arc/shared/lib/api-client`)

Typed client covering all arc-core endpoints. Auto-refreshes JWT on 401.

```typescript
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: 'http://localhost:3000' });

const listings = await api.marketplace.search({ q: 'landscape', tier: 'limited' });
const master = await api.masters.get('master-id');
const health = await api.health.ready();
```

### Hooks (`@arc/shared/hooks/*`)

- `useAuth()` - Login/logout, actor state, token persistence
- `useApi(fetcher, deps)` - Data fetching with loading/error state
- `useMutation(mutator)` - POST/PATCH/DELETE with loading/error/data state

### Components (`@arc/shared/components/*`)

- `Button` - Primary/secondary/danger/ghost variants, loading spinner
- `Card`, `CardHeader`, `CardTitle` - Content containers
- `StatusBadge` - Color-coded status pills
- `LoadingSpinner`, `FullPageLoader` - Loading indicators
