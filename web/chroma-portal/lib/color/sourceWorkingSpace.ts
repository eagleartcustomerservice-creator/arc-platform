import UTIF from 'utif2';

export type ReproductionWorkingSpace =
  | 'adobe_rgb_1998'
  | 'srgb'
  | 'prophoto_rgb'
  | 'hasselblad_rgb'
  | 'hasselblad_lstar_rgb';

export function inferWorkingSpaceFromProfileName(rawValue: unknown): ReproductionWorkingSpace | null {
  if (typeof rawValue !== 'string') return null;
  const value = rawValue.trim().toLowerCase();
  if (!value) return null;

  if (
    value.includes('adobe rgb')
    || value.includes('adobergb1998')
    || value.includes('adobe_rgb_1998')
  ) {
    return 'adobe_rgb_1998';
  }

  if (
    value.includes('hasselblad')
    && (value.includes('l*') || value.includes('lstar') || value.includes('l rgb') || value.includes('l-rgb'))
    && value.includes('rgb')
  ) {
    return 'hasselblad_lstar_rgb';
  }

  if (value.includes('hasselblad') && value.includes('rgb')) {
    return 'hasselblad_rgb';
  }

  if (value.includes('prophoto') || value.includes('pro photo')) {
    return 'prophoto_rgb';
  }

  if (value === 'srgb' || value.includes('srgb') || value.includes('iec61966')) {
    return 'srgb';
  }

  return null;
}

export function inferWorkingSpaceFromImageBuffer(
  buffer: ArrayBuffer,
  mimeType?: string,
  fileName?: string,
): ReproductionWorkingSpace | null {
  const bytes = new Uint8Array(buffer);
  const kind = detectImageKind(bytes, mimeType, fileName);

  let profile: Uint8Array | null = null;
  if (kind === 'jpeg') {
    profile = extractJpegIcc(bytes);
  } else if (kind === 'tiff') {
    profile = extractTiffIcc(buffer);
  }

  if (!profile || profile.length === 0) return null;

  const texts = extractIccText(profile);
  return inferWorkingSpaceFromProfileName(texts.join(' '));
}

function detectImageKind(
  bytes: Uint8Array,
  mimeType?: string,
  fileName?: string,
): 'jpeg' | 'tiff' | 'unknown' {
  const mime = (mimeType ?? '').toLowerCase();
  const name = (fileName ?? '').toLowerCase();

  if (mime.includes('jpeg') || mime.includes('jpg') || name.endsWith('.jpg') || name.endsWith('.jpeg')) {
    return 'jpeg';
  }
  if (mime.includes('tiff') || name.endsWith('.tif') || name.endsWith('.tiff')) {
    return 'tiff';
  }

  if (bytes.length >= 4) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
    const littleTiff = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
    const bigTiff = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
    if (littleTiff || bigTiff) return 'tiff';
  }

  return 'unknown';
}

function extractJpegIcc(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  const chunks: Array<Uint8Array | undefined> = [];
  let expectedChunks = 0;
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    let markerOffset = offset;
    while (markerOffset < bytes.length && bytes[markerOffset] === 0xff) markerOffset += 1;
    if (markerOffset >= bytes.length) break;

    const marker = bytes[markerOffset];
    offset = markerOffset + 1;

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > bytes.length) break;

    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    offset += 2;
    if (segmentLength < 2 || offset + segmentLength - 2 > bytes.length) break;

    const start = offset;
    const end = offset + segmentLength - 2;
    const span = end - start;

    if (marker === 0xe2 && span >= 14 && ascii(bytes, start, 12) === 'ICC_PROFILE\u0000') {
      const chunkNo = bytes[start + 12];
      const total = bytes[start + 13];
      if (chunkNo > 0 && total > 0) {
        expectedChunks = Math.max(expectedChunks, total);
        chunks[chunkNo - 1] = bytes.slice(start + 14, end);
      }
    }

    offset = end;
  }

  if (expectedChunks === 0) return null;
  for (let i = 0; i < expectedChunks; i++) {
    if (!chunks[i]) return null;
  }

  const totalSize = chunks.reduce((acc, part) => acc + (part?.length ?? 0), 0);
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (let i = 0; i < expectedChunks; i++) {
    const part = chunks[i]!;
    out.set(part, cursor);
    cursor += part.length;
  }

  return out;
}

