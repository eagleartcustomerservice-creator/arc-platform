# Platform Docs Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a live markdown-rendering HTTP server at port 4041 that aggregates all repo docs (manual, ops, plans, specs, architecture, strategy) into a unified "Platform Intelligence Portal", then wire it into `npm run dev:full`.

**Architecture:** Single self-contained Node.js script (`scripts/serve-docs.mjs`) using only built-in modules plus `marked` from `web/node_modules/`. On startup it walks the repo and indexes every `.md` file into categories, then serves the index homepage and individual rendered docs on request. No build step — starts instantly.

**Tech Stack:** Node.js built-ins (`node:http`, `node:fs`, `node:path`, `node:url`), `marked` (already in `web/node_modules/marked`), `concurrently` (already in `web/node_modules/.bin/`)

---

## File Map

| Action | File | Responsibility |
|---|---|---|
| Create | `scripts/serve-docs.mjs` | Full portal server — file indexer, router, renderer, HTML templates |
| Modify | `scripts/dev-all.mjs` | Add port 4041 to OUR_PORTS, URLS, commands, names, colors |

---

### Task 1: Create `scripts/serve-docs.mjs`

**Files:**
- Create: `scripts/serve-docs.mjs`

- [ ] **Step 1: Create the file**

```javascript
#!/usr/bin/env node
/**
 * serve-docs.mjs — ARC Platform Intelligence Portal
 *
 * Aggregates every .md file in the repo into a unified browsable portal.
 * Port 4041. No build step — starts instantly.
 *
 * Sources indexed:
 *   Manual      docs/manual/part-*/
 *   Operations  docs/operations/
 *   Plans       docs/superpowers/plans/, web/docs/superpowers/plans/
 *   Specs       docs/superpowers/specs/, web/docs/superpowers/specs/
 *   Architecture docs/*.md (root-level only)
 *   Strategy    docs/strategy/
 *   Developer   docs/developer/
 */

import { createServer }                        from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, basename, extname, dirname }     from 'node:path';
import { fileURLToPath }                       from 'node:url';
import { createRequire }                       from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = join(__dirname, '..');
const PORT       = 4041;

// Load marked from web/node_modules (already installed by the workspace)
const require = createRequire(import.meta.url);
const { marked } = require(join(ROOT, 'web/node_modules/marked'));

// ── Category definitions ──────────────────────────────────────────────────────
// depth: 0 = only files directly in that dir (no subdirs)
// depth omitted = walk all subdirs

const CATEGORIES = [
  { key: 'manual',    label: 'Manual',        color: '#6366f1', dirs: ['docs/manual'] },
  { key: 'ops',       label: 'Operations',    color: '#f59e0b', dirs: ['docs/operations'] },
  { key: 'plans',     label: 'Plans',         color: '#10b981', dirs: ['docs/superpowers/plans', 'web/docs/superpowers/plans'] },
  { key: 'specs',     label: 'Specs',         color: '#06b6d4', dirs: ['docs/superpowers/specs', 'web/docs/superpowers/specs'] },
  { key: 'arch',      label: 'Architecture',  color: '#8b5cf6', dirs: ['docs'],     depth: 0 },
  { key: 'strategy',  label: 'Strategy',      color: '#ec4899', dirs: ['docs/strategy'] },
  { key: 'developer', label: 'Developer',     color: '#f97316', dirs: ['docs/developer'] },
];

const EXCLUDE = new Set(['node_modules', '.next', 'dist', 'dist-app', '_staging', 'build', '.git']);

// ── File indexer ──────────────────────────────────────────────────────────────

function walkDir(dir, depth = Infinity) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir)) {
    if (EXCLUDE.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory() && depth > 0) {
      files.push(...walkDir(full, depth - 1));
    } else if (stat.isFile() && extname(entry) === '.md') {
      files.push(full);
    }
  }
  return files;
}

function extractTitle(content, fallback) {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

// INDEX entry: { absPath, relPath, category, title, wordCount }
let INDEX = [];

function buildIndex() {
  INDEX = [];
  const seen = new Set();
  for (const cat of CATEGORIES) {
    for (const dir of cat.dirs) {
      const absDir = join(ROOT, dir);
      const depth  = cat.depth !== undefined ? cat.depth : Infinity;
      for (const absPath of walkDir(absDir, depth)) {
        if (seen.has(absPath)) continue;
        seen.add(absPath);
        let content = '';
        try { content = readFileSync(absPath, 'utf8'); } catch { continue; }
        const relPath   = relative(ROOT, absPath);
        const title     = extractTitle(content, basename(absPath, '.md'));
        const wordCount = content.split(/\s+/).length;
        INDEX.push({ absPath, relPath, category: cat.key, title, wordCount });
      }
    }
  }
}

// ── URL helpers ───────────────────────────────────────────────────────────────

// /operations/DEPLOYMENT_RUNBOOK.html  →  docs/operations/DEPLOYMENT_RUNBOOK.md
function resolveDoc(urlPath) {
  const noHtml = urlPath.replace(/^\//, '').replace(/\.html$/, '');
  for (const doc of INDEX) {
    // Match against "docs/operations/DEPLOYMENT_RUNBOOK"
    if (doc.relPath.replace(/\.md$/, '') === `docs/${noHtml}`) return doc;
    // Match against full relPath without extension
    if (doc.relPath.replace(/\.md$/, '') === noHtml) return doc;
    // Basename fallback
    if (basename(doc.relPath, '.md') === basename(noHtml)) return doc;
  }
  return null;
}

// doc  →  /operations/DEPLOYMENT_RUNBOOK.html
function docUrl(doc) {
  // Strip leading "docs/" so the URL stays short
  const stripped = doc.relPath.replace(/^docs\//, '').replace(/\.md$/, '');
  return `/${stripped}.html`;
}

// ── HTML helpers ──────────────────────────────────────────────────────────────

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BASE_CSS = `
  :root{--bg:#0f1117;--surface:#1a1d27;--border:#2a2d3e;--text:#e2e8f0;--muted:#64748b;--accent:#6366f1}
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
  a{color:var(--accent);text-decoration:none}
  a:hover{text-decoration:underline}
  code,pre{font-family:'JetBrains Mono','Fira Code',monospace}
`;

// ── Index page ────────────────────────────────────────────────────────────────

function renderIndex() {
  const catMap = {};
  for (const cat of CATEGORIES) catMap[cat.key] = { ...cat, docs: [] };
  for (const doc of INDEX) {
    if (catMap[doc.category]) catMap[doc.category].docs.push(doc);
  }

  const sections = CATEGORIES.map(cat => {
    const docs = catMap[cat.key]?.docs ?? [];
    if (docs.length === 0) return '';
    const cards = docs.map(doc => `
      <a href="${esc(docUrl(doc))}" class="card" data-text="${esc((doc.title + ' ' + doc.relPath).toLowerCase())}">
        <div class="card-title">${esc(doc.title)}</div>
        <div class="card-path">${esc(doc.relPath)}</div>
        <div class="card-meta">${doc.wordCount.toLocaleString()} words</div>
      </a>`).join('');
    return `
      <section class="cat">
        <div class="cat-hd">
          <span class="dot" style="background:${cat.color}"></span>
          <h2>${esc(cat.label)}</h2>
          <span class="badge">${docs.length}</span>
        </div>
        <div class="grid">${cards}</div>
      </section>`;
  }).join('');

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARC Platform Intelligence Portal</title>
<style>
${BASE_CSS}
.header{padding:40px 32px 24px;border-bottom:1px solid var(--border)}
.header h1{font-size:1.8rem;font-weight:700;letter-spacing:-0.02em}
.header h1 em{color:var(--accent);font-style:normal}
.header p{color:var(--muted);margin-top:6px;font-size:.95rem}
.total{background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:2px 10px;font-size:.8rem;color:var(--muted);margin-left:12px;vertical-align:middle}
.search{padding:20px 32px}
.search input{width:100%;max-width:500px;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 16px;color:var(--text);font-size:.95rem;outline:none}
.search input:focus{border-color:var(--accent)}
main{padding:0 32px 80px;max-width:1400px}
.cat{margin-bottom:40px}
.cat-hd{display:flex;align-items:center;gap:10px;margin-bottom:16px}
.dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
.cat-hd h2{font-size:1.05rem;font-weight:600}
.badge{background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:1px 9px;font-size:.78rem;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;transition:border-color .15s;display:block}
.card:hover{border-color:var(--accent)}
.card-title{font-size:.9rem;font-weight:500;color:var(--text);margin-bottom:6px;line-height:1.4}
.card-path{font-size:.75rem;color:var(--muted);font-family:monospace;margin-bottom:6px;word-break:break-all}
.card-meta{font-size:.72rem;color:var(--muted);opacity:.7}
.hidden{display:none!important}
</style>
</head><body>
<div class="header">
  <h1>ARC <em>Platform</em> Intelligence Portal<span class="total">${INDEX.length} docs</span></h1>
  <p>Unified view — manual · operations · plans · specs · architecture · strategy</p>
</div>
<div class="search"><input id="q" type="text" placeholder="Filter docs…" autocomplete="off"></div>
<main id="main">${sections}</main>
<script>
const q=document.getElementById('q');
q.addEventListener('input',()=>{
  const v=q.value.toLowerCase();
  document.querySelectorAll('.card').forEach(c=>{
    c.classList.toggle('hidden',v.length>0&&!c.dataset.text.includes(v));
  });
  document.querySelectorAll('.cat').forEach(s=>{
    const vis=[...s.querySelectorAll('.card')].some(c=>!c.classList.contains('hidden'));
    s.classList.toggle('hidden',v.length>0&&!vis);
  });
});
</script>
</body></html>`;
}

