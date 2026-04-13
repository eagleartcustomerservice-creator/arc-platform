'use client';

/**
 * Aqueous & Solvent Print Configurator — Multi-image print queue with per-placement controls.
 *
 * This is the aqueous/solvent-specific job submission page (AQ / SOL lanes).
 * NOT for sublimation — see /sublimation/submit for dye-sub workflows.
 *
 * Layout (per wireframe):
 *   - Upload Image area (drag-and-drop, multi-file)
 *   - Auto-detect embedded ICC profile + default Gray Gamma 2.2
 *   - Each uploaded image becomes a Placement row
 *   - Per-placement: Image Size, Border Size, Border Color, Stroke, Qty
 *   - Global: Printer Fleet, Media ICC Profile, DPI, Optimize, Submit
 */

import { useRef, useState, useCallback, useEffect } from 'react';
import api, { configureApi } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { WorkflowStepIndicator } from '../../../components/WorkflowStepIndicator';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

// ── Types ────────────────────────────────────────────────────────────────────

interface UploadResult {
  filePath: string;
  fileName: string;
  sha256: string;
  sizeBytes: number;
}

interface IccProfile {
  profile_id: string;
  name: string;
  role: string;
  color_space?: string;
  approval_status: string;
  printer_family?: string;
  mode_key?: string;
}

interface TransportProfile {
  transport_profile_id: string;
  printer_model: string;
  media_key: string;
  dpi_x: number;
  dpi_y: number;
  status: string;
  label?: string;
  printer_family?: string;
}

/** Aqueous printer fleet — all supported models across Epson + Canon */
const AQ_PRINTER_FLEET = [
  // Epson P-series (UltraChrome Pro12)
  { model: 'Epson SC-P7570',  width: 24, family: 'epson_p9570' },
  { model: 'Epson SC-P9570',  width: 44, family: 'epson_p9570' },
  { model: 'Epson SC-P20570', width: 64, family: 'epson_p9570' },
  // Canon imagePROGRAF PRO (LUCIA PRO II)
  { model: 'Canon PRO-2600',  width: 24, family: 'canon_prograf_pro' },
  { model: 'Canon PRO-4600',  width: 44, family: 'canon_prograf_pro' },
  { model: 'Canon PRO-6600',  width: 60, family: 'canon_prograf_pro' },
] as const;

const WIDTH_TO_PRINTER_CLASS: Record<number, string> = { 24: 'AQ24', 44: 'AQ44', 60: 'AQ60', 64: 'AQ64' };

interface InkLevel {
  channel: string;
  abbr: string;
  level: number;
  color: string;
}

interface PrinterStatus {
  connected: boolean;
  model: string;
  status: 'idle' | 'printing' | 'error' | 'maintenance';
  messages: { ts: string; text: string; severity: 'info' | 'warning' | 'error' }[];
  inkLevels: InkLevel[];
  maintenanceTank: { level: number; capacity: number };
}

interface Placement {
  id: string;
  jobNumber: number;
  file: UploadResult;
  originalFileName: string;
  embeddedIccName: string;
  dpi: number;
  status: 'queued' | 'submitting' | 'submitted' | 'error';
  errorMessage?: string;
  jobId?: string;
  // Image dimensions (pixels, from TIFF header)
  widthPx: number;
  heightPx: number;
  aspectRatio: number;      // width / height (always >= 1, landscape-normalized)
  // Per-placement controls
  qty: number;
  imageSize: string;        // e.g. '16x20'
  borderSize: number;       // inches (decimal)
  borderColor: 'white' | 'black';
  stroke: boolean;          // crop marks
}

// ── Constants ────────────────────────────────────────────────────────────────

const PRINT_SIZES = [
  // Standard sizes grouped by aspect ratio
  { code: '5x7',    w: 5,  h: 7,  label: '5 x 7"',    category: 'small' },
  { code: '8x10',   w: 8,  h: 10, label: '8 x 10"',   category: 'small' },
  { code: '8x12',   w: 8,  h: 12, label: '8 x 12"',   category: 'small' },
  { code: '11x14',  w: 11, h: 14, label: '11 x 14"',  category: 'medium' },
  { code: '12x16',  w: 12, h: 16, label: '12 x 16"',  category: 'medium' },
  { code: '12x18',  w: 12, h: 18, label: '12 x 18"',  category: 'medium' },
  { code: '16x20',  w: 16, h: 20, label: '16 x 20"',  category: 'large' },
  { code: '16x24',  w: 16, h: 24, label: '16 x 24"',  category: 'large' },
  { code: '18x24',  w: 18, h: 24, label: '18 x 24"',  category: 'large' },
  { code: '20x24',  w: 20, h: 24, label: '20 x 24"',  category: 'large' },
  { code: '20x30',  w: 20, h: 30, label: '20 x 30"',  category: 'large' },
  { code: '24x30',  w: 24, h: 30, label: '24 x 30"',  category: 'xl' },
  { code: '24x36',  w: 24, h: 36, label: '24 x 36"',  category: 'xl' },
  { code: '30x40',  w: 30, h: 40, label: '30 x 40"',  category: 'xl' },
  { code: '36x48',  w: 36, h: 48, label: '36 x 48"',  category: 'xl' },
  { code: '40x60',  w: 40, h: 60, label: '40 x 60"',  category: 'xl' },
  // Square
  { code: '8x8',    w: 8,  h: 8,  label: '8 x 8"',    category: 'square' },
  { code: '12x12',  w: 12, h: 12, label: '12 x 12"',  category: 'square' },
  { code: '16x16',  w: 16, h: 16, label: '16 x 16"',  category: 'square' },
  { code: '20x20',  w: 20, h: 20, label: '20 x 20"',  category: 'square' },
  { code: '24x24',  w: 24, h: 24, label: '24 x 24"',  category: 'square' },
  { code: '30x30',  w: 30, h: 30, label: '30 x 30"',  category: 'square' },
  // Panoramic
  { code: '12x36',  w: 12, h: 36, label: '12 x 36"',  category: 'panoramic' },
  { code: '16x48',  w: 16, h: 48, label: '16 x 48"',  category: 'panoramic' },
  { code: '20x60',  w: 20, h: 60, label: '20 x 60"',  category: 'panoramic' },
];

const DPI_OPTIONS = [
  { value: 300, label: 'Light (300 DPI)' },
  { value: 360, label: 'Normal (360 DPI)' },
  { value: 600, label: 'Heavy (600 DPI)' },
];

const RENDERING_INTENT = 'relative_colorimetric';
const DEFAULT_GRAY_PROFILE = 'Gamma Gray 2.2';

// ICC profiles that require Matte Black ink
const MK_PROFILES = [
  'matte', 'rag', 'fine art', 'canvas', 'watercolor', 'velvet',
  'german etching', 'photo rag', 'william turner', 'torchon',
  'museum etching', 'bamboo',
];

function inferInkMode(profileName: string): 'MK' | 'PK' {
  const lower = profileName.toLowerCase();
  return MK_PROFILES.some(k => lower.includes(k)) ? 'MK' : 'PK';
}

// ── TIFF Metadata Parser ─────────────────────────────────────────────────────

interface TiffMetadata {
  width: number;
  height: number;
  iccProfileName: string;  // e.g. 'Adobe RGB (1998)', 'sRGB IEC61966-2.1', '' if none
}

