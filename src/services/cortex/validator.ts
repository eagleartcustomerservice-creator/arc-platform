/**
 * Cortex Tool Payload Validator — Ajv-based schema validation gate.
 *
 * Compiles and caches schemas per tool_id.
 * Called before tool execution to reject malformed payloads.
 */

import type { ToolSpec } from './types.js';

export interface AjvLike {
  compile(schema: unknown): (data: unknown) => boolean;
  errors?: unknown;
}

export type SchemaLoader = (ref: string) => unknown;

export class ToolPayloadValidator {
  private compiled = new Map<string, (data: unknown) => boolean>();

  constructor(
    private readonly ajv: AjvLike,
    private readonly schemaLoader: SchemaLoader,
  ) {}

  /**
   * Validate a tool payload against its input schema.
   * Throws on validation failure.
   *
   * If no schema is found for the tool, validation passes (schema-optional in v1).
   */
  validate(spec: ToolSpec, payload: unknown): void {
    let fn = this.compiled.get(spec.tool_id);

    if (!fn) {
      let schema: unknown;
      try {
        schema = this.schemaLoader(spec.input_schema_ref);
      } catch {
        // No schema available — pass through in v1
        return;
      }

      if (!schema) return;

      fn = this.ajv.compile(schema);
      this.compiled.set(spec.tool_id, fn);
    }

    const valid = fn(payload);
    if (!valid) {
      throw new Error(`CORTEX_SCHEMA_INVALID:${spec.tool_id}`);
    }
  }
}