// ── Doc render page ───────────────────────────────────────────────────────────

function renderDoc(doc) {
  let content = '';
  try { content = readFileSync(doc.absPath, 'utf8'); } catch (e) {
    return errorPage(500, `Could not read file: ${e.message}`);
  }
  let html = '';
  try {
    html = marked.parse(content.replace(/^---[\s\S]*?---\n/, ''));
  } catch {
    html = `<pre>${esc(content)}</pre>`;
  }

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.title)} — ARC Docs</title>
<style>
${BASE_CSS}
.nav{padding:16px 32px;border-bottom:1px solid var(--border);font-size:.875rem}
.prose{max-width:820px;margin:40px auto;padding:0 32px 80px;line-height:1.75}
.file-path{font-size:.78rem;color:var(--muted);font-family:monospace;margin-bottom:32px;display:block}
.prose h1{font-size:2rem;font-weight:700;margin-bottom:24px;letter-spacing:-0.02em}
.prose h2{font-size:1.35rem;font-weight:600;margin:40px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--border)}
.prose h3{font-size:1.1rem;font-weight:600;margin:28px 0 8px}
.prose p{margin-bottom:16px}
.prose ul,.prose ol{margin:0 0 16px 24px}
.prose li{margin-bottom:4px}
.prose code{background:var(--surface);border:1px solid var(--border);border-radius:4px;padding:1px 6px;font-size:.85em}
.prose pre{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;overflow-x:auto;margin-bottom:20px}
.prose pre code{background:none;border:none;padding:0;font-size:.85rem}
.prose table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:.9rem}
.prose th{text-align:left;padding:8px 12px;border-bottom:2px solid var(--border);color:var(--muted);font-weight:600}
.prose td{padding:8px 12px;border-bottom:1px solid var(--border)}
.prose blockquote{border-left:3px solid var(--accent);padding-left:16px;color:var(--muted);margin-bottom:16px}
.prose a{color:var(--accent)}
</style>
</head><body>
<div class="nav"><a href="/">← Platform Intelligence Portal</a></div>
<div class="prose">
  <span class="file-path">${esc(doc.relPath)}</span>
  ${html}