/**
 * Parse TIFF IFD to extract:
 *   - Tag 256 (ImageWidth), Tag 257 (ImageLength)
 *   - Tag 34675 (InterColorProfile) — embedded ICC profile binary
 * Then parse the ICC profile's 'desc' tag to get the human-readable name.
 *
 * Reads up to 2MB to cover the ICC profile blob (typically 0.5–1.5MB).
 */
async function parseTiffMetadata(file: File): Promise<TiffMetadata> {
  // Read enough to cover IFD + embedded ICC (profiles are typically < 1MB)
  const HEADER_SIZE = Math.min(file.size, 2 * 1024 * 1024);
  const buf = await file.slice(0, HEADER_SIZE).arrayBuffer();
  const view = new DataView(buf);

  // Byte order: 'II' = little-endian, 'MM' = big-endian
  const bom = view.getUint16(0, false);
  const le = bom === 0x4949;
  if (bom !== 0x4949 && bom !== 0x4D4D) throw new Error('Not a TIFF file');

  const magic = view.getUint16(2, le);
  const isBigTiff = magic === 43;
  if (magic !== 42 && magic !== 43) throw new Error('Invalid TIFF magic number');

  let width = 0;
  let height = 0;
  let iccOffset = 0;
  let iccLength = 0;

  if (isBigTiff) {
    const offsetByteSize = view.getUint16(4, le);
    if (offsetByteSize !== 8) throw new Error('Unexpected BigTIFF offset size');
    const ifdOffset = Number(view.getBigUint64(8, le));
    if (ifdOffset + 8 > buf.byteLength) return { width: 0, height: 0, iccProfileName: '' };

    const entryCount = Number(view.getBigUint64(ifdOffset, le));
    for (let i = 0; i < entryCount && i < 200; i++) {
      const entryStart = ifdOffset + 8 + i * 20;
      if (entryStart + 20 > buf.byteLength) break;
      const tag = view.getUint16(entryStart, le);
      const type = view.getUint16(entryStart + 2, le);
      const count = Number(view.getBigUint64(entryStart + 4, le));

      if (tag === 256) {
        width = readIfdValue(view, entryStart + 12, type, le);
      } else if (tag === 257) {
        height = readIfdValue(view, entryStart + 12, type, le);
      } else if (tag === 34675) {
        // ICC Profile — UNDEFINED (type 7), value is offset if count > 8
        iccLength = count;
        if (count <= 8) {
          iccOffset = entryStart + 12;
        } else {
          iccOffset = Number(view.getBigUint64(entryStart + 12, le));
        }
      }
    }
  } else {
    const ifdOffset = view.getUint32(4, le);
    if (ifdOffset + 2 > buf.byteLength) return { width: 0, height: 0, iccProfileName: '' };

    const entryCount = view.getUint16(ifdOffset, le);
    for (let i = 0; i < entryCount && i < 200; i++) {
      const entryStart = ifdOffset + 2 + i * 12;
      if (entryStart + 12 > buf.byteLength) break;
      const tag = view.getUint16(entryStart, le);
      const type = view.getUint16(entryStart + 2, le);
      const count = view.getUint32(entryStart + 4, le);

      if (tag === 256) {
        width = readIfdValue(view, entryStart + 8, type, le);
      } else if (tag === 257) {
        height = readIfdValue(view, entryStart + 8, type, le);
      } else if (tag === 34675) {
        // ICC Profile — count = byte length, value/offset at +8
        iccLength = count;
        if (count <= 4) {
          iccOffset = entryStart + 8;
        } else {
          iccOffset = view.getUint32(entryStart + 8, le);
        }
      }
    }
  }

  // Extract ICC profile description if we found the embedded profile
  let iccProfileName = '';
  if (iccOffset > 0 && iccLength > 132 && iccOffset + iccLength <= buf.byteLength) {
    iccProfileName = parseIccDescription(new DataView(buf, iccOffset, iccLength));
  }

  return { width, height, iccProfileName };
}

/** Read a SHORT (3) or LONG (4) IFD value at the given offset. */
function readIfdValue(view: DataView, offset: number, type: number, le: boolean): number {
  if (offset + 4 > view.byteLength) return 0;
  if (type === 3) return view.getUint16(offset, le);      // SHORT
  if (type === 4) return view.getUint32(offset, le);      // LONG
  if (type === 16) return Number(view.getBigUint64(offset, le)); // BigTIFF LONG8
  return view.getUint32(offset, le); // fallback
}

/**
 * Parse the ICC profile binary to extract the profile description.
 * Looks for the 'desc' tag in the tag table, then reads the ASCII string.
 *
 * ICC v2 'desc' (textDescriptionType): type(4) + reserved(4) + asciiLen(4) + ascii(N)
 * ICC v4 'desc' uses 'mluc' (multiLocalizedUnicodeType): type(4) + reserved(4) +
 *   recordCount(4) + recordSize(4) + [langCode(4) + length(4) + offset(4)]* + UTF-16 strings
 */
function parseIccDescription(icc: DataView): string {
  if (icc.byteLength < 132) return '';

  // ICC header: bytes 0-3 = profile size, all ICC tag data is big-endian
  const tagCount = icc.getUint32(128, false); // tag count at offset 128
  if (tagCount === 0 || tagCount > 200) return '';

  for (let i = 0; i < tagCount; i++) {
    const tableOffset = 132 + i * 12;
    if (tableOffset + 12 > icc.byteLength) break;

    const sig = icc.getUint32(tableOffset, false);
    const dataOffset = icc.getUint32(tableOffset + 4, false);
    const dataSize = icc.getUint32(tableOffset + 8, false);

    // 'desc' = 0x64657363
    if (sig !== 0x64657363) continue;
    if (dataOffset + dataSize > icc.byteLength || dataSize < 12) return '';

    const typeSig = icc.getUint32(dataOffset, false);

    // ICC v2: textDescriptionType ('desc' = 0x64657363)
    if (typeSig === 0x64657363) {
      const asciiLen = icc.getUint32(dataOffset + 8, false);
      if (asciiLen === 0 || asciiLen > 256 || dataOffset + 12 + asciiLen > icc.byteLength) return '';
      const bytes = new Uint8Array(icc.buffer, icc.byteOffset + dataOffset + 12, asciiLen);
      // Strip null terminator
      let end = bytes.indexOf(0);
      if (end === -1) end = bytes.length;
      return new TextDecoder('ascii').decode(bytes.subarray(0, end)).trim();
    }

    // ICC v4: multiLocalizedUnicodeType ('mluc' = 0x6D6C7563)
    if (typeSig === 0x6D6C7563) {
      const recordCount = icc.getUint32(dataOffset + 8, false);
      if (recordCount === 0) return '';
      // First record: offset 16, each record is 12 bytes: lang(4) + strLen(4) + strOff(4)
      const strLen = icc.getUint32(dataOffset + 20, false);    // bytes (UTF-16)
      const strOff = icc.getUint32(dataOffset + 24, false);    // relative to start of tag data
      if (strLen === 0 || strOff + strLen > dataSize) return '';
      const absOff = dataOffset + strOff;
      if (absOff + strLen > icc.byteLength) return '';
      // Decode UTF-16 BE
      const u16 = new Uint16Array(strLen / 2);
      for (let j = 0; j < u16.length; j++) {
        u16[j] = icc.getUint16(absOff + j * 2, false);
      }
      return String.fromCharCode(...u16).replace(/\0+$/, '').trim();
    }

    return '';
  }

  return '';
}

/**
 * Compute landscape-normalized aspect ratio (always >= 1).
 */
function normalizedAspect(w: number, h: number): number {
  if (w === 0 || h === 0) return 0;
  return w >= h ? w / h : h / w;
}

