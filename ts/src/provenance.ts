import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function runGit(args: string[]): string | null {
  const r = spawnSync("git", args, { stdio: "pipe", encoding: "utf-8" });
  if (r.status !== 0) return null;
  return (r.stdout ?? "").trim();
}

export function getGitProvenance() {
  const commit = runGit(["rev-parse", "HEAD"]);
  const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]);
  const status = runGit(["status", "--porcelain"]);
  const isDirty = status ? status.length > 0 : null;

  return {
    commit: commit ?? null,
    branch: branch ?? null,
    is_dirty: isDirty
  };
}

export function getRuntimeProvenance() {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch
  };
}

export function getAjvVersion(): string | null {
  // Resolve from runtime environment (works in ESM)
  try {
    const pkgPath = path.resolve(process.cwd(), "node_modules/ajv/package.json");
    if (!fs.existsSync(pkgPath)) return null;
    const raw = fs.readFileSync(pkgPath, "utf-8");
    const pkg = JSON.parse(raw);
    return typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    return null;
  }
}

export function safeRealpath(p?: string): string | undefined {
  if (!p) return undefined;
  try {
    return fs.realpathSync(p);
  } catch {
    return p; // if it doesn't exist, still record what was provided
  }
}