</div>
</body></html>`;
}

// ── Error page ────────────────────────────────────────────────────────────────

function errorPage(code, msg) {
  const body = `<!DOCTYPE html><html><body style="background:#0f1117;color:#e2e8f0;font-family:sans-serif;padding:40px">
    <h1 style="color:#f87171;margin-bottom:12px">${code}</h1>
    <p style="margin-bottom:16px">${esc(msg)}</p>
    <a href="/" style="color:#6366f1">← Back to index</a>
  </body></html>`;
  return { code, body };
}

// ── HTTP server ───────────────────────────────────────────────────────────────

buildIndex();

console.log('\n📚 Platform Intelligence Portal');
console.log(`   Port : ${PORT}`);
for (const cat of CATEGORIES) {
  const n = INDEX.filter(d => d.category === cat.key).length;
  if (n > 0) console.log(`   ${cat.label.padEnd(14)} ${n}`);
}
console.log(`   ${'Total'.padEnd(14)} ${INDEX.length}\n`);

const server = createServer((req, res) => {
  const url  = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;

  const send = (code, body, type = 'text/html; charset=utf-8') => {
    res.writeHead(code, { 'Content-Type': type });
    res.end(body);
  };

  if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }

  if (path === '/') {
    send(200, renderIndex());
    return;
  }

  if (path.endsWith('.html')) {
    const doc = resolveDoc(path);
    if (!doc) {
      const { code, body } = errorPage(404, `No doc found for: ${path}`);
      send(code, body);
      return;
    }
    const result = renderDoc(doc);
    if (typeof result === 'object') { send(result.code, result.body); return; }
    send(200, result);
    return;
  }

  const { code, body } = errorPage(404, `Not found: ${path}`);
  send(code, body);
});

server.listen(PORT, () => {
  console.log(`✅ http://localhost:${PORT}\n`);
});
```

- [ ] **Step 2: Verify the server starts and indexes docs**

```bash
node scripts/serve-docs.mjs
```

Expected output (counts will vary):
```
📚 Platform Intelligence Portal
   Port : 4041
   Manual         32
   Operations     9
   Plans          18
   Specs          41
   Architecture   22
   ...
   Total          140+

