#!/usr/bin/env node
/**
 * serve-docs.mjs — ARC Platform Intelligence Portal
 * Port 4041. Left-sidebar nav, content descriptions from the files themselves.
 */

import { createServer }                                      from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync }   from 'node:fs';
import { join, relative, basename, extname, dirname }        from 'node:path';
import { fileURLToPath }                                     from 'node:url';
import { createRequire }                                     from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = join(__dirname, '..');
const PORT       = 4041;

const require = createRequire(import.meta.url);
const { marked } = require(join(ROOT, 'web/node_modules/marked'));

const CATEGORIES = [
  { key: 'manual',    label: 'Master Manual',  color: '#6366f1', dirs: ['docs/manual'] },
  { key: 'ops',       label: 'Operations',     color: '#f59e0b', dirs: ['docs/operations'] },
  { key: 'plans',     label: 'Plans',          color: '#10b981', dirs: ['docs/superpowers/plans', 'web/docs/superpowers/plans'] },
  { key: 'specs',     label: 'Specs',          color: '#06b6d4', dirs: ['docs/superpowers/specs', 'web/docs/superpowers/specs'] },
  { key: 'arch',      label: 'Architecture',   color: '#8b5cf6', dirs: ['docs'], depth: 0 },
  { key: 'strategy',  label: 'Strategy',       color: '#ec4899', dirs: ['docs/strategy'] },
  { key: 'developer', label: 'Developer',      color: '#f97316', dirs: ['docs/developer'] },
];

const EXCLUDE = new Set(['node_modules', '.next', 'dist', 'dist-app', '_staging', 'build', '.git', 'superpowers']);

// ── File walker ───────────────────────────────────────────────────────────────

function walkDir(dir, depth = Infinity) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir)) {
    if (EXCLUDE.has(entry)) continue;
    const full = join(dir, entry);
    let stat;
    try { stat = statSync(full); } catch { continue; }
    if (stat.isDirectory() && depth > 0) {
      files.push(...walkDir(full, depth - 1));
    } else if (stat.isFile() && extname(entry) === '.md') {
      files.push(full);
    }
  }
  return files;
}

// ── Content extraction ────────────────────────────────────────────────────────

function extractTitle(content, fallback) {
  const m = content.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : fallback;
}

// Pull the first real sentence/paragraph from the doc — what a human would read
// to understand what it's about. Not the filename. The actual content.
function extractDescription(content) {
  // Strip frontmatter
  let body = content.replace(/^---[\s\S]*?---\n+/, '');
  // Strip the H1
  body = body.replace(/^#[^\n]+\n+/, '');

  // Try to find Goal/Purpose/Summary line first (common in plans/specs)
  const goalMatch = body.match(/^\*\*(?:Goal|Purpose|Summary|Overview):\*\*\s*(.+)$/m);
  if (goalMatch) return goalMatch[1].trim().replace(/\*\*/g, '');

  // Otherwise grab first real prose paragraph
  const lines = body.split('\n');
  const chunks = [];
  for (const line of lines) {
    const t = line.trim();
    // Skip empty, headings, code fences, table rows, blockquotes, list bullets, badges, html
    if (!t) { if (chunks.length) break; continue; }
    if (/^[#`|>*\-_\[<]/.test(t)) continue;
    if (/^\d+\./.test(t)) continue;
    if (t.length < 20) continue;
    chunks.push(t);
    if (chunks.join(' ').length > 180) break;
  }
  if (chunks.length) {
    const full = chunks.join(' ').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    return full.length > 200 ? full.slice(0, 197) + '…' : full;
  }
  return null;
}

// ── Index ─────────────────────────────────────────────────────────────────────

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
        const relPath     = relative(ROOT, absPath);
        const title       = extractTitle(content, basename(absPath, '.md').replace(/[-_]/g, ' '));
        const description = extractDescription(content);
        INDEX.push({ absPath, relPath, category: cat.key, title, description });
      }
    }
  }
}

// ── URL helpers ───────────────────────────────────────────────────────────────

