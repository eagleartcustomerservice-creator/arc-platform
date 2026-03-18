/**
 * Cortex Template Engine — hardened path resolver + renderer.
 *
 * Supports:
 *   - dot paths:        a.b.c
 *   - bracket indexing:  outputs[0].output_id
 *   - bracket keys:      map["key"].value  or  map['key']
 *   - mixed:             a.b[2]["x"].y
 *
 * Used by WorkflowRunner to render {{path}} placeholders in step payloads.
 */

export type PathToken =
  | { kind: 'prop'; key: string }
  | { kind: 'index'; index: number }
  | { kind: 'key'; key: string };

export function tokenizePath(path: string): PathToken[] {
  const tokens: PathToken[] = [];
  let i = 0;

  const eatWhitespace = () => {
    while (i < path.length && /\s/.test(path[i]!)) i++;
  };

  const readIdentifier = (): string => {
    const start = i;
    while (i < path.length && /[A-Za-z0-9_$-]/.test(path[i]!)) i++;
    if (start === i) throw new Error(`TEMPLATE_PATH_INVALID_IDENTIFIER at "${path.slice(i)}"`);
    return path.slice(start, i);
  };

  const readQuotedString = (): string => {
    const quote = path[i]!;
    if (quote !== '"' && quote !== "'") throw new Error('TEMPLATE_PATH_EXPECTED_QUOTE');
    i++; // skip opening quote
    let out = '';
    while (i < path.length) {
      const ch = path[i]!;
      if (ch === '\\') {
        const next = path[i + 1];
        if (!next) break;
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        i++;
        return out;
      }
      out += ch;
      i++;
    }
    throw new Error('TEMPLATE_PATH_UNTERMINATED_STRING');
  };

  eatWhitespace();

  // First segment: identifier (no leading dot)
  if (i < path.length && /[A-Za-z_$]/.test(path[i]!)) {
    const id = readIdentifier();
    tokens.push({ kind: 'prop', key: id });
  }

  while (i < path.length) {
    eatWhitespace();
    const ch = path[i]!;

    if (ch === '.') {
      i++;
      eatWhitespace();
      const id = readIdentifier();
      tokens.push({ kind: 'prop', key: id });
      continue;
    }

    if (ch === '[') {
      i++;
      eatWhitespace();

      const next = path[i]!;
      // Quoted key
      if (next === '"' || next === "'") {
        const k = readQuotedString();
        eatWhitespace();
        if (path[i] !== ']') throw new Error('TEMPLATE_PATH_EXPECTED_CLOSING_BRACKET');
        i++;
        tokens.push({ kind: 'key', key: k });
        continue;
      }

      // Numeric index
      const numStart = i;
      while (i < path.length && /[0-9]/.test(path[i]!)) i++;
      if (numStart === i) throw new Error('TEMPLATE_PATH_EXPECTED_INDEX');
      const idx = Number(path.slice(numStart, i));
      eatWhitespace();
      if (path[i] !== ']') throw new Error('TEMPLATE_PATH_EXPECTED_CLOSING_BRACKET');
      i++;
      tokens.push({ kind: 'index', index: idx });
      continue;
    }

    throw new Error(`TEMPLATE_PATH_UNEXPECTED_CHAR "${ch}" in "${path}"`);
  }

  return tokens;
}

/**
 * Resolve a value from an object using a tokenized path.
 * Returns undefined if any segment is missing.
 */
export function getByPath(root: unknown, path: string): unknown {
  const tokens = tokenizePath(path);
  let cur: unknown = root;

  for (const t of tokens) {
    if (cur === null || cur === undefined) return undefined;

    if (t.kind === 'prop') {
      cur = (cur as Record<string, unknown>)[t.key];
      continue;
    }

    if (t.kind === 'index') {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[t.index];
      continue;
    }

    if (t.kind === 'key') {
      cur = (cur as Record<string, unknown>)[t.key];
      continue;
    }
  }

  return cur;
}

/**
 * Render a template string containing {{path}} placeholders.
 *
 * Resolved values:
 *   - string/number/boolean → interpolated as string
 *   - object/array          → JSON.stringify
 *   - undefined/null        → empty string (strict mode throws)
 */
export function renderTemplateString(
  template: string,
  ctx: Record<string, unknown>,
  opts?: { strict?: boolean },
): string {
  const strict = Boolean(opts?.strict);

  return template.replace(/\{\{([^}]+)\}\}/g, (_, rawPath) => {
    const path = String(rawPath).trim();
    const val = getByPath(ctx, path);

    if (val === undefined || val === null) {
      if (strict) throw new Error(`TEMPLATE_VALUE_MISSING:${path}`);
      return '';
    }

    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);

    return JSON.stringify(val);
  });
}

/**
 * Deep-render an object tree, replacing all {{path}} placeholders.
 * Pass { strict: true } to throw on missing paths.
 */
export function renderTemplate(
  obj: unknown,
  ctx: Record<string, unknown>,
  opts?: { strict?: boolean },
): unknown {
  if (obj === null || obj === undefined) return obj;

  if (typeof obj === 'string') {
    return renderTemplateString(obj, ctx, opts);
  }

  if (Array.isArray(obj)) {
    return obj.map((x) => renderTemplate(x, ctx, opts));
  }

  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = renderTemplate(v, ctx, opts);
    }
    return out;
  }

  return obj;
}
