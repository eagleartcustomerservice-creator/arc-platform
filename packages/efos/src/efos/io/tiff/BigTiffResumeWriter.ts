/**
 * BigTIFF Resume-Safe Writer
 *
 * Crash-safe, resumable BigTIFF writer. Does NOT keep tile offsets in memory.
 * Tile offsets are authoritative in the database (reserve→write→commit protocol).
 *
 * File lifecycle:
 *   1. openOrResume() — create header-only file or reopen existing
 *   2. writeBytesAt(offset, bytes) — write tile data at reserved offset
 *   3. finalizeFromDb(params) — append blocks + IFD, patch header, close & hash
 *
 * Resume gate: caller verifies stat(file).size === MAX(committed file_offset + byte_length).
 * If mismatch, do NOT continue — the file is corrupt or tampered.
 *
 * v1 constraint: uncompressed RGB16 only, same IFD tags as BigTiffTiledWriter.
 */

import fs from 'node:fs/promises';
import fssync from 'node:fs';
import { createHash } from 'node:crypto';
import { sha256FileHex } from '../../../services/efosUtil.js';

// ── Buffer Helpers (little-endian) ──────────────────────────────

function u16(n: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n, 0);
  return b;
}

function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

function u64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n, 0);
  return b;
}

function asciiZ(s: string): Buffer {
  return Buffer.from(s + '\0', 'ascii');
}

