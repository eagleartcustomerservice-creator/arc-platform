import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

export function buildArcMetaValidator(schemaPath: string) {
  const schemaRaw = fs.readFileSync(schemaPath, "utf-8");
  let schema: any;
  try { schema = JSON.parse(schemaRaw); } catch (e: any) { throw new Error(`Schema JSON parse failed: ${e?.message}`); }
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true, allowUnionTypes: true });
  addFormats(ajv);
  try { return ajv.compile(schema); } catch (e: any) { throw new Error(`Schema compile failed: ${e?.message}`); }
}

export function defaultSchemaPath(): string {
  const candidates = [path.resolve(process.cwd(), "arc-trust/schemas/arc-meta-v1.json"), path.resolve(process.cwd(), "schemas/arc-meta-v1.json")];
  for (const p of candidates) { if (fs.existsSync(p)) return p; }
  throw new Error(`Cannot find schema. Tried:\n- ${candidates.join("\n- ")}`);
}
