/**
 * ICC profile resolution for CMS proof renders.
 *
 * Resolves a profile reference to either:
 *  - A Sharp built-in profile name ('srgb', 'p3', 'cmyk')
 *  - An absolute filesystem path to an .icc/.icm file
 *
 * Sharp's withIccProfile() accepts both forms.
 */

import path from 'node:path';
import fs from 'node:fs';

const BUILTIN = new Set(['srgb', 'p3', 'cmyk']);

export function resolveOutputIccProfileRef(ref: string): string {
  if (!ref || typeof ref !== 'string') {
    throw Object.assign(new Error('icc_profile_ref_empty'), {
      code: 'icc.ref.empty',
    });
  }

  const trimmed = ref.trim();

  // Accept built-in profile names supported by sharp.withIccProfile()
  if (BUILTIN.has(trimmed)) return trimmed;

  // Absolute path — verify it exists
  if (path.isAbsolute(trimmed)) {
    if (!fs.existsSync(trimmed)) {
      throw Object.assign(new Error(`icc_profile_not_found: ${trimmed}`), {
        code: 'icc.not_found',
        detail: { path: trimmed },
      });
    }
    return trimmed;
  }

  // Resolve from PROFILES_DIR (defaults to ./profiles)
  const baseDir = process.env.PROFILES_DIR
    ? path.resolve(process.env.PROFILES_DIR)
    : path.resolve(process.cwd(), 'profiles');

  // If ref already ends with .icc/.icm, use it; else append .icc
  const file = trimmed.endsWith('.icc') || trimmed.endsWith('.icm')
    ? trimmed
    : `${trimmed}.icc`;

  const resolved = path.join(baseDir, file);

  if (!fs.existsSync(resolved)) {
    throw Object.assign(new Error(`icc_profile_not_found: ${resolved}`), {
      code: 'icc.not_found',
      detail: { path: resolved, ref: trimmed, baseDir },
    });
  }

  return resolved;
}
