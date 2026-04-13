# ARC Master Manual — Infrastructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the complete `docs/manual/` directory tree, all 32 chapter stubs, the chapter template, the build script that converts completed chapters to HTML + ZIP packages, and a basic `web/docs/` portal that renders chapters in the browser.

**Architecture:** Markdown source lives in `docs/manual/` with one file per chapter. `docs/manual/index.md` is both the human-readable table of contents and the machine-readable build manifest (the build script parses `[x]` markers to find completed chapters). `docs/manual/build/build-packages.mjs` uses `marked` (already in `web/node_modules/`) to convert Markdown → HTML, wraps each chapter in `chapter-template.html` with `print.css` for print-ready output, and bundles ZIPs using the system `zip` command. The `web/docs/` Next.js portal renders the same Markdown source in a browser-navigable sidebar layout.

**Tech Stack:** Node.js ESM, `marked` (web/node_modules/marked), system `zip` command, Next.js 15, React 19, Tailwind CSS, `gray-matter` (already in web/node_modules for frontmatter parsing)

---

## Codebase Context

- Root: `arc-core/` — Fastify backend
- Web monorepo root: `arc-core/web/` — all Next.js portals are npm workspaces here
- `web/node_modules/marked` — available, use with `import { marked } from '../../web/node_modules/marked/src/marked.js'` from the build script, or copy-install to root
- `web/docs/` — directory exists, contains only `web/docs/superpowers/` (plans/specs), no portal yet
- Run build script from repo root: `node docs/manual/build/build-packages.mjs`
- **Never** put generated output under version control — `dist/` is gitignored

---

## File Map

### New files — docs/manual/
| File | Responsibility |
|---|---|
| `docs/manual/index.md` | Master TOC + progress tracker + build manifest |
| `docs/manual/_template.md` | Blank chapter template (copy for each new chapter) |
| `docs/manual/.gitignore` | Ignores `dist/` |
| `docs/manual/part-0-overview/ch-01-platform-overview.md` | Stub |
| `docs/manual/part-0-overview/ch-02-architecture.md` | Stub |
| `docs/manual/part-0-overview/ch-03-auth-and-permissions.md` | Stub |
| `docs/manual/part-1-community/ch-04-marketplace.md` | Stub |
| `docs/manual/part-1-community/ch-05-creator-portal.md` | Stub |
| `docs/manual/part-1-community/ch-06-arc-community.md` | Stub |
| `docs/manual/part-2-production/ch-07-eagle-production.md` | Stub |
| `docs/manual/part-2-production/ch-08-eagle-merch.md` | Stub |
| `docs/manual/part-2-production/ch-09-eagle-customer.md` | Stub |
| `docs/manual/part-2-production/ch-10-eagle-print.md` | Stub |
| `docs/manual/part-2-production/ch-11-efos-sublimation-pipeline.md` | Stub |
| `docs/manual/part-3-creative/ch-12-chroma-public.md` | Stub |
| `docs/manual/part-3-creative/ch-13-cms-studio.md` | Stub |
| `docs/manual/part-3-creative/ch-14-cma-artist.md` | Stub |
| `docs/manual/part-3-creative/ch-15-color-engine.md` | Stub |
| `docs/manual/part-4-governance/ch-16-trust-center.md` | Stub |
| `docs/manual/part-4-governance/ch-17-licensing-portal.md` | Stub |
| `docs/manual/part-4-governance/ch-18-developer-portal.md` | Stub |
| `docs/manual/part-4-governance/ch-19-arc-exchange.md` | Stub |
| `docs/manual/part-4-governance/ch-20-gallery-exchange.md` | Stub |
| `docs/manual/part-5-cortex/ch-21-cortex-ai-shell.md` | Stub |
| `docs/manual/part-5-cortex/ch-22-constellation.md` | Stub |
| `docs/manual/part-5-cortex/ch-23-ptt-system.md` | Stub |
| `docs/manual/part-6-administration/ch-24-infrastructure.md` | Stub |
| `docs/manual/part-6-administration/ch-25-database-operations.md` | Stub |
| `docs/manual/part-6-administration/ch-26-monitoring-and-alerts.md` | Stub |
| `docs/manual/part-6-administration/ch-27-security.md` | Stub |
| `docs/manual/part-6-administration/ch-28-backup-and-recovery.md` | Stub |
| `docs/manual/part-7-developer/ch-29-api-reference.md` | Stub |
| `docs/manual/part-7-developer/ch-30-webhooks.md` | Stub |
| `docs/manual/part-7-developer/ch-31-capabilities-and-rbac.md` | Stub |
| `docs/manual/part-7-developer/ch-32-rate-limits-and-quotas.md` | Stub |
| `docs/manual/assets/images/.gitkeep` | Placeholder |
| `docs/manual/assets/diagrams/.gitkeep` | Placeholder |
| `docs/manual/build/print.css` | Print stylesheet — 8.5×11, book typography |
| `docs/manual/build/chapter-template.html` | HTML wrapper for rendered chapters |
| `docs/manual/build/build-packages.mjs` | Main build script |

