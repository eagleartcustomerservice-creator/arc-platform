# Portal Matrix Stabilization

## Objective
Provide a clear handoff for the portal stabilization work: identify which portals still rely on placeholder data, confirm the dev + smoke-gate scripts cover every surface, and list the immediate QA/engineering steps that must land before we lock the system.

## High-Value Portal Flows
| Flow | Route(s) | Key components | Current gaps | Source files |
| --- | --- | --- | --- | --- |
| Secondary Marketplace | `/collection`, `/marketplace` (ARC marketplace & ARC Admin) | `MarketplaceMetrics`, `TradingInterface`, `OrderBookPanel`, `UserOrdersPanel` | Trading panels render but need live feed from `/marketplace/orders`, price badge wiring, and nav entry verification across `web/marketplace` + `web/arc-portal/marketplace/page.tsx` | `web/marketplace/app/collection/page.tsx`, `web/arc-portal/app/marketplace/page.tsx`, `web/arc-portal/components/marketplace/*` |
| Fractional ownership + governance | `/fractional-ownership`, `/governance` (ARC Admin) | Listings grid, `ActiveProposalsPanel`, `GovernanceMetrics`, `VotingPowerDistribution` | DAO panels still read placeholder metrics (e.g., `participation_pct`, `voting_end`). Need to hook `ActiveProposalsPanel` and related cards to `/ops/fractional-governance` endpoints and remove fallbacks before QA sign-off. | `web/arc-portal/app/fractional-ownership/page.tsx`, `web/arc-portal/app/governance/page.tsx`, `web/arc-portal/components/governance/*`, `web/arc-portal/components/fractional-ownership/*` |
| Exhibition loans | `/exhibition-loans` (ARC Admin) | `LoanRevenueMetrics`, `LoanApplicationsDashboard`, `ActiveLoansPanel`, `ShareholderVotingPanel` | UI ready, but action buttons / voting widgets must talk to live loan APIs and show real incidents. Confirm components call `/exhibition-loans` ops endpoints and propagate to blockchain anchors. | `web/arc-portal/app/exhibition-loans/page.tsx`, `web/arc-portal/components/exhibition-loans/*` |
| CMS sessions | `/cms/sessions`, `/cms/sessions/[id]` | `CmsSessionsTable`, `CmsSessionDetail`, JSON + export spec UI | Table/detail exist, but verify data is streamed from `admin/cms/sessions`. Ensure JSON view + export form use real session IDs and the detail page shows actual pipeline metadata. | `web/arc-portal/app/cms/sessions/page.tsx`, `web/arc-portal/app/cms/sessions/[id]/page.tsx`, `web/arc-portal/components/cms/*` |
| Chain registry | `/chain-registry` | `ChainRegistryDashboard` (tabular list + edit form) | CRUD UI hooks into `/admin/efos/chain-networks` already, but QA must hit refresh/edit/disable/update flows to prove API integration. | `web/arc-portal/app/chain-registry/page.tsx`, `web/arc-portal/components/chain-registry/ChainRegistryDashboard.tsx` |

## Dev Matrix Coverage
- `npm run dev` (root) runs `npm --prefix web run dev`; inside `web/package.json` the `dev` script runs `concurrently` across every workspace (`admin`, `marketplace`, `artist-portal`, `arc-portal`, `developer-portal`, `chroma-portal`, `chroma`, `eagle-portal`, `eagle-customer`, `eagle-public`, `public-portal`).
- `scripts/dev-all.mjs` builds the API, kills stale ports, and launches the API plus all portals (`marketplace`, `artist`, `arc`, `public`, `admin`, `developer`, `chroma`, `chromaPub`, `eagle`, `eagleCust`, `eaglePub`). This is the go-to stabilization entry point for gate runs.
- `scripts/smoke-portals.mjs` (wired via `npm run smoke:portals`) already hits every portal homepage and the QA-critical routes (e.g., `/collection`, `/fractional-ownership`, `/governance`, `/exhibition-loans`, `/cms/sessions`, `/chain-registry`). Keep this list synchronized when new portals land.

## Next Steps (aligns with requested work list)
1. Ship the stabilization PR: ensure `scripts/dev-all.mjs`, `web/package.json`, and any new portal dev commands compile, lint, and type-check cleanly. Lock the portal matrix by pinning versions and recording the gate-run outputs.
2. Run `npm run dev:full` (or `npm run dev` + smoke script) before the QA sweep. Execute `npm run smoke:portals` and capture pass/fail for each flow in `docs/QA-PORTAL-FLOWS.md` (or the relevant feature doc).
3. Fix the “looks done but not truly done” areas first—especially any governance panels still showing placeholder numbers. Ensure `ActiveProposalsPanel` (and friends) fetch actual voting data; log missing fields (e.g., `participation_pct`, `voting_end`, `voting_start`) if the backend still omits them.
4. Harden auth/permissions/error handling across the new pages by exercising `web/arc-portal/lib/api-client.ts`, shared hooks like `web/shared/hooks/useApi.ts`, and verifying errors surface to the UI gracefully.
5. Add smoke tests (or extend `scripts/smoke-portals.mjs`) to cover every portal homepage + key critical routes. Ensure the script runs during gate jobs so regressions are caught automatically.
6. Freeze feature sprawl for the next sprint; after the stabilization pass, resume with the polish/performance phase—bundle budgets (`web/scripts/gate-bundle-budgets.mjs`), empty/loading/error states, role-based UX tweaks, and any outstanding route-specific performance tweaks.

## Handoff Notes
- Keep `docs/QA-PORTAL-FLOWS.md` updated with the exact URLs and QA steps for each flow; note blockers (e.g., governance panels missing `participation_pct`).
- Any new portal route must be added to `web/scripts/smoke-portals.mjs` and the concurrent `dev`/`dev-all` run (plus environment gating scripts) before calling the system “locked”.
- Record outcomes from the focused QA sweep (items 2 & 3 above) back into this doc or the relevant feature guide to close the loop for the stabilization PR.
