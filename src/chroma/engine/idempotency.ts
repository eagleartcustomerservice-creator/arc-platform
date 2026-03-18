import { sha256HexUtf8 } from './recipeHash.js';
import type { ChromaRenderKind } from './types.js';

export function renderIdemKey(args: {
  raw_asset_id: string;
  raw_sha256: string;
  edit_recipe_id: string;
  recipe_sha256: string;
  render_kind: ChromaRenderKind;
  pipeline_version: string;
}): string {
  const payload = [
    'chroma.render.v1',
    args.raw_asset_id,
    args.raw_sha256,
    args.edit_recipe_id,
    args.recipe_sha256,
    args.render_kind,
    args.pipeline_version,
  ].join('|');

  return sha256HexUtf8(payload);
}