### New files — web/docs/ portal
| File | Responsibility |
|---|---|
| `web/docs/package.json` | Next.js 15 workspace package (`@arc/docs`) at port 4500 |
| `web/docs/tsconfig.json` | TypeScript config |
| `web/docs/next.config.ts` | Next.js config — filesystem access to docs/manual/ |
| `web/docs/app/layout.tsx` | Root layout with sidebar |
| `web/docs/app/page.tsx` | Redirects to /manual |
| `web/docs/app/manual/page.tsx` | Manual index page |
| `web/docs/app/manual/[...slug]/page.tsx` | Dynamic chapter renderer |
| `web/docs/lib/chapters.ts` | Reads index.md, builds chapter list and nav tree |

### Modified files
| File | Change |
|---|---|
| `web/package.json` | Add `"docs"` workspace + `dev:docs` / `start:docs` scripts |

---

## Task 1: Scaffold directory tree and all 32 chapter stubs

**Files:**
- Create: all `docs/manual/` directories and files listed above

- [ ] **Step 1.1: Create directories**

```bash
cd /path/to/arc-core  # replace with actual repo root
mkdir -p docs/manual/part-0-overview
mkdir -p docs/manual/part-1-community
mkdir -p docs/manual/part-2-production
mkdir -p docs/manual/part-3-creative
mkdir -p docs/manual/part-4-governance
mkdir -p docs/manual/part-5-cortex
mkdir -p docs/manual/part-6-administration
mkdir -p docs/manual/part-7-developer
mkdir -p docs/manual/assets/images
mkdir -p docs/manual/assets/diagrams
mkdir -p docs/manual/build
```

- [ ] **Step 1.2: Create .gitignore**

Create `docs/manual/.gitignore`:
```
dist/
```

- [ ] **Step 1.3: Create asset placeholders**

```bash
touch docs/manual/assets/images/.gitkeep
touch docs/manual/assets/diagrams/.gitkeep
```

- [ ] **Step 1.4: Create all 32 chapter stubs**

Create each file using the pattern below. Replace `N`, `TITLE`, `PART`, and `CLUSTER` for each. Full list follows.

Stub format (`docs/manual/part-N-xxx/ch-NN-title.md`):
```markdown
---
chapter: NN
title: "TITLE"
part: "N — PART NAME"
cluster: "CLUSTER"
status: "not-started"
last_updated: "2026-04-05"
---

# Chapter NN — TITLE

> **Status:** `[ ]` Not started. This chapter has not been written yet.
> Follow the session protocol in `docs/manual/index.md` to write this chapter.
```

Create these 32 files with the values below:

| File | chapter | title | part | cluster |
|---|---|---|---|---|
| `part-0-overview/ch-01-platform-overview.md` | 01 | Platform Overview | 0 — Overview | Platform-wide |
| `part-0-overview/ch-02-architecture.md` | 02 | Architecture | 0 — Overview | Platform-wide |
| `part-0-overview/ch-03-auth-and-permissions.md` | 03 | Auth & Permissions | 0 — Overview | Platform-wide |
| `part-1-community/ch-04-marketplace.md` | 04 | Marketplace | 1 — Community | Community |
| `part-1-community/ch-05-creator-portal.md` | 05 | Creator Portal | 1 — Community | Community |
| `part-1-community/ch-06-arc-community.md` | 06 | ARC Community | 1 — Community | Community |
| `part-2-production/ch-07-eagle-production.md` | 07 | Eagle Production | 2 — Production | Production |
| `part-2-production/ch-08-eagle-merch.md` | 08 | Eagle Merch | 2 — Production | Production |
| `part-2-production/ch-09-eagle-customer.md` | 09 | Eagle Customer | 2 — Production | Production |
| `part-2-production/ch-10-eagle-print.md` | 10 | Eagle Print | 2 — Production | Production |
| `part-2-production/ch-11-efos-sublimation-pipeline.md` | 11 | EFOS Sublimation Pipeline | 2 — Production | Production |
| `part-3-creative/ch-12-chroma-public.md` | 12 | Chroma Public | 3 — Creative | Creative |
| `part-3-creative/ch-13-cms-studio.md` | 13 | CMS Studio | 3 — Creative | Creative |
| `part-3-creative/ch-14-cma-artist.md` | 14 | CMA Artist | 3 — Creative | Creative |
| `part-3-creative/ch-15-color-engine.md` | 15 | Color Engine | 3 — Creative | Creative |
| `part-4-governance/ch-16-trust-center.md` | 16 | Trust Center | 4 — Governance | Governance |
| `part-4-governance/ch-17-licensing-portal.md` | 17 | Licensing Portal | 4 — Governance | Governance |
| `part-4-governance/ch-18-developer-portal.md` | 18 | Developer Portal | 4 — Governance | Governance |
| `part-4-governance/ch-19-arc-exchange.md` | 19 | ARC Exchange | 4 — Governance | Governance |
| `part-4-governance/ch-20-gallery-exchange.md` | 20 | Gallery Exchange | 4 — Governance | Governance |
| `part-5-cortex/ch-21-cortex-ai-shell.md` | 21 | Cortex AI Shell | 5 — Cortex | Cortex |
| `part-5-cortex/ch-22-constellation.md` | 22 | Constellation | 5 — Cortex | Cortex |
| `part-5-cortex/ch-23-ptt-system.md` | 23 | PTT System | 5 — Cortex | Cortex |
| `part-6-administration/ch-24-infrastructure.md` | 24 | Infrastructure | 6 — Administration | Platform-wide |
| `part-6-administration/ch-25-database-operations.md` | 25 | Database Operations | 6 — Administration | Platform-wide |
| `part-6-administration/ch-26-monitoring-and-alerts.md` | 26 | Monitoring & Alerts | 6 — Administration | Platform-wide |
| `part-6-administration/ch-27-security.md` | 27 | Security | 6 — Administration | Platform-wide |
| `part-6-administration/ch-28-backup-and-recovery.md` | 28 | Backup & Recovery | 6 — Administration | Platform-wide |
| `part-7-developer/ch-29-api-reference.md` | 29 | API Reference | 7 — Developer | Platform-wide |
| `part-7-developer/ch-30-webhooks.md` | 30 | Webhooks | 7 — Developer | Platform-wide |
| `part-7-developer/ch-31-capabilities-and-rbac.md` | 31 | Capabilities & RBAC | 7 — Developer | Platform-wide |
| `part-7-developer/ch-32-rate-limits-and-quotas.md` | 32 | Rate Limits & Quotas | 7 — Developer | Platform-wide |

