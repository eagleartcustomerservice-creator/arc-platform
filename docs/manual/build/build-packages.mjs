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
