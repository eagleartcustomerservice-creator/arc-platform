/**
 * EFOS PDF Generator — Streaming PDF for CUPS Transport
 *
 * Two paths:
 *   1. rgbRasterBinToPdfExactStreamed() — file-based: reads raw RGB8 from disk,
 *      streams through SHA-256 + deflate into a PDF with exact MediaBox.
 *   2. tileStreamToPdfExact() — tile-stream: accepts AsyncGenerator<TileRgb8>,
 *      enforces canonical tile order, computes per-tile hashes and rolling
 *      raw_raster_sha256, and deflates tiles directly into the PDF stream.
 *
 * Both produce a minimal PDF-1.4:
 *   Obj 1: Catalog
 *   Obj 2: Pages
 *   Obj 3: Page (exact MediaBox, Resources=/Im0, Contents)
 *   Obj 4: Image XObject (DeviceRGB, 8bpc, FlateDecode, /Length 6 0 R)
 *   Obj 5: Content stream (q / cm / /Im0 Do / Q)
 *   Obj 6: Image stream length (written after deflate completes)
 *
 * Determinism: same input bytes + same zlib level → same PDF bytes.
 * No ICC embedding (DeviceRGB only — Option A enforcement).
 * No resampling (image placed 1:1 on page via cm matrix).
 */

import { createWriteStream, createReadStream } from 'node:fs';
import { promises as fsp } from 'node:fs';
import { createDeflate } from 'node:zlib';
import { createHash } from 'node:crypto';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { TileSourceRgb8, RasterManifest } from '../types/efosRip.js';
import { sha256FileHex } from './efosUtil.js';

const POINTS_PER_INCH = 72;

// ── PdfMeta ───────────────────────────────────────────────────────

/**
 * PDF geometry metadata returned after generation.
 * Used by downstream preflight gates to verify MediaBox matches
 * the raster at the declared DPI — no second parse of the PDF needed.
 */
export interface PdfMeta {
  mediaBox_w_pt: number;
  mediaBox_h_pt: number;
}

// ── PdfByteWriter ─────────────────────────────────────────────────

/**
 * Low-level PDF writer that tracks byte offsets for the xref table.
 * All writes go to a file descriptor via createWriteStream.
 */
export class PdfByteWriter {
  private ws: ReturnType<typeof createWriteStream>;
  private _offset = 0;
  private _objOffsets = new Map<number, number>();

  constructor(outputPath: string) {
    this.ws = createWriteStream(outputPath);
  }

  /** Write raw bytes to the PDF, advancing the byte offset counter */
  async write(data: Buffer | string, encoding: BufferEncoding = 'ascii'): Promise<void> {
    const buf = typeof data === 'string' ? Buffer.from(data, encoding) : data;
    await new Promise<void>((resolve, reject) => {
      this.ws.write(buf, (err) => (err ? reject(err) : resolve()));
    });
    this._offset += buf.length;
  }

  /** Record the byte offset of an indirect object (for xref) */
  markObj(objId: number): void {
    this._objOffsets.set(objId, this._offset);
  }

  /** Current byte offset */
  get offset(): number {
    return this._offset;
  }

  /** Recorded object offsets */
  get objOffsets(): Map<number, number> {
    return this._objOffsets;
  }

  /** Close the write stream */
  async end(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.ws.end(() => resolve());
      this.ws.on('error', reject);
    });
  }
}

// ── Shared PDF Structure Helpers ──────────────────────────────────

function computeMediaBox(widthPx: number, heightPx: number, dpiX: number, dpiY: number): { w: number; h: number } {
  return {
    w: (widthPx * POINTS_PER_INCH) / dpiX,
    h: (heightPx * POINTS_PER_INCH) / dpiY,
  };
}

const OBJ_CATALOG = 1;
const OBJ_PAGES = 2;
const OBJ_PAGE = 3;
const OBJ_IMAGE = 4;
const OBJ_CONTENT = 5;
const OBJ_IMGLEN = 6;
const PDF_OBJ_COUNT = 7; // 0..6

async function writePdfHeader(w: PdfByteWriter): Promise<void> {
  await w.write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary');
}

async function writeCatalogAndPages(w: PdfByteWriter): Promise<void> {
  w.markObj(OBJ_CATALOG);
  await w.write(`${OBJ_CATALOG} 0 obj\n<< /Type /Catalog /Pages ${OBJ_PAGES} 0 R >>\nendobj\n`);

  w.markObj(OBJ_PAGES);
  await w.write(`${OBJ_PAGES} 0 obj\n<< /Type /Pages /Kids [${OBJ_PAGE} 0 R] /Count 1 >>\nendobj\n`);
}