function resolveDoc(urlPath) {
  const noHtml = urlPath.replace(/^\//, '').replace(/\.html$/, '');
  for (const doc of INDEX) {
    if (doc.relPath.replace(/\.md$/, '') === `docs/${noHtml}`) return doc;
    if (doc.relPath.replace(/\.md$/, '') === noHtml) return doc;
    if (basename(doc.relPath, '.md') === basename(noHtml)) return doc;
  }
  return null;
}

function docUrl(doc) {
  return '/' + doc.relPath.replace(/^docs\//, '').replace(/\.md$/, '') + '.html';
}

// ── HTML ──────────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

const CSS = `
  :root{
    --bg:#0b0d14;--surface:#13151f;--panel:#1a1d2a;--border:#252836;
    --text:#e2e8f0;--muted:#64748b;--dim:#3d4255;
    --accent:#6366f1;--accent2:#818cf8;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:flex;flex-direction:column;height:100vh;overflow:hidden}
  a{color:inherit;text-decoration:none}
  code,pre{font-family:'JetBrains Mono','Fira Code',monospace}

  /* ── Shell ── */
  .shell{display:flex;flex:1;overflow:hidden}

  /* ── Topbar ── */
  .topbar{display:flex;align-items:center;gap:16px;padding:0 20px;height:52px;border-bottom:1px solid var(--border);flex-shrink:0;background:var(--surface)}
  .topbar-logo{font-size:.95rem;font-weight:700;letter-spacing:-.01em}
  .topbar-logo span{color:var(--accent2)}
  .topbar-sub{font-size:.78rem;color:var(--muted);margin-left:4px}
  .topbar-search{margin-left:auto;position:relative}
  .topbar-search input{background:var(--panel);border:1px solid var(--border);border-radius:6px;padding:6px 12px 6px 32px;color:var(--text);font-size:.83rem;width:240px;outline:none}
  .topbar-search input:focus{border-color:var(--accent)}
  .topbar-search::before{content:'⌕';position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted);font-size:.95rem;pointer-events:none}
  .doc-count{font-size:.75rem;color:var(--muted);background:var(--panel);border:1px solid var(--border);border-radius:999px;padding:2px 10px;white-space:nowrap}

  /* ── Sidebar ── */
  .sidebar{width:300px;flex-shrink:0;border-right:1px solid var(--border);overflow-y:auto;padding:12px 0;background:var(--surface)}
  .sidebar::-webkit-scrollbar{width:4px}
  .sidebar::-webkit-scrollbar-thumb{background:var(--dim);border-radius:2px}

  .cat-group{margin-bottom:4px}
  .cat-header{display:flex;align-items:center;gap:8px;padding:8px 16px 6px;cursor:pointer;user-select:none}
  .cat-header:hover{background:var(--panel)}
  .cat-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
  .cat-label{font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);flex:1}
  .cat-count{font-size:.68rem;color:var(--dim)}
  .cat-arrow{font-size:.65rem;color:var(--dim);transition:transform .15s}
  .cat-group.open .cat-arrow{transform:rotate(90deg)}
  .cat-items{display:none}
  .cat-group.open .cat-items{display:block}

  .nav-item{display:block;padding:7px 16px 7px 28px;border-left:2px solid transparent;cursor:pointer;transition:background .1s}
  .nav-item:hover{background:var(--panel)}
  .nav-item.active{border-left-color:var(--accent);background:var(--panel)}
  .nav-item .nav-title{font-size:.82rem;color:var(--text);line-height:1.3;margin-bottom:2px}
  .nav-item.active .nav-title{color:var(--accent2)}
  .nav-item .nav-desc{font-size:.72rem;color:var(--muted);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .nav-item.hidden{display:none}
  .cat-group.all-hidden{display:none}

  /* ── Main ── */
  .main{flex:1;overflow-y:auto;padding:0}
  .main::-webkit-scrollbar{width:6px}
  .main::-webkit-scrollbar-thumb{background:var(--dim);border-radius:3px}

  /* ── Overview grid ── */
  .overview{padding:32px}
  .overview-hero{margin-bottom:32px}
  .overview-hero h1{font-size:1.6rem;font-weight:700;letter-spacing:-.02em;margin-bottom:6px}
  .overview-hero h1 em{color:var(--accent2);font-style:normal}
  .overview-hero p{color:var(--muted);font-size:.9rem}
  .overview-section{margin-bottom:36px}
  .overview-section-hd{display:flex;align-items:center;gap:10px;margin-bottom:14px}
  .overview-section-hd .dot{width:8px;height:8px;border-radius:50%}
  .overview-section-hd h2{font-size:.88rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  .overview-section-hd .cnt{font-size:.75rem;color:var(--dim)}
  .card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
  .card{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:16px 18px;cursor:pointer;transition:border-color .15s,background .15s}
  .card:hover{border-color:var(--accent);background:#1e2132}
  .card-title{font-size:.88rem;font-weight:600;color:var(--text);margin-bottom:6px;line-height:1.4}
  .card-desc{font-size:.78rem;color:var(--muted);line-height:1.55;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .card.hidden{display:none}
  .overview-section.all-hidden{display:none}

  /* ── Doc view ── */
  .doc-view{max-width:820px;margin:0 auto;padding:40px 40px 80px}
  .doc-breadcrumb{font-size:.78rem;color:var(--muted);margin-bottom:24px;display:flex;align-items:center;gap:6px}
  .doc-breadcrumb a{color:var(--accent);cursor:pointer}
  .doc-breadcrumb a:hover{text-decoration:underline}
  .doc-breadcrumb span{color:var(--dim)}
  .doc-body h1{font-size:1.9rem;font-weight:700;letter-spacing:-.02em;margin-bottom:24px;line-height:1.2}
  .doc-body h2{font-size:1.25rem;font-weight:600;margin:40px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--border)}
  .doc-body h3{font-size:1.05rem;font-weight:600;margin:28px 0 8px}
  .doc-body h4{font-size:.95rem;font-weight:600;margin:20px 0 6px;color:var(--muted)}
  .doc-body p{margin-bottom:14px;line-height:1.75;font-size:.92rem}
  .doc-body ul,.doc-body ol{margin:0 0 14px 22px}
  .doc-body li{margin-bottom:4px;line-height:1.65;font-size:.92rem}
  .doc-body code{background:var(--panel);border:1px solid var(--border);border-radius:4px;padding:1px 6px;font-size:.82em}
  .doc-body pre{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:16px;overflow-x:auto;margin-bottom:18px}
  .doc-body pre code{background:none;border:none;padding:0;font-size:.83rem;line-height:1.6}
  .doc-body table{width:100%;border-collapse:collapse;margin-bottom:18px;font-size:.85rem}
  .doc-body th{text-align:left;padding:8px 12px;border-bottom:2px solid var(--border);color:var(--muted);font-weight:600;font-size:.8rem;letter-spacing:.04em;text-transform:uppercase}
  .doc-body td{padding:8px 12px;border-bottom:1px solid var(--border);line-height:1.5}
  .doc-body blockquote{border-left:3px solid var(--accent);padding:8px 16px;color:var(--muted);margin-bottom:14px;background:var(--panel);border-radius:0 6px 6px 0}
  .doc-body a{color:var(--accent2)}
  .doc-body a:hover{text-decoration:underline}
  .doc-body hr{border:none;border-top:1px solid var(--border);margin:28px 0}
  .doc-body strong{color:var(--text)}
`;

// Build the sidebar HTML (shared across all pages)
function buildSidebar(activeRelPath = null) {
  const catMap = {};
  for (const cat of CATEGORIES) catMap[cat.key] = { ...cat, docs: [] };
  for (const doc of INDEX) {
    if (catMap[doc.category]) catMap[doc.category].docs.push(doc);
  }

  return CATEGORIES.map(cat => {
    const docs = catMap[cat.key]?.docs ?? [];
    if (docs.length === 0) return '';
    const isOpen = !activeRelPath || docs.some(d => d.relPath === activeRelPath);
    const items = docs.map(doc => {
      const active = doc.relPath === activeRelPath;
      const desc = doc.description ? `<div class="nav-desc">${esc(doc.description)}</div>` : '';
      return `<a class="nav-item${active ? ' active' : ''}" href="${esc(docUrl(doc))}" data-search="${esc((doc.title + ' ' + (doc.description ?? '')).toLowerCase())}">
        <div class="nav-title">${esc(doc.title)}</div>${desc}</a>`;
    }).join('');
    return `<div class="cat-group${isOpen ? ' open' : ''}">
      <div class="cat-header" onclick="toggleCat(this)">
        <span class="cat-dot" style="background:${cat.color}"></span>
        <span class="cat-label">${esc(cat.label)}</span>
        <span class="cat-count">${docs.length}</span>
        <span class="cat-arrow">▶</span>
      </div>
      <div class="cat-items">${items}</div>
    </div>`;
  }).join('');
}

// ── Index (overview) page ─────────────────────────────────────────────────────

function renderIndex() {
  const catMap = {};
  for (const cat of CATEGORIES) catMap[cat.key] = { ...cat, docs: [] };
  for (const doc of INDEX) {
    if (catMap[doc.category]) catMap[doc.category].docs.push(doc);
  }

  const sections = CATEGORIES.map(cat => {
    const docs = catMap[cat.key]?.docs ?? [];
    if (docs.length === 0) return '';
    const cards = docs.map(doc => {
      const desc = doc.description ? `<div class="card-desc">${esc(doc.description)}</div>` : '';
      return `<a class="card" href="${esc(docUrl(doc))}" data-search="${esc((doc.title + ' ' + (doc.description ?? '')).toLowerCase())}">
        <div class="card-title">${esc(doc.title)}</div>${desc}</a>`;
    }).join('');
    return `<div class="overview-section">
      <div class="overview-section-hd">
        <span class="dot" style="background:${cat.color}"></span>
        <h2>${esc(cat.label)}</h2>
        <span class="cnt">${docs.length} docs</span>
      </div>
      <div class="card-grid">${cards}</div>
    </div>`;
  }).join('');

  const sidebar = buildSidebar(null);

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARC Platform Intelligence Portal</title>
<style>${CSS}</style>
</head><body>
<div class="topbar">
  <div class="topbar-logo">ARC <span>Platform</span><span class="topbar-sub">Intelligence Portal</span></div>
  <div class="doc-count">${INDEX.length} documents</div>
  <div class="topbar-search"><input id="q" type="text" placeholder="Search docs…" autocomplete="off" oninput="doSearch(this.value)"></div>
</div>
<div class="shell">
  <nav class="sidebar" id="sidebar">${sidebar}</nav>
  <div class="main" id="main">
    <div class="overview">
      <div class="overview-hero">
        <h1>ARC <em>Platform</em> Intelligence</h1>
        <p>Everything the platform knows about itself — manual, operations, plans, specs, architecture, strategy</p>
      </div>
      ${sections}
    </div>
  </div>
</div>
<script>
function toggleCat(hd) {
  hd.parentElement.classList.toggle('open');
}
function doSearch(q) {
  const v = q.toLowerCase();
  // Filter sidebar nav items
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('hidden', v.length > 0 && !el.dataset.search.includes(v));
  });
  document.querySelectorAll('.cat-group').forEach(g => {
    const vis = [...g.querySelectorAll('.nav-item')].some(e => !e.classList.contains('hidden'));
    g.classList.toggle('all-hidden', v.length > 0 && !vis);
    if (v.length > 0 && vis) g.classList.add('open');
  });
  // Filter overview cards
  document.querySelectorAll('.card').forEach(el => {
    el.classList.toggle('hidden', v.length > 0 && !el.dataset.search.includes(v));
  });
  document.querySelectorAll('.overview-section').forEach(s => {
    const vis = [...s.querySelectorAll('.card')].some(e => !e.classList.contains('hidden'));
    s.classList.toggle('all-hidden', v.length > 0 && !vis);
  });
}
// Open all categories that have active items by default on overview
document.querySelectorAll('.cat-group').forEach(g => g.classList.add('open'));
</script>
</body></html>`;
}

// ── Doc page ──────────────────────────────────────────────────────────────────

function renderDoc(doc) {
  let content = '';
  try { content = readFileSync(doc.absPath, 'utf8'); } catch (e) {
    return errorPage(500, `Could not read: ${e.message}`);
  }
  let html = '';
  try {
    html = marked.parse(content.replace(/^---[\s\S]*?---\n+/, ''));
  } catch {
    html = `<pre>${esc(content)}</pre>`;
  }

  const cat = CATEGORIES.find(c => c.key === doc.category);
  const sidebar = buildSidebar(doc.relPath);

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.title)} — ARC Docs</title>
<style>${CSS}</style>
</head><body>
<div class="topbar">
  <div class="topbar-logo">ARC <span>Platform</span><span class="topbar-sub">Intelligence Portal</span></div>
  <div class="doc-count">${INDEX.length} documents</div>
  <div class="topbar-search"><input id="q" type="text" placeholder="Search docs…" autocomplete="off" oninput="doSearch(this.value)"></div>
</div>
<div class="shell">
  <nav class="sidebar" id="sidebar">${sidebar}</nav>
  <div class="main">
    <div class="doc-view">
      <div class="doc-breadcrumb">
        <a href="/">Overview</a>
        <span>›</span>
        <span style="color:${cat?.color ?? 'var(--muted)'}">${esc(cat?.label ?? doc.category)}</span>
        <span>›</span>
        <span style="color:var(--text)">${esc(doc.title)}</span>
      </div>
      <div class="doc-body">${html}</div>
    </div>
  </div>
</div>
<script>
function toggleCat(hd) {
  hd.parentElement.classList.toggle('open');
}
function doSearch(q) {
  const v = q.toLowerCase();
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('hidden', v.length > 0 && !el.dataset.search.includes(v));
  });
  document.querySelectorAll('.cat-group').forEach(g => {
    const vis = [...g.querySelectorAll('.nav-item')].some(e => !e.classList.contains('hidden'));
    g.classList.toggle('all-hidden', v.length > 0 && !vis);
    if (v.length > 0 && vis) g.classList.add('open');
  });
}
// Scroll active item into view
const active = document.querySelector('.nav-item.active');
if (active) active.scrollIntoView({ block: 'center' });
</script>
</body></html>`;
}

