# ARC Platform Master Manual — Design Spec

**Date:** 2026-04-05
**Status:** Approved

---

## Goal

Produce a comprehensive, consistently structured master manual covering every portal, module, and system in the ARC platform. The manual serves operators, administrators, developers, and new team members. It lives in the repo as Markdown, renders as a web portal, and ships as downloadable print-ready packages.

---

## Audience

| Role | Primary Needs |
|---|---|
| **Operator** | Step-by-step workflows, error resolution, daily-use procedures |
| **Administrator** | Configuration, infrastructure, monitoring, security, migrations |
| **Developer** | API reference, webhooks, capabilities, rate limits, SDK |
| **Artist / Creator** | Creative portal workflows, upload procedures, analytics |
| **New team member** | Architecture overview, mental model, how everything connects |

---

## Book Structure

Eight parts, each mapping to a Constellation cluster or platform concern:

| Part | Title | Chapters |
|---|---|---|
| 0 | Platform Overview | ch-01 Platform Overview, ch-02 Architecture, ch-03 Auth & Permissions |
| 1 | Community | ch-04 Marketplace, ch-05 Creator Portal, ch-06 ARC Community |
| 2 | Production | ch-07 Eagle Production, ch-08 Eagle Merch, ch-09 Eagle Customer, ch-10 Eagle Print, ch-11 EFOS Sublimation Pipeline |
| 3 | Creative | ch-12 Chroma Public, ch-13 CMS Studio, ch-14 CMA Artist, ch-15 Color Engine |
| 4 | Governance | ch-16 Trust Center, ch-17 Licensing Portal, ch-18 Developer Portal, ch-19 ARC Exchange, ch-20 Gallery Exchange |
| 5 | Cortex | ch-21 Cortex AI Shell, ch-22 Constellation, ch-23 PTT System |
| 6 | Administration | ch-24 Infrastructure, ch-25 Database Operations, ch-26 Monitoring & Alerts, ch-27 Security, ch-28 Backup & Recovery |
| 7 | Developer Reference | ch-29 API Reference, ch-30 Webhooks, ch-31 Capabilities & RBAC, ch-32 Rate Limits & Quotas |

**Writing order:** Part 0 → Part 5 → Part 1 → Part 2 → Part 3 → Part 4 → Part 6 → Part 7

Rationale: Part 0 establishes shared vocabulary for all chapters. Part 5 (Cortex) goes second because it is the operator's primary daily interface. Production before Creative — fulfilment workflows are the highest-urgency daily operations. Admin and Developer last — reference material, not daily-use guides.

---

## Chapter Template

Every chapter, whether a portal, module, or system, uses this exact 10-section structure:

```markdown
# Chapter N — [Title]
**Part:** [Part name] | **Cluster:** [Constellation cluster] | **Last updated:** YYYY-MM-DD

---

## 1. Overview
What this portal/module/system is and why it exists.

## 2. Who Uses It
Roles that interact with this system. Required capabilities/permissions.

## 3. Architecture
How it connects to the rest of the platform. Key dependencies (upstream/downstream).
Data flows. Backend services and routes that power it.

## 4. Interface Walkthrough
For UI portals: screen-by-screen description of every view, panel, and control.
For backend modules: endpoint-by-endpoint description of the API surface.

## 5. Key Workflows
Numbered, step-by-step procedures for the most important tasks an operator performs.

## 6. Configuration
Environment variables, admin settings, feature flags, and database-level configuration.

## 7. Error Reference
| Code / Message | Cause | Resolution |
|---|---|---|

## 8. Troubleshooting
Decision trees and known issues. "If X then try Y" format.

## 9. Glossary
Terms specific to this chapter, defined plainly.
```

---

## Directory Structure