async function writePage(w: PdfByteWriter, mediaBoxW: number, mediaBoxH: number): Promise<void> {
  w.markObj(OBJ_PAGE);
  await w.write(
    `${OBJ_PAGE} 0 obj\n` +
    `<< /Type /Page /Parent ${OBJ_PAGES} 0 R\n` +
    `   /MediaBox [0 0 ${mediaBoxW.toFixed(6)} ${mediaBoxH.toFixed(6)}]\n` +
    `   /Resources << /XObject << /Im0 ${OBJ_IMAGE} 0 R >> >>\n` +
    `   /Contents ${OBJ_CONTENT} 0 R\n` +
    `>>\nendobj\n`,
  );
}

async function writeImageStreamHeader(w: PdfByteWriter, widthPx: number, heightPx: number): Promise<void> {
  w.markObj(OBJ_IMAGE);
  await w.write(
    `${OBJ_IMAGE} 0 obj\n` +
    `<< /Type /XObject /Subtype /Image` +
    ` /Width ${widthPx} /Height ${heightPx}` +
    ` /ColorSpace /DeviceRGB /BitsPerComponent 8` +
    ` /Filter /FlateDecode /Length ${OBJ_IMGLEN} 0 R >>\n` +
    `stream\n`,
  );
}

async function writeImageStreamFooterAndRemaining(
  w: PdfByteWriter,
  compressedBytes: number,
  mediaBoxW: number,
  mediaBoxH: number,
): Promise<void> {
  // Close image stream
  await w.write('\nendstream\nendobj\n');

  // Content stream: paint image to fill page
  const content =
    `q\n` +
    `${mediaBoxW.toFixed(6)} 0 0 ${mediaBoxH.toFixed(6)} 0 0 cm\n` +
    `/Im0 Do\n` +
    `Q\n`;
  const contentLen = Buffer.byteLength(content, 'ascii');

  w.markObj(OBJ_CONTENT);
  await w.write(
    `${OBJ_CONTENT} 0 obj\n` +
    `<< /Length ${contentLen} >>\n` +
    `stream\n${content}endstream\n` +
    `endobj\n`,
  );

  // Image stream length
  w.markObj(OBJ_IMGLEN);
  await w.write(`${OBJ_IMGLEN} 0 obj\n${compressedBytes}\nendobj\n`);

  // Xref
  const xrefStart = w.offset;
  await w.write(`xref\n0 ${PDF_OBJ_COUNT}\n`);
  await w.write('0000000000 65535 f \n');

  for (let objNum = 1; objNum <= 6; objNum++) {
    const off = w.objOffsets.get(objNum);
    if (off === undefined) throw new Error(`Missing xref offset for object ${objNum}`);
    await w.write(`${off.toString().padStart(10, '0')} 00000 n \n`);
  }

  // Trailer
  await w.write(
    `trailer\n` +
    `<< /Size ${PDF_OBJ_COUNT} /Root ${OBJ_CATALOG} 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`,
  );
}

// ── File-based Streaming PDF (Doc 7) ──────────────────────────────

export interface StreamedPdfResult {
  pdfPath: string;
  pdfSha256: string;
  rasterSha256: string;
  compressedBytes: number;
  pdfMeta: PdfMeta;
}

/**
 * Streams a raw RGB8 file into a PDF with exact MediaBox.
 * Single-pass: createReadStream → tee(sha256) → deflate → PDF stream.
 * Bounded memory: only chunk buffers in flight — no multi-GB RAM load.
 *
 * MediaBox computation:
 *   If widthIn/heightIn provided: MediaBox = inches × 72 (authoritative).
 *   Otherwise: MediaBox = pixels × 72 / DPI (equivalent).
 *
 * @returns StreamedPdfResult including pdfMeta for downstream preflight,
 *          rasterSha256 computed in the same pass (no second file read).
 */