function extractTiffIcc(buffer: ArrayBuffer): Uint8Array | null {
  try {
    const ifds = UTIF.decode(buffer);
    if (ifds.length === 0) return null;
    const page = ifds[0] as Record<string, unknown>;
    const tag = page.t34675;
    return toUint8Array(tag);
  } catch {
    return null;
  }
}

function toUint8Array(value: unknown): Uint8Array | null {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value as ArrayLike<number>);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return null;
}

function extractIccText(profile: Uint8Array): string[] {
  const texts: string[] = [];
  if (profile.length < 132) return texts;

  const tagCount = readU32be(profile, 128);
  if (!Number.isFinite(tagCount) || tagCount <= 0) return texts;

  const maxTags = Math.min(tagCount, 64);
  for (let i = 0; i < maxTags; i++) {
    const rec = 132 + i * 12;
    if (rec + 12 > profile.length) break;
    const signature = ascii(profile, rec, 4);
    const offset = readU32be(profile, rec + 4);
    const size = readU32be(profile, rec + 8);
    if (offset <= 0 || size <= 0 || offset + size > profile.length) continue;
    if (!isTextTag(signature)) continue;

    const parsed = parseTextTag(profile, offset, size);
    for (const entry of parsed) {
      if (entry) texts.push(entry);
    }
  }

  // Fallback: scan for plain ASCII profile strings in the raw ICC bytes.
  if (texts.length === 0) {
    const fallback = ascii(profile, 0, profile.length).toLowerCase();
    if (fallback.includes('adobe rgb') || fallback.includes('hasselblad')) {
      texts.push(fallback);
    }
  }

  return texts;
}

function isTextTag(signature: string): boolean {
  return signature === 'desc' || signature === 'dmnd' || signature === 'dmdd';
}

function parseTextTag(profile: Uint8Array, offset: number, size: number): string[] {
  const texts: string[] = [];
  const type = ascii(profile, offset, 4);

  if (type === 'desc') {
    if (offset + 12 > profile.length) return texts;
    const asciiLen = readU32be(profile, offset + 8);
    if (asciiLen > 0 && offset + 12 + asciiLen <= profile.length) {
      const end = offset + 12 + Math.max(0, asciiLen - 1);
      texts.push(ascii(profile, offset + 12, end - (offset + 12)));
    }
    return texts;
  }

  if (type === 'mluc') {
    if (offset + 16 > profile.length) return texts;
    const recordCount = readU32be(profile, offset + 8);
    const recordSize = readU32be(profile, offset + 12);
    const maxRecords = Math.min(recordCount, 8);

    for (let i = 0; i < maxRecords; i++) {
      const rec = offset + 16 + i * recordSize;
      if (rec + 12 > profile.length) break;
      const strLen = readU32be(profile, rec + 4);
      const strOff = readU32be(profile, rec + 8) + offset;
      if (strLen <= 0 || strOff <= 0 || strOff + strLen > profile.length) continue;
      texts.push(utf16be(profile, strOff, strLen));
    }
    return texts;
  }

  // Unknown type in description tag slot; best effort ASCII decode.
  texts.push(ascii(profile, offset, Math.min(size, 256)));
  return texts;
}

function readU32be(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    (bytes[offset] << 24)
    | (bytes[offset + 1] << 16)
    | (bytes[offset + 2] << 8)
    | bytes[offset + 3]
  ) >>> 0;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + Math.max(0, length));
  if (end <= offset) return '';
  let out = '';
  for (let i = offset; i < end; i++) {
    const c = bytes[i];
    out += c >= 32 && c <= 126 ? String.fromCharCode(c) : ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function utf16be(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + Math.max(0, length));
  let out = '';
  for (let i = offset; i + 1 < end; i += 2) {
    const code = (bytes[i] << 8) | bytes[i + 1];
    if (code === 0) continue;
    out += String.fromCharCode(code);
  }
  return out.replace(/\s+/g, ' ').trim();
}
