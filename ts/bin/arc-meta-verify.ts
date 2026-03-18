#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { verifyArcMeta } from "../src/verify_arc_meta.js";
import { verifyArcMetaDir } from "../src/verify_arc_meta_dir.js";
import { getGitProvenance, getRuntimeProvenance, getAjvVersion, safeRealpath } from "../src/provenance.js";

type Args = { file?: string; dir?: string; pub?: string; schema?: string; script?: string; noRecursive?: boolean; pattern?: string; report?: string; };

function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--file") out.file = argv[++i];
    else if (a === "--dir") out.dir = argv[++i];
    else if (a === "--pub") out.pub = argv[++i];
    else if (a === "--schema") out.schema = argv[++i];
    else if (a === "--script") out.script = argv[++i];
    else if (a === "--no-recursive") out.noRecursive = true;
    else if (a === "--pattern") out.pattern = argv[++i];
    else if (a === "--report") out.report = argv[++i];
  }
  return out;
}

function usageAndExit(): never {
  console.error("Usage:\n  arc-meta-verify --file <meta.json> --pub <pubkey> [--schema <schema.json>] [--script <verify.sh>] [--report <out.json>]\n  arc-meta-verify --dir <dir> --pub <pubkey> [--pattern <regex>] [--no-recursive] [--report <out.json>]");
  process.exit(2);
}

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) usageAndExit();

const args = parseArgs(argv);
if (!args.pub) usageAndExit();
if (!args.file && !args.dir) usageAndExit();

let exitCode = 0;

if (args.file) {
  const result = verifyArcMeta({ file: args.file, pubkey: args.pub, schema: args.schema, verifyScriptPath: args.script });
  if (result.ok) { console.log(`PASS: ${args.file}`); }
  else { console.log(`FAIL: ${args.file} (stage=${result.stage})`); exitCode = 1; }
  if (args.report) { fs.mkdirSync(path.dirname(args.report), { recursive: true }); fs.writeFileSync(args.report, JSON.stringify(result, null, 2)); }
} else if (args.dir) {
  const pattern = args.pattern ? new RegExp(args.pattern) : /\.meta\.json$/i;
  const result = verifyArcMetaDir({ dir: args.dir, pubkey: args.pub!, script: args.script ?? "", schema: args.schema, recursive: !args.noRecursive, pattern });
  console.log(`Scanned ${result.filesMatched} files: ${result.filesMatched - result.failedCount} passed, ${result.failedCount} failed`);
  if (result.failedCount > 0) { exitCode = 1; for (const r of result.results.filter(x => !x.ok)) console.log(`  FAIL: ${r.file}`); }
  if (args.report) { fs.mkdirSync(path.dirname(args.report), { recursive: true }); fs.writeFileSync(args.report, JSON.stringify(result, null, 2)); }
}

process.exit(exitCode);