// ── Error page ────────────────────────────────────────────────────────────────

function errorPage(code, msg) {
  const body = `<!DOCTYPE html><html><body style="background:#0b0d14;color:#e2e8f0;font-family:sans-serif;padding:40px">
    <h1 style="color:#f87171;margin-bottom:12px">${code}</h1>
    <p style="color:#64748b;margin-bottom:20px">${esc(msg)}</p>
    <a href="/" style="color:#818cf8">← Back to overview</a></body></html>`;
  return { code, body };
}

// ── Server ────────────────────────────────────────────────────────────────────

buildIndex();

console.log('\n📚 ARC Platform Intelligence Portal');
console.log(`   Port : ${PORT}`);
for (const cat of CATEGORIES) {
  const n = INDEX.filter(d => d.category === cat.key).length;
  if (n > 0) console.log(`   ${cat.label.padEnd(16)} ${n} docs`);
}
console.log(`   ${'Total'.padEnd(16)} ${INDEX.length} docs\n`);

const server = createServer((req, res) => {
  const urlPath = new URL(req.url ?? '/', `http://localhost:${PORT}`).pathname;
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  };

  if (urlPath === '/favicon.ico') { res.writeHead(204); res.end(); return; }

  if (urlPath === '/') { send(200, renderIndex()); return; }

  if (urlPath.endsWith('.html')) {
    const doc = resolveDoc(urlPath);
    if (!doc) { const e = errorPage(404, `No doc found for: ${urlPath}`); send(e.code, e.body); return; }
    const result = renderDoc(doc);
    if (typeof result === 'object') { send(result.code, result.body); return; }
    send(200, result);
    return;
  }

  const e = errorPage(404, `Not found: ${urlPath}`);
  send(e.code, e.body);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} already in use. Stop any existing serve-docs process.\n`);
    process.exit(1);
  } else throw err;
});

server.listen(PORT, () => console.log(`✅ http://localhost:${PORT}\n`));
