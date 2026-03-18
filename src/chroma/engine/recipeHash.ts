import crypto from 'node:crypto';

export function sha256HexUtf8(value: string): string {
  return crypto.createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

/**
 * v1 assumption: recipe_json is canonicalized upstream.
 */
export function recipeSha256(recipeJson: string): string {
  return sha256HexUtf8(recipeJson);
}

