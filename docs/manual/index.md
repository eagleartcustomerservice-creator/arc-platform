# ARC Platform Master Manual

**Version:** 1.0 (in progress)
**Spec:** `docs/superpowers/specs/2026-04-05-arc-master-manual-design.md`

---

## Session Protocol

Each writing session:
1. Find the next chapter with status `[ ]` in the table below
2. Read the relevant source code before writing (portal pages, routes, services)
3. Copy `_template.md` into the chapter file and complete all 9 sections
4. Commit the chapter
5. Change status from `[ ]` to `[x]` in this table and commit

Status key: `[ ]` not started · `[~]` in progress · `[x]` complete

**Writing order:** Part 0 → Part 5 → Part 1 → Part 2 → Part 3 → Part 4 → Part 6 → Part 7

---

## Progress Table

> ⚠️ The build script (`build/build-packages.mjs`) reads this table.
> Keep chapter paths and status markers accurate.

### Part 0 — Platform Overview

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 01 | Platform Overview | `part-0-overview/ch-01-platform-overview.md` |
| `[x]` | 02 | Architecture | `part-0-overview/ch-02-architecture.md` |
| `[x]` | 03 | Auth & Permissions | `part-0-overview/ch-03-auth-and-permissions.md` |

### Part 1 — Community

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 04 | Marketplace | `part-1-community/ch-04-marketplace.md` |
| `[x]` | 05 | Creator Portal | `part-1-community/ch-05-creator-portal.md` |
| `[x]` | 06 | ARC Community | `part-1-community/ch-06-arc-community.md` |

### Part 2 — Production

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 07 | Eagle Production | `part-2-production/ch-07-eagle-production.md` |
| `[x]` | 08 | Eagle Merch | `part-2-production/ch-08-eagle-merch.md` |
| `[x]` | 09 | Eagle Customer | `part-2-production/ch-09-eagle-customer.md` |
| `[x]` | 10 | Eagle Print | `part-2-production/ch-10-eagle-print.md` |
| `[x]` | 11 | EFOS Sublimation Pipeline | `part-2-production/ch-11-efos-sublimation-pipeline.md` |

### Part 3 — Creative

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 12 | Chroma Public | `part-3-creative/ch-12-chroma-public.md` |
| `[x]` | 13 | CMS Studio | `part-3-creative/ch-13-cms-studio.md` |
| `[x]` | 14 | CMA Artist | `part-3-creative/ch-14-cma-artist.md` |
| `[x]` | 15 | Color Engine | `part-3-creative/ch-15-color-engine.md` |

### Part 4 — Governance

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 16 | Trust Center | `part-4-governance/ch-16-trust-center.md` |
| `[x]` | 17 | Licensing Portal | `part-4-governance/ch-17-licensing-portal.md` |
| `[x]` | 18 | Developer Portal | `part-4-governance/ch-18-developer-portal.md` |
| `[x]` | 19 | ARC Exchange | `part-4-governance/ch-19-arc-exchange.md` |
| `[x]` | 20 | Gallery Exchange | `part-4-governance/ch-20-gallery-exchange.md` |

### Part 5 — Cortex

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 21 | Cortex AI Shell | `part-5-cortex/ch-21-cortex-ai-shell.md` |
| `[x]` | 22 | Constellation | `part-5-cortex/ch-22-constellation.md` |
| `[x]` | 23 | PTT System | `part-5-cortex/ch-23-ptt-system.md` |

### Part 6 — Administration

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[x]` | 24 | Infrastructure | `part-6-administration/ch-24-infrastructure.md` |
| `[x]` | 25 | Database Operations | `part-6-administration/ch-25-database-operations.md` |
| `[x]` | 26 | Monitoring & Alerts | `part-6-administration/ch-26-monitoring-and-alerts.md` |
| `[x]` | 27 | Security | `part-6-administration/ch-27-security.md` |
| `[x]` | 28 | Backup & Recovery | `part-6-administration/ch-28-backup-and-recovery.md` |

### Part 7 — Developer Reference

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 29 | API Reference | `part-7-developer/ch-29-api-reference.md` |
| `[ ]` | 30 | Webhooks | `part-7-developer/ch-30-webhooks.md` |
| `[ ]` | 31 | Capabilities & RBAC | `part-7-developer/ch-31-capabilities-and-rbac.md` |
| `[ ]` | 32 | Rate Limits & Quotas | `part-7-developer/ch-32-rate-limits-and-quotas.md` |

---

## Package Bundles

When chapters are complete, run `node docs/manual/build/build-packages.mjs` from the repo root.
Output goes to `docs/manual/dist/` (gitignored).

### Role bundles
| Package | Chapters |
|---------|----------|
| `arc-manual-operator.zip` | 01, 02, 03, 07, 08, 09, 10, 11, 12, 13, 14, 21, 22 |
| `arc-manual-administrator.zip` | 01, 02, 03, 24, 25, 26, 27, 28, 29, 30, 31, 32 |
| `arc-manual-developer.zip` | 01, 03, 29, 30, 31, 32 |
| `arc-manual-artist-creator.zip` | 01, 02, 04, 05, 06, 12, 13, 14, 15 |
| `arc-manual-complete.zip` | 01–32 |