- [ ] **Step 1.5: Commit**

```bash
git add docs/manual/
git commit -m "docs(manual): scaffold directory tree and 32 chapter stubs"
```

---

## Task 2: Create index.md — master TOC and build manifest

**Files:**
- Create: `docs/manual/index.md`

- [ ] **Step 2.1: Create index.md**

Create `docs/manual/index.md` with this exact content:

```markdown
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
| `[ ]` | 01 | Platform Overview | `part-0-overview/ch-01-platform-overview.md` |
| `[ ]` | 02 | Architecture | `part-0-overview/ch-02-architecture.md` |
| `[ ]` | 03 | Auth & Permissions | `part-0-overview/ch-03-auth-and-permissions.md` |

### Part 1 — Community

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 04 | Marketplace | `part-1-community/ch-04-marketplace.md` |
| `[ ]` | 05 | Creator Portal | `part-1-community/ch-05-creator-portal.md` |
| `[ ]` | 06 | ARC Community | `part-1-community/ch-06-arc-community.md` |

### Part 2 — Production

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 07 | Eagle Production | `part-2-production/ch-07-eagle-production.md` |
| `[ ]` | 08 | Eagle Merch | `part-2-production/ch-08-eagle-merch.md` |
| `[ ]` | 09 | Eagle Customer | `part-2-production/ch-09-eagle-customer.md` |
| `[ ]` | 10 | Eagle Print | `part-2-production/ch-10-eagle-print.md` |
| `[ ]` | 11 | EFOS Sublimation Pipeline | `part-2-production/ch-11-efos-sublimation-pipeline.md` |

### Part 3 — Creative

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 12 | Chroma Public | `part-3-creative/ch-12-chroma-public.md` |
| `[ ]` | 13 | CMS Studio | `part-3-creative/ch-13-cms-studio.md` |
| `[ ]` | 14 | CMA Artist | `part-3-creative/ch-14-cma-artist.md` |
| `[ ]` | 15 | Color Engine | `part-3-creative/ch-15-color-engine.md` |

### Part 4 — Governance

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 16 | Trust Center | `part-4-governance/ch-16-trust-center.md` |
| `[ ]` | 17 | Licensing Portal | `part-4-governance/ch-17-licensing-portal.md` |
| `[ ]` | 18 | Developer Portal | `part-4-governance/ch-18-developer-portal.md` |
| `[ ]` | 19 | ARC Exchange | `part-4-governance/ch-19-arc-exchange.md` |
| `[ ]` | 20 | Gallery Exchange | `part-4-governance/ch-20-gallery-exchange.md` |

### Part 5 — Cortex

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 21 | Cortex AI Shell | `part-5-cortex/ch-21-cortex-ai-shell.md` |
| `[ ]` | 22 | Constellation | `part-5-cortex/ch-22-constellation.md` |
| `[ ]` | 23 | PTT System | `part-5-cortex/ch-23-ptt-system.md` |

### Part 6 — Administration

| Status | # | Chapter | File |
|--------|---|---------|------|
| `[ ]` | 24 | Infrastructure | `part-6-administration/ch-24-infrastructure.md` |
| `[ ]` | 25 | Database Operations | `part-6-administration/ch-25-database-operations.md` |
| `[ ]` | 26 | Monitoring & Alerts | `part-6-administration/ch-26-monitoring-and-alerts.md` |
| `[ ]` | 27 | Security | `part-6-administration/ch-27-security.md` |
| `[ ]` | 28 | Backup & Recovery | `part-6-administration/ch-28-backup-and-recovery.md` |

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
```

- [ ] **Step 2.2: Commit**

```bash
git add docs/manual/index.md
git commit -m "docs(manual): add index.md — progress tracker and build manifest"
```

---

## Task 3: Create _template.md — chapter template

**Files:**
- Create: `docs/manual/_template.md`

- [ ] **Step 3.1: Create _template.md**

Create `docs/manual/_template.md`:

