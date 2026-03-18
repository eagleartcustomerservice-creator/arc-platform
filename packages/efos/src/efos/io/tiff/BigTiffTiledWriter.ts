/**
 * BigTIFF Tiled Writer — Uncompressed RGB16 (u16 LE interleaved)
 *
 * Writes a BigTIFF (version 43) file with:
 *   - Tiled layout (TileOffsets + TileByteCounts)
 *   - RGB 16-bit unsigned (3 channels, little-endian interleaved)
 *   - ICC profile embed (tag 34675)
 *   - XResolution / YResolution + ResolutionUnit (inch)
 *   - Software tag (optional)
 *
 * v1 constraint: uncompressed only. Deterministic and correct.
 * Deflate/LZW can be added later once baseline is stable.
 *
 * BigTIFF is required once tile data + IFD offsets exceed 4 GB,
 * which is common for multi-GB rasters at u16 RGB.
 */

import fs from 'node:fs/promises';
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

function sha256HexInline(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

// ── BigTIFF IFD Entry ────────────────────────────────────────────

// Type codes: 1=BYTE, 2=ASCII, 3=SHORT, 4=LONG, 5=RATIONAL, 7=UNDEFINED, 16=LONG8
type TiffType = 1 | 2 | 3 | 4 | 5 | 7 | 16;

interface IfdEntry {
  tag: number;
  type: TiffType;
  count: bigint;
  valueOrOffset: bigint;
}

// ── Public Types ────────────────────────────────────────────────

export interface BigTiffWriterOptions {
  outPath: string;

  imageWidthPx: number;
  imageHeightPx: number;

  tileWidthPx: number;
  tileHeightPx: number;

  lockedDpi: number;

  /** ICC profile bytes to embed in tag 34675 */
  iccProfileBytes?: Buffer;

  /** Optional software tag (305) */
  softwareTag?: string;

  /** v1 is uncompressed only */
  compression?: 'none';
}

export interface TileWriteInput {
  tx: number;
  ty: number;
  /** Interleaved RGB u16 little-endian, tightly packed. w*h*3*2 bytes. */
  w: number;
  h: number;
  bytes: ArrayBuffer;
}

export interface BigTiffWriteResult {
  outPath: string;
  tiffSha256: string;
  iccSha256: string | null;
  tileCount: number;
  tileGridW: number;
  tileGridH: number;
}

// ── Writer Class ──────────────────────────────────────────────

export class BigTiffTiledWriter {
  private opt: Required<Pick<BigTiffWriterOptions, 'outPath' | 'imageWidthPx' | 'imageHeightPx' | 'tileWidthPx' | 'tileHeightPx' | 'lockedDpi' | 'compression'>> & Pick<BigTiffWriterOptions, 'iccProfileBytes' | 'softwareTag'>;
  private fd!: fs.FileHandle;
  private offset: bigint = 0n;

  readonly tileGridW: number;
  readonly tileGridH: number;
  readonly tileCount: number;

  private tileOffsets: bigint[];
  private tileByteCounts: bigint[];
  private opened = false;
  private finalized = false;

  constructor(opt: BigTiffWriterOptions) {
    if (opt.compression && opt.compression !== 'none') {
      throw new Error('v1 supports compression=none only');
    }
    if (opt.imageWidthPx <= 0 || opt.imageHeightPx <= 0) {
      throw new Error('bad image dims');
    }
    if (opt.tileWidthPx <= 0 || opt.tileHeightPx <= 0) {
      throw new Error('bad tile dims');
    }
    if (opt.lockedDpi <= 0) {
      throw new Error('bad dpi');
    }

    this.opt = {
      outPath: opt.outPath,
      imageWidthPx: opt.imageWidthPx,
      imageHeightPx: opt.imageHeightPx,
      tileWidthPx: opt.tileWidthPx,
      tileHeightPx: opt.tileHeightPx,
      lockedDpi: opt.lockedDpi,
      compression: 'none',
      iccProfileBytes: opt.iccProfileBytes,
      softwareTag: opt.softwareTag,
    };

    this.tileGridW = Math.ceil(opt.imageWidthPx / opt.tileWidthPx);
    this.tileGridH = Math.ceil(opt.imageHeightPx / opt.tileHeightPx);
    this.tileCount = this.tileGridW * this.tileGridH;

    this.tileOffsets = new Array(this.tileCount).fill(0n);
    this.tileByteCounts = new Array(this.tileCount).fill(0n);
  }

  /**
   * Open the output file and write the BigTIFF header.
   *
   * BigTIFF header (16 bytes):
   *   Byte order: "II" (little-endian)
   *   Version: 43
   *   OffsetSize: 8
   *   Reserved: 0
   *   FirstIFDOffset: 0 (patched in finalize())
   */
  async open(): Promise<void> {
    this.fd = await fs.open(this.opt.outPath, 'w');

    const header = Buffer.concat([
      Buffer.from('II', 'ascii'),  // little-endian
      u16(43),                      // BigTIFF version
      u16(8),                       // offset size = 8
      u16(0),                       // reserved
      u64(0n),                      // placeholder firstIFDOffset
    ]);

    await this.writeAt(0n, header);
    this.offset = BigInt(header.length);
    this.opened = true;
  }

  /**
   * Tile index in row-major order (ty * gridW + tx).
   */
  private tileIndex(tx: number, ty: number): number {
    return ty * this.tileGridW + tx;
  }

  /**
   * Write a single tile's pixel data sequentially to the file.
   * Tiles must be RGB u16 LE interleaved: w * h * 3 * 2 bytes.
   */
  async writeTile(t: TileWriteInput): Promise<void> {
    if (!this.opened) throw new Error('writer not open');
    if (this.finalized) throw new Error('writer already finalized');

    if (t.tx < 0 || t.ty < 0 || t.tx >= this.tileGridW || t.ty >= this.tileGridH) {
      throw new Error(`tile coord out of range (${t.tx},${t.ty})`);
    }
    if (t.w <= 0 || t.h <= 0) throw new Error('tile w/h invalid');

    const expectedBytes = t.w * t.h * 3 * 2;
    if (t.bytes.byteLength !== expectedBytes) {
      throw new Error(`tile byteLength mismatch: got ${t.bytes.byteLength}, expected ${expectedBytes}`);
    }

    const idx = this.tileIndex(t.tx, t.ty);

    // Guard against double-write (resume scenario)
    if (this.tileOffsets[idx] !== 0n) return;

    const buf = Buffer.from(t.bytes);
    const tileOffset = this.offset;

    await this.writeAt(tileOffset, buf);

    this.tileOffsets[idx] = tileOffset;
    this.tileByteCounts[idx] = BigInt(buf.length);
    this.offset = tileOffset + BigInt(buf.length);
  }

  /**
   * Finalize: write IFD data blocks + IFD itself, patch header, close file,
   * compute final SHA-256.
   */
  async finalize(): Promise<BigTiffWriteResult> {
    if (!this.opened) throw new Error('writer not open');
    if (this.finalized) throw new Error('writer already finalized');

    // Verify all tiles written
    for (let i = 0; i < this.tileCount; i++) {
      if (this.tileOffsets[i] === 0n) {
        throw new Error(`finalize blocked: missing tile index ${i}`);
      }
    }

    // ── Build data blocks for IFD ───────────────────────────────

    const blocks: Array<{ name: string; data: Buffer; offset: bigint }> = [];

    // BitsPerSample: 3 SHORTs = [16, 16, 16]
    blocks.push({ name: 'BitsPerSample', data: Buffer.concat([u16(16), u16(16), u16(16)]), offset: 0n });

    // XResolution / YResolution: RATIONAL (2 x LONG each)
    const dpi = this.opt.lockedDpi;
    blocks.push({ name: 'XResolution', data: Buffer.concat([u32(dpi), u32(1)]), offset: 0n });
    blocks.push({ name: 'YResolution', data: Buffer.concat([u32(dpi), u32(1)]), offset: 0n });

    // TileOffsets array (LONG8)
    const tileOffsetsBuf = Buffer.alloc(this.tileCount * 8);
    const tileByteCountsBuf = Buffer.alloc(this.tileCount * 8);
    for (let i = 0; i < this.tileCount; i++) {
      tileOffsetsBuf.writeBigUInt64LE(this.tileOffsets[i], i * 8);
      tileByteCountsBuf.writeBigUInt64LE(this.tileByteCounts[i], i * 8);
    }
    blocks.push({ name: 'TileOffsets', data: tileOffsetsBuf, offset: 0n });
    blocks.push({ name: 'TileByteCounts', data: tileByteCountsBuf, offset: 0n });

    // ICC Profile (tag 34675 — UNDEFINED type)
    let iccSha: string | null = null;
    if (this.opt.iccProfileBytes && this.opt.iccProfileBytes.length > 0) {
      iccSha = sha256HexInline(this.opt.iccProfileBytes);
      blocks.push({ name: 'ICCProfile', data: this.opt.iccProfileBytes, offset: 0n });
    }

    // Software tag (305 — ASCII)
    if (this.opt.softwareTag) {
      blocks.push({ name: 'Software', data: asciiZ(this.opt.softwareTag), offset: 0n });
    }

    // Write blocks sequentially, 2-byte aligned
    const align2 = (n: bigint): bigint => (n % 2n === 0n ? n : n + 1n);
    let cursor = this.offset;

    for (const b of blocks) {
      cursor = align2(cursor);
      b.offset = cursor;
      await this.writeAt(b.offset, b.data);
      cursor = b.offset + BigInt(b.data.length);
    }

    // ── Build IFD ────────────────────────────────────────────────

    cursor = align2(cursor);
    const ifdOffset = cursor;

    const block = (name: string) => blocks.find(b => b.name === name)!;

    const entries: IfdEntry[] = [];

    // Required baseline tags for RGB16 tiled BigTIFF
    entries.push(this.entryLong(256, this.opt.imageWidthPx));           // ImageWidth
    entries.push(this.entryLong(257, this.opt.imageHeightPx));          // ImageLength
    entries.push(this.entryShortOffset(258, 3, block('BitsPerSample').offset)); // BitsPerSample
    entries.push(this.entryShortInline(259, 1));                        // Compression = None
    entries.push(this.entryShortInline(262, 2));                        // PhotometricInterp = RGB
    entries.push(this.entryShortInline(274, 1));                        // Orientation = TopLeft
    entries.push(this.entryShortInline(277, 3));                        // SamplesPerPixel = 3
    entries.push(this.entryRationalOffset(282, block('XResolution').offset));  // XResolution
    entries.push(this.entryRationalOffset(283, block('YResolution').offset));  // YResolution
    entries.push(this.entryShortInline(284, 1));                        // PlanarConfig = Chunky
    entries.push(this.entryShortInline(296, 2));                        // ResolutionUnit = Inch
    entries.push(this.entryLong(322, this.opt.tileWidthPx));            // TileWidth
    entries.push(this.entryLong(323, this.opt.tileHeightPx));           // TileLength
    entries.push(this.entryLong8Offset(324, BigInt(this.tileCount), block('TileOffsets').offset));     // TileOffsets
    entries.push(this.entryLong8Offset(325, BigInt(this.tileCount), block('TileByteCounts').offset));  // TileByteCounts
    entries.push(this.entryShortInline(339, 1));                        // SampleFormat = Unsigned

    if (this.opt.iccProfileBytes && this.opt.iccProfileBytes.length > 0) {
      entries.push(this.entryUndefinedOffset(34675, BigInt(this.opt.iccProfileBytes.length), block('ICCProfile').offset));
    }
    if (this.opt.softwareTag) {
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
    await this.writeAt(ifdOffset, ifdBuf);

    // Patch header: FirstIFDOffset at byte 8
    await this.writeAt(8n, u64(ifdOffset));

    // Close
    await this.fd.close();
    this.finalized = true;

    // Compute final file SHA-256 (includes IFD patch)
    const tiffSha256 = await sha256FileHex(this.opt.outPath);

    return {
      outPath: this.opt.outPath,
      tiffSha256,
      iccSha256: iccSha,
      tileCount: this.tileCount,
      tileGridW: this.tileGridW,
      tileGridH: this.tileGridH,
    };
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
    // Node uses number positions; BigTIFF > 2^53 is unrealistic for our use case
    await this.fd.write(data, 0, data.length, Number(pos));
  }
}
