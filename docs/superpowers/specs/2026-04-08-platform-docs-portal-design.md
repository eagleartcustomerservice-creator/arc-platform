---
name: Platform Docs Portal
description: Live MD-rendering documentation portal at port 4041 — aggregates all repo markdown (manual, ops, plans, specs, architecture, strategy) into a unified "platform consciousness" view
type: spec
date: 2026-04-08
---

# Platform Docs Portal — Design Spec

## Overview

A lightweight Node.js HTTP server (`scripts/serve-docs.mjs`) that aggregates every markdown file in the repo — structured manual chapters, operations runbooks, plans, specs, architecture docs, strategy docs — into a single browsable portal at port 4041. Together these sources form a complete third-perspective view of the platform that neither the manual nor the raw docs alone provide.

No external dependencies beyond `marked` (already in `web/node_modules/`). No build step. Starts instantly and always reflects current file state.

---

## Architecture

### Server (`scripts/serve-docs.mjs`)

Single file, ~250 lines. Uses Node.js built-ins only (`node:http`, `node:fs`, `node:path`, `node:url`). Loads `marked` from `web/node_modules/marked` via `createRequire`.

**Startup sequence:**
1. Walk repo directories and index all `.md` files into category buckets
2. Start HTTP server on port 4041
3. Log index of categories and doc counts to console

**Request routing:**
- `GET /` → serve index homepage (generated HTML string)
- `GET /<path>.html` → find matching `.md` file, render to HTML, wrap in page template
- `GET /favicon.ico` → 204 No Content
- Anything else → 404

**File resolution for `/<path>.html`:**
Strip `.html` suffix, then search across all indexed docs for a file whose relative path (from repo root) ends with the requested path + `.md`. First match wins. This allows `/operations/DEPLOYMENT_RUNBOOK.html` to resolve `docs/operations/DEPLOYMENT_RUNBOOK.md` without encoding the full path in the URL.

---

## Indexed Categories

| Category | Source Paths | Notes |
|---|---|---|
| Manual | `docs/manual/part-*/` | 32 structured chapters |
| Operations | `docs/operations/` | Runbooks, SLOs, release checklists |
| Plans | `docs/superpowers/plans/`, `web/docs/superpowers/plans/` | Implementation plans |
| Specs | `docs/superpowers/specs/`, `web/docs/superpowers/specs/` | Design specs |
| Architecture | `docs/*.md` | Top-level design/architecture docs |
| Strategy | `docs/strategy/` | Strategy and roadmap docs |
| Developer | `docs/developer/` | Developer reference docs |

Files in `node_modules/`, `.next/`, `dist/`, and `dist-app/` are excluded.

---

## Index Homepage

Single HTML page, fully inline (no external CDN). Dark theme matching platform aesthetic.

**Layout:**
- Header: "ARC Platform" title, subtitle "Platform Intelligence Portal", total doc count
- Search input: client-side JS filters cards by title/path as user types
- Category sections: each with a heading, doc count badge, and a grid of doc cards
- Doc card: title (derived from first `# Heading` or filename), relative path, link to rendered page

**Styling:** Dark background (#0f1117), accent color (#6366f1 indigo), monospace font for paths, subtle card borders. All CSS inline in `<style>` tag.

---

## Doc Render Page

Wraps rendered markdown HTML in a page template with:
- Back link to `/` (index)
- Title from first `# Heading` in the doc
- Prose-optimized CSS (max-width 800px, comfortable line height)
- Syntax highlighting for code blocks (simple inline CSS, no external lib)
- Same dark theme as index

---

## dev-all.mjs Integration

**`OUR_PORTS`:** Add `4041`

**`URLS` array:** Add `{ name: 'PlatDocs', url: 'http://localhost:4041' }`

**`commands` array:** Add `node "${rootDir}/scripts/serve-docs.mjs"`

**`--names` string:** Add `PlatDocs`

**`--prefix-colors` string:** Add `#818cf8` (indigo-400)

The server starts immediately (no compile step) so it will be ready well before the 12s browser-open timeout.

---

## Error Handling

- Missing `.md` file for a requested path → 404 with a plain HTML "not found" page listing the index URL
- Unreadable file (permissions, etc.) → 500 with error message
- `marked` parse error → renders raw content in a `<pre>` block rather than crashing

---

## Non-Goals

- No auth — dev-only tool, localhost only
- No live reload / file watching — refresh the page to see edits
- No PDF export — the existing `build-packages.mjs` handles that
- No editing — read-only view
- Does not replace `web/docs` on port 4500 — that portal remains the structured Next.js manual reader