export async function rgbRasterBinToPdfExactStreamed(opts: {
  inputPath: string;
  outputPath: string;
  widthPx: number;
  heightPx: number;
  dpiX: number;
  dpiY: number;
  /** Physical dimensions in inches — when provided, MediaBox = widthIn × 72 */
  widthIn?: number;
  heightIn?: number;
  /** Set false to skip raster SHA-256 computation (default: true) */
  computeRasterSha256?: boolean;
}): Promise<StreamedPdfResult> {
  const { inputPath, outputPath, widthPx, heightPx, dpiX, dpiY } = opts;
  const computeHash = opts.computeRasterSha256 !== false;

  if (widthPx <= 0 || heightPx <= 0) throw new Error('Invalid raster dimensions');

  // Validate file size without reading into memory
  const stat = await fsp.stat(inputPath);
  const expectedBytes = widthPx * heightPx * 3;
  if (stat.size !== expectedBytes) {
    throw new Error(
      `Raster size mismatch: expected=${expectedBytes} actual=${stat.size} (${widthPx}x${heightPx}x3)`,
    );
  }

  // Compute MediaBox: prefer physical inches if provided, else derive from DPI
  const mediaBoxW = opts.widthIn != null
    ? opts.widthIn * POINTS_PER_INCH
    : (widthPx * POINTS_PER_INCH) / dpiX;
  const mediaBoxH = opts.heightIn != null
    ? opts.heightIn * POINTS_PER_INCH
    : (heightPx * POINTS_PER_INCH) / dpiY;
  const w = new PdfByteWriter(outputPath);

  // Write PDF structure before the image stream
  await writePdfHeader(w);
  await writeCatalogAndPages(w);
  await writePage(w, mediaBoxW, mediaBoxH);
  await writeImageStreamHeader(w, widthPx, heightPx);

  // Stream raw raster → tee(sha256) → deflate → PDF image stream
  // Single-pass: raster hash computed alongside compression (no second read)
  const rawHash = computeHash ? createHash('sha256') : null;
  let compressedBytes = 0;

  const hashTee = new Transform({
    transform(chunk, _enc, cb) {
      try {
        if (rawHash) rawHash.update(chunk);
        cb(null, chunk);
      } catch (e) {
        cb(e as Error);
      }
    },
  });

  const deflater = createDeflate({ level: 9 });

  const pdfSink = new Writable({
    write: (chunk: Buffer, _enc: string, cb: (error?: Error | null) => void) => {
      compressedBytes += chunk.length;
      w.write(chunk, 'binary' as BufferEncoding).then(() => cb()).catch(cb);
    },
  });

  await pipeline(
    createReadStream(inputPath),
    hashTee,
    deflater,
    pdfSink,
  );

  // Write remaining PDF objects
  await writeImageStreamFooterAndRemaining(w, compressedBytes, mediaBoxW, mediaBoxH);
  await w.end();

  const rasterSha256 = rawHash ? rawHash.digest('hex') : '';
  const pdfSha256 = await sha256FileHex(outputPath);

  return {
    pdfPath: outputPath,
    pdfSha256,
    rasterSha256,
    compressedBytes,
    pdfMeta: { mediaBox_w_pt: mediaBoxW, mediaBox_h_pt: mediaBoxH },
  };
}

// ── Tile-Stream PDF (Doc 8) ───────────────────────────────────────

function ceilDiv(a: number, b: number): number {
  return Math.ceil(a / b);
}

