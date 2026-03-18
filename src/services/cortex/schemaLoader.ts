/**
 * Cortex Schema Loader — file-based JSON Schema resolver.
 *
 * Loads schemas from disk by input_schema_ref path.
 * Used by ToolPayloadValidator to resolve schemas for Ajv compilation.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Build a schema loader that resolves refs relative to a root directory.
 *
 * @param rootDirAbs - Absolute path to the schemas root directory.
 *                     e.g. path.join(process.cwd(), 'src/services/cortex')
 *                     Refs are like "schemas/arccore.asset.ingest.create.input.json"
 */
export function buildSchemaLoader(rootDirAbs: string): (ref: string) => unknown {
  return (ref: string): unknown => {
    const filePath = join(rootDirAbs, ref);
    const raw = readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  };
}