/**
 * Filter PRINT_SIZES to only those whose aspect ratio matches the image
 * within a tolerance. Considers both portrait and landscape orientations.
 */
function matchingSizes(widthPx: number, heightPx: number) {
  if (widthPx === 0 || heightPx === 0) return PRINT_SIZES; // can't filter, show all
  const imgAspect = normalizedAspect(widthPx, heightPx);
  const TOLERANCE = 0.08; // ~8% tolerance for slight crops
  return PRINT_SIZES.filter((s) => {
    const sizeAspect = normalizedAspect(s.w, s.h);
    return Math.abs(sizeAspect - imgAspect) / imgAspect <= TOLERANCE;
  });
}

/**
 * Pick the best default size from a list of matching sizes.
 * Finds the closest match to the actual image dimensions in inches
 * (using embedded DPI, defaulting to 300).
 */
function bestDefaultSize(matches: typeof PRINT_SIZES, widthPx = 0, heightPx = 0, dpi = 300): string {
  if (matches.length === 0) return '16x20';
  if (widthPx === 0 || heightPx === 0) return matches[Math.floor(matches.length / 2)].code;

  // Actual image size in inches
  const imgW = Math.min(widthPx, heightPx) / dpi; // short edge
  const imgH = Math.max(widthPx, heightPx) / dpi; // long edge

  // Find the closest print size by area difference
  let bestCode = matches[0].code;
  let bestDiff = Infinity;
  for (const s of matches) {
    const shortEdge = Math.min(s.w, s.h);
    const longEdge = Math.max(s.w, s.h);
    const diff = Math.abs(shortEdge - imgW) + Math.abs(longEdge - imgH);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestCode = s.code;
    }
  }
  return bestCode;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

let _placementCounter = 0;

// ── Subcomponents ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: Placement['status'] }) {
  const map = {
    queued:     { bg: 'bg-blue-500/15', text: 'text-blue-400', label: 'Queued' },
    submitting: { bg: 'bg-[#f77f00]/15', text: 'text-[#f77f00]', label: 'Submitting...' },
    submitted:  { bg: 'bg-emerald-500/15', text: 'text-emerald-400', label: 'Submitted' },
    error:      { bg: 'bg-red-500/15', text: 'text-red-400', label: 'Error' },
  };
  const s = map[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.bg} ${s.text}`}>
      {status === 'submitting' && (
        <span className="mr-1 h-2.5 w-2.5 animate-spin rounded-full border border-current border-t-transparent" />
      )}
      {s.label}
    </span>
  );
}

function InkBadge({ mode }: { mode: 'MK' | 'PK' }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
        mode === 'MK'
          ? 'bg-neutral-700 text-neutral-200'
          : 'bg-sky-500/15 text-sky-400'
      }`}
      title={mode === 'MK' ? 'Matte Black' : 'Photo Black'}
    >
      {mode}
    </span>
  );
}

// ── Placement Card ───────────────────────────────────────────────────────────

