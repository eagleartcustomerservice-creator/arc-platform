/**
 * Chroma Master Studio runtime contract.
 *
 * v1 implementation starts with TIFF decode/preview/master encode support.
 * RAW decoders can be swapped in later behind this interface.
 */

import type { CmsEditGraph, CmsExportSpec } from '../schemas/cms.js';

export type CmsDecodeInput = {
  object_key: string;
  mime: string;
};

export type CmsWorkingImage = {
  width: number;
  height: number;
  bitDepth: 16 | 8;
  colorSpace: string;
  // Opaque handle for backend image engine buffers.
  buffer: unknown;
};

export interface CmsPipeline {
  decode(input: CmsDecodeInput): Promise<CmsWorkingImage>;
  colorTransform(img: CmsWorkingImage, policy: Record<string, unknown>): Promise<CmsWorkingImage>;
  applyOps(img: CmsWorkingImage, graph: CmsEditGraph): Promise<CmsWorkingImage>;
  encodePreview(img: CmsWorkingImage, size: number): AsyncIterable<Uint8Array>;
  encodeMasterTiff16(img: CmsWorkingImage, exportSpec: CmsExportSpec): AsyncIterable<Uint8Array>;
}
