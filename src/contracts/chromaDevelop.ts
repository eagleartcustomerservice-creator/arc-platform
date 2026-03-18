import type { ChromaEditRecipeV1, ChromaOutputFormat } from '../schemas/chromaEditRecipe.js';

/**
 * Engine boundary contracts for Chroma Develop.
 * These are intentionally implementation-agnostic and deterministic.
 */

export type LinearImage16 = {
  width: number;
  height: number;
  channels: 3 | 4;
  color_model: 'linear_rgb';
  bit_depth: 16;
  data: Uint16Array;
};

export type WorkingImage16 = {
  width: number;
  height: number;
  channels: 3 | 4;
  color_model: 'working_rgb';
  bit_depth: 16;
  data: Uint16Array;
};

export type RenderArtifact = {
  format: ChromaOutputFormat;
  mime: 'image/tiff' | 'image/jpeg';
  byte_length: number;
  bytes: Uint8Array;
  profile_sha256: string | null;
};

export interface RawDecoder {
  decode(raw_bytes: Uint8Array): Promise<LinearImage16>;
}

export interface RecipeExecutor {
  apply(linear: LinearImage16, recipe: ChromaEditRecipeV1): Promise<WorkingImage16>;
}

export interface Renderer {
  render(working: WorkingImage16, output_spec: ChromaEditRecipeV1['output']): Promise<RenderArtifact>;
}

export interface ArtifactWriter {
  write(artifact: RenderArtifact): Promise<{ sha256: string; path: string }>;
}

