import fs from "node:fs";
import path from "node:path";
import { verifyArcMeta, type VerifyStage, type VerifyAudit } from "./verify_arc_meta.js";

type DirVerifyOptions = { dir: string; pubkey: string; script: string; schema?: string; recursive?: boolean; pattern?: RegExp; };
export type FileResult = { file: string; ok: boolean; stage: VerifyStage; errors?: string[]; audit?: VerifyAudit; };

function walk(dir: string, recursive: boolean): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && recursive) out.push(...walk(p, recursive));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

export function verifyArcMetaDir(opts: DirVerifyOptions) {
  const recursive = opts.recursive ?? true;
  const pattern = opts.pattern ?? /\.json$/i;
  const allFiles = walk(opts.dir, recursive);
  const matched = allFiles.filter(p => pattern.test(p)).sort();
  const results: FileResult[] = matched.map(file => {
    const r = verifyArcMeta({ file, pubkey: opts.pubkey, verifyScriptPath: opts.script, schema: opts.schema });
    return r.ok ? { file, ok: true, stage: "ok" as const, audit: (r as any).audit } : { file, ok: false, stage: r.stage, errors: r.errors, audit: (r as any).audit };
  });
  return { filesFound: allFiles.length, filesMatched: matched.length, results, failedCount: results.filter(r => !r.ok).length };
}
