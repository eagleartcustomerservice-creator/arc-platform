import path from "node:path";
import fs from "node:fs";
import { buildArcMetaValidator, defaultSchemaPath } from "../src/validate_arc_meta.js";

function resolveExisting(candidates: string[]): string {
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Meta file not found. Tried:\n- ${candidates.join("\n- ")}`);
}

function defaultMetaPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "arc-meta.sample.json"),
    path.resolve(process.cwd(), "../arc-meta.sample.json")
  ];
  return resolveExisting(candidates);
}

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--file") args.file = argv[++i];
    if (a === "--schema") args.schema = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const metaPath = args.file ?? defaultMetaPath();

const schemaPath = args.schema ?? defaultSchemaPath();
const validate = buildArcMetaValidator(schemaPath);

const raw = fs.readFileSync(metaPath, "utf-8");
let obj: unknown;
try {
  obj = JSON.parse(raw);
} catch (e) {
  console.error("FAIL: invalid JSON");
  console.error(String(e));
  process.exit(1);
}

const ok = validate(obj);
if (!ok) {
  console.error("FAIL: schema validation failed");
  for (const err of validate.errors ?? []) {
    console.error(`- ${err.instancePath || "/"} ${err.message ?? ""}`.trim());
  }
  process.exit(1);
}

console.log("PASS: schema validation ok");
process.exit(0);