✅ http://localhost:4041
```

If `marked` is not found, run `npm install` from `web/` first.

- [ ] **Step 3: Verify the index page renders**

Open `http://localhost:4041` in a browser. You should see:
- Dark themed page titled "ARC Platform Intelligence Portal"
- Doc count badge next to the title
- Category sections (Manual, Operations, Plans, etc.) each with a grid of doc cards
- A filter input that narrows results as you type

- [ ] **Step 4: Verify a doc renders**

Open `http://localhost:4041/operations/DEPLOYMENT_RUNBOOK.html`

Expected: Full deployment runbook rendered as styled HTML with a "← Platform Intelligence Portal" back link at the top.

- [ ] **Step 5: Stop the dev server (Ctrl-C) and commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(docs): Platform Intelligence Portal — live MD server on port 4041"
```

---

### Task 2: Wire into `dev-all.mjs`

**Files:**
- Modify: `scripts/dev-all.mjs`

Four changes, all in `scripts/dev-all.mjs`:

- [ ] **Step 1: Add 4041 to OUR_PORTS**

Find the line (around line 62):
```js
const OUR_PORTS = [3000, 3050, 3055, 3100, 3200, 3300, 3400, 3500, 3510, 3600, 3700, 3800, 3850, 3900, 3950, 3960, 3965, 4000, 4100, 4200, 4300, 4400, 4500];
```

Replace with:
```js
const OUR_PORTS = [3000, 3050, 3055, 3100, 3200, 3300, 3400, 3500, 3510, 3600, 3700, 3800, 3850, 3900, 3950, 3960, 3965, 4000, 4041, 4100, 4200, 4300, 4400, 4500];
```

- [ ] **Step 2: Add PlatDocs to the URLS array**

Find (around line 143):
```js
  { name: 'Docs',      url: 'http://localhost:4500' },
```

Add before it:
```js
  { name: 'PlatDocs',  url: 'http://localhost:4041' },
```

- [ ] **Step 3: Add the serve-docs command**

Find (around line 214):
```js
  'npm -w docs run dev',