```
docs/manual/
  index.md                          Master TOC + chapter progress tracker
  _template.md                      Blank chapter template
  part-0-overview/
    ch-01-platform-overview.md
    ch-02-architecture.md
    ch-03-auth-and-permissions.md
  part-1-community/
    ch-04-marketplace.md
    ch-05-creator-portal.md
    ch-06-arc-community.md
  part-2-production/
    ch-07-eagle-production.md
    ch-08-eagle-merch.md
    ch-09-eagle-customer.md
    ch-10-eagle-print.md
    ch-11-efos-sublimation-pipeline.md
  part-3-creative/
    ch-12-chroma-public.md
    ch-13-cms-studio.md
    ch-14-cma-artist.md
    ch-15-color-engine.md
  part-4-governance/
    ch-16-trust-center.md
    ch-17-licensing-portal.md
    ch-18-developer-portal.md
    ch-19-arc-exchange.md
    ch-20-gallery-exchange.md
  part-5-cortex/
    ch-21-cortex-ai-shell.md
    ch-22-constellation.md
    ch-23-ptt-system.md
  part-6-administration/
    ch-24-infrastructure.md
    ch-25-database-operations.md
    ch-26-monitoring-and-alerts.md
    ch-27-security.md
    ch-28-backup-and-recovery.md
  part-7-developer/
    ch-29-api-reference.md
    ch-30-webhooks.md
    ch-31-capabilities-and-rbac.md
    ch-32-rate-limits-and-quotas.md
  assets/
    images/
    diagrams/
  build/
    build-packages.mjs
    print.css
    chapter-template.html
  dist/                             Generated output — gitignored
```

---

## Output Formats

### 1. Markdown (source)
Version-controlled in `docs/manual/`. Machine-readable. Used as input to all other formats.

### 2. Web Portal
Rendered in `web/docs/` with sidebar navigation mirroring the part/chapter hierarchy, chapter-to-chapter navigation arrows, and a full-text search index. Source is the same Markdown files — no duplication.

### 3. HTML (print-ready)
`build-packages.mjs` converts each chapter Markdown to a standalone HTML file using `chapter-template.html` + `print.css`. The print stylesheet uses:
- 8.5×11 page size with 1" margins (`@page`)
- `page-break-before: always` at each chapter boundary
- Clean serif body font, monospace for code blocks
- Page numbers in footer, chapter title in header
- No navigation chrome — pure document layout

### 4. PDF
Operators open the HTML file in any browser and use File → Print → Save as PDF. No tooling required. Instructions included in each package's README.

### 5. ZIP Packages (three tiers)

**Tier 1 — Individual chapters** (32 ZIPs)
`arc-manual-ch-07-eagle-production.zip` — one chapter, HTML + Markdown

**Tier 2 — Cluster bundles** (8 ZIPs)
`arc-manual-part-2-production.zip` — all chapters in a part, HTML + Markdown + combined print HTML

**Tier 3 — Role bundles** (5 ZIPs)

| Package | Chapters included |
|---|---|
| `arc-manual-operator.zip` | Part 0 + all workflow sections from Parts 1–5 |
| `arc-manual-administrator.zip` | Part 0 + Part 6 + Part 7 |
| `arc-manual-developer.zip` | Part 0 ch-03 + Part 7 |
| `arc-manual-artist-creator.zip` | Part 0 + Part 3 + Part 1 |
| `arc-manual-complete.zip` | All 32 chapters |

All packages include a `README.txt` with instructions for printing and binding as a physical book.

---

## Session Protocol

Each writing session follows this protocol:

1. Open `docs/manual/index.md` — check chapter statuses (`[ ]` not started, `[~]` in progress, `[x]` complete)
2. Identify the next chapter in writing order
3. Read the relevant source code (portal pages, route files, service files) before writing
4. Copy `_template.md`, fill in all 9 sections
5. Commit the chapter
6. Mark `[x]` in `index.md`, commit the index update
7. Run `build-packages.mjs` to verify the chapter renders correctly

The `index.md` progress table doubles as the build manifest — the build script reads it to determine which chapters are complete and eligible for packaging.

---

## Implementation Plan Scope

This spec covers the full manual project. Implementation proceeds in two phases:

**Phase 1 — Infrastructure** (one session)
Set up `docs/manual/` directory, `index.md` progress tracker, `_template.md`, `build/` scripts, and `print.css`. Scaffold all 32 empty chapter files with frontmatter. Wire `web/docs/` portal to read from `docs/manual/`.

**Phase 2 — Chapter writing** (one chapter per session, 32 sessions)
Write chapters in the prescribed order, one per session, committing after each.
