import path from "node:path";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { buildArcMetaValidator, defaultSchemaPath } from "./validate_arc_meta.js";

export type VerifyStage = "schema" | "digest" | "signature" | "ok";
export type VerifyOptions = { file?: string; pubkey?: string; schema?: string; verifyScriptPath?: string; };
export type VerifyAudit = { script_exit_code: number; expected_digest?: string; actual_digest?: string; stderr?: string; stdout?: string; };

function resolveExisting(candidates: string[]): string {
  for (const p of candidates) { if (fs.existsSync(p)) return p; }
  throw new Error(`Path not found. Tried:\n- ${candidates.join("\n- ")}`);
}

export function defaultMetaPath(): string {
  return resolveExisting([path.resolve(process.cwd(), "../arc-meta.sample.json"), path.resolve(process.cwd(), "arc-meta.sample.json")]);
}

export function defaultPubKeyPath(): string {
  return resolveExisting([path.resolve(process.cwd(), "../arc-trust/registry/publickey.minisign"), path.resolve(process.cwd(), "registry/publickey.minisign")]);
}

export function defaultVerifyScriptPath(): string {
  return resolveExisting([path.resolve(process.cwd(), "../verify-meta.sh"), path.resolve(process.cwd(), "verify-meta.sh")]);
}

export function verifyArcMeta(opts: VerifyOptions = {}) {
  const metaPath = opts.file ?? defaultMetaPath();
  const pubKeyPath = opts.pubkey ?? defaultPubKeyPath();
  const schemaPath = opts.schema ?? defaultSchemaPath();
  const scriptPath = opts.verifyScriptPath ?? defaultVerifyScriptPath();

  const validate = buildArcMetaValidator(schemaPath);
  let schemaOk = false;
  let schemaErrors: string[] = [];
  try {
    const raw = fs.readFileSync(metaPath, "utf-8");
    const obj = JSON.parse(raw);
    schemaOk = validate(obj);
    if (!schemaOk) schemaErrors = (validate.errors ?? []).map(e => `${e.instancePath || "/"} ${e.message ?? ""}`.trim());
  } catch (e: any) { schemaErrors = [String(e?.message ?? e)]; }

  const env = { ...process.env, PUBKEY: pubKeyPath };
  const r = spawnSync(scriptPath, [metaPath], { env, stdio: "pipe", encoding: "utf-8" });
  const stdout = (r.stdout || "").trim();
  const stderr = (r.stderr || "").trim();
  const audit: VerifyAudit = { script_exit_code: r.status ?? 1, stderr: stderr || undefined, stdout: stdout || undefined };

  if (!schemaOk) return { ok: false as const, stage: "schema" as const, errors: schemaErrors, audit };
  if (r.status === 0 && stdout.includes("PASS")) return { ok: true, stage: "ok" as const, output: stdout, audit };

  const combined = (stdout + "\n" + stderr).toLowerCase();
  const failStage: VerifyStage = combined.includes("digest") ? "digest" : "signature";
  return { ok: false as const, stage: failStage, errors: [stdout, stderr].filter(Boolean), audit };
}