function PlacementCard({
  placement,
  onUpdate,
  onRemove,
}: {
  placement: Placement;
  onUpdate: (id: string, patch: Partial<Placement>) => void;
  onRemove: (id: string) => void;
}) {
  const isLocked = placement.status === 'submitting' || placement.status === 'submitted';

  // Filter print sizes to only those matching this image's proportions
  const availableSizes = matchingSizes(placement.widthPx, placement.heightPx);
  const hasDimensions = placement.widthPx > 0 && placement.heightPx > 0;

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-4">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f77f00]/10 text-sm font-bold text-[#f77f00]">
            {placement.jobNumber}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-arc-text-1 truncate max-w-[260px]">
              {placement.originalFileName}
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              {hasDimensions && (
                <>
                  <span className="text-[10px] text-arc-text-2 font-mono font-medium">
                    {placement.widthPx} x {placement.heightPx} px
                  </span>
                  <span className="text-arc-border-2">|</span>
                </>
              )}
              <span className="text-[10px] text-arc-text-3 font-mono">
                {formatBytes(placement.file.sizeBytes)}
              </span>
              <span className="text-arc-border-2">|</span>
              <span className="text-[10px] text-arc-text-3">
                ICC: {placement.embeddedIccName}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={placement.status} />
          {!isLocked && (
            <button
              onClick={() => onRemove(placement.id)}
              className="rounded p-1 text-arc-text-3 hover:text-red-400 hover:bg-red-400/10 transition-colors"
              aria-label="Remove placement"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Controls grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {/* Image Size — live dimensions from file */}
        <div className="space-y-1 col-span-1">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Image Size
          </label>
          {hasDimensions ? (
            <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5">
              <div className="text-xs text-arc-text-1 font-medium">
                {placement.widthPx} x {placement.heightPx} px
              </div>
              <div className="text-[9px] text-arc-text-3 mt-0.5">
                {(placement.widthPx / (placement.dpi || 300)).toFixed(1)} x {(placement.heightPx / (placement.dpi || 300)).toFixed(1)}" at {placement.dpi || 300} DPI
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-3">
              Unknown
            </div>
          )}
        </div>

        {/* Border Size */}
        <div className="space-y-1 col-span-1">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Border (in)
          </label>
          <input
            type="number"
            min={0}
            max={4}
            step={0.125}
            value={placement.borderSize}
            onChange={(e) => onUpdate(placement.id, { borderSize: parseFloat(e.target.value) || 0 })}
            disabled={isLocked}
            className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00] disabled:opacity-50"
          />
        </div>

        {/* Border Color */}
        <div className="space-y-1 col-span-1">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Border Color
          </label>
          <select
            value={placement.borderColor}
            onChange={(e) => onUpdate(placement.id, { borderColor: e.target.value as 'white' | 'black' })}
            disabled={isLocked}
            className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00] disabled:opacity-50"
          >
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </div>

        {/* Stroke (Crop Marks) */}
        <div className="space-y-1 col-span-1">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Crop Marks
          </label>
          <button
            onClick={() => !isLocked && onUpdate(placement.id, { stroke: !placement.stroke })}
            disabled={isLocked}
            className={`w-full rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              placement.stroke
                ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                : 'border-arc-border-1 bg-arc-bg-1 text-arc-text-3'
            }`}
          >
            {placement.stroke ? 'On' : 'Off'}
          </button>
        </div>

        {/* Qty */}
        <div className="space-y-1 col-span-1">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Qty
          </label>
          <input
            type="number"
            min={1}
            max={100}
            value={placement.qty}
            onChange={(e) => onUpdate(placement.id, { qty: Math.max(1, parseInt(e.target.value) || 1) })}
            disabled={isLocked}
            className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 text-center focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00] disabled:opacity-50"
          />
        </div>
      </div>

      {/* Error message */}
      {placement.status === 'error' && placement.errorMessage && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2">
          <p className="text-xs text-red-400">{placement.errorMessage}</p>
        </div>
      )}

      {/* Job ID when submitted */}
      {placement.status === 'submitted' && placement.jobId && (
        <p className="text-[10px] font-mono text-arc-text-3">
          Job ID: {placement.jobId}
        </p>
      )}
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function AqueousSolventPrintPage() {
  const { isLoading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);

  // Placements (the print queue)
  const [placements, setPlacements] = useState<Placement[]>([]);

  // Global profile/printer state
  const [mediaProfiles, setMediaProfiles] = useState<IccProfile[]>([]);
  const [transportProfiles, setTransportProfiles] = useState<TransportProfile[]>([]);
  const [selectedMediaProfile, setSelectedMediaProfile] = useState('');
  const [selectedTransportProfile, setSelectedTransportProfile] = useState('');
  const [selectedDpi, setSelectedDpi] = useState(360);
  const [rollWidthIn, setRollWidthIn] = useState(44);
  const [cutMode, setCutMode] = useState<'cut' | 'roll'>('cut');

  // Submit state
  const [isSubmitting, setIsSubmitting] = useState(false);

  // All registered printers from telemetry — kept fresh by polling
  const [registeredPrinters, setRegisteredPrinters] = useState<any[]>([]);

  // Derive the selected printer's family for ICC filtering
  const selectedPrinterFamily = transportProfiles.find(
    (p) => p.transport_profile_id === selectedTransportProfile,
  )?.printer_family ?? '';

  // Map AQ_PRINTER_FLEET family + model → the manufacturer/printer_class stored in eagle_site_printers
  const selectedTpEntry = transportProfiles.find((p) => p.transport_profile_id === selectedTransportProfile);
  const fleetEntry = selectedTpEntry
    ? AQ_PRINTER_FLEET.find((f) => f.model === selectedTpEntry.printer_model)
    : undefined;
  const expectedManufacturer = fleetEntry ? fleetEntry.family.split('_')[0] : '';
  const expectedClass = fleetEntry ? (WIDTH_TO_PRINTER_CLASS[fleetEntry.width] ?? '') : '';

  // Find the registered physical machine that matches the selected fleet model.
  // Priority: exact manufacturer+class match → manufacturer-only match (covers cups_discovered entries)
  // → first enabled → first available.
  const activePrinter: any = registeredPrinters.find(
    (p) => p.manufacturer === expectedManufacturer && p.printer_class === expectedClass,
  ) ?? (expectedManufacturer
    ? registeredPrinters.find((p) => p.manufacturer === expectedManufacturer)
    : undefined
  ) ?? registeredPrinters.find((p) => p.enabled) ?? registeredPrinters[0] ?? null;

  const printerStatus: PrinterStatus = activePrinter
    ? {
        connected: activePrinter.connected,
        model: activePrinter.model || 'Unknown',
        status: activePrinter.connected ? activePrinter.status : 'idle',
        messages: activePrinter.messages ?? [],
        inkLevels: activePrinter.inkLevels?.length > 0 ? activePrinter.inkLevels : [],
        maintenanceTank: activePrinter.maintenanceTank ?? { level: 0, capacity: 100 },
      }
    : {
        connected: false,
        model: registeredPrinters.length === 0 ? 'No printers registered' : '',
        status: 'idle',
        messages: [],
        inkLevels: [],
        maintenanceTank: { level: 0, capacity: 100 },
      };

  // Filter ICC profiles to match the selected printer's family
  const filteredMediaProfiles = selectedPrinterFamily
    ? mediaProfiles.filter((p) =>
        p.printer_family === selectedPrinterFamily || !p.printer_family,
      )
    : mediaProfiles;

  // Print preview state
  const [showPreview, setShowPreview] = useState(false);
  const [isOptimized, setIsOptimized] = useState(false);
  const [optimizeFlash, setOptimizeFlash] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  // Poll printer status via the api-client (handles token refresh automatically).
  // Wait for auth to finish restoring before first fetch.
  useEffect(() => {
    if (authLoading) return;
    let mounted = true;

    const fetchStatus = async () => {
      try {
        // Ensure token is configured before calling — this effect may run before
        // the profiles effect which normally calls configureApi.
        const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
        if (!stored) return;
        configureApi({ accessToken: stored });
        const result = await api.adminEagle.getPrinterStatus();
        const printers = (result as any)?.printers ?? [];
        if (mounted) setRegisteredPrinters(printers);
      } catch {
        // Leave registeredPrinters as-is on transient errors
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => { mounted = false; clearInterval(interval); };
  }, [authLoading]);

  // ── Load profiles after auth is ready ──────────────────────────

  useEffect(() => {
    // Wait for auth provider to finish restoring the token
    if (authLoading) return;

    // Ensure the access token is configured from localStorage before fetching
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) {
      configureApi({ accessToken: stored });
    }

    async function loadProfiles() {
      try {
        const [mediaRes, transportRes] = await Promise.all([
          api.efosRip.listIccProfiles({ role: 'device', approval_status: 'approved' }),
          api.efosRip.listTransportProfiles({ status: 'active' as any }),
        ]);

        setMediaProfiles(mediaRes.profiles ?? []);

        // Build fleet entries from the canonical printer list + any active transport profiles.
        // Each fleet entry becomes a selectable printer in the dropdown.
        const allTp = transportRes.profiles ?? [];
        const fleetEntries: TransportProfile[] = [];

        for (const printer of AQ_PRINTER_FLEET) {
          // Find a matching transport profile for this printer model
          const match = allTp.find((tp: any) =>
            tp.printer_model?.toLowerCase().includes(printer.model.toLowerCase().replace(/\s+/g, '').replace(/-/g, '')) ||
            tp.printer_model?.toLowerCase().includes(printer.model.split(' ').pop()?.toLowerCase() ?? ''),
          );
          fleetEntries.push({
            transport_profile_id: match?.transport_profile_id ?? `fleet_${printer.family}_${printer.width}`,
            printer_model: printer.model,
            media_key: match?.media_key ?? '',
            dpi_x: match?.dpi_x ?? 600,
            dpi_y: match?.dpi_y ?? 600,
            status: match ? 'active' : 'available',
            label: `${printer.model} — ${printer.width}"`,
            printer_family: printer.family,
          });
        }

        setTransportProfiles(fleetEntries);
      } catch {
        // Non-fatal — dropdowns will be empty
      }
    }
    loadProfiles();
  }, [authLoading]);

  // ── Upload handler (supports multiple files) ──────────────────

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    // Ensure token is set before uploading
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) configureApi({ accessToken: stored });

    const fileArray = Array.from(files).filter((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      return ['tif', 'tiff'].includes(ext) && f.size <= 500 * 1024 * 1024;
    });

    if (fileArray.length === 0) return;

    setUploadingCount((c) => c + fileArray.length);

    for (const file of fileArray) {
      try {
        // Parse TIFF metadata client-side (dimensions + embedded ICC profile name)
        let widthPx = 0;
        let heightPx = 0;
        let embeddedIcc = '';
        try {
          const meta = await parseTiffMetadata(file);
          widthPx = meta.width;
          heightPx = meta.height;
          embeddedIcc = meta.iccProfileName;
        } catch {
          // Non-fatal — will show all sizes and unknown ICC
        }

        const result = await api.efosRip.uploadForRip(file);

        // If no embedded ICC was found, check for gray and fall back
        if (!embeddedIcc) {
          const baseName = file.name.replace(/\.(tif|tiff)$/i, '');
          const isGray = /gray|grey|mono|bw/i.test(baseName);
          embeddedIcc = isGray ? DEFAULT_GRAY_PROFILE : 'No embedded profile';
        }

        // Find proportionally matching sizes and pick the best default
        const aspect = normalizedAspect(widthPx, heightPx);
        const matches = matchingSizes(widthPx, heightPx);
        const defaultSize = bestDefaultSize(matches, widthPx, heightPx);

        _placementCounter += 1;

        const placement: Placement = {
          id: crypto.randomUUID(),
          jobNumber: _placementCounter,
          file: result,
          originalFileName: file.name,
          embeddedIccName: embeddedIcc,
          dpi: 360,
          status: 'queued',
          widthPx,
          heightPx,
          aspectRatio: aspect,
          qty: 1,
          imageSize: defaultSize,
          borderSize: 0,
          borderColor: 'white',
          stroke: false,
        };

        setPlacements((prev) => [...prev, placement]);
        setShowPreview(true);
        setIsOptimized(false);
      } catch (err: any) {
        // Show a transient error for failed uploads
        _placementCounter += 1;
        const errPlacement: Placement = {
          id: crypto.randomUUID(),
          jobNumber: _placementCounter,
          file: { filePath: '', fileName: file.name, sha256: '', sizeBytes: file.size },
          originalFileName: file.name,
          embeddedIccName: 'N/A',
          dpi: 360,
          status: 'error',
          errorMessage: err.message || 'Upload failed',
          widthPx: 0,
          heightPx: 0,
          aspectRatio: 0,
          qty: 1,
          imageSize: '16x20',
          borderSize: 0,
          borderColor: 'white',
          stroke: false,
        };
        setPlacements((prev) => [...prev, errPlacement]);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length > 0) handleFiles(e.dataTransfer.files);
    },
    [handleFiles],
  );

  // ── Placement CRUD ────────────────────────────────────────────

  const updatePlacement = useCallback((id: string, patch: Partial<Placement>) => {
    setPlacements((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
    setIsOptimized(false);
  }, []);

  const removePlacement = useCallback((id: string) => {
    setPlacements((prev) => prev.filter((p) => p.id !== id));
    setIsOptimized(false);
  }, []);

  // ── Submit all placements to printer ──────────────────────────

  const queuedPlacements = placements.filter((p) => p.status === 'queued' && p.file.filePath);
  const canSubmit = queuedPlacements.length > 0 && !!selectedTransportProfile && !isSubmitting;

  const selectedTp = transportProfiles.find(
    (p) => p.transport_profile_id === selectedTransportProfile,
  );

  async function handleSubmitAll() {
    if (!selectedTp || queuedPlacements.length === 0) return;
    // Ensure token is set before submitting
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) configureApi({ accessToken: stored });
    setIsSubmitting(true);

    for (const placement of queuedPlacements) {
      updatePlacement(placement.id, { status: 'submitting' });

      try {
        // Resolve print size from placement's imageSize code
        const printSize = PRINT_SIZES.find((s) => s.code === placement.imageSize);
        const wIn = printSize ? printSize.w + placement.borderSize * 2 : undefined;
        const hIn = printSize ? printSize.h + placement.borderSize * 2 : undefined;

        const createRes = await api.efosRip.createJob({
          sourceFilePath: placement.file.filePath,
          dpiX: selectedDpi,
          dpiY: selectedDpi,
          transportProfileId: selectedTp.transport_profile_id,
          engineBuildId: 'eagle-v1.0',
          // Geometry
          widthIn: wIn,
          heightIn: hIn,
          fitMode: 'fit',
          // Color
          normalizationIntent: 'relative_colorimetric',
          outputIntent: 'relative_colorimetric',
          mediaIccProfileId: selectedMediaProfile || undefined,
          // Metadata
          title: placement.file.fileName,
          // Layout & finishing
          borderSizeIn: placement.borderSize,
          borderColor: placement.borderColor,
          cropMarks: placement.stroke,
          rollWidthIn,
          cutMode,
        });

        if (!createRes.job) throw new Error('Job creation returned null');
        const jobId = (createRes.job as any).rip_job_id ?? (createRes.job as any).job_id;

        // Claim job
        await api.efosRip.claimJob(jobId);

        // Process job — pass copies to CUPS via lp -n
        await api.efosRip.processJob(jobId, { copies: placement.qty });

        updatePlacement(placement.id, {
          status: 'submitted',
          jobId,
        });
      } catch (err: any) {
        updatePlacement(placement.id, {
          status: 'error',
          errorMessage: err.message || 'Print pipeline failed',
        });
      }
    }

    setIsSubmitting(false);
  }

  // ── Render ────────────────────────────────────────────────────

  const totalPrints = placements
    .filter((p) => p.status === 'queued' && p.file.filePath)
    .reduce((sum, p) => sum + p.qty, 0);

  // Count all queued prints (including those without filePath) for layout optimization
  const optimizablePrints = placements
    .filter((p) => p.status === 'queued')
    .reduce((sum, p) => sum + p.qty, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      {/* Header */}
      <WorkflowStepIndicator currentStep={1} />
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">Aqueous / Solvent Print Job</h1>
        <p className="mt-1 text-sm text-arc-text-3">
          Upload images, configure aqueous or solvent print settings, and submit to the AQ/SOL RIP queue.
          Rendering intent: <span className="font-medium text-arc-text-2">Relative Colorimetric</span>
          {' '} | Default gray: <span className="font-medium text-arc-text-2">{DEFAULT_GRAY_PROFILE}</span>
        </p>
      </div>

      {/* ── Upload Area ─────────────────────────────────────────── */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-all ${
          dragging
            ? 'border-[#f77f00] bg-[#f77f00]/5'
            : 'border-arc-border-2 hover:border-[#f77f00]/40 hover:bg-arc-bg-3/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".tif,.tiff"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <svg
          className="mx-auto h-8 w-8 text-arc-text-3"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
          />
        </svg>
        <p className="mt-2 text-sm font-medium text-arc-text-1">
          Drop TIFF files here or <span className="text-[#f77f00]">browse</span>
        </p>
        <p className="mt-1 text-xs text-arc-text-3">
          .tif / .tiff only — up to 500 MB each — multiple files supported
        </p>
      </div>

      {/* Upload progress indicator */}
      {uploadingCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-[#f77f00]/10 border border-[#f77f00]/20 px-4 py-2">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent" />
          <span className="text-sm text-[#f77f00]">
            Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}...
          </span>
        </div>
      )}

      {/* ── Placements ──────────────────────────────────────────── */}
      {placements.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
              Placements ({placements.length})
            </h2>
            {placements.some((p) => p.status === 'queued') && (
              <button
                onClick={() => setPlacements((prev) => prev.filter((p) => p.status !== 'queued'))}
                className="text-[10px] text-arc-text-3 hover:text-red-400 transition-colors"
              >
                Clear queued
              </button>
            )}
          </div>

          {placements.map((placement) => (
            <PlacementCard
              key={placement.id}
              placement={placement}
              onUpdate={updatePlacement}
              onRemove={removePlacement}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {placements.length === 0 && uploadingCount === 0 && (
        <div className="rounded-xl border border-dashed border-arc-border-1 bg-arc-bg-2/50 p-12 text-center">
          <p className="text-sm text-arc-text-3">
            No images in queue. Upload TIFF files to create print placements.
          </p>
        </div>
      )}

      {/* ── Global Controls ─────────────────────────────────────── */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6 space-y-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
          Aqueous / Solvent Print Settings
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Printer Fleet — select first, ICC media depends on this */}
          <div className="space-y-1.5">
            <label htmlFor="printer" className="block text-sm font-medium text-arc-text-2">
              Printer Fleet
            </label>
            {transportProfiles.length === 1 ? (
              <div className="flex items-center gap-2 rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm text-arc-text-1">
                <span className={`h-2 w-2 rounded-full shrink-0 ${printerStatus.connected ? 'bg-emerald-400' : 'bg-red-400'}`} title={printerStatus.connected ? 'Connected' : 'Disconnected'} />
                {transportProfiles[0].label}
              </div>
            ) : (
              <select
                id="printer"
                value={selectedTransportProfile}
                onChange={(e) => {
                  setSelectedTransportProfile(e.target.value);
                  setSelectedMediaProfile(''); // reset ICC when printer changes
                }}
                className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
              >
                <option value="">Select printer...</option>
                <optgroup label="Epson — UltraChrome Pro12">
                  {transportProfiles.filter((p) => p.printer_family === 'epson_p9570').map((p) => (
                    <option key={p.transport_profile_id} value={p.transport_profile_id}>{p.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Canon — LUCIA PRO II">
                  {transportProfiles.filter((p) => p.printer_family === 'canon_prograf_pro').map((p) => (
                    <option key={p.transport_profile_id} value={p.transport_profile_id}>{p.label}</option>
                  ))}
                </optgroup>
              </select>
            )}
            <p className="text-[10px] text-arc-text-3">
              {printerStatus.connected
                ? `${printerStatus.model} — connected`
                : transportProfiles.length > 0
                  ? `${transportProfiles.length} profile${transportProfiles.length > 1 ? 's' : ''} loaded — printer disconnected`
                  : 'No printers detected'}
            </p>
          </div>

          {/* Media ICC Profile — only active once a printer is selected */}
          <div className={`space-y-1.5 transition-opacity ${!selectedTransportProfile ? 'opacity-50' : ''}`}>
            <div className="flex items-center justify-between">
              <label htmlFor="media-icc" className="block text-sm font-medium text-arc-text-2">
                Media ICC Profile
              </label>
              {selectedMediaProfile && (() => {
                const p = mediaProfiles.find((m) => m.profile_id === selectedMediaProfile);
                if (!p) return null;
                const ink = inferInkMode(p.name);
                return (
                  <span className="flex items-center gap-1.5">
                    <span className="text-[10px] text-arc-text-3">Ink Mode:</span>
                    <InkBadge mode={ink} />
                  </span>
                );
              })()}
            </div>
            <select
              id="media-icc"
              value={selectedMediaProfile}
              onChange={(e) => setSelectedMediaProfile(e.target.value)}
              disabled={!selectedTransportProfile}
              className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="">{selectedTransportProfile ? `Select ICC profile (${filteredMediaProfiles.length} available)...` : 'Select a printer first...'}</option>
              {filteredMediaProfiles.map((p) => (
                <option key={p.profile_id} value={p.profile_id}>{p.name}{p.mode_key ? ` [${p.mode_key === 'matte_black' ? 'MK' : p.mode_key === 'photo_black' ? 'PK' : p.mode_key}]` : ''}</option>
              ))}
            </select>
            <p className="text-[10px] text-arc-text-3">
              ICC profile for the target paper/substrate — determines ink selection (MK or PK)
            </p>
          </div>

          {/* Printer DPI */}
          <div className="space-y-1.5">
            <label htmlFor="dpi" className="block text-sm font-medium text-arc-text-2">
              Printer DPI
            </label>
            <select
              id="dpi"
              value={selectedDpi}
              onChange={(e) => setSelectedDpi(Number(e.target.value))}
              className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
            >
              {DPI_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
            <p className="text-[10px] text-arc-text-3">
              Light = faster, Heavy = highest quality
            </p>
          </div>

          {/* Roll Size */}
          <div className="space-y-1.5">
            <label htmlFor="roll-width" className="block text-sm font-medium text-arc-text-2">
              Roll Size
            </label>
            <select
              id="roll-width"
              value={rollWidthIn}
              onChange={(e) => setRollWidthIn(Number(e.target.value))}
              className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
            >
              <option value={17}>17" Roll</option>
              <option value={24}>24" Roll</option>
              <option value={36}>36" Roll</option>
              <option value={44}>44" Roll</option>
            </select>
            <p className="text-[10px] text-arc-text-3">
              Substrate roll width — used to optimize image placement
            </p>
          </div>

          {/* Cut / Roll */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-arc-text-2">
              Cut Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCutMode('cut')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  cutMode === 'cut'
                    ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                    : 'border-arc-border-1 bg-arc-bg-1 text-arc-text-3 hover:border-arc-border-2'
                }`}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  <line x1="3" y1="3" x2="3" y2="21" strokeWidth={2} strokeLinecap="round" strokeDasharray="2 3" />
                </svg>
                Cut Sheet
              </button>
              <button
                type="button"
                onClick={() => setCutMode('roll')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  cutMode === 'roll'
                    ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                    : 'border-arc-border-1 bg-arc-bg-1 text-arc-text-3 hover:border-arc-border-2'
                }`}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4h16v16H4z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 12h16" />
                </svg>
                No Cut (Roll)
              </button>
            </div>
            <p className="text-[10px] text-arc-text-3">
              {cutMode === 'cut'
                ? 'Printer will auto-cut each sheet after printing'
                : 'Paper continues on the roll — no cut between prints'}
            </p>
          </div>

          {/* Rendering Intent (locked) */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-arc-text-2">
              Rendering Intent
            </label>
            <div className="flex items-center rounded-lg border border-arc-border-1 bg-arc-bg-3/50 px-3 py-2">
              <svg className="mr-2 h-3.5 w-3.5 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span className="text-sm text-arc-text-2">Relative Colorimetric</span>
            </div>
            <p className="text-[10px] text-arc-text-3">
              Auto-set for all images in queue
            </p>
          </div>
        </div>

        {/* ── Live Printer Ink Levels & Maintenance ─────────────── */}
        <div className="border-t border-arc-border-1 pt-5 mt-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
              Live Printer Ink Level &amp; Maintenance Tank
            </h2>
            <span className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${printerStatus.connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
              <span className="text-[10px] text-arc-text-3">
                {printerStatus.connected ? printerStatus.model : 'Disconnected'}
              </span>
            </span>
          </div>

          {/* Ink level bars */}
          <div className="grid grid-cols-6 gap-x-3 gap-y-4 sm:grid-cols-12">
            {printerStatus.inkLevels.map((ink) => {
              const isLow = ink.level < 20;
              const isWarning = ink.level < 40;
              return (
                <div key={ink.abbr} className="flex flex-col items-center gap-1">
                  {/* Vertical bar container */}
                  <div className="relative h-24 w-5 rounded-full border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
                    <div
                      className={`absolute bottom-0 left-0 right-0 rounded-full transition-all duration-700 ${isLow ? 'animate-pulse' : ''}`}
                      style={{
                        height: `${ink.level}%`,
                        backgroundColor: ink.color,
                        opacity: isLow ? 0.9 : 0.85,
                      }}
                    />
                  </div>
                  <span className={`text-[9px] font-bold ${isLow ? 'text-red-400' : isWarning ? 'text-amber-400' : 'text-arc-text-2'}`}>
                    {Math.round(ink.level)}%
                  </span>
                  <span className="text-[8px] font-medium text-arc-text-3 text-center leading-tight">
                    {ink.abbr}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Maintenance tank */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-arc-text-3 font-medium uppercase tracking-wider">Maintenance Tank</span>
              <span className={`font-bold ${printerStatus.maintenanceTank.level > 80 ? 'text-red-400' : printerStatus.maintenanceTank.level > 60 ? 'text-amber-400' : 'text-arc-text-2'}`}>
                {Math.round(printerStatus.maintenanceTank.level)}% full
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-arc-bg-1 border border-arc-border-1 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${
                  printerStatus.maintenanceTank.level > 80 ? 'bg-red-500 animate-pulse' :
                  printerStatus.maintenanceTank.level > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${printerStatus.maintenanceTank.level}%` }}
              />
            </div>
            {printerStatus.maintenanceTank.level > 80 && (
              <p className="text-[10px] text-red-400 font-medium">
                Maintenance tank nearly full — replace before starting large batch
              </p>
            )}
          </div>

          {/* Printer messages / errors */}
          {printerStatus.messages.length > 0 && (
            <div className="space-y-1">
              {printerStatus.messages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-lg px-3 py-1.5 text-xs flex items-start gap-2 ${
                    msg.severity === 'error' ? 'bg-red-500/10 border border-red-500/20 text-red-400' :
                    msg.severity === 'warning' ? 'bg-amber-500/10 border border-amber-500/20 text-amber-400' :
                    'bg-arc-bg-1 border border-arc-border-1 text-arc-text-3'
                  }`}
                >
                  <span className="shrink-0 mt-0.5">
                    {msg.severity === 'error' ? '!' : msg.severity === 'warning' ? '!' : 'i'}
                  </span>
                  <span>{msg.text}</span>
                  <span className="ml-auto text-[9px] opacity-60 shrink-0">{msg.ts}</span>
                </div>
              ))}
            </div>
          )}

          {/* Status line */}
          <div className="flex items-center gap-2 text-[10px] text-arc-text-3">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
              printerStatus.status === 'idle' ? 'bg-arc-bg-1 text-arc-text-3' :
              printerStatus.status === 'printing' ? 'bg-[#f77f00]/10 text-[#f77f00]' :
              printerStatus.status === 'error' ? 'bg-red-500/10 text-red-400' :
              'bg-amber-500/10 text-amber-400'
            }`}>
              {printerStatus.status === 'printing' && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#f77f00] animate-pulse" />
              )}
              {printerStatus.status}
            </span>
            <span className="text-arc-text-3">Live status from telemetry</span>
          </div>
        </div>

        {/* ── Print Preview (Roll Layout) ────────────────────────── */}
        <div ref={previewRef} className={`border-t border-arc-border-1 pt-5 mt-5 space-y-4 transition-all duration-500 ${optimizeFlash ? 'ring-2 ring-[#f77f00]/50 rounded-xl p-3' : ''}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
              Print Preview {optimizablePrints > 0 ? `— ${optimizablePrints} print${optimizablePrints !== 1 ? 's' : ''}` : ''} {isOptimized ? '(Optimized)' : ''}
            </h2>
            <button
              onClick={() => setShowPreview((v) => !v)}
              className="text-[10px] text-[#f77f00] hover:text-[#e06f00] transition-colors"
            >
              {showPreview ? 'Hide Preview' : 'Show Preview'}
            </button>
          </div>

          {showPreview && (() => {
            // Compute rows from current placement order using bin-packing logic
            const queued = placements.filter((p) => p.status === 'queued' || p.status === 'submitted');
            if (queued.length === 0) {
              return (
                <div className="rounded-xl border border-dashed border-arc-border-1 bg-arc-bg-1/50 p-8 text-center">
                  <p className="text-sm text-arc-text-3">No placements to preview. Upload images and optimize placements first.</p>
                </div>
              );
            }

            // Compute actual print dimensions in inches from pixel dimensions + DPI
            const printDims = (p: (typeof queued)[0]) => {
              const dpi = p.dpi || 300;
              const wIn = p.widthPx / dpi + p.borderSize * 2;
              const hIn = p.heightPx / dpi + p.borderSize * 2;
              return { wIn, hIn };
            };

            // Build rows for preview — two modes:
            // Unoptimized: each copy in its native orientation, one per row
            // Optimized: try both orientations per copy, pick the one that packs best
            type RowItem = { placement: (typeof queued)[0]; across: number; along: number; rotated: boolean };
            const previewRows: { items: RowItem[]; usedWidth: number; maxHeight: number }[] = [];

            for (const p of queued) {
              const { wIn, hIn } = printDims(p);

              for (let q = 0; q < p.qty; q++) {
                if (!isOptimized) {
                  // Unoptimized: native orientation, one per row
                  previewRows.push({
                    items: [{ placement: p, across: wIn, along: hIn, rotated: false }],
                    usedWidth: wIn,
                    maxHeight: hIn,
                  });
                } else {
                  // Try both orientations and pick the best fit
                  const orientations = [
                    { across: wIn, along: hIn, rotated: false },
                    { across: hIn, along: wIn, rotated: true },
                  ].filter((o) => o.across <= rollWidthIn); // must fit across the roll

                  let bestRow = -1;
                  let bestOrientation = orientations[0];
                  let bestWaste = Infinity;

                  for (const orient of orientations) {
                    for (let ri = 0; ri < previewRows.length; ri++) {
                      const row = previewRows[ri];
                      if (row.usedWidth + orient.across <= rollWidthIn) {
                        // Waste = how much extra height this adds to the row
                        const newMaxH = Math.max(row.maxHeight, orient.along);
                        const heightIncrease = newMaxH - row.maxHeight;
                        // Prefer rows where the item fits without increasing row height
                        const waste = heightIncrease * rollWidthIn + (rollWidthIn - row.usedWidth - orient.across);
                        if (waste < bestWaste) {
                          bestWaste = waste;
                          bestRow = ri;
                          bestOrientation = orient;
                        }
                      }
                    }
                  }

                  if (bestRow >= 0 && bestOrientation) {
                    const row = previewRows[bestRow];
                    row.items.push({ placement: p, across: bestOrientation.across, along: bestOrientation.along, rotated: bestOrientation.rotated });
                    row.usedWidth += bestOrientation.across;
                    row.maxHeight = Math.max(row.maxHeight, bestOrientation.along);
                  } else {
                    // New row — pick orientation that minimizes row height (feed length)
                    const best = orientations.reduce((a, b) => a.along <= b.along ? a : b, orientations[0]);
                    previewRows.push({
                      items: [{ placement: p, across: best.across, along: best.along, rotated: best.rotated }],
                      usedWidth: best.across,
                      maxHeight: best.along,
                    });
                  }
                }
              }
            }

            // When optimized, sort rows so partial (fewer items) rows come first (top of roll),
            // full rows at the bottom. Within same item count, shorter rows first.
            if (isOptimized) {
              previewRows.sort((a, b) => a.items.length - b.items.length || a.maxHeight - b.maxHeight);
            }

            const totalRollLength = previewRows.reduce((sum, r) => sum + r.maxHeight, 0);
            const totalArea = rollWidthIn * totalRollLength;
            const usedArea = previewRows.reduce((sum, r) => sum + r.items.reduce((s, i) => s + i.across * i.along, 0), 0);
            const efficiency = totalArea > 0 ? Math.round((usedArea / totalArea) * 100) : 0;
            const rotatedCount = previewRows.reduce((sum, r) => sum + r.items.filter((i) => (i as any).rotated).length, 0);
            const scale = Math.min(1, 680 / rollWidthIn);

            return (
              <div className="space-y-3">
                <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-[10px] text-arc-text-3">
                  <span>Roll: <span className="font-medium text-arc-text-2">{rollWidthIn}"</span></span>
                  <span>Feed length: <span className="font-medium text-arc-text-2">{totalRollLength.toFixed(1)}"</span></span>
                  <span>Rows: <span className="font-medium text-arc-text-2">{previewRows.length}</span></span>
                  <span>Efficiency: <span className={`font-medium ${efficiency >= 70 ? 'text-emerald-400' : efficiency >= 50 ? 'text-[#f77f00]' : 'text-red-400'}`}>{efficiency}%</span></span>
                  {rotatedCount > 0 && <span className="text-[#f77f00]">{rotatedCount} rotated</span>}
                </div>

                {/* Visual roll preview — paper feeds top-to-bottom */}
                <div className="relative rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 overflow-y-auto" style={{ maxHeight: 600 }}>
                  <div className="flex gap-3 justify-center">
                    {/* Roll paper simulation — roll width is horizontal, feed runs downward */}
                    <div
                      className="relative bg-white/5 border border-arc-border-2 rounded-md"
                      style={{
                        width: rollWidthIn * scale * 10,
                      }}
                    >
                      {/* Roll width label */}
                      <div className="absolute -top-5 left-0 right-0 flex items-center justify-center">
                        <span className="text-[9px] text-arc-text-3 bg-arc-bg-2 px-2">{rollWidthIn}" roll width</span>
                      </div>

                      {previewRows.map((row, rowIdx) => (
                        <div
                          key={rowIdx}
                          className="flex items-start border-b border-dashed border-arc-border-1 last:border-b-0"
                          style={{
                            height: Math.max(50, row.maxHeight * scale * 10),
                          }}
                        >
                          {row.items.map((item, itemIdx) => {
                            const itemW = item.across * scale * 10;
                            const itemH = item.along * scale * 10;
                            return (
                              <div
                                key={`${rowIdx}-${itemIdx}`}
                                className="relative flex items-center justify-center border border-arc-border-2 bg-arc-bg-3/80 rounded-sm m-0.5 overflow-hidden group"
                                style={{
                                  width: Math.max(28, itemW),
                                  height: Math.max(30, itemH),
                                  minWidth: 28,
                                }}
                                title={`${item.placement.originalFileName} — ${item.across.toFixed(1)}" × ${item.along.toFixed(1)}"${(item as any).rotated ? ' (rotated)' : ''}`}
                              >
                                {/* Thumbnail placeholder */}
                                <div className={`w-3/4 h-3/4 rounded-sm bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center ${(item as any).rotated ? 'ring-1 ring-[#f77f00]/40' : ''}`}>
                                  <svg className={`w-4 h-4 text-arc-text-3/40 ${(item as any).rotated ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                                  </svg>
                                </div>
                                {/* Rotation badge */}
                                {(item as any).rotated && (
                                  <div className="absolute top-0.5 right-0.5 text-[7px] text-[#f77f00] font-bold">R</div>
                                )}
                                {/* Hover label */}
                                <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-[8px] text-white leading-tight px-1">
                                  <span className="font-medium truncate max-w-full">{item.placement.originalFileName.slice(0, 18)}</span>
                                  <span>{item.across.toFixed(1)}" × {item.along.toFixed(1)}"</span>
                                  {(item as any).rotated && <span className="text-[#f77f00]">rotated</span>}
                                </div>
                              </div>
                            );
                          })}
                          {/* Row waste indicator */}
                          {row.usedWidth < rollWidthIn && (
                            <div
                              className="flex items-center justify-center border border-dashed border-arc-border-1 text-[8px] text-arc-text-3/40 m-0.5 rounded-sm"
                              style={{
                                width: Math.max(16, (rollWidthIn - row.usedWidth) * scale * 10),
                                height: Math.max(30, row.maxHeight * scale * 10),
                              }}
                            >
                              {(rollWidthIn - row.usedWidth).toFixed(0)}"
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Cut line at bottom */}
                      {cutMode === 'cut' && (
                        <div className="border-t-2 border-dashed border-red-500/30 flex items-center justify-center py-1">
                          <span className="text-[8px] text-red-400/60">✂ cut</span>
                        </div>
                      )}
                    </div>

                    {/* Feed direction arrow — vertical, running top to bottom alongside the roll */}
                    <div className="flex flex-col items-center justify-center gap-1 px-1">
                      <span className="text-[8px] text-arc-text-3 writing-mode-vertical" style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}>Paper feed</span>
                      <svg className="w-3 h-6 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 48">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v36m0 0l-6-6m6 6l6-6" />
                      </svg>
                    </div>
                  </div>
                </div>

                <p className="text-[10px] text-arc-text-3">
                  Preview shows optimized layout on roll paper. Hover over placements for details. Run "Optimize" to rearrange for minimal paper waste.
                </p>
              </div>
            );
          })()}
        </div>

        {/* ── Optimize Placements ──────────────────────────────── */}
        <button
          disabled={optimizablePrints < 1}
          className={`w-full rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
            optimizablePrints >= 1
              ? 'border-[#f77f00]/40 bg-arc-bg-1 text-arc-text-1 hover:bg-[#f77f00]/10 hover:border-[#f77f00] cursor-pointer'
              : 'border-arc-border-1 bg-arc-bg-3/50 text-arc-text-3 cursor-not-allowed'
          }`}
          onClick={() => {
            // Reorder placements for optimal layout
            setPlacements((prev) => {
              const queued = prev.filter((p) => p.status === 'queued');
              const rest = prev.filter((p) => p.status !== 'queued');
              // Sort by area descending for better bin packing
              const sorted = [...queued].sort((a, b) => {
                const areaA = (a.widthPx / (a.dpi || 300)) * (a.heightPx / (a.dpi || 300));
                const areaB = (b.widthPx / (b.dpi || 300)) * (b.heightPx / (b.dpi || 300));
                return areaB - areaA;
              });
              return [...sorted, ...rest];
            });
            setIsOptimized(true);
            setShowPreview(true);
            setOptimizeFlash(true);
            setTimeout(() => setOptimizeFlash(false), 1200);
            setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
          }}
        >
          Optimize Image Placements on {rollWidthIn}" Roll ({optimizablePrints} print{optimizablePrints !== 1 ? 's' : ''})
        </button>

        {/* ── Submit Section ──────────────────────────────────────── */}
        <div className="border-t border-arc-border-1 pt-5 mt-5 space-y-4">
          <div className="text-sm text-arc-text-3">
            {queuedPlacements.length > 0 ? (
              <>
                <span className="font-medium text-arc-text-1">{queuedPlacements.length}</span> placement{queuedPlacements.length !== 1 ? 's' : ''} ready
                {totalPrints !== queuedPlacements.length && (
                  <span className="ml-1">
                    ({totalPrints} total print{totalPrints !== 1 ? 's' : ''})
                  </span>
                )}
              </>
            ) : (
              'No placements ready — upload TIFF files above to get started.'
            )}
          </div>

          {/* Show re-queue option when all placements are already submitted */}
          {!canSubmit && placements.length > 0 && placements.every(p => p.status === 'submitted' || p.status === 'error') && (
            <button
              onClick={() => setPlacements(prev => prev.map(p => ({ ...p, status: 'queued' as const, errorMessage: undefined, jobId: undefined })))}
              className="mb-2 text-xs text-[#f77f00] hover:text-[#e06f00] underline transition-colors"
            >
              Re-queue all for another print run
            </button>
          )}

          <button
            disabled={!canSubmit}
            onClick={handleSubmitAll}
            className={`w-full rounded-lg px-8 py-4 text-sm font-semibold transition-all ${
              canSubmit
                ? 'bg-[#f77f00] text-white hover:bg-[#e06f00] active:scale-[0.98] shadow-lg shadow-[#f77f00]/20'
                : 'bg-arc-bg-3 text-arc-text-3 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Submitting...
              </span>
            ) : (
              'Submit to AQ/SOL RIP Queue'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
