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
import { PORTALS }                                         from './workflow-data.mjs';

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

/* ── Topbar map link ── */
/* ── Vis sidebar section ── */
.vis-section { border-bottom: 1px solid var(--border); padding-bottom: 4px; }
.vis-hdr { padding: 8px 16px 4px; font-size: .65rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
.vis-link { display: flex; align-items: center; gap: 8px; padding: 6px 16px 6px 24px; font-size: .8rem; color: var(--muted); border-left: 2px solid transparent; }
.vis-link:hover { background: var(--faint); color: var(--text); }
.vis-link.active { border-left-color: var(--accent); color: var(--accent2); background: var(--panel); }

/* ── Flows page ── */
.flows-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.flows-hdr { margin-bottom: 36px; }
.flows-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.flows-hdr p { font-size: .87rem; color: var(--muted); }
.flow-block { margin-bottom: 18px; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.flow-block-hdr { display: flex; align-items: center; gap: 10px; padding: 13px 20px; border-bottom: 1px solid var(--border); }
.flow-badge { font-size: .62rem; font-weight: 800; letter-spacing: .1em; color: #0b0d14; padding: 3px 8px; border-radius: 4px; text-transform: uppercase; }
.flow-title { font-size: .9rem; font-weight: 700; }
.flow-desc { padding: 12px 20px; font-size: .83rem; color: var(--muted); line-height: 1.65; border-bottom: 1px solid var(--border); }
.flow-diagram { padding: 22px 20px; background: var(--bg); overflow-x: auto; }

/* ── Roles page ── */
.roles-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.roles-hdr { margin-bottom: 32px; }
.roles-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.roles-hdr p { font-size: .87rem; color: var(--muted); }
.roles-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.role-card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; }
.role-card-name { font-size: .95rem; font-weight: 700; margin-bottom: 10px; display: flex; align-items: center; gap: 8px; }
.role-badge { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.role-portals { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 12px; }
.role-portal-tag { font-size: .68rem; font-family: monospace; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; padding: 2px 7px; color: var(--muted); }
.role-needs { font-size: .8rem; color: var(--muted); line-height: 1.65; }

/* ── Subsystem page ── */
.sys-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.sys-hdr { margin-bottom: 22px; }
.sys-name { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 4px; }
.sys-tagline { font-size: .88rem; color: var(--muted); max-width: 700px; line-height: 1.6; }
.sys-diagram { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: #0b0d14; padding: 24px 20px; margin-bottom: 14px; }
.sys-sections { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.sys-section { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; }
.sys-section-label { font-size: .63rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); margin-bottom: 10px; }
.sys-section-body { font-size: .82rem; color: var(--muted); line-height: 1.7; }
.sys-services { display: flex; flex-direction: column; gap: 4px; margin-bottom: 14px; }
.sys-service { font-size: .75rem; font-family: monospace; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; padding: 5px 10px; color: var(--text); }
.sys-ch-link { display: block; font-size: .78rem; color: var(--accent2); padding: 3px 0; }
.sys-ch-link:hover { text-decoration: underline; }

/* ── Homepage transformation ── */
.home-stats { display: flex; margin-bottom: 36px; background: var(--panel); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
.home-stat { flex: 1; padding: 14px 10px; text-align: center; border-right: 1px solid var(--border); }
.home-stat:last-child { border-right: none; }
.home-stat-num { font-size: 1.4rem; font-weight: 800; font-family: monospace; line-height: 1; }
.home-stat-lbl { font-size: .66rem; color: var(--muted); margin-top: 4px; }
.home-sys-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.home-sys-card { background: var(--panel); border: 1px solid var(--border); border-top: 3px solid transparent; border-radius: 10px; padding: 18px 20px; display: block; transition: background .15s; }
.home-sys-card:hover { background: var(--faint); }
.home-sys-name { font-size: .92rem; font-weight: 700; margin-bottom: 6px; }
.home-sys-tagline { font-size: .78rem; color: var(--muted); line-height: 1.6; margin-bottom: 10px; }
.home-sys-meta { font-size: .7rem; color: var(--dim); }
.home-guides { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.home-guide-card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px; display: block; transition: border-color .15s, background .15s; }
.home-guide-card:hover { border-color: var(--accent); background: var(--faint); }
.home-guide-icon { font-size: 1.3rem; margin-bottom: 8px; color: var(--accent2); }
.home-guide-name { font-size: .83rem; font-weight: 700; margin-bottom: 4px; }
.home-guide-desc { font-size: .73rem; color: var(--muted); line-height: 1.5; }

/* ── Connections page ── */
.conn-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.conn-hdr { margin-bottom: 28px; }
.conn-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.conn-hdr p { font-size: .87rem; color: var(--muted); }
.conn-diagram { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: #0b0d14; padding: 22px 20px; margin-bottom: 12px; }
.conn-legend { display: flex; gap: 20px; flex-wrap: wrap; background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 11px 16px; margin-bottom: 14px; }
.conn-legend-item { display: flex; align-items: center; gap: 7px; font-size: .74rem; color: var(--muted); }
.conn-legend-line { width: 22px; height: 2px; border-radius: 1px; }
.conn-legend-dash { width: 22px; height: 1px; background: repeating-linear-gradient(90deg, #4a5568 0, #4a5568 4px, transparent 4px, transparent 7px); }

/* ── Map page ── */
.map-page { max-width: 1140px; margin: 0 auto; padding: 36px 40px 80px; }
.map-hdr { margin-bottom: 30px; }
.map-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.map-hdr p { font-size: .87rem; color: var(--muted); }

.arch-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }

.cluster { background: var(--panel); border-radius: 10px; padding: 18px; border: 1px solid var(--border); }
.cluster-hdr { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--border); }
.cluster-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; margin-top: 4px; }
.cluster-label { font-size: .85rem; font-weight: 700; }
.cluster-sub { font-size: .72rem; color: var(--muted); margin-top: 2px; line-height: 1.4; }
.portal-list { display: flex; flex-direction: column; gap: 4px; }
.portal-node { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: var(--surface); border: 1px solid var(--border); border-radius: 6px; transition: border-color .15s; }
.portal-node:hover { border-color: var(--dim); }
.portal-node-name { font-size: .78rem; flex: 1; }
.portal-node-port { font-family: monospace; font-size: .7rem; color: var(--dim); }

.core-col { display: flex; flex-direction: column; gap: 10px; }
.api-box { background: var(--surface); border: 2px solid var(--accent); border-radius: 10px; padding: 16px 18px; text-align: center; }
.api-box-name { font-size: .95rem; font-weight: 800; color: var(--accent2); letter-spacing: -.01em; }
.api-box-detail { font-size: .7rem; color: var(--muted); margin-top: 4px; line-height: 1.65; }
.api-box-port { font-family: monospace; font-size: .82rem; color: var(--accent2); font-weight: 700; margin-top: 8px; }

.platform-box { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
.platform-box-label { font-size: .65rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); margin-bottom: 8px; }

.infra-mid { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
.infra-mid-label { font-size: .65rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); margin-bottom: 10px; }
.infra-mid-rows { display: flex; flex-direction: column; gap: 6px; }
.infra-mid-row { display: flex; flex-direction: column; gap: 2px; background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 7px 10px; }
.infra-mid-name { font-size: .77rem; color: var(--text); font-weight: 500; }
.infra-mid-detail { font-size: .68rem; color: var(--dim); }

.data-infra { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; grid-column: 1 / -1; }
.data-infra-label { font-size: .65rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); margin-bottom: 12px; }
.data-infra-items { display: flex; gap: 8px; flex-wrap: wrap; }
.data-infra-item { display: flex; flex-direction: column; gap: 2px; background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 8px 14px; }
.data-infra-item-name { font-size: .78rem; color: var(--text); font-weight: 500; }
.data-infra-item-detail { font-size: .68rem; color: var(--dim); }

.map-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 10px; }
.stat-card { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 14px; text-align: center; }
.stat-num { font-size: 1.6rem; font-weight: 800; font-family: monospace; line-height: 1; }
.stat-lbl { font-size: .7rem; color: var(--muted); margin-top: 4px; }

/* ── Chroma deep-dive ── */
.chroma-extra { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }
.chroma-portal-split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.chroma-portal-card { background: var(--panel); border: 1px solid var(--border); border-top: 3px solid transparent; border-radius: 10px; padding: 16px 18px; }
.chroma-portal-card-hd { font-size: .85rem; font-weight: 700; margin-bottom: 3px; }
.chroma-portal-card-port { font-family: monospace; font-size: .67rem; color: var(--dim); margin-bottom: 8px; }
.chroma-portal-card-role { font-size: .62rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 8px; }
.chroma-portal-card-body { font-size: .78rem; color: var(--muted); line-height: 1.65; }
.chroma-section { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; }
.chroma-section-label { font-size: .6rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--dim); margin-bottom: 10px; }
.tool-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(126px, 1fr)); gap: 6px; margin-top: 8px; }
.tool-group { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
.tool-group-name { font-size: .58rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #ec4899; margin-bottom: 7px; }
.tool-item { font-size: .71rem; color: var(--muted); padding: 2px 0; display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.tool-key { font-family: monospace; font-size: .63rem; background: var(--panel); border: 1px solid var(--dim); border-radius: 3px; padding: 1px 5px; color: var(--text); flex-shrink: 0; }

/* ── Workflows pages ── */
.wf-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.wf-page-hdr { margin-bottom: 32px; }
.wf-page-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.wf-page-hdr p { font-size: .87rem; color: var(--muted); }
.wf-portal-badge { display: inline-flex; align-items: center; font-size: .65rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; padding: 3px 10px; border-radius: 4px; margin-bottom: 8px; }
.wf-portal-title { font-size: 1.5rem; font-weight: 800; letter-spacing: -.02em; margin-bottom: 6px; }
.wf-portal-desc { font-size: .87rem; color: var(--muted); margin-bottom: 20px; line-height: 1.6; }
.wf-toc { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 28px; }
.wf-toc-chip { font-size: .75rem; padding: 4px 12px; background: var(--panel); border: 1px solid var(--border); border-radius: 20px; color: var(--muted); }
.wf-toc-chip:hover { border-color: var(--accent); color: var(--accent2); }
.wf-block { margin-bottom: 20px; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.wf-block-hdr { display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-bottom: 1px solid var(--border); }
.wf-block-name { font-size: .9rem; font-weight: 700; }
.wf-block-type { font-size: .65rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); margin-left: auto; }
.wf-block-desc { padding: 10px 20px; font-size: .82rem; color: var(--muted); line-height: 1.6; border-bottom: 1px solid var(--border); }
.wf-block-diagram { padding: 20px; background: #111827; overflow-x: auto; }
.wf-block-diagram svg { display: block; width: 100%; height: auto; }
.wf-index-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.wf-index-card { display: block; background: var(--panel); border: 1px solid var(--border); border-top: 3px solid transparent; border-radius: 12px; padding: 18px 20px; transition: border-color .15s; }
.wf-index-card:hover { border-color: var(--accent); background: var(--faint); }
.wf-index-card-cluster { font-size: .65rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 4px; }
.wf-index-card-name { font-size: .95rem; font-weight: 700; margin-bottom: 2px; }
.wf-index-card-port { font-family: monospace; font-size: .68rem; color: var(--dim); margin-bottom: 8px; }
.wf-index-card-desc { font-size: .8rem; color: var(--muted); line-height: 1.55; margin-bottom: 10px; }
.wf-index-card-count { font-size: .72rem; color: var(--dim); }
.wf-nav-cluster { padding: 5px 24px 1px; font-size: .6rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.wf-block-context { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; padding: 10px 20px 12px; border-bottom: 1px solid var(--border); }
.wf-context-label { font-size: .7rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); white-space: nowrap; padding-top: 1px; }
.wf-context-value { font-size: .82rem; color: var(--muted); line-height: 1.55; }
`;

// ── Sidebar HTML ──────────────────────────────────────────────────────────────

function buildSidebar(activeChNum = null) {
  const visSec = `
    <div class="vis-section">
      <div class="vis-hdr">Visuals</div>
      <a class="vis-link" href="/map"   data-path="/map">Platform Map</a>
      <a class="vis-link" href="/flows" data-path="/flows">Data Flows</a>
      <a class="vis-link" href="/ai"    data-path="/ai" style="color:#00d4ff">AI Architecture ★</a>
      <a class="vis-link" href="/roles" data-path="/roles">Roles &amp; Users</a>
      <a class="vis-link" href="/subsystem/cortex" data-path="/subsystem/cortex" style="padding-left:36px;font-size:.75rem">Cortex</a>
      <a class="vis-link" href="/subsystem/eagle"  data-path="/subsystem/eagle"  style="padding-left:36px;font-size:.75rem">EAGLE + EFOS</a>
      <a class="vis-link" href="/subsystem/chroma" data-path="/subsystem/chroma" style="padding-left:36px;font-size:.75rem">Chroma</a>
      <a class="vis-link" href="/subsystem/trust"  data-path="/subsystem/trust"  style="padding-left:36px;font-size:.75rem">Trust + Rights</a>
      <a class="vis-link" href="/connections" data-path="/connections">Connections</a>
      <a class="vis-link" href="/workflows" data-path="/workflows">Workflows</a>
      <div class="wf-nav-cluster" style="color:#f59e0b">EAGLE + EFOS</div>
      <a class="vis-link" href="/workflows/eagle-customer" data-path="/workflows/eagle-customer" style="padding-left:44px;font-size:.73rem">Eagle Customer</a>
      <a class="vis-link" href="/workflows/eagle-portal"   data-path="/workflows/eagle-portal"   style="padding-left:44px;font-size:.73rem">Eagle Portal</a>
      <a class="vis-link" href="/workflows/eagle-merch"    data-path="/workflows/eagle-merch"    style="padding-left:44px;font-size:.73rem">Eagle Merch</a>
      <div class="wf-nav-cluster" style="color:#ec4899">Chroma</div>
      <a class="vis-link" href="/workflows/chroma-studio"  data-path="/workflows/chroma-studio"  style="padding-left:44px;font-size:.73rem">Chroma Studio</a>
      <a class="vis-link" href="/workflows/chroma-artist"  data-path="/workflows/chroma-artist"  style="padding-left:44px;font-size:.73rem">Chroma Artist</a>
      <div class="wf-nav-cluster" style="color:#00d4ff">Cortex</div>
      <a class="vis-link" href="/workflows/admin-console"  data-path="/workflows/admin-console"  style="padding-left:44px;font-size:.73rem">Admin Console</a>
      <a class="vis-link" href="/workflows/cortex-ai"      data-path="/workflows/cortex-ai"      style="padding-left:44px;font-size:.73rem">Cortex AI</a>
      <div class="wf-nav-cluster" style="color:#8b5cf6">Commerce</div>
      <a class="vis-link" href="/workflows/marketplace"    data-path="/workflows/marketplace"    style="padding-left:44px;font-size:.73rem">Marketplace</a>
      <a class="vis-link" href="/workflows/artist-portal"  data-path="/workflows/artist-portal"  style="padding-left:44px;font-size:.73rem">Artist Portal</a>
      <a class="vis-link" href="/workflows/arc-exchange"   data-path="/workflows/arc-exchange"   style="padding-left:44px;font-size:.73rem">Arc Exchange</a>
      <a class="vis-link" href="/workflows/licensing-portal" data-path="/workflows/licensing-portal" style="padding-left:44px;font-size:.73rem">Licensing Portal</a>
      <div class="wf-nav-cluster" style="color:#94a3b8">Platform</div>
      <a class="vis-link" href="/workflows/developer-portal" data-path="/workflows/developer-portal" style="padding-left:44px;font-size:.73rem">Developer Portal</a>
    </div>`;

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

  return `${visSec}${partSections}${refSection}`;
}

// ── Home page ─────────────────────────────────────────────────────────────────

function renderHome() {
  const ch1 = CHAPTERS_BY_NUM['01'];
  const overviewText = ch1 ? (ch1.desc ?? '') : '';
  const sidebar = buildSidebar(null);

  const statsCells = [
    ['22', 'Next.js Portals'], ['4', 'Subsystems'], ['445+', 'DB Migrations'],
    ['160+', 'Capabilities'], ['80+', 'Route Groups'],
  ].map(([n, l]) => `
    <div class="home-stat">
      <div class="home-stat-num">${n}</div>
      <div class="home-stat-lbl">${l}</div>
    </div>`).join('');

  const sysCfg = [
    { id: 'cortex', label: 'Cortex',         color: '#00d4ff', tagline: 'AI orchestration shell — autonomous agents, tool registry, memory, and multi-agent coordination. The platform\'s intelligence layer.', portals: 4 },
    { id: 'eagle',  label: 'EAGLE + EFOS',   color: '#f59e0b', tagline: 'Production-grade print pipeline — deterministic RIP, ICC color management, per-channel halftone screening, and blockchain print attestation.', portals: 4 },
    { id: 'chroma', label: 'Chroma',         color: '#ec4899', tagline: 'GPU-accelerated image editing and studio management — 47 WebGL shaders, real-time adjustments, optical certification lock.', portals: 3 },
    { id: 'trust',  label: 'Trust + Rights', color: '#8b5cf6', tagline: 'Provenance chain — digital fingerprinting, AIx authenticity scoring, Merkle accumulation, blockchain asset passports, append-only rights ledger.', portals: 5 },
  ];
  const sysCards = sysCfg.map(s => `
    <a class="home-sys-card" href="/subsystem/${s.id}" style="border-top-color:${s.color}">
      <div class="home-sys-name" style="color:${s.color}">${esc(s.label)}</div>
      <div class="home-sys-tagline">${esc(s.tagline)}</div>
      <div class="home-sys-meta">${s.portals} portals · View Architecture →</div>
    </a>`).join('');

  const guides = [
    { href: '/map',         label: 'Platform Map',   desc: 'All 22 portals by subsystem',          icon: '◼' },
    { href: '/flows',       label: 'Data Flows',     desc: 'End-to-end system flow diagrams',       icon: '→' },
    { href: '/ai',          label: 'AI Architecture',desc: 'LLM · Ollama · KB · Sidecar diagram',   icon: '⬡' },
    { href: '/roles',       label: 'Roles & Users',  desc: 'Who uses ARC and what they do',         icon: '◎' },
    { href: '/connections', label: 'Connections',   desc: 'How the four subsystems relate',  icon: '⬡' },
  ];
  const guideCards = guides.map(g => `
    <a class="home-guide-card" href="${g.href}">
      <div class="home-guide-icon">${g.icon}</div>
      <div class="home-guide-name">${esc(g.label)}</div>
      <div class="home-guide-desc">${esc(g.desc)}</div>
    </a>`).join('');

  const partCards = PARTS.map(part => {
    const first = CHAPTERS.find(c => c.part === part.num);
    const count = CHAPTERS.filter(c => c.part === part.num).length;
    return `
      <a class="part-card" href="/chapter/${first?.num ?? '01'}">
        <div class="part-card-hd">
          <span class="part-card-pip" style="background:${part.color}"></span>
          <span class="part-card-label">Part ${part.num} — ${part.label}</span>
          <span class="part-card-count">${count} ch.</span>
        </div>
        <div class="part-card-desc">${esc(part.desc)}</div>
      </a>`;
  }).join('');

  return page('ARC Platform Guide', sidebar, `
    <div class="home">
      <div class="home-hero">
        <h1>ARC <em>Platform</em> Guide</h1>
        <p>${esc(overviewText)}</p>
        <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
          <a class="start-btn" href="/chapter/01">Start Reading →</a>
          <a class="start-btn" href="/connections" style="background:var(--panel);border:1px solid var(--border);color:var(--text)">Subsystem Connections →</a>
        </div>
      </div>

      <div class="home-stats">${statsCells}</div>

      <div class="section-label" style="margin-bottom:12px">The Four Subsystems</div>
      <div class="home-sys-cards">${sysCards}</div>

      <div class="section-label" style="margin-top:40px;margin-bottom:12px">Visual Guides</div>
      <div class="home-guides">${guideCards}</div>

      <div class="section-label" style="margin-top:40px;margin-bottom:12px">Contents — ${CHAPTERS.length} Chapters</div>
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
document.querySelectorAll('.vis-link[data-path]').forEach(el => {
  if (el.dataset.path === window.location.pathname) el.classList.add('active');
});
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

// ── Roles page ────────────────────────────────────────────────────────────────

function renderRolesPage() {
  const sidebar = buildSidebar(null);
  const roles = [
    { name: 'Operator',          color: '#00d4ff', portals: ['Cortex AI :3960', 'Eagle Portal :3700', 'Chroma Studio :3500'],    needs: 'AI-assisted workflow management, print job oversight, and studio scheduling. The Cortex shell is the primary daily interface — ask it for a status summary, then navigate to any flagged portal.' },
    { name: 'Administrator',     color: '#f97316', portals: ['Admin Console :3600', 'Cortex Dashboard :3950'],                   needs: 'Platform configuration, user and capability management, IP whitelist enforcement, session monitoring, audit log review, ETL control, and system diagnostics.' },
    { name: 'Artist / Creator',  color: '#ec4899', portals: ['Artist Portal :3200', 'Chroma Artist :3510'],                      needs: 'Asset uploads, optical certification requests, metadata editing, rights configuration, edition management, and revenue tracking.' },
    { name: 'Collector / Buyer', color: '#10b981', portals: ['Marketplace :3100', 'Public Portal :3400'],                        needs: 'Asset browsing, discovery, checkout, order history, and collector dashboard — wishlists, holdings, and holder rewards.' },
    { name: 'Print Technician',  color: '#f59e0b', portals: ['Eagle Customer :3800', 'Eagle Portal :3700'],                      needs: 'Print ordering, job tracking, EFOS calibration scheduling, provider facility coordination, and print run verification.' },
    { name: 'Licensing Manager', color: '#8b5cf6', portals: ['Licensing Portal :4200', 'Arc Exchange :4400'],                    needs: 'License negotiations, deal room management, contract signing, rights entitlement tracking, and royalty configuration.' },
    { name: 'Developer',         color: '#94a3b8', portals: ['Developer Portal :4100'],                                          needs: 'API key management, webhook subscription setup, rate limit status monitoring, and API reference documentation.' },
    { name: 'New Team Member',   color: '#6366f1', portals: ['Platform Guide :4041', 'Cortex AI :3960'],                         needs: 'Platform orientation and architecture understanding. Start with this Guide, then use the Cortex AI chat to explore the live system.' },
  ];
  const cards = roles.map(r => `
    <div class="role-card">
      <div class="role-card-name">
        <span class="role-badge" style="background:${r.color}"></span>
        <span style="color:${r.color}">${esc(r.name)}</span>
      </div>
      <div class="role-portals">${r.portals.map(p => `<span class="role-portal-tag">${esc(p)}</span>`).join('')}</div>
      <div class="role-needs">${esc(r.needs)}</div>
    </div>`).join('');
  return page('Roles & Users — ARC Guide', sidebar, `
    <div class="roles-page">
      <div class="roles-hdr">
        <h1>Roles &amp; Users</h1>
        <p>Who uses ARC, what they do, and where they work — eight distinct roles across the platform</p>
      </div>
      <div class="roles-grid">${cards}</div>
    </div>`);
}

// ── Subsystem architecture diagrams ───────────────────────────────────────────

function archSvg({ color, services, core, portals }) {
  const fid  = `a${++_flowId}`;
  const W    = 880;
  const sH   = 60;   // service box height
  const cH   = 62;   // core box height
  const pH   = 40;   // portal box height
  const sY   = 20;   // service top y
  const cY   = sY + sH + 28;         // 108
  const pY   = cY + cH + 20;         // 190
  const totH = pY + pH + 22;         // 252

  const ns  = services.length;
  const sW  = Math.min(200, Math.floor((W - 80) / ns) - 16);
  const sTW = ns * sW + (ns - 1) * 16;
  const sX0 = (W - sTW) / 2;

  const np  = portals.length;
  const pW  = Math.min(175, Math.floor((W - 80) / np) - 10);
  const pTW = np * pW + (np - 1) * 10;
  const pX0 = (W - pTW) / 2;

  const marker = `<marker id="${fid}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${color}" opacity="0.45"/></marker>`;

  const svcBoxes = services.map((s, i) => {
    const x  = sX0 + i * (sW + 16);
    const mx = x + sW / 2;
    const lY = s.sub ? sY + 24 : sY + 32;
    const bY = sY + 40;
    return `<rect x="${x}" y="${sY}" width="${sW}" height="${sH}" rx="7" fill="${color}10" stroke="${color}" stroke-width="1.5" stroke-opacity="0.45"/>
<text x="${mx}" y="${lY}" text-anchor="middle" fill="#e2e8f0" font-size="11.5" font-weight="700">${esc(s.label)}</text>
${s.sub ? `<text x="${mx}" y="${bY}" text-anchor="middle" fill="#4a5568" font-size="9.5">${esc(s.sub)}</text>` : ''}`;
  }).join('');

  const svcArrows = services.map((_, i) => {
    const x = sX0 + i * (sW + 16) + sW / 2;
    return `<line x1="${x}" y1="${sY + sH}" x2="${x}" y2="${cY - 2}" stroke="${color}" stroke-width="1" stroke-opacity="0.35" stroke-dasharray="3 2" marker-end="url(#${fid})"/>`;
  }).join('');

  const coreBox = `<rect x="30" y="${cY}" width="${W - 60}" height="${cH}" rx="8" fill="${color}0c" stroke="${color}" stroke-width="2" stroke-opacity="0.75"/>
<text x="${W / 2}" y="${cY + 26}" text-anchor="middle" fill="${color}" font-size="13" font-weight="800" letter-spacing="-0.3">${esc(core.label)}</text>
${core.sub ? `<text x="${W / 2}" y="${cY + 44}" text-anchor="middle" fill="#4a5568" font-size="9">${esc(core.sub)}</text>` : ''}`;

  const ptArrows = portals.map((_, i) => {
    const x = pX0 + i * (pW + 10) + pW / 2;
    return `<line x1="${x}" y1="${cY + cH}" x2="${x}" y2="${pY - 2}" stroke="${color}" stroke-width="1" stroke-opacity="0.35" stroke-dasharray="3 2" marker-end="url(#${fid})"/>`;
  }).join('');

  const ptBoxes = portals.map((p, i) => {
    const x   = pX0 + i * (pW + 10);
    const mx  = x + pW / 2;
    const lY  = p.port ? pY + 17 : pY + 22;
    const ptY = pY + 31;
    return `<rect x="${x}" y="${pY}" width="${pW}" height="${pH}" rx="6" fill="#13151f" stroke="${color}" stroke-width="1.2" stroke-opacity="0.5"/>
<text x="${mx}" y="${lY}" text-anchor="middle" fill="#e2e8f0" font-size="10.5" font-weight="600">${esc(p.label)}</text>
${p.port ? `<text x="${mx}" y="${ptY}" text-anchor="middle" fill="${color}" font-size="8.5" font-family="monospace" opacity="0.85">${esc(p.port)}</text>` : ''}`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${totH}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${marker}</defs>${svcBoxes}${svcArrows}${coreBox}${ptArrows}${ptBoxes}</svg>`;
}

const SUBSYSTEMS = {
  cortex: {
    label: 'Cortex',
    color: '#00d4ff',
    part:  'Cortex',
    tagline: 'The AI orchestration shell — autonomous agents, tool registry, memory, and multi-agent coordination.',
    what: 'Cortex is the brain of ARC. It runs a set of autonomous agents that observe every platform event over the eventBus and can act on the platform\'s behalf through the tool registry. Every tool call is capability-gated: the agent must hold the right CBAC capability, and every execution generates a signed receipt in the SOC2 audit log. Operators interact with Cortex through the AI chat interface at :3960; the Dashboard at :3950 shows what agents are doing in real time; the Lab at :3965 hosts experimental AI features.',
    services: [
      { label: 'eventBus',        sub: 'Platform-wide pub/sub' },
      { label: 'Tool Registry',   sub: '160+ CBAC-gated tools' },
      { label: 'aiChatService',   sub: 'LLM · tool calling · memory' },
    ],
    core: { label: 'CORTEX RUNTIME', sub: 'cortexRuntimeService · AI command catalog · policy gates · execution receipts · multi-agent coordination' },
    portals: [
      { label: 'Admin Console',    port: ':3600' },
      { label: 'Cortex Dashboard', port: ':3950' },
      { label: 'Cortex AI',        port: ':3960' },
      { label: 'Cortex Lab',       port: ':3965' },
    ],
  },
  eagle: {
    label: 'EAGLE + EFOS',
    color: '#f59e0b',
    part:  'Production',
    tagline: 'Production-grade print pipeline — deterministic RIP, ICC color management, per-channel screening, blockchain attestation.',
    what: 'EAGLE is the print production subsystem. Orders from any portal enter the printFulfillmentQueue and the Eagle Print Orchestrator picks them up. The EFOS RIP is deterministic: given the same input and configuration version, it always produces the same output. It applies ICC color profiles via LCMS2, runs per-channel halftone screening, enforces 8-gate policy checks, and submits the run hash to the blockchain. Every print job is traceable back to the exact EFOS config version that produced it.',
    services: [
      { label: 'eaglePrintOrchestrator',   sub: 'Job lifecycle management' },
      { label: 'eagleEfosConfigService',   sub: 'Determinism + versioning' },
      { label: 'eagleCustomerPortalSvc',   sub: 'Self-serve + commercial lanes' },
    ],
    core: { label: 'EFOS RIP ENGINE', sub: 'ICC color transform (LCMS2) · per-channel halftone screening · 8-gate policy enforcement · print run attestation' },
    portals: [
      { label: 'Eagle Portal',   port: ':3700' },
      { label: 'Eagle Customer', port: ':3800' },
      { label: 'Eagle Merch',    port: ':3850' },
      { label: 'Eagle Public',   port: ':4000' },
    ],
  },
  chroma: {
    label: 'Chroma',
    color: '#ec4899',
    part:  'Creative',
    tagline: 'GPU-accelerated image editing and studio management — 47 WebGL shaders, real-time adjustments, optical certification.',
    what: 'Chroma has two distinct portals for two distinct roles. CMS Studio (:3500) is an operator-only professional capture-to-master pipeline: session scheduling, a 30+ tool browser-based image editor with LUT baking, soft proofing, fingerprint verification, and admin approval queues. CMA Artist (:3510) is the artist-facing digital painting environment: full-screen canvas with 10 tools, layer compositing, auto-save, and version history. When an operator certifies an asset through the optical certification workflow, the quality metrics are locked and the asset advances to mastering — that quality lock is the signature of ARC authenticity.',
    services: [
      { label: 'captureSessionService', sub: 'File → structured session' },
      { label: '47 WebGL Shaders',      sub: 'Real-time GPU pipeline' },
      { label: 'qualityScoringService', sub: 'Certification + lock' },
    ],
    core: { label: 'CHROMA STUDIO ENGINE', sub: 'Real-time image adjustment · optical certification · quality scoring · color engine · capture session workflow' },
    portals: [
      { label: 'Chroma Studio', port: ':3500' },
      { label: 'Chroma Artist', port: ':3510' },
      { label: 'Chroma Public', port: ':3900' },
    ],
    extra: () => {
      const cmsFlow = flowSvg([
        { label: 'Create Session',   sub: 'Artwork intake + metadata',      port: ':3500',  color: '#ec4899' },
        { label: 'Load Raw Image',   sub: 'Open File → XHR upload',         port: '',       color: '#ec4899' },
        { label: 'Edit Graph',       sub: 'Layer stack · adjustments · ops', port: '',       color: '#ec4899' },
        { label: 'LUT Bake',         sub: 'Draft 17-node → Final 33-node',  port: '',       color: '#f59e0b' },
        { label: 'Soft Proof',       sub: 'ICC output simulation (F)',       port: '',       color: '#f59e0b' },
        { label: 'Commit + Export',  sub: 'Fingerprint → master_assets',    port: '',       color: '#10b981' },
      ], { nodeW: 140, nodeH: 72, gap: 22 });

      const toolGroups = [
        { name: 'NAV',     tools: [['Pan / Move','V'], ['Zoom','Z'], ['Rotate View','R'], ['Pixel Inspector','I']] },
        { name: 'MASK',    tools: [['Brush Mask','B'], ['Eraser Mask','E'], ['Gradient Mask','G'], ['Marquee','M'], ['Lasso','J'], ['Magic Wand','K']] },
        { name: 'RETOUCH', tools: [['Clone Stamp','S'], ['Healing Brush','O'], ['Spot Healing',''], ['Dodge / Burn','']] },
        { name: 'COLOR',   tools: [['WB Picker','W'], ['Exposure / Contrast','X'], ['Levels','L'], ['Curves','C'], ['HSL / Color Mix',''], ['Color Grading','']] },
        { name: 'GEO',     tools: [['Crop','P'], ['Straighten',''], ['Perspective',''], ['Free Transform','T']] },
        { name: 'QA',      tools: [['Soft Proof','F'], ['Gamut Warning','Q'], ['Patch Sampler','U'], ['Measure','']] },
        { name: 'OPS',     tools: [['Commit Recipe',''], ['Raise Incident','']] },
      ];

      const toolHtml = toolGroups.map(g => `
        <div class="tool-group">
          <div class="tool-group-name">${esc(g.name)}</div>
          ${g.tools.map(([name, key]) => `
            <div class="tool-item">
              <span>${esc(name)}</span>
              ${key ? `<span class="tool-key">${esc(key)}</span>` : ''}
            </div>`).join('')}
        </div>`).join('');

      return `
        <div class="chroma-extra">
          <div class="chroma-section-label">Two interfaces — one platform</div>
          <div class="chroma-portal-split">
            <div class="chroma-portal-card" style="border-top-color:#ec4899">
              <div class="chroma-portal-card-hd" style="color:#ec4899">Chroma Master Studio (CMS)</div>
              <div class="chroma-portal-card-port">port 3500 · operator-only</div>
              <div class="chroma-portal-card-role" style="color:#ec4899">Operators · Technicians · Admins</div>
              <div class="chroma-portal-card-body">Professional capture-to-master pipeline: session scheduling, 30+ tools across 7 groups, LUT baking (17-node draft → 33-node final), soft proofing, fingerprint verification, parity checks, and admin approval queues. Export seals the digital master into <code>master_assets</code>.</div>
            </div>
            <div class="chroma-portal-card" style="border-top-color:#f59e0b">
              <div class="chroma-portal-card-hd" style="color:#f59e0b">Chroma Master Artist (CMA)</div>
              <div class="chroma-portal-card-port">port 3510 · artist-facing</div>
              <div class="chroma-portal-card-role" style="color:#f59e0b">Artists · Creators</div>
              <div class="chroma-portal-card-body">Full-screen digital painting environment: 10 core tools (Brush, Eraser, Move, Eyedropper, Fill, Marquee, Lasso, Rectangle, Ellipse, Text), layer compositing with blend modes, HSB color panel with swatches, auto-save via IndexedDB + version history. No session scheduling — pure creation.</div>
            </div>
          </div>

          <div class="chroma-section">
            <div class="chroma-section-label">CMS Studio — Session Lifecycle (Capture → Export)</div>
            <div style="background:var(--bg);border-radius:8px;padding:18px 16px;overflow-x:auto;margin-top:8px">${cmsFlow}</div>
          </div>

          <div class="chroma-section">
            <div class="chroma-section-label">CMS ToolPalette — 7 Groups · 30+ Tools</div>
            <div class="tool-grid">${toolHtml}</div>
          </div>
        </div>`;
    },
  },
  trust: {
    label: 'Trust + Rights',
    color: '#8b5cf6',
    part:  'Governance',
    tagline: 'Provenance chain — digital fingerprinting, AIx authenticity scoring, Merkle accumulation, blockchain passports, rights ledger.',
    what: 'The Trust + Rights subsystem is ARC\'s provenance and governance layer. Every master asset gets a digital fingerprint, an AIx authenticity score, and a sealed color transform. These are accumulated into a Merkle tree and attested on-chain as an asset passport. The rights ledger is append-only: every licensing grant, restriction, and transfer is a new entry that can never be altered. The licensing deal room at :4200 facilitates negotiation; e-signature orchestration closes the loop from negotiation to executed contract to an immutable ledger entry.',
    services: [
      { label: 'arcTrustGateService',         sub: 'Provenance chain + verify' },
      { label: 'arcRightsLedgerService',       sub: 'Append-only entitlement log' },
      { label: 'arcLicensingDealRoomService',  sub: 'License negotiation' },
    ],
    core: { label: 'ASSET PASSPORT + PROVENANCE', sub: 'Digital fingerprint · AIx score · Merkle accumulation · sealed color transform · blockchain attestation (Polygon Amoy)' },
    portals: [
      { label: 'Artist Portal',   port: ':3200' },
      { label: 'ARC Portal',      port: ':3300' },
      { label: 'Licensing',       port: ':4200' },
      { label: 'Gallery Exchange',port: ':4300' },
      { label: 'Arc Exchange',    port: ':4400' },
    ],
  },
};

function renderSubsystemPage(id) {
  const sys = SUBSYSTEMS[id];
  if (!sys) return errorPage(404, `No subsystem: ${id}`);
  const sidebar  = buildSidebar(null);
  const diagram  = archSvg(sys);
  const relChs   = CHAPTERS.filter(ch => ch.partLabel === sys.part).slice(0, 5);
  const chLinks  = relChs.map(ch =>
    `<a class="sys-ch-link" href="/chapter/${ch.num}">Ch ${ch.num} — ${esc(ch.title)}</a>`).join('');
  const svcTags  = sys.services.map(s =>
    `<div class="sys-service">${esc(s.label)}</div>`).join('');
  const extraHtml = sys.extra ? sys.extra() : '';
  return page(`${sys.label} — ARC Guide`, sidebar, `
    <div class="sys-page">
      <div class="sys-hdr">
        <div class="sys-name" style="color:${sys.color}">${esc(sys.label)}</div>
        <div class="sys-tagline">${esc(sys.tagline)}</div>
      </div>
      <div class="sys-diagram">${diagram}</div>
      <div class="sys-sections">
        <div class="sys-section">
          <div class="sys-section-label">How it works</div>
          <div class="sys-section-body">${esc(sys.what)}</div>
        </div>
        <div class="sys-section">
          <div class="sys-section-label">Key services</div>
          <div class="sys-services">${svcTags}</div>
          ${chLinks ? `<div class="sys-section-label" style="margin-top:14px">Manual chapters</div>${chLinks}` : ''}
        </div>
      </div>
      ${extraHtml}
    </div>`);
}

// ── SVG Flow diagram helper ───────────────────────────────────────────────────

let _flowId = 0;

function flowSvg(steps, opts = {}) {
  const nodeW = opts.nodeW ?? 132;
  const nodeH = opts.nodeH ?? 74;
  const gap   = opts.gap   ?? 32;
  const pad   = opts.pad   ?? 18;
  const fid   = ++_flowId;

  const totalW = pad * 2 + steps.length * nodeW + (steps.length - 1) * gap;
  const totalH = nodeH + pad * 2;
  const cy     = pad + nodeH / 2;

  const uniqColors = [...new Set(steps.map(s => s.color))];
  const defs = uniqColors.map(c => {
    const mid = `fl${fid}${c.slice(1)}`;
    return `<marker id="${mid}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${c}" opacity="0.7"/></marker>`;
  }).join('');

  const arrows = steps.slice(0, -1).map((step, i) => {
    const mid = `fl${fid}${step.color.slice(1)}`;
    const x1  = pad + (i + 1) * nodeW + i * gap;
    const x2  = x1 + gap - 3;
    return `<line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="${step.color}" stroke-width="1.5" stroke-opacity="0.6" marker-end="url(#${mid})"/>`;
  }).join('');

  const nodes = steps.map((step, i) => {
    const x   = pad + i * (nodeW + gap);
    const mx  = x + nodeW / 2;
    const c   = step.color;
    const has = { sub: !!step.sub, port: !!step.port };
    const lines = 1 + (has.sub ? 1 : 0) + (has.port ? 1 : 0);

    let labelY, subY, portY;
    if (lines === 3) { labelY = cy - 13; subY = cy + 1;  portY = cy + 16; }
    else if (lines === 2) { labelY = cy - 7;  subY = cy + 9; }
    else { labelY = cy + 4; }

    let texts = `<text x="${mx}" y="${labelY}" text-anchor="middle" fill="#e2e8f0" font-size="11.5" font-weight="700">${esc(step.label)}</text>`;
    if (has.sub)  texts += `<text x="${mx}" y="${subY}"  text-anchor="middle" fill="#4e5a72" font-size="9.5">${esc(step.sub)}</text>`;
    if (has.port) texts += `<text x="${mx}" y="${portY}" text-anchor="middle" fill="${c}" font-size="9" font-family="monospace" opacity="0.85">${esc(step.port)}</text>`;

    return `<rect x="${x}" y="${pad}" width="${nodeW}" height="${nodeH}" rx="7" fill="#13151f" stroke="${c}" stroke-width="1.5" stroke-opacity="0.65"/>${texts}`;
  }).join('');

  return `<svg viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${arrows}${nodes}</svg>`;
}

// ── Linear workflow SVG helper ────────────────────────────────────────────────
// Renders a horizontal step-by-step flow. Each step: { label, sub, role }
// role: 'user' | 'system' | 'production' | 'hold' | 'error'

function linearWorkflowSvg(steps) {
  const ROLE = {
    user:       { fill: '#1e3a5f', stroke: '#3b7dd8', label: '#c8dcf7', sub: '#7a9bbf' },
    system:     { fill: '#1a2744', stroke: '#444466', label: '#aaaaaa', sub: '#666666' },
    production: { fill: '#1a3d1a', stroke: '#34a853', label: '#b8e0b8', sub: '#6a9b6a' },
    hold:       { fill: '#2a2010', stroke: '#f4a261', label: '#f4a261', sub: '#b88848' },
    error:      { fill: '#2a1a1a', stroke: '#e05252', label: '#e08080', sub: '#a06060' },
  };
  const LEGEND_LABEL = {
    user: 'Customer / user', system: 'System', production: 'Production', hold: 'Hold', error: 'Error',
  };
  const bW = 120, bH = 52, gap = 22, pad = 12;
  const n   = steps.length;
  const W   = pad * 2 + n * bW + (n - 1) * gap;
  const H   = pad + bH + 20;
  const mid = `lwf${++_flowId}`;
  const defs = `<marker id="${mid}" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#444"/></marker>`;
  const els = steps.map((s, i) => {
    const c   = ROLE[s.role] ?? ROLE.system;
    const x   = pad + i * (bW + gap);
    const cx  = x + bW / 2;
    const arr = i < n - 1
      ? `<line x1="${x + bW}" y1="${pad + bH / 2}" x2="${x + bW + gap - 2}" y2="${pad + bH / 2}" stroke="#444" stroke-width="1.5" marker-end="url(#${mid})"/>`
      : '';
    return `<rect x="${x}" y="${pad}" width="${bW}" height="${bH}" rx="7" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.5"/>` +
      `<text x="${cx}" y="${pad + 15}" text-anchor="middle" fill="${c.stroke}" font-size="9" font-weight="700" font-family="system-ui,sans-serif">${i + 1}</text>` +
      `<text x="${cx}" y="${pad + 31}" text-anchor="middle" fill="${c.label}" font-size="11" font-weight="500" font-family="system-ui,sans-serif">${esc(s.label)}</text>` +
      (s.sub ? `<text x="${cx}" y="${pad + 45}" text-anchor="middle" fill="${c.sub}" font-size="9" font-family="system-ui,sans-serif">${esc(s.sub)}</text>` : '') +
      arr;
  }).join('');
  // Deduplicate roles preserving first-appearance order
  const seen = new Set();
  const usedRoles = steps.map(s => s.role ?? 'system').filter(r => !seen.has(r) && seen.add(r));
  let lx = pad;
  const legend = usedRoles.map(r => {
    const c   = ROLE[r] ?? ROLE.system;
    const lbl = LEGEND_LABEL[r] ?? r;
    const item = `<rect x="${lx}" y="${pad + bH + 8}" width="9" height="9" rx="2" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.2"/>` +
      `<text x="${lx + 13}" y="${pad + bH + 17}" fill="#666" font-size="8.5" font-family="system-ui,sans-serif">${esc(lbl)}</text>`;
    lx += lbl.length * 5.8 + 22;
    return item;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${els}${legend}</svg>`;
}

// ── Node-map workflow SVG functions ──────────────────────────────────────────

function eaglePortalPrintJobSvg() {
  const fid = `epj${++_flowId}`;
  return `<svg viewBox="0 0 820 222" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="18" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Eagle Portal — Print Job</text>
<rect x="10" y="30" width="130" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="75" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Job Queue</text>
<text x="75" y="66" text-anchor="middle" fill="#666" font-size="9">Incoming orders</text>
<line x1="140" y1="54" x2="180" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="180" y="30" width="140" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="250" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">RIP Processing</text>
<text x="250" y="66" text-anchor="middle" fill="#666" font-size="9">ICC color + rasterize</text>
<line x1="320" y1="54" x2="360" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="360" y="30" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="420" y="50" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Print</text>
<text x="420" y="66" text-anchor="middle" fill="#6a9b6a" font-size="9">Aqueous / sublimation</text>
<line x1="480" y1="54" x2="520" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="520" y="30" width="130" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="585" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">QC Inspection</text>
<text x="585" y="66" text-anchor="middle" fill="#666" font-size="9">Pass or reject</text>
<line x1="650" y1="54" x2="690" y2="54" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="670" y="47" text-anchor="middle" fill="#34a853" font-size="9">pass</text>
<rect x="690" y="30" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="750" y="50" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Fulfilled</text>
<text x="750" y="66" text-anchor="middle" fill="#6a9b6a" font-size="9">Ship to customer</text>
<polyline points="585,78 585,172 510,172" fill="none" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="602" y="128" fill="#e05252" font-size="9">reject</text>
<rect x="360" y="148" width="150" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="435" y="168" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Reprint Queue</text>
<text x="435" y="184" text-anchor="middle" fill="#a06060" font-size="9">QC reject → re-queue</text>
<polyline points="360,172 310,172 310,54 360,54" fill="none" stroke="#e05252" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}r)"/>
<text x="295" y="115" text-anchor="middle" fill="#a05050" font-size="9" transform="rotate(-90,295,115)">reprint</text>
<rect x="10" y="207" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="23" y="215" fill="#555" font-size="8.5">System / automated</text>
<rect x="155" y="207" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="168" y="215" fill="#555" font-size="8.5">Production</text>
<rect x="240" y="207" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="253" y="215" fill="#555" font-size="8.5">Reject / reprint</text>
</svg>`;
}

function chromaStudioCaptureSessionSvg() {
  const fid = `ccs${++_flowId}`;
  return `<svg viewBox="0 0 820 165" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}a" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f4a261"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Chroma Studio — Capture Session</text>
<rect x="10" y="28" width="105" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="62" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Schedule</text>
<text x="62" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Book session slot</text>
<line x1="115" y1="52" x2="155" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="155" y="28" width="110" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="210" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Capture</text>
<text x="210" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">High-res camera scan</text>
<line x1="265" y1="52" x2="305" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="305" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="365" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Raw Ingest</text>
<text x="365" y="64" text-anchor="middle" fill="#666" font-size="9">File linked to session</text>
<line x1="425" y1="52" x2="465" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="465" y="28" width="110" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="520" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">QA Hold</text>
<text x="520" y="64" text-anchor="middle" fill="#b88848" font-size="9">Review quality gate</text>
<line x1="575" y1="52" x2="615" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="595" y="45" text-anchor="middle" fill="#34a853" font-size="9">continue</text>
<rect x="615" y="28" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="675" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Mastering</text>
<text x="675" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Advanced to master</text>
<polyline points="520,76 520,115 210,115 210,76" fill="none" stroke="#f4a261" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}a)"/>
<text x="365" y="130" text-anchor="middle" fill="#b88848" font-size="9">retry — re-capture required</text>
<rect x="10" y="148" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="156" fill="#555" font-size="8.5">Operator / user</text>
<rect x="125" y="148" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="138" y="156" fill="#555" font-size="8.5">System</text>
<rect x="195" y="148" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="208" y="156" fill="#555" font-size="8.5">Hold</text>
<rect x="250" y="148" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="263" y="156" fill="#555" font-size="8.5">Production</text>
</svg>`;
}

function chromaStudioOpticalCertSvg() {
  const fid = `coc${++_flowId}`;
  return `<svg viewBox="0 0 820 170" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Chroma Studio — Optical Certification</text>
<rect x="10" y="28" width="100" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="60" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Submit</text>
<text x="60" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Request cert</text>
<line x1="110" y1="52" x2="150" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="28" width="135" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="217" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Fingerprint Check</text>
<text x="217" y="64" text-anchor="middle" fill="#666" font-size="9">Digital fingerprint verify</text>
<line x1="285" y1="52" x2="325" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="325" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="385" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">AIx Score</text>
<text x="385" y="64" text-anchor="middle" fill="#666" font-size="9">Authenticity score</text>
<line x1="445" y1="52" x2="485" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="485" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="545" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Color Lock</text>
<text x="545" y="64" text-anchor="middle" fill="#666" font-size="9">Seal color transform</text>
<line x1="605" y1="52" x2="645" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="625" y="45" text-anchor="middle" fill="#34a853" font-size="9">pass</text>
<rect x="645" y="28" width="160" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="725" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Cert Issued</text>
<text x="725" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">→ master_assets</text>
<line x1="545" y1="76" x2="545" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="560" y="101" fill="#e05252" font-size="9">fail</text>
<rect x="485" y="118" width="120" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="545" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Cert Failed</text>
<text x="545" y="154" text-anchor="middle" fill="#a06060" font-size="9">Returned to artist</text>
<rect x="10" y="152" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="160" fill="#555" font-size="8.5">Operator action</text>
<rect x="128" y="152" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="141" y="160" fill="#555" font-size="8.5">System</text>
<rect x="200" y="152" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="213" y="160" fill="#555" font-size="8.5">Certified</text>
<rect x="278" y="152" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="291" y="160" fill="#555" font-size="8.5">Failed</text>
</svg>`;
}

function cortexAiAgentDispatchSvg() {
  const fid = `cad${++_flowId}`;
  return `<svg viewBox="0 0 820 192" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Cortex AI — Agent Dispatch</text>
<rect x="10" y="22" width="90" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="55" y="42" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Prompt</text>
<text x="55" y="58" text-anchor="middle" fill="#7a9bbf" font-size="9">Operator input</text>
<line x1="100" y1="46" x2="120" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="120" y="22" width="120" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="180" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Intent Parse</text>
<text x="180" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Classify request</text>
<line x1="240" y1="46" x2="260" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="260" y="22" width="130" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="325" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Agent Selected</text>
<text x="325" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Route to specialist</text>
<line x1="390" y1="46" x2="410" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="410" y="22" width="140" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="480" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Tool Registry</text>
<text x="480" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Look up tool def</text>
<polyline points="480,70 480,102 65,102 65,120" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="10" y="120" width="110" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="65" y="140" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Cap Check</text>
<text x="65" y="156" text-anchor="middle" fill="#5aa8b8" font-size="9">CBAC gate</text>
<line x1="120" y1="144" x2="150" y2="144" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="120" width="110" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="205" y="140" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Execute</text>
<text x="205" y="156" text-anchor="middle" fill="#6a9b6a" font-size="9">Tool call runs</text>
<line x1="260" y1="144" x2="290" y2="144" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<rect x="290" y="120" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="350" y="140" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Audit Log</text>
<text x="350" y="156" text-anchor="middle" fill="#6a9b6a" font-size="9">Signed receipt</text>
<rect x="10" y="178" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="186" fill="#555" font-size="8.5">Operator</text>
<rect x="95" y="178" width="9" height="9" rx="2" fill="#1a2744" stroke="#00d4ff" stroke-width="1.2"/>
<text x="108" y="186" fill="#555" font-size="8.5">Cortex AI</text>
<rect x="192" y="178" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="205" y="186" fill="#555" font-size="8.5">Execution / audit</text>
</svg>`;
}

function artistPortalCertificationRequestSvg() {
  const fid = `apc${++_flowId}`;
  return `<svg viewBox="0 0 820 170" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Artist Portal — Certification Request</text>
<rect x="10" y="28" width="90" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="55" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Submit</text>
<text x="55" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Request cert</text>
<line x1="100" y1="52" x2="130" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="130" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="190" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Fingerprint</text>
<text x="190" y="64" text-anchor="middle" fill="#666" font-size="9">Digital hash verify</text>
<line x1="250" y1="52" x2="280" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="280" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="340" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">AIx Score</text>
<text x="340" y="64" text-anchor="middle" fill="#666" font-size="9">Authenticity score</text>
<line x1="400" y1="52" x2="430" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="430" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="495" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Operator Review</text>
<text x="495" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Manual approval</text>
<line x1="560" y1="52" x2="600" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="580" y="45" text-anchor="middle" fill="#34a853" font-size="9">approved</text>
<rect x="600" y="28" width="140" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="670" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">master_assets</text>
<text x="670" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Certified + sealed</text>
<line x1="495" y1="76" x2="495" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="510" y="101" fill="#e05252" font-size="9">rejected</text>
<rect x="430" y="118" width="130" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="495" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Rejected</text>
<text x="495" y="154" text-anchor="middle" fill="#a06060" font-size="9">Feedback to artist</text>
<rect x="10" y="150" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="158" fill="#555" font-size="8.5">Artist / operator</text>
<rect x="138" y="150" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="151" y="158" fill="#555" font-size="8.5">System</text>
<rect x="210" y="150" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="223" y="158" fill="#555" font-size="8.5">Certified</text>
<rect x="290" y="150" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="303" y="158" fill="#555" font-size="8.5">Rejected</text>
</svg>`;
}

function arcExchangeIpoSvg() {
  const fid = `aei${++_flowId}`;
  return `<svg viewBox="0 0 820 172" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Arc Exchange — IPO Participation</text>
<rect x="10" y="28" width="110" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="65" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Browse IPOs</text>
<text x="65" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Active rounds</text>
<line x1="120" y1="52" x2="150" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="215" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Review Funding</text>
<text x="215" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">FundingCard details</text>
<line x1="280" y1="52" x2="310" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="310" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="375" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Place Buy Order</text>
<text x="375" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Fixed IPO price</text>
<line x1="440" y1="52" x2="470" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="470" y="28" width="130" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="535" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">Funding Period</text>
<text x="535" y="64" text-anchor="middle" fill="#b88848" font-size="9">Min threshold check</text>
<line x1="600" y1="52" x2="640" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="620" y="45" text-anchor="middle" fill="#34a853" font-size="9">funded</text>
<rect x="640" y="28" width="130" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="705" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Shares Issued</text>
<text x="705" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Holdings credited</text>
<line x1="535" y1="76" x2="535" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="550" y="101" fill="#e05252" font-size="9">failed</text>
<rect x="470" y="118" width="130" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="535" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Refund</text>
<text x="535" y="154" text-anchor="middle" fill="#a06060" font-size="9">Investment returned</text>
<rect x="10" y="154" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="162" fill="#555" font-size="8.5">Investor action</text>
<rect x="130" y="154" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="143" y="162" fill="#555" font-size="8.5">Hold / pending</text>
<rect x="255" y="154" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="268" y="162" fill="#555" font-size="8.5">Funded</text>
<rect x="328" y="154" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="341" y="162" fill="#555" font-size="8.5">Failed</text>
</svg>`;
}

function licensingPortalDealRoomSvg() {
  const fid = `ldr${++_flowId}`;
  return `<svg viewBox="0 0 820 165" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}a" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f4a261"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Licensing Portal — Deal Room</text>
<rect x="10" y="28" width="140" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="80" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Open Deal Room</text>
<text x="80" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Select asset + parties</text>
<line x1="150" y1="52" x2="180" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="180" y="28" width="120" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="240" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Draft Terms</text>
<text x="240" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">License terms + price</text>
<line x1="300" y1="52" x2="330" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="330" y="28" width="150" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="405" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">Counterparty Review</text>
<text x="405" y="64" text-anchor="middle" fill="#b88848" font-size="9">Accept or request changes</text>
<polyline points="405,76 405,128 240,128 240,76" fill="none" stroke="#f4a261" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}a)"/>
<text x="322" y="143" text-anchor="middle" fill="#b88848" font-size="9">revise — iterate terms</text>
<line x1="480" y1="52" x2="510" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="495" y="45" text-anchor="middle" fill="#34a853" font-size="9">accept</text>
<rect x="510" y="28" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="570" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Agreement</text>
<text x="570" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Terms finalized</text>
<line x1="630" y1="52" x2="660" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<rect x="660" y="28" width="110" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="715" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">E-Sign</text>
<text x="715" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Both parties sign</text>
<rect x="10" y="150" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="158" fill="#555" font-size="8.5">Negotiating party</text>
<rect x="150" y="150" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="163" y="158" fill="#555" font-size="8.5">Pending review</text>
<rect x="285" y="150" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="298" y="158" fill="#555" font-size="8.5">Agreement / signed</text>
</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────

function renderFlowsPage() {
  const sidebar = buildSidebar(null);

  const C = { purple: '#8b5cf6', pink: '#ec4899', amber: '#f59e0b', cyan: '#00d4ff', green: '#10b981', indigo: '#6366f1', blue: '#3b82f6' };

  const assetFlow = flowSvg([
    { label: 'Artist Portal',    sub: 'Upload media → S3',         port: ':3200',  color: C.green  },
    { label: 'Capture Session',  sub: 'File linked to session',     port: '',       color: C.pink   },
    { label: 'Chroma Studio',    sub: 'Certify · lock quality',     port: ':3500',  color: C.pink   },
    { label: 'Master Asset',     sub: 'Fingerprint computed',       port: '',       color: C.purple },
    { label: 'Blockchain Queue', sub: 'Polygon Amoy attestation',   port: '',       color: C.purple },
    { label: 'Asset Passport',   sub: 'Merkle · color transform',   port: '',       color: C.purple },
  ]);

  const printFlow = flowSvg([
    { label: 'Buyer Order',     sub: 'Marketplace / Eagle Customer', port: ':3100/:3800', color: C.amber  },
    { label: 'Print Queue',     sub: 'printFulfillmentQueue',        port: '',            color: C.amber  },
    { label: 'EFOS RIP',        sub: 'ICC color · per-ch. screen',   port: '',            color: C.amber  },
    { label: 'Print Provider',  sub: 'Physical job dispatched',       port: '',            color: C.amber  },
    { label: 'Attestation',     sub: 'Print run hash → blockchain',   port: '',            color: C.purple },
  ], { nodeW: 150 });

  const cortexFlow = flowSvg([
    { label: 'System Event',   sub: 'eventBus pub/sub',            port: '',      color: C.cyan   },
    { label: 'Cortex Agent',   sub: 'Agent observes + decides',    port: ':3960', color: C.cyan   },
    { label: 'Tool Registry',  sub: 'Capability-gated call',       port: '',      color: C.cyan   },
    { label: 'Execution',      sub: 'Action + receipt logged',     port: '',      color: C.indigo },
    { label: 'Audit Log',      sub: 'SOC2-compliant trail',        port: '',      color: C.indigo },
  ], { nodeW: 150 });

  const rightsFlow = flowSvg([
    { label: 'Master Asset',   sub: 'Certified + fingerprinted',   port: '',      color: C.purple },
    { label: 'Deal Room',      sub: 'License negotiation',         port: ':4200', color: C.purple },
    { label: 'Contract',       sub: 'E-signature orchestration',   port: '',      color: C.purple },
    { label: 'Rights Ledger',  sub: 'Append-only rights log',      port: '',      color: C.purple },
    { label: 'Entitlement',    sub: 'Buyer access granted',        port: '',      color: C.green  },
  ], { nodeW: 150 });

  function block(badge, badgeColor, title, desc, svg) {
    return `
      <div class="flow-block">
        <div class="flow-block-hdr">
          <span class="flow-badge" style="background:${badgeColor}">${esc(badge)}</span>
          <span class="flow-title">${esc(title)}</span>
        </div>
        <div class="flow-desc">${esc(desc)}</div>
        <div class="flow-diagram">${svg}</div>
      </div>`;
  }

  return page('Data Flows — ARC Guide', sidebar, `
    <div class="flows-page">
      <div class="flows-hdr">
        <h1>Platform Data Flows</h1>
        <p>How information moves through ARC — end to end, from input to blockchain attestation</p>
      </div>

      ${block('Creation', C.green, 'Asset Creation Path',
        'An artist\'s work travels from raw upload through optical certification in Chroma Studio to a sealed, blockchain-attested asset passport — with fingerprint, Merkle accumulation, and a locked color transform locked at its core.',
        assetFlow)}

      ${block('Production', C.amber, 'Print Order Path',
        'A print order flows from buyer checkout through the EFOS RIP engine — deterministic ICC color transforms and per-channel halftone screening — to a physical print at a provider facility, with the run hash attested on-chain.',
        printFlow)}

      ${block('Cortex', C.cyan, 'Cortex AI Observation Loop',
        'The Cortex runtime continuously observes platform events over the eventBus. When an agent decides to act, it calls into the tool registry — every call is capability-gated against the actor\'s CBAC role — and every execution lands in the SOC2-compliant audit log with a signed receipt.',
        cortexFlow)}

      ${block('Governance', C.purple, 'Rights & Licensing Flow',
        'A master asset enters the deal room for license negotiation, passes through e-signature orchestration, and is written into the append-only rights ledger — defining every entitlement and restriction from that asset forward.',
        rightsFlow)}
    </div>`);
}

// ── Platform Map ──────────────────────────────────────────────────────────────

function renderMapPage() {
  const sidebar = buildSidebar(null);

  function clusterBlock(label, color, subdesc, portals) {
    const nodes = portals.map(p => `
      <a class="portal-node" href="http://localhost:${p.port}" target="_blank">
        <span class="portal-node-name">${esc(p.name)}</span>
        <span class="portal-node-port">:${p.port}</span>
      </a>`).join('');
    return `
      <div class="cluster">
        <div class="cluster-hdr">
          <span class="cluster-dot" style="background:${color}"></span>
          <div>
            <div class="cluster-label" style="color:${color}">${esc(label)}</div>
            <div class="cluster-sub">${esc(subdesc)}</div>
          </div>
        </div>
        <div class="portal-list">${nodes}</div>
      </div>`;
  }

  const platformWideNodes = [
    { name: 'ARC Hub',         port: 3050 },
    { name: 'ARC Community',   port: 3055 },
    { name: 'Developer Portal', port: 4100 },
    { name: 'Platform Guide',  port: 4041 },
    { name: 'Platform Manual', port: 4500 },
  ].map(p => `
    <a class="portal-node" href="http://localhost:${p.port}" target="_blank">
      <span class="portal-node-name">${esc(p.name)}</span>
      <span class="portal-node-port">:${p.port}</span>
    </a>`).join('');

  const infraMidRows = [
    { name: 'SQLite (WAL)',      detail: '445+ migrations · WAL mode' },
    { name: 'Litestream → S3',   detail: 'continuous real-time replication' },
    { name: 'DuckDB Data Lake',  detail: 'streaming analytics events' },
    { name: 'Prometheus',        detail: '10 alert rules · Alertmanager' },
    { name: 'OpenTelemetry',     detail: 'distributed tracing' },
  ].map(r => `
    <div class="infra-mid-row">
      <span class="infra-mid-name">${esc(r.name)}</span>
      <span class="infra-mid-detail">${esc(r.detail)}</span>
    </div>`).join('');

  const dataInfraItems = [
    { name: 'SQLite (WAL)',          detail: '445+ migrations · better-sqlite3 · WAL mode' },
    { name: 'Litestream',            detail: 'continuous WAL replication → S3' },
    { name: 'S3 Object Storage',     detail: 'media · archives · derivatives · audit WORM' },
    { name: 'DuckDB',                detail: 'analytics data lake · streaming event writes' },
    { name: 'Kubernetes',            detail: 'Kustomize · RBAC · NetworkPolicies · PDBs' },
    { name: 'Prometheus + Grafana',  detail: '10 alert rules · Alertmanager → Slack · 2 dashboards' },
    { name: 'OpenTelemetry',         detail: 'distributed tracing across all backend services' },
    { name: 'Sentry',                detail: 'optional error tracking (SENTRY_DSN)' },
  ].map(d => `
    <div class="data-infra-item">
      <span class="data-infra-item-name">${esc(d.name)}</span>
      <span class="data-infra-item-detail">${esc(d.detail)}</span>
    </div>`).join('');

  return page('Platform Map — ARC Guide', sidebar, `
    <div class="map-page">
      <div class="map-hdr">
        <h1>ARC Platform Map</h1>
        <p>22 Next.js portals · 4 subsystems · 1 Fastify 5 backend · Click any portal to open it</p>
      </div>

      <div class="arch-grid">

        ${clusterBlock('Cortex', '#00d4ff',
          'AI orchestration, operator interfaces, and admin control',
          [
            { name: 'Admin Console',     port: 3600 },
            { name: 'Cortex Dashboard',  port: 3950 },
            { name: 'Cortex AI',         port: 3960 },
            { name: 'Cortex Lab',        port: 3965 },
          ])}

        <div class="core-col">
          <div class="api-box">
            <div class="api-box-name">Fastify 5 API</div>
            <div class="api-box-detail">TypeScript · 80+ route groups<br>JWT + CBAC · 160+ capabilities<br>OpenTelemetry · Prometheus metrics</div>
            <div class="api-box-port">:3000</div>
          </div>
          <div class="platform-box">
            <div class="platform-box-label">Platform-Wide</div>
            <div class="portal-list">${platformWideNodes}</div>
          </div>
        </div>

        ${clusterBlock('Trust + Rights + Commerce', '#8b5cf6',
          'Provenance, licensing, rights management, and marketplace',
          [
            { name: 'Marketplace',      port: 3100 },
            { name: 'Artist Portal',    port: 3200 },
            { name: 'ARC Portal',       port: 3300 },
            { name: 'Public Portal',    port: 3400 },
            { name: 'Licensing Portal', port: 4200 },
            { name: 'Gallery Exchange', port: 4300 },
            { name: 'Arc Exchange',     port: 4400 },
          ])}

        ${clusterBlock('EAGLE + EFOS', '#f59e0b',
          'Print production pipeline, EFOS RIP, and order fulfillment',
          [
            { name: 'Eagle Portal',   port: 3700 },
            { name: 'Eagle Customer', port: 3800 },
            { name: 'Eagle Merch',    port: 3850 },
            { name: 'Eagle Public',   port: 4000 },
          ])}

        <div class="infra-mid">
          <div class="infra-mid-label">Infrastructure Layer</div>
          <div class="infra-mid-rows">${infraMidRows}</div>
        </div>

        ${clusterBlock('Chroma', '#ec4899',
          'GPU-accelerated image editing and studio management',
          [
            { name: 'Chroma Studio', port: 3500 },
            { name: 'Chroma Artist', port: 3510 },
            { name: 'Chroma Public', port: 3900 },
          ])}

        <div class="data-infra">
          <div class="data-infra-label">Data Infrastructure</div>
          <div class="data-infra-items">${dataInfraItems}</div>
        </div>

      </div>

      <div class="map-stats">
        <div class="stat-card">
          <div class="stat-num" style="color:#00d4ff">22</div>
          <div class="stat-lbl">Next.js Portals</div>
        </div>
        <div class="stat-card">
          <div class="stat-num" style="color:#6366f1">80+</div>
          <div class="stat-lbl">Route Groups</div>
        </div>
        <div class="stat-card">
          <div class="stat-num" style="color:#f59e0b">445+</div>
          <div class="stat-lbl">DB Migrations</div>
        </div>
        <div class="stat-card">
          <div class="stat-num" style="color:#8b5cf6">160+</div>
          <div class="stat-lbl">CBAC Capabilities</div>
        </div>
      </div>
    </div>`);
}

// ── Connections diagram + page ────────────────────────────────────────────────

function connectionsSvg() {
  const C = '#00d4ff', P = '#ec4899', V = '#8b5cf6', A = '#f59e0b', G = '#10b981';
  const dim = '#4a5568', lt = '#c4c9d4';
  return `<svg viewBox="0 0 860 430" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block">
<defs>
  <marker id="mkc" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${C}" opacity="0.5"/></marker>
  <marker id="mkp" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${P}" opacity="0.6"/></marker>
  <marker id="mkv" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${V}" opacity="0.6"/></marker>
  <marker id="mka" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${A}" opacity="0.6"/></marker>
</defs>

<!-- CORTEX BAR -->
<rect x="30" y="20" width="800" height="52" rx="8" fill="${C}0c" stroke="${C}" stroke-width="2" stroke-opacity="0.7"/>
<text x="430" y="42" text-anchor="middle" fill="${C}" font-size="13" font-weight="800" letter-spacing="-0.3">CORTEX</text>
<text x="430" y="59" text-anchor="middle" fill="${dim}" font-size="9">eventBus · autonomous agents · tool registry — real-time observation of all platform events</text>

<!-- Cortex dashed lines -->
<line x1="130" y1="72" x2="130" y2="140" stroke="${C}" stroke-width="1" stroke-dasharray="3,2" stroke-opacity="0.35" marker-end="url(#mkc)"/>
<line x1="430" y1="72" x2="430" y2="109" stroke="${C}" stroke-width="1" stroke-dasharray="3,2" stroke-opacity="0.35" marker-end="url(#mkc)"/>
<line x1="730" y1="72" x2="730" y2="140" stroke="${C}" stroke-width="1" stroke-dasharray="3,2" stroke-opacity="0.35" marker-end="url(#mkc)"/>

<!-- CHROMA -->
<rect x="30" y="142" width="195" height="178" rx="8" fill="${P}10" stroke="${P}" stroke-width="1.5" stroke-opacity="0.5"/>
<text x="128" y="163" text-anchor="middle" fill="${P}" font-size="11.5" font-weight="800">CHROMA</text>
<line x1="46" y1="170" x2="210" y2="170" stroke="${P}" stroke-width="0.5" stroke-opacity="0.2"/>
<text x="128" y="187" text-anchor="middle" fill="${dim}" font-size="9">Capture session workflow</text>
<text x="128" y="201" text-anchor="middle" fill="${dim}" font-size="9">47 WebGL shaders (GPU)</text>
<text x="128" y="215" text-anchor="middle" fill="${dim}" font-size="9">Optical certification lock</text>
<text x="128" y="240" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Studio :3500</text>
<text x="128" y="256" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Artist :3510</text>
<text x="128" y="272" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Public :3900</text>

<!-- Chroma → Trust -->
<line x1="225" y1="231" x2="298" y2="231" stroke="${P}" stroke-width="1.8" stroke-opacity="0.65" marker-end="url(#mkp)"/>
<text x="262" y="223" text-anchor="middle" fill="${dim}" font-size="8.5">certified</text>
<text x="262" y="234" text-anchor="middle" fill="${dim}" font-size="8.5">assets</text>

<!-- TRUST+RIGHTS -->
<rect x="300" y="110" width="260" height="232" rx="8" fill="${V}10" stroke="${V}" stroke-width="2" stroke-opacity="0.72"/>
<text x="430" y="133" text-anchor="middle" fill="${V}" font-size="11.5" font-weight="800">TRUST + RIGHTS</text>
<line x1="316" y1="141" x2="544" y2="141" stroke="${V}" stroke-width="0.5" stroke-opacity="0.2"/>
<text x="430" y="159" text-anchor="middle" fill="${dim}" font-size="9">Asset passport + fingerprint</text>
<text x="430" y="173" text-anchor="middle" fill="${dim}" font-size="9">AIx authenticity scoring</text>
<text x="430" y="187" text-anchor="middle" fill="${dim}" font-size="9">Merkle accumulation</text>
<text x="430" y="201" text-anchor="middle" fill="${dim}" font-size="9">Append-only rights ledger</text>
<text x="430" y="215" text-anchor="middle" fill="${dim}" font-size="9">Blockchain attestation (Polygon Amoy)</text>
<text x="430" y="241" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Artist Portal :3200</text>
<text x="430" y="257" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Licensing :4200</text>
<text x="430" y="273" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">ARC Portal :3300</text>
<text x="430" y="289" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Gallery Exchange :4300</text>
<text x="430" y="305" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Arc Exchange :4400</text>

<!-- Trust → Commerce -->
<line x1="560" y1="231" x2="628" y2="231" stroke="${V}" stroke-width="1.8" stroke-opacity="0.65" marker-end="url(#mkv)"/>
<text x="594" y="223" text-anchor="middle" fill="${dim}" font-size="8.5">rights-managed</text>
<text x="594" y="234" text-anchor="middle" fill="${dim}" font-size="8.5">assets</text>

<!-- Trust → EAGLE (print requests, left arrow at x=413) -->
<line x1="413" y1="342" x2="413" y2="366" stroke="${V}" stroke-width="1.8" stroke-opacity="0.6" marker-end="url(#mkv)"/>
<!-- EAGLE → Trust (print attestation, right arrow at x=447) -->
<line x1="447" y1="366" x2="447" y2="342" stroke="${A}" stroke-width="1.8" stroke-opacity="0.6" marker-end="url(#mka)"/>
<text x="296" y="356" text-anchor="end" fill="${dim}" font-size="8.5">print requests</text>
<text x="564" y="356" text-anchor="start" fill="${dim}" font-size="8.5">print attestation</text>

<!-- EAGLE+EFOS -->
<rect x="300" y="368" width="260" height="44" rx="7" fill="${A}10" stroke="${A}" stroke-width="1.5" stroke-opacity="0.5"/>
<text x="430" y="387" text-anchor="middle" fill="${A}" font-size="11" font-weight="800">EAGLE + EFOS</text>
<text x="430" y="403" text-anchor="middle" fill="${dim}" font-size="9">RIP engine · ICC color · per-channel screening · print run hash → blockchain</text>

<!-- COMMERCE -->
<rect x="630" y="142" width="200" height="178" rx="8" fill="${G}10" stroke="${G}" stroke-width="1.5" stroke-opacity="0.5"/>
<text x="730" y="163" text-anchor="middle" fill="${G}" font-size="11.5" font-weight="800">COMMERCE</text>
<line x1="646" y1="170" x2="814" y2="170" stroke="${G}" stroke-width="0.5" stroke-opacity="0.2"/>
<text x="730" y="187" text-anchor="middle" fill="${dim}" font-size="9">Marketplace storefront</text>
<text x="730" y="201" text-anchor="middle" fill="${dim}" font-size="9">Collector holdings + rewards</text>
<text x="730" y="215" text-anchor="middle" fill="${dim}" font-size="9">B2B + P2P art trading</text>
<text x="730" y="240" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Marketplace :3100</text>
<text x="730" y="256" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Public Portal :3400</text>
<text x="730" y="272" text-anchor="middle" fill="${lt}" font-size="9.5" font-weight="600">Arc Exchange :4400</text>
</svg>`;
}

function renderConnectionsPage() {
  const sidebar = buildSidebar(null);
  const svg = connectionsSvg();
  const legend = [
    { color: '#ec4899', dash: false, label: 'Certified assets (Chroma → Trust)' },
    { color: '#8b5cf6', dash: false, label: 'Rights-managed assets (Trust → Commerce)' },
    { color: '#8b5cf6', dash: false, label: 'Print job requests (Trust → EAGLE)' },
    { color: '#f59e0b', dash: false, label: 'Print attestation (EAGLE → Trust)' },
    { color: '#00d4ff', dash: true,  label: 'AI oversight via eventBus (Cortex → all)' },
  ].map(l => `
    <div class="conn-legend-item">
      ${l.dash
        ? `<div class="conn-legend-dash" style="color:${l.color}"></div>`
        : `<div class="conn-legend-line" style="background:${l.color};opacity:0.65"></div>`}
      <span>${esc(l.label)}</span>
    </div>`).join('');

  return page('Connections — ARC Guide', sidebar, `
    <div class="conn-page">
      <div class="conn-hdr">
        <h1>Subsystem Connections</h1>
        <p>How ARC's four major subsystems relate — what flows between them and why</p>
      </div>
      <div class="conn-diagram">${svg}</div>
      <div class="conn-legend">${legend}</div>
      <div class="sys-sections">
        <div class="sys-section">
          <div class="sys-section-label">The central hub</div>
          <div class="sys-section-body">Trust + Rights is the hub every other subsystem connects through. Chroma feeds certified assets into it. EAGLE pulls print job authorizations from it and writes attestations back. The Commerce portals surface the assets it governs. Cortex observes everything that passes through it via the eventBus.</div>
        </div>
        <div class="sys-section">
          <div class="sys-section-label">The creation → commerce pipeline</div>
          <div class="sys-section-body">An asset follows a one-way path: created in Chroma (certification), locked in Trust (fingerprint + passport), then available through Commerce (marketplace + licensing). The EAGLE print subsystem is a production branch off Trust — it consumes certified assets for physical production and writes the production attestation back into the provenance chain.</div>
        </div>
      </div>
    </div>`);
}

// ── Workflow page renderers ───────────────────────────────────────────────────

const WORKFLOW_NODE_MAP_SVGS = {
  eaglePortalPrintJobSvg,
  chromaStudioCaptureSessionSvg,
  chromaStudioOpticalCertSvg,
  cortexAiAgentDispatchSvg,
  artistPortalCertificationRequestSvg,
  arcExchangeIpoSvg,
  licensingPortalDealRoomSvg,
};

function renderWorkflowsIndex() {
  const sidebar = buildSidebar(null);
  const cards = PORTALS.map(p => `
    <a class="wf-index-card" href="/workflows/${p.id}" style="border-top-color:${p.clusterColor}">
      <div class="wf-index-card-cluster" style="color:${p.clusterColor}">${esc(p.cluster)}</div>
      <div class="wf-index-card-name">${esc(p.label)}</div>
      <div class="wf-index-card-port">:${p.port}</div>
      <div class="wf-index-card-desc">${esc(p.desc)}</div>
      <div class="wf-index-card-count">${p.workflows.length} workflow${p.workflows.length === 1 ? '' : 's'} →</div>
    </a>`).join('');
  return page('Workflows — ARC Guide', sidebar, `
    <div class="wf-page">
      <div class="wf-page-hdr">
        <h1>Portal Workflows</h1>
        <p>Visual workflow maps for every major ARC portal — how users, operators, and systems move through each interface</p>
      </div>
      <div class="wf-index-grid">${cards}</div>
    </div>`);
}

function renderWorkflowPortalPage(id) {
  const portal = PORTALS.find(p => p.id === id);
  if (!portal) return errorPage(404, `No workflow page for portal: ${id}`);
  const sidebar = buildSidebar(null);
  const toc = portal.workflows.map(w =>
    `<a class="wf-toc-chip" href="#wf-${w.id}">↓ ${esc(w.name)}</a>`).join('');
  const blocks = portal.workflows.map(w => {
    const svg = w.type === 'linear'
      ? linearWorkflowSvg(w.steps)
      : (WORKFLOW_NODE_MAP_SVGS[w.svgFn]?.() ?? `<svg viewBox="0 0 400 60" xmlns="http://www.w3.org/2000/svg"><text x="10" y="35" fill="#666" font-size="12" font-family="system-ui,sans-serif">Diagram not found: ${esc(w.svgFn)}</text></svg>`);
    return `
      <div class="wf-block" id="wf-${w.id}">
        <div class="wf-block-hdr">
          <span class="wf-block-name">${esc(w.name)}</span>
          <span class="wf-block-type">${esc(w.stepCount ?? (w.type === 'linear' ? 'linear flow' : 'node map'))}</span>
        </div>
        <div class="wf-block-desc">${esc(w.desc)}</div>
        ${w.who || w.when || w.why ? `<div class="wf-block-context">
          ${w.who  ? `<span class="wf-context-label">Who</span><span class="wf-context-value">${esc(w.who)}</span>`  : ''}
          ${w.when ? `<span class="wf-context-label">When</span><span class="wf-context-value">${esc(w.when)}</span>` : ''}
          ${w.why  ? `<span class="wf-context-label">Why</span><span class="wf-context-value">${esc(w.why)}</span>`  : ''}
        </div>` : ''}
        <div class="wf-block-diagram">${svg}</div>
      </div>`;
  }).join('');
  return page(`${portal.label} Workflows — ARC Guide`, sidebar, `
    <div class="wf-page">
      <div class="breadcrumb">
        <a href="/">Guide</a>
        <span>›</span>
        <a href="/workflows">Workflows</a>
        <span>›</span>
        <span style="color:${portal.clusterColor}">${esc(portal.cluster)}</span>
        <span>›</span>
        <span style="color:var(--text)">${esc(portal.label)}</span>
      </div>
      <div><span class="wf-portal-badge" style="background:${portal.clusterColor}22;color:${portal.clusterColor}">${esc(portal.cluster)} · :${portal.port}</span></div>
      <h1 class="wf-portal-title">${esc(portal.label)}</h1>
      <p class="wf-portal-desc">${esc(portal.desc)}</p>
      <div class="wf-toc">${toc}</div>
      ${blocks}
    </div>`);
}

// ── AI Architecture page ──────────────────────────────────────────────────────

let _aiFlowId = 0;

function aiPipelineSvg() {
  const fid = `aip${++_aiFlowId}`;
  return `<svg viewBox="0 0 820 300" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}c" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#00d4ff"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#10b981"/></marker>
  <marker id="${fid}a" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f59e0b"/></marker>
  <marker id="${fid}p" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#8b5cf6"/></marker>
</defs>
<text x="410" y="14" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Cortex AI — Conversation Request Pipeline</text>

<!-- ── Row 1: main actors ─────────────────────────────────────────────── -->

<!-- Cortex Chat UI -->
<rect x="8" y="24" width="112" height="52" rx="7" fill="#061820" stroke="#00d4ff" stroke-width="1.5"/>
<text x="64" y="44" text-anchor="middle" fill="#00d4ff" font-size="10" font-weight="700">Cortex AI</text>
<text x="64" y="57" text-anchor="middle" fill="#2a7a8a" font-size="8.5">Next.js :3960</text>
<text x="64" y="69" text-anchor="middle" fill="#2a7a8a" font-size="8">user types message</text>
<line x1="120" y1="50" x2="158" y2="50" stroke="#00d4ff" stroke-width="1.5" marker-end="url(#${fid}c)"/>

<!-- ConversationAgent -->
<rect x="158" y="24" width="162" height="52" rx="7" fill="#131828" stroke="#444466" stroke-width="1.5"/>
<text x="239" y="44" text-anchor="middle" fill="#ccccee" font-size="10" font-weight="700">ConversationAgent</text>
<text x="239" y="57" text-anchor="middle" fill="#555" font-size="8.5">arc-core TypeScript</text>
<text x="239" y="69" text-anchor="middle" fill="#555" font-size="8">assembles context · 6 phases</text>

<!-- Arrow to LLM -->
<line x1="320" y1="50" x2="562" y2="50" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<text x="440" y="43" text-anchor="middle" fill="#444" font-size="8">contextBlock (all fragments joined)</text>

<!-- LLM -->
<rect x="562" y="24" width="148" height="52" rx="7" fill="#1e1208" stroke="#f59e0b" stroke-width="1.5"/>
<text x="636" y="44" text-anchor="middle" fill="#f59e0b" font-size="10" font-weight="700">Ollama — LLM</text>
<text x="636" y="57" text-anchor="middle" fill="#8a5f20" font-size="8.5">llama3.1:8b · :11434/v1</text>
<text x="636" y="69" text-anchor="middle" fill="#8a5f20" font-size="8">POST /chat/completions</text>

<!-- Response -->
<line x1="710" y1="50" x2="738" y2="50" stroke="#10b981" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<rect x="738" y="30" width="74" height="40" rx="6" fill="#051f10" stroke="#10b981" stroke-width="1.2"/>
<text x="775" y="47" text-anchor="middle" fill="#10b981" font-size="9" font-weight="700">Response</text>
<text x="775" y="60" text-anchor="middle" fill="#1a7a45" font-size="8">to user</text>

<!-- ── Connector: ConversationAgent drops to context row ───────────────── -->
<line x1="239" y1="76" x2="239" y2="104" stroke="#333" stroke-width="1" stroke-dasharray="3,2"/>
<!-- Horizontal spine -->
<line x1="68" y1="104" x2="550" y2="104" stroke="#2a2a3a" stroke-width="1"/>
<!-- Drop lines to context boxes -->
<line x1="68" y1="104" x2="68" y2="122" stroke="#2a2a3a" stroke-width="1"/>
<line x1="190" y1="104" x2="190" y2="122" stroke="#2a2a3a" stroke-width="1"/>
<line x1="340" y1="104" x2="340" y2="116" stroke="#00d4ff" stroke-width="1.5"/>
<line x1="490" y1="104" x2="490" y2="122" stroke="#2a2a3a" stroke-width="1"/>

<!-- ── Row 2: context sources ──────────────────────────────────────────── -->

<!-- Knowledge Graph -->
<rect x="18" y="122" width="102" height="46" rx="6" fill="#0e0e1e" stroke="#2a2a44" stroke-width="1"/>
<text x="69" y="139" text-anchor="middle" fill="#7777aa" font-size="9" font-weight="600">Knowledge Graph</text>
<text x="69" y="151" text-anchor="middle" fill="#3a3a55" font-size="8">KnowledgeEngine</text>
<text x="69" y="162" text-anchor="middle" fill="#3a3a55" font-size="8">entity facts · relations</text>

<!-- Semantic Memory -->
<rect x="138" y="122" width="104" height="46" rx="6" fill="#0e0e1e" stroke="#2a2a44" stroke-width="1"/>
<text x="190" y="139" text-anchor="middle" fill="#7777aa" font-size="9" font-weight="600">Semantic Memory</text>
<text x="190" y="151" text-anchor="middle" fill="#3a3a55" font-size="8">MemoryEngine.semanticRecall</text>
<text x="190" y="162" text-anchor="middle" fill="#3a3a55" font-size="8">past conversation vectors</text>

<!-- Domain KB (highlighted - NEW) -->
<rect x="285" y="116" width="114" height="58" rx="7" fill="#061820" stroke="#00d4ff" stroke-width="2"/>
<text x="342" y="134" text-anchor="middle" fill="#00d4ff" font-size="9.5" font-weight="700">Domain KB ★ NEW</text>
<text x="342" y="146" text-anchor="middle" fill="#2a7a8a" font-size="8">Phase 1.4 · queryDomainKB()</text>
<text x="342" y="157" text-anchor="middle" fill="#2a7a8a" font-size="8">top-5 chunks · 59k vectors</text>
<text x="342" y="168" text-anchor="middle" fill="#2a7a8a" font-size="8">6 academic domains</text>

<!-- Chat History -->
<rect x="438" y="122" width="110" height="46" rx="6" fill="#0e0e1e" stroke="#2a2a44" stroke-width="1"/>
<text x="493" y="139" text-anchor="middle" fill="#7777aa" font-size="9" font-weight="600">Session History</text>
<text x="493" y="151" text-anchor="middle" fill="#3a3a55" font-size="8">last 6 conversation turns</text>
<text x="493" y="162" text-anchor="middle" fill="#3a3a55" font-size="8">short-term memory TTL</text>

<!-- ── Row 3: KB detail ─────────────────────────────────────────────────── -->
<line x1="342" y1="174" x2="342" y2="195" stroke="#00d4ff" stroke-width="1.2"/>
<!-- Horizontal sub-spine for KB row -->
<line x1="272" y1="195" x2="620" y2="195" stroke="#1a3040" stroke-width="1"/>
<line x1="290" y1="195" x2="290" y2="208" stroke="#1a3040" stroke-width="1"/>
<line x1="430" y1="195" x2="430" y2="208" stroke="#1a3040" stroke-width="1"/>
<line x1="560" y1="195" x2="560" y2="208" stroke="#1a3040" stroke-width="1"/>

<!-- EF Sidecar -->
<rect x="228" y="208" width="126" height="44" rx="6" fill="#101428" stroke="#6366f1" stroke-width="1.5"/>
<text x="291" y="225" text-anchor="middle" fill="#818cf8" font-size="9" font-weight="600">EF Sidecar :8080</text>
<text x="291" y="237" text-anchor="middle" fill="#3a3a88" font-size="8">FastAPI · POST /kb/search</text>
<text x="291" y="247" text-anchor="middle" fill="#3a3a88" font-size="8">embed → search → return chunks</text>

<!-- Arrow EF Sidecar → Ollama embed -->
<line x1="354" y1="230" x2="384" y2="230" stroke="#555" stroke-width="1.2" marker-end="url(#${fid}a)"/>

<!-- Ollama embed -->
<rect x="384" y="208" width="120" height="44" rx="6" fill="#1e1208" stroke="#f59e0b" stroke-width="1"/>
<text x="444" y="225" text-anchor="middle" fill="#f59e0b" font-size="9" font-weight="600">Ollama embed</text>
<text x="444" y="237" text-anchor="middle" fill="#8a5f20" font-size="8">nomic-embed-text</text>
<text x="444" y="247" text-anchor="middle" fill="#8a5f20" font-size="8">768-dim query vector</text>

<!-- Arrow Ollama embed → ChromaDB -->
<line x1="504" y1="230" x2="534" y2="230" stroke="#555" stroke-width="1.2" marker-end="url(#${fid}p)"/>

<!-- ChromaDB -->
<rect x="534" y="208" width="122" height="44" rx="6" fill="#0e0820" stroke="#8b5cf6" stroke-width="1.5"/>
<text x="595" y="225" text-anchor="middle" fill="#a78bfa" font-size="9" font-weight="600">ChromaDB</text>
<text x="595" y="237" text-anchor="middle" fill="#4a3a88" font-size="8">cosine similarity · top-K</text>
<text x="595" y="247" text-anchor="middle" fill="#4a3a88" font-size="8">~/knowledge_base/vectors/</text>

<!-- ── Legend ───────────────────────────────────────────────────────────── -->
<rect x="10" y="278" width="8" height="8" rx="2" fill="#061820" stroke="#00d4ff" stroke-width="1"/>
<text x="22" y="285" fill="#555" font-size="8">Cortex AI layer</text>
<rect x="105" y="278" width="8" height="8" rx="2" fill="#1e1208" stroke="#f59e0b" stroke-width="1"/>
<text x="117" y="285" fill="#555" font-size="8">Ollama inference</text>
<rect x="210" y="278" width="8" height="8" rx="2" fill="#0e0820" stroke="#8b5cf6" stroke-width="1"/>
<text x="222" y="285" fill="#555" font-size="8">ChromaDB vector store</text>
<rect x="345" y="278" width="8" height="8" rx="2" fill="#101428" stroke="#6366f1" stroke-width="1"/>
<text x="357" y="285" fill="#555" font-size="8">EF Sidecar (FastAPI)</text>
<rect x="462" y="278" width="8" height="8" rx="2" fill="#0e0e1e" stroke="#2a2a44" stroke-width="1"/>
<text x="474" y="285" fill="#555" font-size="8">Memory / context sources</text>
</svg>`;
}

function aiStackSvg() {
  const fid = `ais${++_aiFlowId}`;
  return `<svg viewBox="0 0 820 200" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}c" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#00d4ff"/></marker>
  <marker id="${fid}p" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#8b5cf6"/></marker>
</defs>
<text x="410" y="14" text-anchor="middle" fill="#555" font-size="10" font-weight="600">AI Service Stack — Ports &amp; Responsibilities</text>

<!-- Cortex AI (Next.js) -->
<rect x="12" y="24" width="155" height="148" rx="8" fill="#061820" stroke="#00d4ff" stroke-width="1.5"/>
<text x="89" y="44" text-anchor="middle" fill="#00d4ff" font-size="10.5" font-weight="700">Cortex AI</text>
<text x="89" y="58" text-anchor="middle" fill="#2a7a8a" font-size="8.5">Next.js App · :3960</text>
<line x1="22" y1="65" x2="157" y2="65" stroke="#00d4ff" stroke-width="0.5" stroke-opacity="0.3"/>
<text x="89" y="80" text-anchor="middle" fill="#3a8090" font-size="8">ConversationAgent.ts</text>
<text x="89" y="92" text-anchor="middle" fill="#3a8090" font-size="8">LLMClient.ts</text>
<text x="89" y="104" text-anchor="middle" fill="#3a8090" font-size="8">MemoryEngine.ts</text>
<text x="89" y="116" text-anchor="middle" fill="#3a8090" font-size="8">KnowledgeEngine.ts</text>
<text x="89" y="130" text-anchor="middle" fill="#2a7a8a" font-size="8.5" font-weight="600">→ calls /kb/search</text>
<text x="89" y="142" text-anchor="middle" fill="#2a7a8a" font-size="8.5" font-weight="600">→ calls Ollama LLM</text>
<text x="89" y="154" text-anchor="middle" fill="#2a7a8a" font-size="8.5" font-weight="600">→ reads ARC DB</text>
<text x="89" y="166" text-anchor="middle" fill="#2a7a8a" font-size="8">env: PERSONAL_AI_URL</text>

<!-- Arrows left cluster to center -->
<line x1="167" y1="80" x2="220" y2="80" stroke="#00d4ff" stroke-width="1.2" stroke-dasharray="4,3" marker-end="url(#${fid}c)"/>
<text x="193" y="74" text-anchor="middle" fill="#00d4ff" font-size="7.5">/kb/search</text>
<line x1="167" y1="130" x2="220" y2="130" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4,3" marker-end="url(#${fid}n)"/>
<text x="193" y="124" text-anchor="middle" fill="#f59e0b" font-size="7.5">LLM chat</text>

<!-- EF Sidecar -->
<rect x="220" y="24" width="155" height="148" rx="8" fill="#0c1028" stroke="#6366f1" stroke-width="1.5"/>
<text x="297" y="44" text-anchor="middle" fill="#818cf8" font-size="10.5" font-weight="700">EF Sidecar</text>
<text x="297" y="58" text-anchor="middle" fill="#3a3a88" font-size="8.5">FastAPI · :8080</text>
<line x1="230" y1="65" x2="365" y2="65" stroke="#6366f1" stroke-width="0.5" stroke-opacity="0.3"/>
<text x="297" y="80" text-anchor="middle" fill="#4a4a99" font-size="8">/kb/search (NEW)</text>
<text x="297" y="92" text-anchor="middle" fill="#4a4a99" font-size="8">/pyramid/run</text>
<text x="297" y="104" text-anchor="middle" fill="#4a4a99" font-size="8">/personal/*</text>
<text x="297" y="116" text-anchor="middle" fill="#4a4a99" font-size="8">/inference/*</text>
<text x="297" y="130" text-anchor="middle" fill="#4a4a99" font-size="8">/management/*</text>
<text x="297" y="144" text-anchor="middle" fill="#4a4a99" font-size="8">/fleet/* · /finance/*</text>
<text x="297" y="158" text-anchor="middle" fill="#3a3a88" font-size="8.5" font-weight="600">bridges TS → Python AI</text>

<!-- Arrow sidecar to Ollama -->
<line x1="375" y1="80" x2="425" y2="80" stroke="#f59e0b" stroke-width="1.2" marker-end="url(#${fid}n)"/>
<text x="400" y="74" text-anchor="middle" fill="#f59e0b" font-size="7.5">embed</text>

<!-- Ollama -->
<rect x="425" y="24" width="155" height="148" rx="8" fill="#1a0e06" stroke="#f59e0b" stroke-width="1.5"/>
<text x="502" y="44" text-anchor="middle" fill="#f59e0b" font-size="10.5" font-weight="700">Ollama</text>
<text x="502" y="58" text-anchor="middle" fill="#7a5020" font-size="8.5">Local inference · :11434</text>
<line x1="435" y1="65" x2="570" y2="65" stroke="#f59e0b" stroke-width="0.5" stroke-opacity="0.3"/>
<text x="502" y="80" text-anchor="middle" fill="#8a6030" font-size="8" font-weight="600">llama3.1:8b</text>
<text x="502" y="92" text-anchor="middle" fill="#6a4820" font-size="8">conversation LLM</text>
<text x="502" y="108" text-anchor="middle" fill="#8a6030" font-size="8" font-weight="600">nomic-embed-text</text>
<text x="502" y="120" text-anchor="middle" fill="#6a4820" font-size="8">768-dim embeddings</text>
<text x="502" y="134" text-anchor="middle" fill="#6a4820" font-size="8">POST /api/embed</text>
<text x="502" y="148" text-anchor="middle" fill="#6a4820" font-size="8">POST /v1/chat/completions</text>
<text x="502" y="162" text-anchor="middle" fill="#7a5020" font-size="8">fully local · no API key</text>

<!-- Arrow Ollama to ChromaDB -->
<line x1="580" y1="80" x2="630" y2="80" stroke="#8b5cf6" stroke-width="1.2" marker-end="url(#${fid}p)"/>
<text x="605" y="74" text-anchor="middle" fill="#8b5cf6" font-size="7.5">vectors</text>

<!-- ChromaDB -->
<rect x="630" y="24" width="178" height="148" rx="8" fill="#08051a" stroke="#8b5cf6" stroke-width="1.5"/>
<text x="719" y="44" text-anchor="middle" fill="#a78bfa" font-size="10.5" font-weight="700">ChromaDB</text>
<text x="719" y="58" text-anchor="middle" fill="#3a2a66" font-size="8.5">persistent · ~/knowledge_base/</text>
<line x1="640" y1="65" x2="798" y2="65" stroke="#8b5cf6" stroke-width="0.5" stroke-opacity="0.3"/>
<text x="719" y="80" text-anchor="middle" fill="#5a4a99" font-size="8">59,895 chunks total</text>
<text x="719" y="95" text-anchor="middle" fill="#4a3a88" font-size="8">color_science</text>
<text x="719" y="107" text-anchor="middle" fill="#4a3a88" font-size="8">optics · print_systems</text>
<text x="719" y="119" text-anchor="middle" fill="#4a3a88" font-size="8">architecture</text>
<text x="719" y="131" text-anchor="middle" fill="#4a3a88" font-size="8">art_history · typography</text>
<text x="719" y="145" text-anchor="middle" fill="#4a3a88" font-size="8">mathematics · general</text>
<text x="719" y="159" text-anchor="middle" fill="#5a4a99" font-size="8">hnsw:cosine similarity</text>
</svg>`;
}

function aiKBDomainsSvg() {
  const fid = `aikb${++_aiFlowId}`;
  const domains = [
    { name: 'color_science',  chunks: '~9,800',  color: '#ec4899', desc: 'ICC profiles · gamut mapping · colorimetry' },
    { name: 'optics',         chunks: '~11,200', color: '#3b82f6', desc: 'wave optics · lenses · diffraction' },
    { name: 'print_systems',  chunks: '~8,400',  color: '#f59e0b', desc: 'RIP · halftone · substrate · CMYK' },
    { name: 'architecture',   chunks: '~10,600', color: '#10b981', desc: 'spatial design · materials · history' },
    { name: 'art_history',    chunks: '~12,100', color: '#8b5cf6', desc: 'movements · provenance · techniques' },
    { name: 'typography',     chunks: '~7,795',  color: '#00d4ff', desc: 'type design · layout · readability' },
  ];
  const colW = 128, colH = 82, gap = 10, padL = 10, padT = 28;
  const cells = domains.map((d, i) => {
    const x = padL + i * (colW + gap);
    return `
<rect x="${x}" y="${padT}" width="${colW}" height="${colH}" rx="7" fill="#0a0a18" stroke="${d.color}" stroke-width="1.5"/>
<text x="${x + colW/2}" y="${padT + 17}" text-anchor="middle" fill="${d.color}" font-size="8.5" font-weight="700">${d.name}</text>
<text x="${x + colW/2}" y="${padT + 31}" text-anchor="middle" fill="${d.color}" font-size="11" font-weight="800">${d.chunks}</text>
<text x="${x + colW/2}" y="${padT + 45}" text-anchor="middle" fill="#555" font-size="7">chunks</text>
<line x1="${x+8}" y1="${padT + 52}" x2="${x + colW - 8}" y2="${padT + 52}" stroke="${d.color}" stroke-width="0.4" stroke-opacity="0.3"/>
<text x="${x + colW/2}" y="${padT + 64}" text-anchor="middle" fill="#444" font-size="7.5" font-style="italic">${d.desc.split(' · ')[0]}</text>
<text x="${x + colW/2}" y="${padT + 75}" text-anchor="middle" fill="#444" font-size="7.5" font-style="italic">${d.desc.split(' · ').slice(1).join(' · ')}</text>`;
  }).join('');
  const totalW = padL + 6 * (colW + gap) - gap + padL;
  return `<svg viewBox="0 0 ${totalW} 130" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<text x="${totalW/2}" y="14" text-anchor="middle" fill="#555" font-size="10" font-weight="600">ChromaDB Domain Collections — 59,895 Chunks · Sourced from arXiv, MIT OCW, CORE, Internet Archive, Project Gutenberg</text>
${cells}
<text x="${totalW/2}" y="122" text-anchor="middle" fill="#444" font-size="8">Embedded with nomic-embed-text (768-dim) · Queried at conversation time via EF Sidecar /kb/search</text>
</svg>`;
}

function renderAIPage() {
  const sidebar = buildSidebar(null);

  function infoBlock(label, color, text) {
    return `<div style="border-left:3px solid ${color};padding:10px 16px;margin:18px 0;background:${color}10;border-radius:0 6px 6px 0">
      <div style="font-size:.75rem;font-weight:700;color:${color};margin-bottom:4px">${esc(label)}</div>
      <div style="font-size:.85rem;color:#aaa;line-height:1.55">${text}</div>
    </div>`;
  }

  return page('AI Architecture — ARC Guide', sidebar, `
    <div class="flows-page">
      <div class="flows-hdr">
        <h1>AI Architecture</h1>
        <p>How Cortex, Ollama, the EF Sidecar, and the knowledge base fit together — end to end, from user message to grounded response</p>
      </div>

      <div class="flow-block">
        <div class="flow-block-hdr">
          <span class="flow-badge" style="background:#00d4ff">Conversation</span>
          <span class="flow-title">Conversation Request Pipeline</span>
        </div>
        <div class="flow-desc">When a user sends a message in Cortex AI, the ConversationAgent assembles context from six phases — knowledge graph, semantic memory, short-term memory, domain knowledge base (Phase 1.4, added to ground responses in academic content), intelligence modules, and session history — then sends the combined context block to the LLM for a grounded reply.</div>
        <div class="flow-diagram">${aiPipelineSvg()}</div>
        ${infoBlock('Phase 1.4 — Domain KB (NEW)', '#00d4ff',
          'The <code style="background:#ffffff10;padding:1px 5px;border-radius:3px">queryDomainKB()</code> method in ConversationAgent calls the EF Sidecar\'s <code style="background:#ffffff10;padding:1px 5px;border-radius:3px">POST /kb/search</code> endpoint. The sidecar embeds the user\'s message via Ollama <code style="background:#ffffff10;padding:1px 5px;border-radius:3px">nomic-embed-text</code>, queries all ChromaDB domain collections by cosine similarity, and returns the top-5 most relevant academic chunks. These are injected into the context block labeled <em>"Domain Knowledge Base — use this as your primary source of truth."</em>')}
      </div>

      <div class="flow-block">
        <div class="flow-block-hdr">
          <span class="flow-badge" style="background:#6366f1">Services</span>
          <span class="flow-title">AI Service Stack</span>
        </div>
        <div class="flow-desc">Four services work together: Cortex AI (Next.js) orchestrates the conversation. The EF Sidecar (FastAPI, Python) bridges TypeScript to the Python AI ecosystem. Ollama runs both the LLM (llama3.1:8b for conversation) and the embedding model (nomic-embed-text for vector search) fully locally — no API key required. ChromaDB stores 59,895 embedded document chunks from academic sources across six domains.</div>
        <div class="flow-diagram">${aiStackSvg()}</div>
      </div>

      <div class="flow-block">
        <div class="flow-block-hdr">
          <span class="flow-badge" style="background:#8b5cf6">Knowledge Base</span>
          <span class="flow-title">Domain Knowledge Collections</span>
        </div>
        <div class="flow-desc">The ChromaDB knowledge base was built from 5,260+ academic documents sourced from arXiv, MIT OpenCourseWare, CORE, Internet Archive, and Project Gutenberg. Documents were parsed to Markdown, chunked into ~500-word paragraphs, and embedded with nomic-embed-text (768 dimensions). At conversation time, a semantic query retrieves the most relevant chunks and injects them as the LLM's primary context.</div>
        <div class="flow-diagram">${aiKBDomainsSvg()}</div>
      </div>

      <div class="sys-sections">
        <div class="sys-section">
          <div class="sys-section-label">Why local inference?</div>
          <div class="sys-section-body">The entire AI stack runs locally via Ollama — no data leaves the machine and there is no per-token cost. Ollama exposes an OpenAI-compatible API at :11434/v1, so LLMClient.ts can swap providers by changing a single environment variable (CORTEX_LLM_BASE_URL). The same Ollama instance handles both tasks: nomic-embed-text for 768-dimensional semantic embeddings, and llama3.1:8b for natural-language responses.</div>
        </div>
        <div class="sys-section">
          <div class="sys-section-label">How the KB grounding works</div>
          <div class="sys-section-body">When the user asks a question, Phase 1.4 embeds the query with nomic-embed-text (the same model that embedded the KB), performs cosine similarity search across all ChromaDB collections, and returns the five closest document chunks. The chunks are prepended to the LLM context block with the label <em>"Domain Knowledge Base — use this as your primary source of truth."</em> This means the LLM grounds its answer in real academic text rather than relying solely on its training-time knowledge. The approach is retrieval-augmented generation (RAG) without an external service.</div>
        </div>
        <div class="sys-section">
          <div class="sys-section-label">The EF Sidecar as the AI bridge</div>
          <div class="sys-section-body">The EF Sidecar (FastAPI, port 8080) acts as the bridge between the TypeScript Cortex AI layer and the Python AI ecosystem. It exposes /kb/search (domain KB retrieval), /pyramid/run (T0–T6 reasoning pipeline), /inference/* (general Ollama inference), and /personal/* (calendar, email, finance, routine) — giving the entire platform access to AI capabilities from any portal. The PERSONAL_AI_URL environment variable controls which sidecar instance Cortex points to.</div>
        </div>
      </div>
    </div>`);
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
  if (path === '/map')   { send(200, renderMapPage()); return; }
  if (path === '/flows') { send(200, renderFlowsPage()); return; }
  if (path === '/ai')    { send(200, renderAIPage()); return; }
  if (path === '/roles')       { send(200, renderRolesPage()); return; }
  if (path === '/connections') { send(200, renderConnectionsPage()); return; }
  if (path === '/workflows') { send(200, renderWorkflowsIndex()); return; }
  const wfMatch = path.match(/^\/workflows\/([a-z0-9-]+)$/);
  if (wfMatch) { const r = renderWorkflowPortalPage(wfMatch[1]); typeof r === 'object' ? send(r.code, r.body) : send(200, r); return; }
  const sysMatch = path.match(/^\/subsystem\/(cortex|eagle|chroma|trust)$/);
  if (sysMatch) { const r = renderSubsystemPage(sysMatch[1]); typeof r === 'object' ? send(r.code, r.body) : send(200, r); return; }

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
