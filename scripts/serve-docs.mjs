#!/usr/bin/env node
/**
 * serve-docs.mjs — ARC Platform Guide
 *
 * A human-readable guide to the ARC platform built from the master manual.
 * Reads the 32 chapter files and presents them as a clean, navigable website.
 * Port 4041.
 */

import { createServer }                                    from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, basename, extname, dirname }     from 'node:path';
import { fileURLToPath }                                   from 'node:url';
import { createRequire }                                   from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = join(__dirname, '..');
const PORT       = 4041;
const MANUAL_DIR = join(ROOT, 'docs/manual');

const require  = createRequire(import.meta.url);
const { marked } = require(join(ROOT, 'web/node_modules/marked'));

// ── Manual structure ──────────────────────────────────────────────────────────

const PARTS = [
  { num: '0', label: 'Overview',       color: '#6366f1', dir: 'part-0-overview',       desc: 'What ARC is, how it\'s built, and how access works' },
  { num: '1', label: 'Community',      color: '#10b981', dir: 'part-1-community',       desc: 'Marketplace, creator portal, and community features' },
  { num: '2', label: 'Production',     color: '#f59e0b', dir: 'part-2-production',      desc: 'Eagle print pipeline, EFOS, and fulfillment operations' },
  { num: '3', label: 'Creative',       color: '#ec4899', dir: 'part-3-creative',        desc: 'Chroma studio, CMS, artist tools, and color engine' },
  { num: '4', label: 'Governance',     color: '#8b5cf6', dir: 'part-4-governance',      desc: 'Trust, licensing, developer access, and exchanges' },
  { num: '5', label: 'Cortex',         color: '#00d4ff', dir: 'part-5-cortex',          desc: 'AI orchestration shell, constellation, and PTT system' },
  { num: '6', label: 'Administration', color: '#f97316', dir: 'part-6-administration',  desc: 'Infrastructure, database, monitoring, security, backups' },
  { num: '7', label: 'Developer',      color: '#94a3b8', dir: 'part-7-developer',       desc: 'API reference, webhooks, capabilities, and rate limits' },
];

// ── Chapter index ─────────────────────────────────────────────────────────────

let CHAPTERS = [];   // { num, title, desc, part, partLabel, partColor, absPath, relPath }
let CHAPTERS_BY_NUM = {};

function readFrontmatter(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const result = {};
  for (const line of m[1].split('\n')) {
    const [k, ...rest] = line.split(':');
    if (k && rest.length) result[k.trim()] = rest.join(':').trim().replace(/^"|"$/g, '');
  }
  return result;
}