function sha256HexOfBytes(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export interface TileStreamPdfResult {
  pdfPath: string;
  pdfSha256: string;
  manifest: RasterManifest;
  compressedBytes: number;
  pdfMeta: PdfMeta;
}

/**
 * Streams tiles from an AsyncGenerator directly into a PDF Image XObject.
 * No intermediate raster file is created.
 *
 * Enforces canonical tile order: row-major (ty ascending, tx ascending).
 * Computes per-tile SHA-256 hashes and a rolling raw_raster_sha256.
 * Returns a RasterManifest sidecar for determinism verification.
 */
export async function tileStreamToPdfExact(opts: {
  tiles: TileSourceRgb8;
  outputPath: string;
  widthPx: number;
  heightPx: number;
  tileW: number;
  tileH: number;
  dpiX: number;
  dpiY: number;
}): Promise<TileStreamPdfResult> {
  const { tiles, outputPath, widthPx, heightPx, tileW, tileH, dpiX, dpiY } = opts;

  if (widthPx <= 0 || heightPx <= 0) throw new Error('Invalid raster dimensions');
  if (tileW <= 0 || tileH <= 0) throw new Error('Invalid tile dimensions');

  const tilesX = ceilDiv(widthPx, tileW);
  const tilesY = ceilDiv(heightPx, tileH);
  const { w: mediaBoxW, h: mediaBoxH } = computeMediaBox(widthPx, heightPx, dpiX, dpiY);

  const w = new PdfByteWriter(outputPath);

  // Write PDF structure before image stream
  await writePdfHeader(w);
  await writeCatalogAndPages(w);
  await writePage(w, mediaBoxW, mediaBoxH);
  await writeImageStreamHeader(w, widthPx, heightPx);

  // Set up streaming deflate into PDF
  let compressedBytes = 0;
  const deflater = createDeflate({ level: 9 });

  const pdfSink = new Writable({
    write: (chunk: Buffer, _enc: string, cb: (error?: Error | null) => void) => {
      compressedBytes += chunk.length;
      w.write(chunk, 'binary' as BufferEncoding).then(() => cb()).catch(cb);
    },
  });

  deflater.pipe(pdfSink);

  // Hashing: per-tile and rolling raw raster
  const rasterHash = createHash('sha256');
  const tileHashes: string[] = [];
  let rawBytesTotal = 0;

  // Tile order enforcement
  let expectedTy = 0;
  let expectedTx = 0;

  for await (const tile of tiles) {
    const { rect, bytes } = tile;

    // Validate canonical tile order
    if (rect.ty !== expectedTy || rect.tx !== expectedTx) {
      throw new Error(
        `TILE_ORDER_VIOLATION: expected (ty=${expectedTy},tx=${expectedTx}) got (ty=${rect.ty},tx=${rect.tx})`,
      );
    }

    // Validate tile rectangle
    const x0 = rect.tx * tileW;
    const y0 = rect.ty * tileH;
    const wExp = Math.min(tileW, widthPx - x0);
    const hExp = Math.min(tileH, heightPx - y0);

    if (rect.x0 !== x0 || rect.y0 !== y0 || rect.w !== wExp || rect.h !== hExp) {
      throw new Error(
        `Tile rect mismatch at (ty=${rect.ty},tx=${rect.tx}): ` +
        `expected (x0=${x0},y0=${y0},w=${wExp},h=${hExp}) ` +
        `got (x0=${rect.x0},y0=${rect.y0},w=${rect.w},h=${rect.h})`,
      );
    }

    const expectedLen = rect.w * rect.h * 3;
    if (bytes.length !== expectedLen) {
      throw new Error(
        `Tile byte length mismatch at (ty=${rect.ty},tx=${rect.tx}): ` +
        `expected=${expectedLen} got=${bytes.length}`,
      );
    }

    // Hash tile bytes
    const tileSha = sha256HexOfBytes(bytes);
    tileHashes.push(tileSha);

    // Update rolling raw raster hash
    rasterHash.update(bytes);
    rawBytesTotal += bytes.length;

    // Feed tile bytes into deflater
    deflater.write(Buffer.from(bytes));

    // Advance expected tile position
    expectedTx++;
    if (expectedTx >= tilesX) {
      expectedTx = 0;
      expectedTy++;
    }
  }

  // Verify all tiles were emitted
  if (expectedTy !== tilesY || expectedTx !== 0) {
    throw new Error(
      `TileSource ended early: expected ${tilesX * tilesY} tiles, got ${tileHashes.length}`,
    );
  }

  // Close deflater → flush into pdfSink
  await new Promise<void>((resolve, reject) => {
    deflater.end(() => resolve());
    deflater.on('error', reject);
    pdfSink.on('error', reject);
  });

  // Write remaining PDF objects
  await writeImageStreamFooterAndRemaining(w, compressedBytes, mediaBoxW, mediaBoxH);
  await w.end();

  const pdfSha256 = await sha256FileHex(outputPath);

  const manifest: RasterManifest = {
    schema_version: '1.0.0',
    format: 'rgb8_interleaved',
    width_px: widthPx,
    height_px: heightPx,
    tile_w: tileW,
    tile_h: tileH,
    tiles_x: tilesX,
    tiles_y: tilesY,
    tile_order: 'row_major_ty_tx',
    tile_hashes_sha256: tileHashes,
    raw_raster_sha256: rasterHash.digest('hex'),
    tile_bytes_total: rawBytesTotal,
  };

  return {
    pdfPath: outputPath,
    pdfSha256,
    manifest,
    compressedBytes,
    pdfMeta: { mediaBox_w_pt: mediaBoxW, mediaBox_h_pt: mediaBoxH },
  };
}