function sha256HexBuf(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

// ── BigTIFF IFD Entry ────────────────────────────────────────────

type TiffType = 1 | 2 | 3 | 4 | 5 | 7 | 16;

interface IfdEntry {
  tag: number;
  type: TiffType;
  count: bigint;
  valueOrOffset: bigint;
}

// ── Public Types ────────────────────────────────────────────────

export interface ResumeWriterOpenResult {
  mode: 'new' | 'resume';
  cursor: bigint;      // current end-of-file where next bytes go
  fileSize: bigint;
}

export interface FinalizeFromDbParams {
  imageWidthPx: number;
  imageHeightPx: number;
  tileWidthPx: number;
  tileHeightPx: number;
  gridW: number;
  gridH: number;

  /** Tile offsets in canonical order (ty ASC, tx ASC), length = gridW*gridH */
  tileOffsets: bigint[];
  /** Tile byte counts in canonical order, length = gridW*gridH */
  tileByteCounts: bigint[];

  lockedDpi: number;
  iccProfileBytes?: Buffer;
  softwareTag?: string;

  /** Current cursor (EOF) where blocks/IFD will be appended */
  cursor: bigint;
}

export interface FinalizeResult {
  ifdOffset: bigint;
  tiffSha256: string;
  iccSha256: string | null;
}

// ── Writer Class ──────────────────────────────────────────────

export class BigTiffResumeWriter {
  private fd!: fs.FileHandle;
  private readonly outPath: string;

  constructor(outPath: string) {
    this.outPath = outPath;
  }

  /**
   * Open or resume an existing BigTIFF file.
   *
   * New file: writes 16-byte BigTIFF header with placeholder IFD offset.
   * Resume: validates header bytes ("II" + version 43), returns file size as cursor.
   */
  async openOrResume(): Promise<ResumeWriterOpenResult> {
    const exists = fssync.existsSync(this.outPath);

    if (!exists) {
      this.fd = await fs.open(this.outPath, 'w+');

      const header = Buffer.concat([
        Buffer.from('II', 'ascii'),  // little-endian
        u16(43),                     // BigTIFF version
        u16(8),                      // offset size = 8
        u16(0),                      // reserved
        u64(0n),                     // placeholder firstIFDOffset
      ]);

      await this.writeAt(0n, header);
      const cursor = BigInt(header.length);
      return { mode: 'new', cursor, fileSize: cursor };
    }

    this.fd = await fs.open(this.outPath, 'r+');
    const st = await this.fd.stat();
    const size = BigInt(st.size);

    if (size < 16n) {
      throw new Error('resume blocked: file too small to be BigTIFF');
    }

    // Validate header: "II" + version 43
    const head = Buffer.alloc(4);
    await this.fd.read(head, 0, 4, 0);
    if (head.toString('ascii', 0, 2) !== 'II' || head.readUInt16LE(2) !== 43) {
      throw new Error('resume blocked: not a BigTIFF file');
    }

    return { mode: 'resume', cursor: size, fileSize: size };
  }

  /**
   * Write bytes at a specific file offset.
   *
   * Caller is responsible for reserving the offset in DB first.
   * Throws if offset exceeds JS safe integer range.
   */
  async writeBytesAt(offset: bigint, bytes: Buffer): Promise<void> {
    if (offset > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('offset exceeds JS safe integer; need native IO');
    }
    await this.fd.write(bytes, 0, bytes.length, Number(offset));
  }

  /**
   * Finalize the BigTIFF from DB-authoritative tile offsets/bytecounts.
   *
   * Appends data blocks (BitsPerSample, resolution, tile arrays, ICC, software),
   * writes the IFD, patches the header FirstIFDOffset, closes the file,
   * and computes the final SHA-256.
   */
  async finalizeFromDb(params: FinalizeFromDbParams): Promise<FinalizeResult> {
    const tileCount = params.gridW * params.gridH;

    if (params.tileOffsets.length !== tileCount || params.tileByteCounts.length !== tileCount) {
      throw new Error(`finalize blocked: tile arrays length mismatch (expected ${tileCount})`);
    }

    let iccSha: string | null = null;

    // ── Build data blocks ───────────────────────────────────────
    const blocks: Array<{ name: string; data: Buffer; offset: bigint }> = [];

    // BitsPerSample: 3 SHORTs = [16, 16, 16]
    blocks.push({ name: 'BitsPerSample', data: Buffer.concat([u16(16), u16(16), u16(16)]), offset: 0n });

    // X/Y Resolution: RATIONAL (numerator/denominator as 2 LONGs)
    const dpi = params.lockedDpi;
    blocks.push({ name: 'XResolution', data: Buffer.concat([u32(dpi), u32(1)]), offset: 0n });
    blocks.push({ name: 'YResolution', data: Buffer.concat([u32(dpi), u32(1)]), offset: 0n });

    // TileOffsets + TileByteCounts as LONG8 arrays
    const tileOffsetsBuf = Buffer.alloc(tileCount * 8);
    const tileByteCountsBuf = Buffer.alloc(tileCount * 8);
    for (let i = 0; i < tileCount; i++) {
      tileOffsetsBuf.writeBigUInt64LE(params.tileOffsets[i], i * 8);
      tileByteCountsBuf.writeBigUInt64LE(params.tileByteCounts[i], i * 8);
    }
    blocks.push({ name: 'TileOffsets', data: tileOffsetsBuf, offset: 0n });
    blocks.push({ name: 'TileByteCounts', data: tileByteCountsBuf, offset: 0n });

    // ICC Profile (tag 34675 — UNDEFINED type)
    if (params.iccProfileBytes && params.iccProfileBytes.length > 0) {
      iccSha = sha256HexBuf(params.iccProfileBytes);
      blocks.push({ name: 'ICCProfile', data: params.iccProfileBytes, offset: 0n });
    }

    // Software tag (305 — ASCII)
    if (params.softwareTag) {
      blocks.push({ name: 'Software', data: asciiZ(params.softwareTag), offset: 0n });
    }

    // Write blocks sequentially, 2-byte aligned
    const align2 = (n: bigint): bigint => (n % 2n === 0n ? n : n + 1n);
    let cursor = params.cursor;

    for (const b of blocks) {
      cursor = align2(cursor);
      b.offset = cursor;
      await this.writeBytesAt(b.offset, b.data);
      cursor = b.offset + BigInt(b.data.length);
    }

    // ── Build IFD ───────────────────────────────────────────────
    cursor = align2(cursor);
    const ifdOffset = cursor;

    const block = (name: string) => blocks.find(b => b.name === name)!;

    const entries: IfdEntry[] = [];

    // Required baseline tags for RGB16 tiled BigTIFF
    entries.push(this.entryLong(256, params.imageWidthPx));             // ImageWidth
    entries.push(this.entryLong(257, params.imageHeightPx));            // ImageLength
    entries.push(this.entryShortOffset(258, 3, block('BitsPerSample').offset));  // BitsPerSample
    entries.push(this.entryShortInline(259, 1));                        // Compression = None
    entries.push(this.entryShortInline(262, 2));                        // PhotometricInterp = RGB
    entries.push(this.entryShortInline(274, 1));                        // Orientation = TopLeft
    entries.push(this.entryShortInline(277, 3));                        // SamplesPerPixel = 3
    entries.push(this.entryRationalOffset(282, block('XResolution').offset));   // XResolution
    entries.push(this.entryRationalOffset(283, block('YResolution').offset));   // YResolution
    entries.push(this.entryShortInline(284, 1));                        // PlanarConfig = Chunky
    entries.push(this.entryShortInline(296, 2));                        // ResolutionUnit = Inch
    entries.push(this.entryLong(322, params.tileWidthPx));              // TileWidth
    entries.push(this.entryLong(323, params.tileHeightPx));             // TileLength
    entries.push(this.entryLong8Offset(324, BigInt(tileCount), block('TileOffsets').offset));     // TileOffsets
    entries.push(this.entryLong8Offset(325, BigInt(tileCount), block('TileByteCounts').offset));  // TileByteCounts
    entries.push(this.entryShortInline(339, 1));                        // SampleFormat = Unsigned

    if (params.iccProfileBytes && params.iccProfileBytes.length > 0) {
      entries.push(this.entryUndefinedOffset(34675, BigInt(params.iccProfileBytes.length), block('ICCProfile').offset));
    }
    if (params.softwareTag) {
      entries.push(this.entryAsciiOffset(305, BigInt(block('Software').data.length), block('Software').offset));
    }

    // Sort by tag number (TIFF spec recommendation)
    entries.sort((a, b) => a.tag - b.tag);

    // BigTIFF IFD: [u64 entryCount] [entries: 20 bytes each] [u64 nextIFDOffset = 0]
    const ifdHeader = u64(BigInt(entries.length));
    const ifdEntriesBuf = Buffer.alloc(entries.length * 20);

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const base = i * 20;
      ifdEntriesBuf.writeUInt16LE(e.tag, base);
      ifdEntriesBuf.writeUInt16LE(e.type, base + 2);
      ifdEntriesBuf.writeBigUInt64LE(e.count, base + 4);
      ifdEntriesBuf.writeBigUInt64LE(e.valueOrOffset, base + 12);
    }

    const ifdBuf = Buffer.concat([ifdHeader, ifdEntriesBuf, u64(0n)]);
    await this.writeBytesAt(ifdOffset, ifdBuf);

    // Patch header: FirstIFDOffset at byte 8
    await this.writeBytesAt(8n, u64(ifdOffset));

    // Close file
    await this.fd.close();

    // Compute final SHA-256 of the complete file
    const tiffSha256 = await sha256FileHex(this.outPath);

    return { ifdOffset, tiffSha256, iccSha256: iccSha };
  }

  // ── IFD Entry Helpers ──────────────────────────────────────────

  private entryLong(tag: number, value: number): IfdEntry {
    return { tag, type: 4, count: 1n, valueOrOffset: BigInt(value >>> 0) };
  }

  private entryShortInline(tag: number, value: number): IfdEntry {
    return { tag, type: 3, count: 1n, valueOrOffset: BigInt(value & 0xffff) };
  }

  private entryShortOffset(tag: number, count: number, offset: bigint): IfdEntry {
    return { tag, type: 3, count: BigInt(count), valueOrOffset: offset };
  }

  private entryLong8Offset(tag: number, count: bigint, offset: bigint): IfdEntry {
    return { tag, type: 16, count, valueOrOffset: offset };
  }

  private entryRationalOffset(tag: number, offset: bigint): IfdEntry {
    return { tag, type: 5, count: 1n, valueOrOffset: offset };
  }

  private entryUndefinedOffset(tag: number, count: bigint, offset: bigint): IfdEntry {
    return { tag, type: 7, count, valueOrOffset: offset };
  }

  private entryAsciiOffset(tag: number, count: bigint, offset: bigint): IfdEntry {
    return { tag, type: 2, count, valueOrOffset: offset };
  }

  private async writeAt(pos: bigint, data: Buffer): Promise<void> {
    await this.fd.write(data, 0, data.length, Number(pos));
  }
}