function extractFirstParagraph(content) {
  // Strip frontmatter
  let body = content.replace(/^---[\s\S]*?---\n+/, '');
  // Strip H1
  body = body.replace(/^#[^\n]+\n+/, '');
  // Skip metadata line (bold key-value pairs)
  body = body.replace(/^\*\*[^*]+\*\*[^\n]*\n+/, '');
  // Skip horizontal rules
  body = body.replace(/^---+\n+/, '');
  // Skip section heading (## 1. Overview)
  body = body.replace(/^##[^\n]+\n+/, '');

  const lines = body.split('\n');
  const prose = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) { if (prose.length) break; continue; }
    if (/^[#|`>\-*_\[]/.test(t)) continue;
    if (/^\d+\./.test(t)) continue;
    if (t.length < 15) continue;
    prose.push(t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
    if (prose.join(' ').length > 220) break;
  }
  if (!prose.length) return null;
  const full = prose.join(' ');
  return full.length > 240 ? full.slice(0, 237) + '…' : full;
}

function buildChapterIndex() {
  CHAPTERS = [];
  for (const part of PARTS) {
    const partDir = join(MANUAL_DIR, part.dir);
    if (!existsSync(partDir)) continue;

    const files = readdirSync(partDir)
      .filter(f => extname(f) === '.md')
      .sort();

    for (const file of files) {
      const absPath = join(partDir, file);
      let content = '';
      try { content = readFileSync(absPath, 'utf8'); } catch { continue; }

      const fm    = readFrontmatter(content);
      const num   = fm.chapter ?? file.match(/ch-(\d+)/)?.[1] ?? '??';
      const title = fm.title   ?? content.match(/^#\s+Chapter \d+ — (.+)$/m)?.[1] ?? basename(file, '.md');
      const desc  = extractFirstParagraph(content);

      const ch = {
        num,
        title,
        desc,
        part:      part.num,
        partLabel: part.label,
        partColor: part.color,
        absPath,
        relPath: relative(ROOT, absPath),
      };
      CHAPTERS.push(ch);
      CHAPTERS_BY_NUM[num] = ch;
    }
  }
}

// Also index reference docs (ops, plans, specs) for the /operations/... route compat
const EXCLUDE = new Set(['node_modules', '.next', 'dist', 'dist-app', '_staging', 'build', '.git']);
let REF_DOCS = [];

function walkRef(dir, depth = Infinity) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir)) {
    if (EXCLUDE.has(entry)) continue;
    const full = join(dir, entry);
    let stat; try { stat = statSync(full); } catch { continue; }
    if (stat.isDirectory() && depth > 0) files.push(...walkRef(full, depth - 1));
    else if (stat.isFile() && extname(entry) === '.md') files.push(full);
  }
  return files;
}

function buildRefIndex() {
  REF_DOCS = [];
  const refDirs = ['docs/operations', 'docs/strategy', 'docs/developer'];
  for (const d of refDirs) {
    for (const absPath of walkRef(join(ROOT, d))) {
      const content = (() => { try { return readFileSync(absPath, 'utf8'); } catch { return ''; } })();
      const relPath = relative(ROOT, absPath);
      const title   = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? basename(absPath, '.md').replace(/[-_]/g, ' ');
      const desc    = extractFirstParagraph(content);
      REF_DOCS.push({ absPath, relPath, title, desc });
    }
  }
}

// ── HTML / CSS ────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

const CSS = `
:root {
  --bg: #0b0d14; --surface: #13151f; --panel: #1a1d2a; --border: #252836;
  --text: #e2e8f0; --muted: #64748b; --dim: #3d4255; --faint: #1e2132;
  --accent: #6366f1; --accent2: #818cf8;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { height: 100%; }
body { background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
a { color: inherit; text-decoration: none; }
code, pre { font-family: 'JetBrains Mono', 'Fira Code', monospace; }

/* ── Shell ── */
.shell { display: flex; flex: 1; overflow: hidden; }

/* ── Topbar ── */
.topbar { display: flex; align-items: center; gap: 16px; padding: 0 20px; height: 52px; border-bottom: 1px solid var(--border); flex-shrink: 0; background: var(--surface); }
.logo { font-size: .95rem; font-weight: 700; letter-spacing: -.01em; cursor: pointer; }
.logo em { color: var(--accent2); font-style: normal; }
.logo-sub { font-size: .72rem; color: var(--muted); margin-left: 6px; font-weight: 400; }
.chapter-count { font-size: .73rem; color: var(--muted); background: var(--panel); border: 1px solid var(--border); border-radius: 999px; padding: 2px 10px; }
.search-wrap { margin-left: auto; position: relative; }
.search-wrap input { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 6px 12px 6px 32px; color: var(--text); font-size: .83rem; width: 220px; outline: none; }
.search-wrap input:focus { border-color: var(--accent); }
.search-wrap::before { content: '⌕'; position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--muted); font-size: 1rem; pointer-events: none; }

/* ── Sidebar ── */
.sidebar { width: 280px; flex-shrink: 0; border-right: 1px solid var(--border); overflow-y: auto; background: var(--surface); }
.sidebar::-webkit-scrollbar { width: 4px; }
.sidebar::-webkit-scrollbar-thumb { background: var(--dim); border-radius: 2px; }

.part-group { border-bottom: 1px solid var(--border); }
.part-header { display: flex; align-items: center; gap: 8px; padding: 10px 16px; cursor: pointer; user-select: none; }
.part-header:hover { background: var(--faint); }
.part-pip { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.part-name { font-size: .78rem; font-weight: 600; flex: 1; }
.part-arrow { font-size: .6rem; color: var(--dim); transition: transform .15s; }
.part-group.open .part-arrow { transform: rotate(90deg); }
.part-chapters { display: none; padding-bottom: 4px; }
.part-group.open .part-chapters { display: block; }

.ch-link { display: flex; align-items: baseline; gap: 8px; padding: 6px 16px 6px 28px; cursor: pointer; border-left: 2px solid transparent; }
.ch-link:hover { background: var(--faint); }
.ch-link.active { border-left-color: var(--accent); background: var(--panel); }
.ch-num { font-size: .68rem; color: var(--dim); font-family: monospace; flex-shrink: 0; min-width: 18px; }
.ch-title { font-size: .8rem; color: var(--muted); line-height: 1.3; }
.ch-link.active .ch-title { color: var(--accent2); }
.ch-link.hidden { display: none; }

.ref-section { padding: 8px 0; }
.ref-header { padding: 8px 16px; font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.ref-link { display: block; padding: 5px 16px 5px 28px; font-size: .78rem; color: var(--muted); border-left: 2px solid transparent; }
.ref-link:hover { background: var(--faint); color: var(--text); }
.ref-link.active { border-left-color: var(--accent); color: var(--accent2); }
.ref-link.hidden { display: none; }
.part-group.nav-hidden { display: none; }

/* ── Main ── */
.main { flex: 1; overflow-y: auto; }
.main::-webkit-scrollbar { width: 6px; }
.main::-webkit-scrollbar-thumb { background: var(--dim); border-radius: 3px; }

/* ── Home page ── */
.home { max-width: 900px; margin: 0 auto; padding: 48px 40px 80px; }
.home-hero { margin-bottom: 48px; }
.home-hero h1 { font-size: 2rem; font-weight: 800; letter-spacing: -.03em; margin-bottom: 12px; line-height: 1.15; }
.home-hero h1 em { color: var(--accent2); font-style: normal; }
.home-hero p { color: var(--muted); font-size: .95rem; line-height: 1.7; max-width: 640px; }
.start-btn { display: inline-block; margin-top: 20px; background: var(--accent); color: #fff; font-size: .85rem; font-weight: 600; padding: 10px 22px; border-radius: 8px; transition: opacity .15s; }
.start-btn:hover { opacity: .85; }

.pillars { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 48px; }
.pillar { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 18px 20px; }
.pillar-name { font-size: .88rem; font-weight: 700; margin-bottom: 6px; }
.pillar-desc { font-size: .8rem; color: var(--muted); line-height: 1.6; }

.parts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
.part-card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 18px 20px; cursor: pointer; transition: border-color .15s, background .15s; display: block; }
.part-card:hover { border-color: var(--accent); background: var(--faint); }
.part-card-hd { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.part-card-pip { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.part-card-label { font-size: .85rem; font-weight: 700; }
.part-card-count { font-size: .72rem; color: var(--muted); }
.part-card-desc { font-size: .78rem; color: var(--muted); line-height: 1.55; }
.section-label { font-size: .72rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); margin-bottom: 14px; }

/* ── Chapter view ── */
.chapter-view { max-width: 820px; margin: 0 auto; padding: 40px 40px 80px; }
.breadcrumb { display: flex; align-items: center; gap: 6px; font-size: .78rem; color: var(--muted); margin-bottom: 28px; }
.breadcrumb a { color: var(--accent2); cursor: pointer; }
.breadcrumb a:hover { text-decoration: underline; }
.breadcrumb span { color: var(--dim); }

.ch-body h1 { font-size: 1.85rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 28px; line-height: 1.15; }
.ch-body h2 { font-size: 1.2rem; font-weight: 700; margin: 40px 0 12px; padding-bottom: 8px; border-bottom: 1px solid var(--border); }
.ch-body h3 { font-size: 1rem; font-weight: 700; margin: 28px 0 8px; }
.ch-body h4 { font-size: .92rem; font-weight: 600; margin: 20px 0 6px; color: var(--muted); }
.ch-body p { margin-bottom: 14px; line-height: 1.8; font-size: .93rem; color: #cbd5e1; }
.ch-body ul, .ch-body ol { margin: 0 0 14px 22px; }
.ch-body li { margin-bottom: 5px; line-height: 1.7; font-size: .93rem; color: #cbd5e1; }
.ch-body li > ul, .ch-body li > ol { margin-top: 4px; }
.ch-body strong { color: var(--text); }
.ch-body code { background: var(--panel); border: 1px solid var(--border); border-radius: 4px; padding: 1px 6px; font-size: .82em; }
.ch-body pre { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 18px; overflow-x: auto; margin-bottom: 20px; }
.ch-body pre code { background: none; border: none; padding: 0; font-size: .82rem; line-height: 1.65; }
.ch-body table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: .87rem; }
.ch-body th { text-align: left; padding: 9px 14px; border-bottom: 2px solid var(--border); color: var(--muted); font-weight: 700; font-size: .78rem; letter-spacing: .04em; text-transform: uppercase; }
.ch-body td { padding: 9px 14px; border-bottom: 1px solid var(--border); line-height: 1.55; vertical-align: top; }
.ch-body blockquote { border-left: 3px solid var(--accent); padding: 10px 18px; background: var(--faint); border-radius: 0 6px 6px 0; margin-bottom: 16px; color: var(--muted); }
.ch-body a { color: var(--accent2); }
.ch-body a:hover { text-decoration: underline; }
.ch-body hr { border: none; border-top: 1px solid var(--border); margin: 32px 0; }

.ch-nav { display: flex; justify-content: space-between; margin-top: 48px; padding-top: 24px; border-top: 1px solid var(--border); }
.ch-nav a { display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; background: var(--panel); border: 1px solid var(--border); border-radius: 8px; max-width: 220px; transition: border-color .15s; }
.ch-nav a:hover { border-color: var(--accent); }
.ch-nav-label { font-size: .7rem; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
.ch-nav-title { font-size: .83rem; color: var(--text); font-weight: 500; }
.ch-nav a:last-child { margin-left: auto; text-align: right; }
`;

// ── Sidebar HTML ──────────────────────────────────────────────────────────────

function buildSidebar(activeChNum = null) {
  const partSections = PARTS.map(part => {
    const chapters = CHAPTERS.filter(c => c.part === part.num);
    if (!chapters.length) return '';
    const isOpen = chapters.some(c => c.num === activeChNum) || !activeChNum;
    const links = chapters.map(ch => `
      <a class="ch-link${ch.num === activeChNum ? ' active' : ''}" href="/chapter/${ch.num}"
         data-search="${esc(ch.title.toLowerCase())}">
        <span class="ch-num">${ch.num}</span>
        <span class="ch-title">${esc(ch.title)}</span>
      </a>`).join('');
    return `
      <div class="part-group${isOpen ? ' open' : ''}">
        <div class="part-header" onclick="this.parentElement.classList.toggle('open')">
          <span class="part-pip" style="background:${part.color}"></span>
          <span class="part-name">Part ${part.num} — ${part.label}</span>
          <span class="part-arrow">▶</span>
        </div>
        <div class="part-chapters">${links}</div>
      </div>`;
  }).join('');

  const refLinks = REF_DOCS.map(doc => {
    const url = '/ref/' + doc.relPath.replace(/^docs\//, '').replace(/\.md$/, '') + '.html';
    const active = activeChNum === url;
    return `<a class="ref-link${active ? ' active' : ''}" href="${esc(url)}"
        data-search="${esc(doc.title.toLowerCase())}">${esc(doc.title)}</a>`;
  }).join('');

  const refSection = REF_DOCS.length ? `
    <div class="ref-section">
      <div class="ref-header">Reference</div>
      ${refLinks}
    </div>` : '';

  return `${partSections}${refSection}`;
}

// ── Home page ─────────────────────────────────────────────────────────────────

function renderHome() {
  const ch1 = CHAPTERS_BY_NUM['01'];
  const overviewText = ch1 ? (ch1.desc ?? '') : '';

  const pillars = [
    { name: 'Cortex', color: '#00d4ff', desc: 'AI orchestration constellation — autonomous agents, tool catalogs, memory, and multi-agent coordination. The brain of the platform.' },
    { name: 'EAGLE + EFOS', color: '#f59e0b', desc: 'Production-grade print pipeline with a deterministic raster image processor, per-channel color screening, ICC color management, and blockchain print attestation.' },
    { name: 'Chroma', color: '#ec4899', desc: 'GPU-accelerated image editing and studio management with 47 WebGL shaders, real-time adjustment pipeline, and capture session workflow.' },
    { name: 'Trust + Rights', color: '#8b5cf6', desc: 'Provenance chain covering digital fingerprinting, AIx authenticity scoring, Merkle accumulation, blockchain asset passports, and an immutable rights ledger.' },
  ];

  const pillarCards = pillars.map(p => `
    <div class="pillar">
      <div class="pillar-name" style="color:${p.color}">${esc(p.name)}</div>
      <div class="pillar-desc">${esc(p.desc)}</div>
    </div>`).join('');

  const partCards = PARTS.map(part => {
    const count = CHAPTERS.filter(c => c.part === part.num).length;
    return `
      <a class="part-card" href="/chapter/${CHAPTERS.find(c => c.part === part.num)?.num ?? '01'}">
        <div class="part-card-hd">
          <span class="part-card-pip" style="background:${part.color}"></span>
          <span class="part-card-label">Part ${part.num} — ${part.label}</span>
          <span class="part-card-count">${count} ch.</span>
        </div>
        <div class="part-card-desc">${esc(part.desc)}</div>
      </a>`;
  }).join('');

  const sidebar = buildSidebar(null);

  return page('ARC Platform Guide', sidebar, `
    <div class="home">
      <div class="home-hero">
        <h1>ARC <em>Platform</em> Guide</h1>
        <p>${esc(overviewText)}</p>
        <a class="start-btn" href="/chapter/01">Start Reading →</a>
      </div>
      <div class="section-label" style="margin-bottom:14px">The Four Subsystems</div>
      <div class="pillars" style="margin-bottom:48px">${pillarCards}</div>
      <div class="section-label" style="margin-bottom:14px">Contents</div>
      <div class="parts-grid">${partCards}</div>
    </div>`);
}

// ── Chapter page ──────────────────────────────────────────────────────────────

function renderChapter(num) {
  const ch = CHAPTERS_BY_NUM[num];
  if (!ch) return errorPage(404, `Chapter ${num} not found`);

  let content = '';
  try { content = readFileSync(ch.absPath, 'utf8'); } catch (e) { return errorPage(500, e.message); }

  // Strip frontmatter and metadata line
  let body = content.replace(/^---[\s\S]*?---\n+/, '');
  body = body.replace(/^\*\*Part:?\*\*[^\n]+\n+/, '');

  let html = '';
  try { html = marked.parse(body); } catch { html = `<pre>${esc(body)}</pre>`; }

  const idx    = CHAPTERS.findIndex(c => c.num === num);
  const prev   = CHAPTERS[idx - 1];
  const next   = CHAPTERS[idx + 1];
  const sidebar = buildSidebar(num);

  const prevLink = prev
    ? `<a href="/chapter/${prev.num}"><span class="ch-nav-label">← Previous</span><span class="ch-nav-title">Ch ${prev.num} — ${prev.title}</span></a>`
    : '<span></span>';
  const nextLink = next
    ? `<a href="/chapter/${next.num}"><span class="ch-nav-label">Next →</span><span class="ch-nav-title">Ch ${next.num} — ${next.title}</span></a>`
    : '<span></span>';

  return page(`${ch.title} — ARC Guide`, sidebar, `
    <div class="chapter-view">
      <div class="breadcrumb">
        <a href="/">Guide</a>
        <span>›</span>
        <span style="color:${ch.partColor}">Part ${ch.part} — ${esc(ch.partLabel)}</span>
        <span>›</span>
        <span style="color:var(--text)">Ch ${ch.num}</span>
      </div>
      <div class="ch-body">${html}</div>
      <div class="ch-nav">${prevLink}${nextLink}</div>
    </div>`);
}

// ── Reference doc page (ops/etc) ──────────────────────────────────────────────

function renderRef(urlPath) {
  // /ref/operations/DEPLOYMENT_RUNBOOK.html → docs/operations/DEPLOYMENT_RUNBOOK.md
  // Also support legacy /operations/... paths
  const noPrefix = urlPath.replace(/^\/ref\//, '').replace(/^\//, '').replace(/\.html$/, '');
  let doc = REF_DOCS.find(d => d.relPath.replace(/^docs\//, '').replace(/\.md$/, '') === noPrefix);
  if (!doc) doc = REF_DOCS.find(d => basename(d.relPath, '.md') === basename(noPrefix));
  if (!doc) return errorPage(404, `No reference doc found for: ${urlPath}`);

  let content = '';
  try { content = readFileSync(doc.absPath, 'utf8'); } catch (e) { return errorPage(500, e.message); }
  let html = '';
  try { html = marked.parse(content.replace(/^---[\s\S]*?---\n+/, '')); } catch { html = `<pre>${esc(content)}</pre>`; }

  const sidebar = buildSidebar(urlPath);

  return page(`${doc.title} — ARC Reference`, sidebar, `
    <div class="chapter-view">
      <div class="breadcrumb">
        <a href="/">Guide</a>
        <span>›</span>
        <span style="color:var(--muted)">Reference</span>
        <span>›</span>
        <span style="color:var(--text)">${esc(doc.title)}</span>
      </div>
      <div class="ch-body">${html}</div>
    </div>`);
}

// ── Page shell ────────────────────────────────────────────────────────────────

function page(title, sidebar, content) {
  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head><body>
<div class="topbar">
  <div class="logo" onclick="location.href='/'">ARC <em>Platform</em><span class="logo-sub">Guide</span></div>
  <div class="chapter-count">${CHAPTERS.length} chapters</div>
  <div class="search-wrap">
    <input id="q" type="text" placeholder="Search chapters…" autocomplete="off" oninput="doSearch(this.value)">
  </div>
</div>
<div class="shell">
  <nav class="sidebar">${sidebar}</nav>
  <div class="main">${content}</div>
</div>
<script>
function doSearch(q) {
  const v = q.toLowerCase().trim();
  document.querySelectorAll('.ch-link').forEach(el => {
    el.classList.toggle('hidden', !!v && !el.dataset.search.includes(v));
  });
  document.querySelectorAll('.ref-link').forEach(el => {
    el.classList.toggle('hidden', !!v && !el.dataset.search.includes(v));
  });
  document.querySelectorAll('.part-group').forEach(g => {
    const visible = [...g.querySelectorAll('.ch-link')].some(e => !e.classList.contains('hidden'));
    g.classList.toggle('nav-hidden', !!v && !visible);
    if (v && visible) g.classList.add('open');
  });
}
// Scroll active chapter into view in sidebar
const active = document.querySelector('.ch-link.active, .ref-link.active');
if (active) active.scrollIntoView({ block: 'center', behavior: 'instant' });
</script>
</body></html>`;
}

function errorPage(code, msg) {
  return {
    code,
    body: `<!DOCTYPE html><html><body style="background:#0b0d14;color:#e2e8f0;font-family:sans-serif;padding:48px">
      <h1 style="color:#f87171;margin-bottom:12px">${code}</h1>
      <p style="color:#64748b;margin-bottom:20px">${esc(msg)}</p>
      <a href="/" style="color:#818cf8">← Back to Guide</a></body></html>`,
  };
}

// ── Server ────────────────────────────────────────────────────────────────────

buildChapterIndex();
buildRefIndex();

console.log('\n📖 ARC Platform Guide');
console.log(`   Port    : ${PORT}`);
console.log(`   Chapters: ${CHAPTERS.length} (${PARTS.length} parts)`);
console.log(`   Reference: ${REF_DOCS.length} docs\n`);

const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', `http://localhost:${PORT}`).pathname;
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); };

  if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (path === '/') { send(200, renderHome()); return; }

  // /chapter/01 etc.
  const chMatch = path.match(/^\/chapter\/(\d+)/);
  if (chMatch) { const r = renderChapter(chMatch[1]); typeof r === 'object' ? send(r.code, r.body) : send(200, r); return; }

  // /ref/operations/... or legacy /operations/...
  if (path.startsWith('/ref/') || path.match(/^\/(operations|strategy|developer)\//)) {
    const r = renderRef(path); typeof r === 'object' ? send(r.code, r.body) : send(200, r); return;
  }

  const e = errorPage(404, `Not found: ${path}`);
  send(e.code, e.body);
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') { console.error(`\nPort ${PORT} already in use.\n`); process.exit(1); }
  else throw err;
});

server.listen(PORT, () => console.log(`✅ http://localhost:${PORT}\n`));