```markdown
---
chapter: NN
title: "CHAPTER TITLE"
part: "N — PART NAME"
cluster: "CLUSTER"
status: "complete"
last_updated: "YYYY-MM-DD"
---

# Chapter NN — CHAPTER TITLE

**Part:** N — PART NAME | **Cluster:** CLUSTER | **Last updated:** YYYY-MM-DD

---

## 1. Overview

*What this portal/module/system is and why it exists in the ARC platform.*

---

## 2. Who Uses It

*Roles that interact with this system. Required capabilities and permissions.*

| Role | Access Level | Notes |
|------|-------------|-------|
| | | |

---

## 3. Architecture

*How it connects to the rest of the platform. Key upstream and downstream dependencies. Backend services and API routes that power it.*

---

## 4. Interface Walkthrough

*For UI portals: describe every screen, panel, and control. For backend modules: describe every endpoint.*

---

## 5. Key Workflows

*Numbered, step-by-step procedures for the most important tasks an operator performs.*

### Workflow 1 — [NAME]

1. Step one
2. Step two
3. Step three

---

## 6. Configuration

*Environment variables, admin settings, feature flags, and database-level configuration.*

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| | | | |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| | | |

---

## 8. Troubleshooting

*Decision trees and known issues.*

**Problem:** ...
**Check:** ...
**Fix:** ...

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| | |
```

- [ ] **Step 3.2: Commit**

```bash
git add docs/manual/_template.md
git commit -m "docs(manual): add chapter _template.md"
```

---

## Task 4: Create print.css — print stylesheet

**Files:**
- Create: `docs/manual/build/print.css`

- [ ] **Step 4.1: Create print.css**

Create `docs/manual/build/print.css`:

```css
/* ARC Manual — Print Stylesheet */
/* Designed for 8.5×11 paper, printable from any browser */

@page {
  size: 8.5in 11in;
  margin: 1in 1in 1in 1.25in;
  @top-center {
    content: string(chapter-title);
    font-family: 'Georgia', serif;
    font-size: 9pt;
    color: #666;
  }
  @bottom-center {
    content: "ARC Platform Manual  ·  Page " counter(page);
    font-family: 'Georgia', serif;
    font-size: 9pt;
    color: #666;
  }
}

@page :first {
  @top-center { content: none; }
  @bottom-center { content: none; }
}

* {
  box-sizing: border-box;
}

body {
  font-family: 'Georgia', 'Times New Roman', serif;
  font-size: 11pt;
  line-height: 1.6;
  color: #111;
  background: white;
}

/* Chapter title captured for running header */
h1 {
  string-set: chapter-title content();
  font-size: 22pt;
  font-weight: bold;
  margin-top: 0;
  margin-bottom: 0.25in;
  padding-bottom: 6pt;
  border-bottom: 2pt solid #111;
  page-break-after: avoid;
}

h2 {
  font-size: 14pt;
  font-weight: bold;
  margin-top: 0.3in;
  margin-bottom: 6pt;
  page-break-after: avoid;
}

h3 {
  font-size: 12pt;
  font-weight: bold;
  margin-top: 0.2in;
  margin-bottom: 4pt;
  page-break-after: avoid;
}

p {
  margin: 0 0 8pt 0;
  orphans: 3;
  widows: 3;
}

/* Chapter break — each chapter starts on a new page */
.chapter {
  page-break-before: always;
}

.chapter:first-child {
  page-break-before: auto;
}

/* Chapter metadata block */
.chapter-meta {
  font-family: 'Courier New', monospace;
  font-size: 9pt;
  color: #555;
  margin-bottom: 0.3in;
  padding: 6pt 8pt;
  border-left: 3pt solid #ccc;
  background: #f8f8f8;
}

/* Tables */
table {
  width: 100%;
  border-collapse: collapse;
  margin: 8pt 0 12pt 0;
  font-size: 10pt;
  page-break-inside: avoid;
}

th {
  background: #f0f0f0;
  border: 1pt solid #999;
  padding: 4pt 6pt;
  text-align: left;
  font-weight: bold;
}

td {
  border: 1pt solid #ccc;
  padding: 4pt 6pt;
  vertical-align: top;
}

tr:nth-child(even) td {
  background: #fafafa;
}

/* Code blocks */
code {
  font-family: 'Courier New', monospace;
  font-size: 9pt;
  background: #f4f4f4;
  padding: 1pt 3pt;
  border-radius: 2pt;
}

pre {
  font-family: 'Courier New', monospace;
  font-size: 9pt;
  background: #f4f4f4;
  padding: 8pt;
  border: 1pt solid #ddd;
  border-radius: 3pt;
  overflow-wrap: break-word;
  white-space: pre-wrap;
  page-break-inside: avoid;
  margin: 8pt 0;
}

pre code {
  background: none;
  padding: 0;
}

/* Ordered and unordered lists */
ol, ul {
  margin: 4pt 0 8pt 0;
  padding-left: 0.3in;
}

li {
  margin-bottom: 3pt;
}

/* Blockquotes (used for status banners in stubs) */
blockquote {
  margin: 8pt 0;
  padding: 6pt 12pt;
  border-left: 3pt solid #aaa;
  color: #555;
  font-style: italic;
}

/* Horizontal rules between sections */
hr {
  border: none;
  border-top: 1pt solid #ddd;
  margin: 0.2in 0;
}

/* Cover page (Part divider) */
.part-cover {
  page-break-before: always;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 6in;
  text-align: center;
}

.part-cover h1 {
  font-size: 36pt;
  border: none;
  margin-bottom: 12pt;
}

.part-cover p {
  font-size: 14pt;
  color: #555;
}

/* Print: hide web-only nav chrome */
nav, .sidebar, .no-print {
  display: none !important;
}
```

- [ ] **Step 4.2: Commit**

```bash
git add docs/manual/build/print.css
git commit -m "docs(manual): add print.css — 8.5x11 book stylesheet"
```

---

## Task 5: Create chapter-template.html — HTML wrapper

**Files:**
- Create: `docs/manual/build/chapter-template.html`