```

Add before it:
```js
  `node "${rootDir}/scripts/serve-docs.mjs"`,
```

- [ ] **Step 4: Add PlatDocs to --names and a color to --prefix-colors**

Find:
```js
    '--names',         'API,Market,Artist,ARC,Admin,Developer,Public,Chroma,ChromaPub,Eagle,EagleCust,EaglePub,EagleMrch,Licensing,Cortex,CortexAI,CortexLab,Exchange,ArcExch,Hub,Community,Chroma-MA,Docs',
    '--prefix-colors', 'cyan,blue,green,yellow,red,#06d6a0,gray,magenta,cyanBright,white,#f59e0b,#ff6b35,#f77f00,#b17ce3,#00d4ff,#22d3ee,#a855f7,#10b981,#34d399,#f472b6,#fb923c,#e879f9,#facc15',
```

Replace with:
```js
    '--names',         'API,Market,Artist,ARC,Admin,Developer,Public,Chroma,ChromaPub,Eagle,EagleCust,EaglePub,EagleMrch,Licensing,Cortex,CortexAI,CortexLab,Exchange,ArcExch,Hub,Community,Chroma-MA,PlatDocs,Docs',
    '--prefix-colors', 'cyan,blue,green,yellow,red,#06d6a0,gray,magenta,cyanBright,white,#f59e0b,#ff6b35,#f77f00,#b17ce3,#00d4ff,#22d3ee,#a855f7,#10b981,#34d399,#f472b6,#fb923c,#e879f9,#818cf8,#facc15',
```

Note: `PlatDocs` is inserted before `Docs` in names, and `#818cf8` (indigo-400) is inserted before `#facc15` (the Docs color) in prefix-colors. The arrays must stay in the same order as `commands`.

- [ ] **Step 5: Verify the command count matches the names count**

After your edits, count the entries in `commands` and the comma-separated entries in `--names`. They must be equal, and must be in the same order as the service comments at the top of the file.

Run a quick count check:
```bash
node -e "
const src = require('fs').readFileSync('scripts/dev-all.mjs','utf8');
const namesMatch = src.match(/--names.*?'([^']+)'/s);
const cmdsMatch  = src.match(/const commands = \[([\s\S]*?)\];/);
const names = namesMatch[1].split(',').length;
// rough command count
const cmds = (cmdsMatch[1].match(/^\s+['\`]/gm) || []).length;
console.log('names:', names, 'commands:', cmds, names === cmds ? '✅' : '❌ MISMATCH');
"
```

Expected: `names: 24 commands: 24 ✅` (exact numbers may differ by one if the script counts differently — visually verify the arrays are aligned)

- [ ] **Step 6: Commit**

```bash
git add scripts/dev-all.mjs
git commit -m "feat(dev): add Platform Intelligence Portal (port 4041) to dev:full"
```

---

### Task 3: End-to-End Smoke Test

- [ ] **Step 1: Run the full dev stack**

```bash
npm run dev:full
```

Watch for the `[PlatDocs]` prefix in the output. Expected within 2s of start:
```
[PlatDocs] 📚 Platform Intelligence Portal
[PlatDocs]    Port : 4041
[PlatDocs]    Manual         32
[PlatDocs]    ...
[PlatDocs] ✅ http://localhost:4041
```

- [ ] **Step 2: Verify browser tab opens**

After 12s the browser auto-open fires. Confirm `http://localhost:4041` opens and the index page loads with all categories populated.

- [ ] **Step 3: Verify doc routing**

Visit each of these in the browser and confirm the page renders correctly:
- `http://localhost:4041/operations/DEPLOYMENT_RUNBOOK.html`
- `http://localhost:4041/superpowers/plans/2026-04-08-platform-docs-portal.html`
- `http://localhost:4041/manual/part-0-overview/ch-01-platform-overview.html`

Each should show styled rendered markdown with a back link.

- [ ] **Step 4: Verify filter**

On the index page, type "eagle" in the filter input. Only cards with "eagle" in title or path should remain visible.

- [ ] **Step 5: Done — no further commit needed**

The portal is live and integrated.