- [ ] **Step 5.1: Create chapter-template.html**

Create `docs/manual/build/chapter-template.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{{TITLE}} — ARC Platform Manual</title>
  <link rel="stylesheet" href="{{CSS_PATH}}">
  <style>
    /* Screen styles — overridden by print.css at print time */
    @media screen {
      body {
        max-width: 800px;
        margin: 2rem auto;
        padding: 1rem 2rem;
        font-family: Georgia, serif;
        font-size: 16px;
        line-height: 1.7;
        color: #111;
      }
    }
  </style>
</head>
<body>
  <div class="chapter">
    {{CONTENT}}
  </div>

  <div class="no-print" style="margin-top:3rem; padding-top:1rem; border-top:1px solid #ddd; font-size:0.85rem; color:#888;">
    <p>To save as PDF: File → Print → Save as PDF in your browser.</p>
    <p>For best results use Letter paper size, default margins.</p>
  </div>
</body>
</html>
```

- [ ] **Step 5.2: Commit**

```bash
git add docs/manual/build/chapter-template.html
git commit -m "docs(manual): add chapter-template.html — HTML wrapper"
```

---

## Task 6: Create build-packages.mjs — main build script

**Files:**
- Create: `docs/manual/build/build-packages.mjs`

- [ ] **Step 6.1: Create build-packages.mjs**

Create `docs/manual/build/build-packages.mjs`:

```javascript
#!/usr/bin/env node
/**
 * ARC Manual Build Script
 *
 * Reads docs/manual/index.md, finds chapters marked [x] (complete),
 * converts each to HTML, and assembles ZIP packages.
 *
 * Usage: node docs/manual/build/build-packages.mjs
 * Output: docs/manual/dist/
 *
 * Requires: system `zip` command (macOS/Linux built-in)
 * Uses: marked (web/node_modules/marked)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '../../..');
const MANUAL_DIR = join(REPO_ROOT, 'docs/manual');
const DIST_DIR = join(MANUAL_DIR, 'dist');
const BUILD_DIR = __dirname;

// Load marked from web/node_modules (already installed)
const require = createRequire(import.meta.url);
const { marked } = require(join(REPO_ROOT, 'web/node_modules/marked'));

// ── Parse index.md to find completed chapters ─────────────────────────────

function parseIndex() {
  const indexPath = join(MANUAL_DIR, 'index.md');
  const content = readFileSync(indexPath, 'utf8');
  const chapters = [];

  // Match table rows: | `[x]` | NN | Title | path/to/file.md |
  const rowRegex = /^\|\s*`\[([x~\s])\]`\s*\|\s*(\d+)\s*\|\s*([^|]+)\s*\|\s*`([^`]+)`\s*\|/gm;
  let match;
  while ((match = rowRegex.exec(content)) !== null) {
    const [, status, num, title, file] = match;
    chapters.push({
      num: num.trim().padStart(2, '0'),
      title: title.trim(),
      file: file.trim(),
      status: status === 'x' ? 'complete' : status === '~' ? 'in-progress' : 'not-started',
      path: join(MANUAL_DIR, file.trim()),
    });
  }

  return chapters;
}

// ── Determine which part a chapter belongs to ─────────────────────────────

function clusterForChapter(num) {
  const n = parseInt(num, 10);
  if (n <= 3)  return { part: '0', name: 'overview' };
  if (n <= 6)  return { part: '1', name: 'community' };
  if (n <= 11) return { part: '2', name: 'production' };
  if (n <= 15) return { part: '3', name: 'creative' };
  if (n <= 20) return { part: '4', name: 'governance' };
  if (n <= 23) return { part: '5', name: 'cortex' };
  if (n <= 28) return { part: '6', name: 'administration' };
  return { part: '7', name: 'developer' };
}

// ── Role bundle chapter lists ─────────────────────────────────────────────

const ROLE_BUNDLES = {
  'operator':       ['01','02','03','07','08','09','10','11','12','13','14','21','22'],
  'administrator':  ['01','02','03','24','25','26','27','28','29','30','31','32'],
  'developer':      ['01','03','29','30','31','32'],
  'artist-creator': ['01','02','04','05','06','12','13','14','15'],
};

// ── Convert a markdown file to HTML ──────────────────────────────────────

function renderChapter(chapterPath) {
  const md = readFileSync(chapterPath, 'utf8');
  // Strip frontmatter (--- ... ---)
  const withoutFrontmatter = md.replace(/^---[\s\S]*?---\n/, '');
  return marked.parse(withoutFrontmatter);
}

function wrapInTemplate(html, title, cssPath) {
  const template = readFileSync(join(BUILD_DIR, 'chapter-template.html'), 'utf8');
  return template
    .replace('{{TITLE}}', title)
    .replace('{{CSS_PATH}}', cssPath)
    .replace('{{CONTENT}}', html);
}

// ── Build individual chapter HTML ─────────────────────────────────────────

function buildChapters(chapters) {
  const htmlDir = join(DIST_DIR, 'html');
  mkdirSync(htmlDir, { recursive: true });

  const built = [];
  for (const ch of chapters) {
    if (ch.status !== 'complete') continue;
    const html = renderChapter(ch.path);
    const wrapped = wrapInTemplate(html, `Ch. ${ch.num} — ${ch.title}`, '../build/print.css');
    const outFile = join(htmlDir, `ch-${ch.num}.html`);
    writeFileSync(outFile, wrapped, 'utf8');
    built.push({ ...ch, htmlPath: outFile });
    console.log(`  ✓ ch-${ch.num} — ${ch.title}`);
  }
  return built;
}

// ── Create a ZIP from a list of files ────────────────────────────────────

function createZip(zipName, files, readme) {
  const zipDir = join(DIST_DIR, 'packages');
  mkdirSync(zipDir, { recursive: true });
  const zipPath = join(zipDir, zipName);

  // Write README.txt into a temp staging dir
  const stagingDir = join(DIST_DIR, '_staging', zipName.replace('.zip', ''));
  mkdirSync(stagingDir, { recursive: true });
  writeFileSync(join(stagingDir, 'README.txt'), readme, 'utf8');

  // Copy HTML and MD files into staging
  for (const f of files) {
    const htmlDest = join(stagingDir, `ch-${f.num}.html`);
    const mdDest   = join(stagingDir, `ch-${f.num}-${f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`);
    execSync(`cp "${f.htmlPath}" "${htmlDest}"`);
    execSync(`cp "${f.path}" "${mdDest}"`);
  }

  // Copy print.css so HTML files render standalone
  execSync(`cp "${join(BUILD_DIR, 'print.css')}" "${join(stagingDir, 'print.css')}"`);

  // Zip
  if (existsSync(zipPath)) execSync(`rm "${zipPath}"`);
  execSync(`cd "${dirname(stagingDir)}" && zip -r "${zipPath}" "${zipName.replace('.zip', '')}"`, { stdio: 'pipe' });
  console.log(`  📦 ${zipName} (${files.length} chapters)`);
}

// ── README.txt template ───────────────────────────────────────────────────

function makeReadme(packageName, chapters) {
  return `ARC Platform Manual — ${packageName}
Generated: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}

CONTENTS
${chapters.map(c => `  ch-${c.num}.html   Chapter ${c.num}: ${c.title}`).join('\n')}

HOW TO READ
  Open any .html file in your browser. The file is self-contained.

HOW TO PRINT / SAVE AS PDF
  1. Open the .html file in Chrome, Firefox, or Safari
  2. Press Cmd+P (Mac) or Ctrl+P (Windows)
  3. Set paper size to Letter (8.5" x 11")
  4. Click "Save as PDF" or send to your printer
  5. To print the whole package as one book, open each chapter in a
     browser tab and print them in chapter order.

HOW TO BUILD A PHYSICAL BOOK
  1. Print all chapters on standard copy paper
  2. Use a 3-hole punch and a binder, or
  3. Take to a print shop for spiral or perfect binding

SOURCE
  The Markdown source for each chapter is included alongside the HTML.
  Machine-readable. Version-controlled in docs/manual/ in the ARC repo.
`;
}

// ── Main ──────────────────────────────────────────────────────────────────

function main() {
  console.log('\n🔨 ARC Manual Build\n');

  const allChapters = parseIndex();
  const complete = allChapters.filter(c => c.status === 'complete');

  console.log(`Found ${allChapters.length} chapters total, ${complete.length} complete.\n`);

  if (complete.length === 0) {
    console.log('No completed chapters yet. Mark chapters [x] in index.md to build packages.\n');
    return;
  }

  mkdirSync(DIST_DIR, { recursive: true });

  // Build individual HTML files
  console.log('Building HTML:');
  const builtChapters = buildChapters(allChapters);

  // Tier 1 — Individual chapter ZIPs
  console.log('\nTier 1 — Individual chapter packages:');
  for (const ch of builtChapters) {
    createZip(
      `arc-manual-ch-${ch.num}.zip`,
      [ch],
      makeReadme(`Chapter ${ch.num}: ${ch.title}`, [ch]),
    );
  }

  // Tier 2 — Cluster (part) bundles
  console.log('\nTier 2 — Cluster bundles:');
  const parts = {};
  for (const ch of builtChapters) {
    const { part, name } = clusterForChapter(ch.num);
    if (!parts[part]) parts[part] = { name, chapters: [] };
    parts[part].chapters.push(ch);
  }
  for (const [part, { name, chapters }] of Object.entries(parts)) {
    if (chapters.length === 0) continue;
    createZip(
      `arc-manual-part-${part}-${name}.zip`,
      chapters,
      makeReadme(`Part ${part} — ${name.charAt(0).toUpperCase() + name.slice(1)}`, chapters),
    );
  }

  // Tier 3 — Role bundles
  console.log('\nTier 3 — Role bundles:');
  const chapterMap = Object.fromEntries(builtChapters.map(c => [c.num, c]));
  for (const [role, nums] of Object.entries(ROLE_BUNDLES)) {
    const roleChapters = nums.map(n => chapterMap[n]).filter(Boolean);
    if (roleChapters.length === 0) continue;
    createZip(
      `arc-manual-${role}.zip`,
      roleChapters,
      makeReadme(`Operator Role: ${role}`, roleChapters),
    );
  }

  // Complete manual
  if (builtChapters.length === allChapters.length) {
    console.log('\nComplete manual:');
    createZip('arc-manual-complete.zip', builtChapters, makeReadme('Complete Manual', builtChapters));
  }

  console.log('\n✅ Build complete. Output: docs/manual/dist/\n');
}

main();
```

- [ ] **Step 6.2: Commit**

```bash
git add docs/manual/build/build-packages.mjs
git commit -m "docs(manual): add build-packages.mjs — HTML + ZIP generator"
```

---

## Task 7: Verify the build script runs cleanly

**Files:** none — verification only

- [ ] **Step 7.1: Run the build script**

```bash
node docs/manual/build/build-packages.mjs
```

Expected output:
```
🔨 ARC Manual Build

Found 32 chapters total, 0 complete.
No completed chapters yet. Mark chapters [x] in index.md to build packages.
```

If you see an error like `Cannot find module 'marked'`, fix the path:
Open `build-packages.mjs` and update the `require(...)` path to match where `marked` actually lives:
```bash
ls web/node_modules/marked/
# Should show: package.json, src/, etc.
```

- [ ] **Step 7.2: Verify gitignore**

```bash
cat docs/manual/.gitignore
# Should show: dist/
```

- [ ] **Step 7.3: Commit if any path fixes were needed**

```bash
git add docs/manual/build/build-packages.mjs
git commit -m "fix(manual): correct marked module path in build script"
```

---

## Task 8: web/docs portal — basic chapter renderer

**Files:**
- Modify: `web/package.json`
- Create: `web/docs/package.json`
- Create: `web/docs/tsconfig.json`
- Create: `web/docs/next.config.ts`
- Create: `web/docs/app/layout.tsx`
- Create: `web/docs/app/page.tsx`
- Create: `web/docs/app/manual/page.tsx`
- Create: `web/docs/app/manual/[...slug]/page.tsx`
- Create: `web/docs/lib/chapters.ts`

- [ ] **Step 8.1: Add docs workspace to web/package.json**

In `web/package.json`, find the `"workspaces"` array and add `"docs"`. Also add to the `"scripts"` section:
```json
"dev:docs": "npm -w docs run dev",
"start:docs": "npm -w docs run start"
```

- [ ] **Step 8.2: Create web/docs/package.json**

```json
{
  "name": "@arc/docs",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 4500",
    "build": "next build",
    "start": "next start -p 4500",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "next": "^15.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "marked": "*",
    "gray-matter": "*"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 8.3: Create web/docs/tsconfig.json**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "plugins": [{ "name": "next" }],
    "paths": {}
  },
  "include": ["**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 8.4: Create web/docs/next.config.ts**

```typescript
import type { NextConfig } from 'next';
import path from 'path';

const config: NextConfig = {
  // Allow reading markdown files from docs/manual/ (outside web/)
  serverExternalPackages: ['gray-matter', 'marked'],
  experimental: {},
};

export default config;
```

- [ ] **Step 8.5: Create web/docs/lib/chapters.ts**

```typescript
import fs from 'fs';
import path from 'path';

const MANUAL_DIR = path.join(process.cwd(), '../../docs/manual');

export interface Chapter {
  num: string;
  title: string;
  file: string;
  status: 'complete' | 'in-progress' | 'not-started';
  part: string;
  slug: string;
}

export function getAllChapters(): Chapter[] {
  const indexPath = path.join(MANUAL_DIR, 'index.md');
  const content = fs.readFileSync(indexPath, 'utf8');
  const chapters: Chapter[] = [];

  const rowRegex = /^\|\s*`\[([x~\s])\]`\s*\|\s*(\d+)\s*\|\s*([^|]+)\s*\|\s*`([^`]+)`\s*\|/gm;
  let match;
  while ((match = rowRegex.exec(content)) !== null) {
    const [, statusChar, num, title, file] = match;
    const paddedNum = num.trim().padStart(2, '0');
    chapters.push({
      num: paddedNum,
      title: title.trim(),
      file: file.trim(),
      status: statusChar === 'x' ? 'complete' : statusChar === '~' ? 'in-progress' : 'not-started',
      part: file.trim().split('/')[0],
      slug: file.trim().replace('/', '-').replace('.md', ''),
    });
  }

  return chapters;
}

export function getChapterContent(slug: string): { content: string; meta: Chapter } | null {
  const chapters = getAllChapters();
  const chapter = chapters.find(c => c.slug === slug);
  if (!chapter) return null;

  const filePath = path.join(MANUAL_DIR, chapter.file);
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, 'utf8');
  // Strip frontmatter
  const content = raw.replace(/^---[\s\S]*?---\n/, '');
  return { content, meta: chapter };
}
```

- [ ] **Step 8.6: Create web/docs/app/layout.tsx**

```typescript
import type { Metadata } from 'next';
import { getAllChapters } from '../lib/chapters';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'ARC Platform Manual',
  description: 'Operator, administrator, and developer manual for the ARC platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const chapters = getAllChapters();

  const parts: Record<string, typeof chapters> = {};
  for (const ch of chapters) {
    if (!parts[ch.part]) parts[ch.part] = [];
    parts[ch.part].push(ch);
  }

  const partLabels: Record<string, string> = {
    'part-0-overview': 'Part 0 — Overview',
    'part-1-community': 'Part 1 — Community',
    'part-2-production': 'Part 2 — Production',
    'part-3-creative': 'Part 3 — Creative',
    'part-4-governance': 'Part 4 — Governance',
    'part-5-cortex': 'Part 5 — Cortex',
    'part-6-administration': 'Part 6 — Administration',
    'part-7-developer': 'Part 7 — Developer',
  };

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'Georgia, serif', display: 'flex', minHeight: '100vh' }}>
        <nav style={{
          width: 260, flexShrink: 0, background: '#0e0f14', color: '#e2e8f0',
          padding: '1.5rem 1rem', overflowY: 'auto', position: 'sticky',
          top: 0, height: '100vh',
        }}>
          <div style={{ fontWeight: 'bold', fontSize: 13, color: '#fbbf24', letterSpacing: '0.08em', marginBottom: '1.5rem' }}>
            ARC PLATFORM MANUAL
          </div>
          {Object.entries(parts).map(([part, chs]) => (
            <div key={part} style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.4rem' }}>
                {partLabels[part] ?? part}
              </div>
              {chs.map(ch => (
                <Link
                  key={ch.num}
                  href={`/manual/${ch.slug}`}
                  style={{
                    display: 'block', padding: '3px 8px', fontSize: 12,
                    color: ch.status === 'complete' ? '#e2e8f0' : '#475569',
                    textDecoration: 'none', borderRadius: 3,
                  }}
                >
                  {ch.status === 'complete' ? '✓' : ch.status === 'in-progress' ? '~' : '○'} {ch.num}. {ch.title}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <main style={{ flex: 1, padding: '2rem 3rem', maxWidth: 820, lineHeight: 1.7 }}>
          {children}
        </main>
      </body>
    </html>
  );
}
```

- [ ] **Step 8.7: Create web/docs/app/page.tsx**

```typescript
import { redirect } from 'next/navigation';

export default function Home() {
  redirect('/manual');
}
```

- [ ] **Step 8.8: Create web/docs/app/manual/page.tsx**

```typescript
import { getAllChapters } from '../../lib/chapters';
import Link from 'next/link';

export default function ManualIndex() {
  const chapters = getAllChapters();
  const complete = chapters.filter(c => c.status === 'complete').length;

  return (
    <div>
      <h1 style={{ fontFamily: 'Georgia, serif', borderBottom: '2px solid #111', paddingBottom: 8 }}>
        ARC Platform Manual
      </h1>
      <p style={{ color: '#555', fontSize: 14 }}>
        {complete} of {chapters.length} chapters complete.
      </p>
      <p>
        Select a chapter from the sidebar, or{' '}
        <a href="#" style={{ color: '#2563eb' }}>download a package</a>.
      </p>
      <h2>Writing Order</h2>
      <p style={{ fontSize: 13, color: '#555' }}>
        Part 0 → Part 5 → Part 1 → Part 2 → Part 3 → Part 4 → Part 6 → Part 7
      </p>
    </div>
  );
}
```

- [ ] **Step 8.9: Create web/docs/app/manual/[...slug]/page.tsx**

```typescript
import { getAllChapters, getChapterContent } from '../../../lib/chapters';
import { marked } from 'marked';
import { notFound } from 'next/navigation';

interface Props {
  params: Promise<{ slug: string[] }>;
}

export async function generateStaticParams() {
  const chapters = getAllChapters();
  return chapters.map(ch => ({ slug: [ch.slug] }));
}

export default async function ChapterPage({ params }: Props) {
  const { slug } = await params;
  const slugStr = slug.join('/');
  const result = getChapterContent(slugStr);
  if (!result) notFound();

  const { content, meta } = result;
  const html = marked.parse(content) as string;

  return (
    <div>
      <div style={{
        fontSize: 11, color: '#888', marginBottom: 8,
        fontFamily: 'monospace', background: '#f4f4f4',
        padding: '4px 10px', borderLeft: '3px solid #ccc',
      }}>
        {meta.part.replace('part-', 'Part ').replace('-', ' — ').replace(/\b\w/g, l => l.toUpperCase())}
        {' · '}
        Status: {meta.status === 'complete' ? '✓ Complete' : meta.status === 'in-progress' ? '~ In Progress' : '○ Not Started'}
      </div>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
```

- [ ] **Step 8.10: Install deps and verify portal starts**

```bash
cd web && npm install
npm run dev:docs
```

Open `http://localhost:4500` — you should see the manual sidebar with all 32 chapters listed (most greyed out as not-started).

Expected: sidebar shows all chapters, clicking a stub shows the "not started" notice.

- [ ] **Step 8.11: Commit**

```bash
git add web/package.json web/docs/
git commit -m "feat(docs): scaffold web/docs portal at port 4500 — renders manual chapters from docs/manual/"
```

---

## Self-Review

**Spec coverage check:**
- ✅ Markdown source in `docs/manual/` — Tasks 1–3
- ✅ 32 chapter stubs with consistent frontmatter — Task 1
- ✅ `index.md` as progress tracker + build manifest — Task 2
- ✅ `_template.md` with all 9 sections — Task 3
- ✅ Print CSS — Task 4
- ✅ HTML wrapper — Task 5
- ✅ Build script: HTML output, Tier 1/2/3 ZIPs — Task 6
- ✅ Build script verified — Task 7
- ✅ Web portal in `web/docs/` — Task 8
- ✅ `dist/` gitignored — Task 1.2

**Placeholder scan:** No TBDs or incomplete steps found.

**Type consistency:** `Chapter` interface defined in `lib/chapters.ts` Task 8.5, used consistently in layout (8.6), index (8.8), and slug page (8.9). `getAllChapters()` and `getChapterContent()` used consistently.

**Note:** Phase 2 (writing the 32 chapters) follows the per-session protocol in `docs/manual/index.md`. No additional plan needed — each session reads the index, picks the next `[ ]` chapter, and writes it using `_template.md`.
