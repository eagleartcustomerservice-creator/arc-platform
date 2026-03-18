'use client';

/**
 * Sublimation RIP Submit Page — enterprise-grade sublimation job submission.
 *
 * Layout (two-column grid):
 *   LEFT:  Upload zone, dual preview (Substrate / Transfer Paper), file metadata
 *   RIGHT: Substrate picker (ChromaLux / Fabric / Novelties), print setup,
 *          sublimation controls (mirror, STCC, 6-channel ink, press profile), submit
 */

import { useRef, useState, useCallback, useEffect } from 'react';
import api, { configureApi } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { WorkflowStepIndicator } from '../../../components/WorkflowStepIndicator';
import { CutPiecePanel } from '../../../components/sublimation/CutPiecePanel';
import { RollToRollPanel } from '../../../components/sublimation/RollToRollPanel';
import { AopPanel } from '../../../components/sublimation/AopPanel';
import { SublimationControls } from '../../../components/sublimation/SublimationControls';
import { NoveltyPanel } from '../../../components/sublimation/NoveltyPanel';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

// ── Types ────────────────────────────────────────────────────────────────────

interface UploadResult {
  filePath: string;
  fileName: string;
  sha256: string;
  sizeBytes: number;
}

interface TiffMetadata {
  width: number;
  height: number;
  iccProfileName: string;
}

interface SubstrateMaterial {
  material_id: string;
  name: string;
  substrate_surface: string;
  category: string;
  press_temp_f: number;
  dwell_seconds: number;
  pressure_psi: number;
  cooling_time_seconds: number;
  ink_limit_pct: number;
  dot_gain_pct: number;
  stcc_delta_r: number;
  stcc_delta_g: number;
  stcc_delta_b: number;
  cyan_limit: number;
  magenta_limit: number;
  yellow_limit: number;
  black_limit: number;
  light_cyan_limit: number;
  light_magenta_limit: number;
}

// ── Constants ────────────────────────────────────────────────────────────────

const PANEL_SIZES = [
  { code: '5x7', w: 5, h: 7 }, { code: '8x8', w: 8, h: 8 },
  { code: '8x10', w: 8, h: 10 }, { code: '8x12', w: 8, h: 12 },
  { code: '11x14', w: 11, h: 14 }, { code: '12x12', w: 12, h: 12 },
  { code: '12x16', w: 12, h: 16 }, { code: '16x16', w: 16, h: 16 },
  { code: '16x20', w: 16, h: 20 }, { code: '16x24', w: 16, h: 24 },
  { code: '18x24', w: 18, h: 24 }, { code: '20x20', w: 20, h: 20 },
  { code: '20x24', w: 20, h: 24 }, { code: '20x30', w: 20, h: 30 },
  { code: '24x24', w: 24, h: 24 }, { code: '24x30', w: 24, h: 30 },
  { code: '24x36', w: 24, h: 36 },
];

const ROLL_WIDTHS = [17, 24, 36, 44, 64];
const DPI_OPTIONS = [360, 720];

const SUBSTRATE_SWATCHES: Record<string, string> = {
  gloss_white: 'linear-gradient(135deg, #e8e8e8, #f8f8f8, #e0e0e0)',
  matte_white: 'linear-gradient(135deg, #d8d8d8, #e8e8e8, #d0d0d0)',
  clear_aluminum: 'linear-gradient(135deg, #a0a8b0, #c0c8d0, #a8b0b8)',
  brushed_aluminum: 'linear-gradient(135deg, #b0b0b0, #c8c8c8, #a8a8a8)',
};

const PRINTERS = [
  { id: 'epson-f570', model: 'Epson SureColor F570', maxWidth: 24 },
  { id: 'epson-f9470', model: 'Epson SureColor F9470', maxWidth: 64 },
];

const BLEED_OPTIONS: number[] = [];
for (let v = 0.25; v <= 2.0; v += 0.125) BLEED_OPTIONS.push(parseFloat(v.toFixed(3)));

const SUBSTRATE_TABS = ['ChromaLux', 'Fabric', 'Novelties'] as const;
type SubstrateTab = typeof SUBSTRATE_TABS[number];

const PREVIEW_TABS = ['Substrate', 'Transfer Paper'] as const;
type PreviewTab = typeof PREVIEW_TABS[number];

// ── TIFF Metadata Parser ─────────────────────────────────────────────────────

/**
 * Parse TIFF IFD to extract:
 *   - Tag 256 (ImageWidth), Tag 257 (ImageLength)
 *   - Tag 34675 (InterColorProfile) — embedded ICC profile binary
 * Then parse the ICC profile's 'desc' tag to get the human-readable name.
 *
 * Reads up to 2MB to cover the ICC profile blob (typically 0.5-1.5MB).
 */
async function parseTiffMetadata(file: File): Promise<TiffMetadata> {
  const HEADER_SIZE = Math.min(file.size, 2 * 1024 * 1024);
  const buf = await file.slice(0, HEADER_SIZE).arrayBuffer();
  const view = new DataView(buf);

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
        iccLength = count;
        if (count <= 4) {
          iccOffset = entryStart + 8;
        } else {
          iccOffset = view.getUint32(entryStart + 8, le);
        }
      }
    }
  }

  let iccProfileName = '';
  if (iccOffset > 0 && iccLength > 132 && iccOffset + iccLength <= buf.byteLength) {
    iccProfileName = parseIccDescription(new DataView(buf, iccOffset, iccLength));
  }

  return { width, height, iccProfileName };
}

function readIfdValue(view: DataView, offset: number, type: number, le: boolean): number {
  if (offset + 4 > view.byteLength) return 0;
  if (type === 3) return view.getUint16(offset, le);
  if (type === 4) return view.getUint32(offset, le);
  if (type === 16) return Number(view.getBigUint64(offset, le));
  return view.getUint32(offset, le);
}

function parseIccDescription(icc: DataView): string {
  if (icc.byteLength < 132) return '';

  const tagCount = icc.getUint32(128, false);
  if (tagCount === 0 || tagCount > 200) return '';

  for (let i = 0; i < tagCount; i++) {
    const tableOffset = 132 + i * 12;
    if (tableOffset + 12 > icc.byteLength) break;

    const sig = icc.getUint32(tableOffset, false);
    const dataOffset = icc.getUint32(tableOffset + 4, false);
    const dataSize = icc.getUint32(tableOffset + 8, false);

    if (sig !== 0x64657363) continue;
    if (dataOffset + dataSize > icc.byteLength || dataSize < 12) return '';

    const typeSig = icc.getUint32(dataOffset, false);

    if (typeSig === 0x64657363) {
      const asciiLen = icc.getUint32(dataOffset + 8, false);
      if (asciiLen === 0 || asciiLen > 256 || dataOffset + 12 + asciiLen > icc.byteLength) return '';
      const bytes = new Uint8Array(icc.buffer, icc.byteOffset + dataOffset + 12, asciiLen);
      let end = bytes.indexOf(0);
      if (end === -1) end = bytes.length;
      return new TextDecoder('ascii').decode(bytes.subarray(0, end)).trim();
    }

    if (typeSig === 0x6D6C7563) {
      const recordCount = icc.getUint32(dataOffset + 8, false);
      if (recordCount === 0) return '';
      const strLen = icc.getUint32(dataOffset + 20, false);
      const strOff = icc.getUint32(dataOffset + 24, false);
      if (strLen === 0 || strOff + strLen > dataSize) return '';
      const absOff = dataOffset + strOff;
      if (absOff + strLen > icc.byteLength) return '';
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

// ── Helpers ──────────────────────────────────────────────────────────────────

function normalizedAspect(w: number, h: number): number {
  if (w === 0 || h === 0) return 0;
  return w >= h ? w / h : h / w;
}

function matchPanelSize(widthPx: number, heightPx: number, dpi: number): string {
  if (widthPx === 0 || heightPx === 0) return '16x20';
  const imgAspect = normalizedAspect(widthPx, heightPx);
  const TOLERANCE = 0.10;
  let bestCode = '16x20';
  let bestDiff = Infinity;
  for (const s of PANEL_SIZES) {
    const sAspect = normalizedAspect(s.w, s.h);
    if (Math.abs(sAspect - imgAspect) / imgAspect > TOLERANCE) continue;
    const imgW = Math.min(widthPx, heightPx) / dpi;
    const imgH = Math.max(widthPx, heightPx) / dpi;
    const diff = Math.abs(Math.min(s.w, s.h) - imgW) + Math.abs(Math.max(s.w, s.h) - imgH);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestCode = s.code;
    }
  }
  return bestCode;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function defaultMaterial(): SubstrateMaterial {
  return {
    material_id: '', name: '', substrate_surface: 'gloss_white', category: 'chromalux',
    press_temp_f: 400, dwell_seconds: 60, pressure_psi: 40, cooling_time_seconds: 120,
    ink_limit_pct: 100, dot_gain_pct: 15,
    stcc_delta_r: 0, stcc_delta_g: 0, stcc_delta_b: 0,
    cyan_limit: 100, magenta_limit: 100, yellow_limit: 100,
    black_limit: 100, light_cyan_limit: 100, light_magenta_limit: 100,
  };
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function SublimationSubmitPage() {
  const { isLoading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Upload state
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; widthPx: number; heightPx: number; dpi: number; icc: string; bitDepth: number; sizeBytes: number } | null>(null);

  // Substrate picker
  const [substrateTab, setSubstrateTab] = useState<SubstrateTab>('ChromaLux');
  const [materials, setMaterials] = useState<SubstrateMaterial[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<SubstrateMaterial>(defaultMaterial());

  // Print setup
  const [panelSize, setPanelSize] = useState('16x20');
  const [rollWidth, setRollWidth] = useState(24);
  const [bleed, setBleed] = useState(0.25);
  const [dpi, setDpi] = useState(720);
  const [printer, setPrinter] = useState(PRINTERS[0].id);
  const [qty, setQty] = useState(1);

  // Sublimation controls
  const [mirror, setMirror] = useState(true);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('Substrate');

  // Submit
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<{ jobId: string } | null>(null);
  const [submitError, setSubmitError] = useState('');

  // Fabric
  const [fabricMode, setFabricMode] = useState<'cut_piece' | 'roll_to_roll' | 'aop'>('cut_piece');
  const [fabricTemplates, setFabricTemplates] = useState<any[]>([]);
  const [fabricConfig, setFabricConfig] = useState<any>(null);

  // Novelties
  const [noveltyTemplates, setNoveltyTemplates] = useState<any[]>([]);
  const [noveltyConfig, setNoveltyConfig] = useState<any>(null);

  // ── Load materials on mount ──────────────────────────────────

  useEffect(() => {
    if (authLoading) return;
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) configureApi({ accessToken: stored });

    async function loadMaterials() {
      try {
        const res = await api.eagleSublimation.listMaterials();
        const list = res?.data?.materials ?? res?.materials ?? [];
        if (list.length > 0) {
          setMaterials(list);
          setSelectedMaterial(list[0]);
        }
      } catch {
        // Non-fatal — use defaults
      }
    }
    loadMaterials();
  }, [authLoading]);

  // ── Load fabric + novelty templates on mount ────────────────────────
  // eagleSublimation namespace not yet wired in API client — guard against undefined
  useEffect(() => {
    const loader = (api as any).eagleSublimation?.listTemplates;
    if (typeof loader !== 'function') return;
    loader().then((res: any) => {
      const list = res?.data?.templates ?? res?.templates ?? [];
      if (Array.isArray(list)) {
        setFabricTemplates(list);
        const novelties = list.filter((t: any) => t.product_type === 'novelty');
        setNoveltyTemplates(novelties);
      }
    }).catch(() => {});
  }, []);

  // ── Upload handler ─────────────────────────────────────────────

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) configureApi({ accessToken: stored });

    const file = Array.from(files).find((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      return ['tif', 'tiff', 'psd', 'png'].includes(ext) && f.size <= 500 * 1024 * 1024;
    });
    if (!file) return;

    setUploading(true);
    setSubmitSuccess(null);
    setSubmitError('');

    try {
      let widthPx = 0;
      let heightPx = 0;
      let icc = '';
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'tif' || ext === 'tiff') {
        try {
          const meta = await parseTiffMetadata(file);
          widthPx = meta.width;
          heightPx = meta.height;
          icc = meta.iccProfileName;
        } catch {
          // Non-fatal
        }
      }
      if (!icc) icc = 'No embedded profile';

      const result = await api.efosRip.uploadForRip(file);
      setUploadResult(result);

      const detectedDpi = widthPx > 4000 ? 720 : 360;
      setFileMeta({
        name: file.name,
        widthPx,
        heightPx,
        dpi: detectedDpi,
        icc,
        bitDepth: 16,
        sizeBytes: file.size,
      });

      // Auto-match panel size
      const matched = matchPanelSize(widthPx, heightPx, detectedDpi);
      setPanelSize(matched);
      setDpi(detectedDpi);
    } catch (err: any) {
      setSubmitError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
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

  // ── Submit handler ─────────────────────────────────────────────

  async function handleSubmit() {
    if (!uploadResult || !uploadResult.filePath) return;
    const stored = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (stored) configureApi({ accessToken: stored });

    setIsSubmitting(true);
    setSubmitError('');
    setSubmitSuccess(null);

    try {
      const panel = PANEL_SIZES.find((s) => s.code === panelSize);
      const payload: Record<string, any> = {
        sourceFilePath: uploadResult.filePath,
        materialId: selectedMaterial.material_id,
        panelSize,
        panelWidthIn: panel?.w,
        panelHeightIn: panel?.h,
        rollWidthIn: rollWidth,
        bleedIn: bleed,
        dpi,
        printerId: printer,
        quantity: qty,
        mirror,
        title: fileMeta?.name ?? uploadResult.fileName,
      };
      if (substrateTab === 'Fabric' && fabricConfig) {
        payload.fabricMode = fabricMode;
        payload.fabricConfig = fabricConfig;
      }
      if (substrateTab === 'Novelties' && noveltyConfig) {
        payload.noveltyConfig = noveltyConfig;
        payload.materialId = noveltyConfig.materialId;
      }
      const res = await api.eagleSublimation.createJob(payload);
      const jobId = res?.data?.job_id ?? res?.job_id ?? res?.data?.sublimation_job_id ?? 'unknown';
      setSubmitSuccess({ jobId });
    } catch (err: any) {
      setSubmitError(err.message || 'Job submission failed');
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleReset() {
    setUploadResult(null);
    setFileMeta(null);
    setSubmitSuccess(null);
    setSubmitError('');
    setQty(1);
  }

  // ── Derived values ─────────────────────────────────────────────

  const panel = PANEL_SIZES.find((s) => s.code === panelSize);
  const panelW = panel?.w ?? 16;
  const panelH = panel?.h ?? 20;
  const canSubmit = !!uploadResult?.filePath && !!selectedMaterial.material_id && !isSubmitting;
  const selectedPrinter = PRINTERS.find((p) => p.id === printer);

  // ── Render ─────────────────────────────────────────────────────

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <WorkflowStepIndicator currentStep={1} />
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">Sublimation Job</h1>
        <p className="mt-1 text-sm text-arc-text-3">
          Upload artwork, select substrate, configure press profile, and submit to the sublimation RIP queue.
        </p>
      </div>

      <div className="space-y-6">
        {/* ═══════════ UPLOAD — FULL WIDTH ═══════════ */}
        <div className="space-y-6">

          {/* ── Upload Zone ──────────────────────────────────────── */}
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
              accept=".tif,.tiff,.psd,.png"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <svg className="mx-auto h-8 w-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
            <p className="mt-2 text-sm font-medium text-arc-text-1">
              Drop artwork here or <span className="text-[#f77f00]">browse</span>
            </p>
            <p className="mt-1 text-xs text-arc-text-3">
              .tif / .tiff / .psd / .png — up to 500 MB
            </p>
          </div>

          {uploading && (
            <div className="flex items-center gap-2 rounded-lg bg-[#f77f00]/10 border border-[#f77f00]/20 px-4 py-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent" />
              <span className="text-sm text-[#f77f00]">Uploading...</span>
            </div>
          )}

          {/* ── File Metadata ────────────────────────────────────── */}
          {fileMeta && (
            <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">File Metadata</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-arc-text-3">Filename</span>
                  <p className="font-medium text-arc-text-1 truncate">{fileMeta.name}</p>
                </div>
                <div>
                  <span className="text-arc-text-3">Dimensions</span>
                  <p className="font-medium text-arc-text-1 font-mono">{fileMeta.widthPx} x {fileMeta.heightPx} px</p>
                </div>
                <div>
                  <span className="text-arc-text-3">DPI (detected)</span>
                  <p className="font-medium text-arc-text-1">{fileMeta.dpi}</p>
                </div>
                <div>
                  <span className="text-arc-text-3">ICC Profile</span>
                  <p className="font-medium text-arc-text-1 truncate">{fileMeta.icc}</p>
                </div>
                <div>
                  <span className="text-arc-text-3">Bit Depth</span>
                  <p className="font-medium text-arc-text-1">{fileMeta.bitDepth}-bit</p>
                </div>
                <div>
                  <span className="text-arc-text-3">File Size</span>
                  <p className="font-medium text-arc-text-1">{formatBytes(fileMeta.sizeBytes)}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ═══════════ SUBSTRATE + PRINT SETUP — TWO COLUMNS ═══════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* ── Substrate Picker ──────────────────────────────────── */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Substrate</h3>

            {/* Tabs */}
            <div className="flex gap-1 rounded-lg bg-arc-bg-1 p-0.5">
              {SUBSTRATE_TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setSubstrateTab(tab)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    substrateTab === tab
                      ? 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/30'
                      : 'text-arc-text-3 hover:text-arc-text-2'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* ChromaLux grid */}
            {substrateTab === 'ChromaLux' && (
              <div className="grid grid-cols-2 gap-2">
                {materials.length > 0 ? materials.map((mat) => (
                  <button
                    key={mat.material_id}
                    onClick={() => setSelectedMaterial(mat)}
                    className={`rounded-lg border p-3 text-left transition-all ${
                      selectedMaterial.material_id === mat.material_id
                        ? 'border-[#f77f00]/40 bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                        : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                    }`}
                  >
                    <div
                      className="h-6 w-full rounded mb-2"
                      style={{ background: SUBSTRATE_SWATCHES[mat.substrate_surface] ?? SUBSTRATE_SWATCHES.gloss_white }}
                    />
                    <p className="text-xs font-medium text-arc-text-1 truncate">{mat.name}</p>
                    <p className="text-[10px] text-arc-text-3 mt-0.5">
                      {mat.press_temp_f}F / {mat.dwell_seconds}s / {mat.pressure_psi} PSI
                    </p>
                    <p className="text-[9px] text-arc-text-3 mt-0.5">
                      Ink {mat.ink_limit_pct}% | Gain {mat.dot_gain_pct}%
                    </p>
                  </button>
                )) : (
                  /* Placeholder cards when API returns no materials */
                  ['Gloss White', 'Matte White', 'Clear Aluminum', 'Brushed Aluminum'].map((name) => {
                    const surface = name.toLowerCase().replace(/\s+/g, '_');
                    const isSelected = selectedMaterial.name === name;
                    return (
                      <button
                        key={name}
                        onClick={() => setSelectedMaterial({ ...defaultMaterial(), name, substrate_surface: surface, material_id: surface })}
                        className={`rounded-lg border p-3 text-left transition-all ${
                          isSelected
                            ? 'border-[#f77f00]/40 bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                            : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                        }`}
                      >
                        <div
                          className="h-6 w-full rounded mb-2"
                          style={{ background: SUBSTRATE_SWATCHES[surface] ?? SUBSTRATE_SWATCHES.gloss_white }}
                        />
                        <p className="text-xs font-medium text-arc-text-1">{name}</p>
                        <p className="text-[10px] text-arc-text-3 mt-0.5">400F / 60s / 40 PSI</p>
                        <p className="text-[9px] text-arc-text-3 mt-0.5">Ink 100% | Gain 15%</p>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {/* ── Fabric workflow ──────────────────────────────── */}
            {substrateTab === 'Fabric' && (
              <div className="space-y-3">
                {/* Sub-tab selector: Cut Piece / Roll to Roll / AOP */}
                <div className="flex gap-1 rounded-lg bg-arc-bg-1 p-0.5">
                  {([
                    { key: 'cut_piece', label: 'Cut Piece' },
                    { key: 'roll_to_roll', label: 'Roll to Roll' },
                    { key: 'aop', label: 'AOP' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setFabricMode(tab.key)}
                      className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        fabricMode === tab.key
                          ? 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/30'
                          : 'text-arc-text-3 hover:text-arc-text-2'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Active fabric sub-panel */}
                {fabricMode === 'cut_piece' && (
                  <CutPiecePanel
                    templates={fabricTemplates}
                    imageUrl={null}
                    onConfigChange={setFabricConfig}
                  />
                )}
                {fabricMode === 'roll_to_roll' && (
                  <RollToRollPanel
                    imageUrl={null}
                    imageW={fileMeta?.widthPx ?? 0}
                    imageH={fileMeta?.heightPx ?? 0}
                    dpi={dpi}
                    onConfigChange={setFabricConfig}
                  />
                )}
                {fabricMode === 'aop' && (
                  <AopPanel
                    templates={fabricTemplates}
                    imageUrl={null}
                    onConfigChange={setFabricConfig}
                  />
                )}

                {/* Sublimation controls for polyester */}
                <SublimationControls
                  mirrorEnabled={mirror}
                  onMirrorChange={setMirror}
                  pressProfile={{
                    press_temp_f: selectedMaterial.press_temp_f,
                    press_time_seconds: selectedMaterial.dwell_seconds,
                    press_pressure: `${selectedMaterial.pressure_psi} PSI`,
                    cooling_time_seconds: selectedMaterial.cooling_time_seconds,
                  }}
                  inkDensity={{
                    cyan_limit: selectedMaterial.cyan_limit,
                    magenta_limit: selectedMaterial.magenta_limit,
                    yellow_limit: selectedMaterial.yellow_limit,
                    black_limit: selectedMaterial.black_limit,
                    light_cyan_limit: selectedMaterial.light_cyan_limit,
                    light_magenta_limit: selectedMaterial.light_magenta_limit,
                    total_ink_limit: selectedMaterial.ink_limit_pct,
                    shadow_threshold: 10,
                    shadow_compression: selectedMaterial.dot_gain_pct,
                  }}
                  stcc={{
                    active: true,
                    delta_r: selectedMaterial.stcc_delta_r,
                    delta_g: selectedMaterial.stcc_delta_g,
                    delta_b: selectedMaterial.stcc_delta_b,
                  }}
                />
              </div>
            )}

            {/* Novelties workflow */}
            {substrateTab === 'Novelties' && (
              <div className="space-y-3">
                <NoveltyPanel
                  templates={noveltyTemplates}
                  imageUrl={null}
                  onConfigChange={setNoveltyConfig}
                />

                {/* Sublimation controls for novelty product */}
                {(() => {
                  const noveltyMat = noveltyConfig
                    ? materials.find((m) => m.material_id === noveltyConfig.materialId) ?? null
                    : null;
                  const mat = noveltyMat ?? selectedMaterial;
                  return (
                    <SublimationControls
                      mirrorEnabled={mirror}
                      onMirrorChange={setMirror}
                      pressProfile={{
                        press_temp_f: mat.press_temp_f,
                        press_time_seconds: mat.dwell_seconds,
                        press_pressure: `${mat.pressure_psi} PSI`,
                        cooling_time_seconds: mat.cooling_time_seconds,
                      }}
                      inkDensity={{
                        cyan_limit: mat.cyan_limit,
                        magenta_limit: mat.magenta_limit,
                        yellow_limit: mat.yellow_limit,
                        black_limit: mat.black_limit,
                        light_cyan_limit: mat.light_cyan_limit,
                        light_magenta_limit: mat.light_magenta_limit,
                        total_ink_limit: mat.ink_limit_pct,
                        shadow_threshold: 10,
                        shadow_compression: mat.dot_gain_pct,
                      }}
                      stcc={{
                        active: true,
                        delta_r: mat.stcc_delta_r,
                        delta_g: mat.stcc_delta_g,
                        delta_b: mat.stcc_delta_b,
                      }}
                    />
                  );
                })()}
              </div>
            )}
          </div>

          {/* ── Print Setup ───────────────────────────────────────── */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Print Setup</h3>

            <div className="grid grid-cols-2 gap-3">
              {/* Panel Size */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Panel Size</label>
                <select
                  value={panelSize}
                  onChange={(e) => setPanelSize(e.target.value)}
                  className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                >
                  {PANEL_SIZES.map((s) => (
                    <option key={s.code} value={s.code}>{s.w}" x {s.h}"</option>
                  ))}
                </select>
              </div>

              {/* Roll Width */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Roll Width</label>
                <select
                  value={rollWidth}
                  onChange={(e) => setRollWidth(Number(e.target.value))}
                  className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                >
                  {ROLL_WIDTHS.map((w) => (
                    <option key={w} value={w}>{w}" roll</option>
                  ))}
                </select>
              </div>

              {/* Bleed */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Border / Bleed</label>
                <select
                  value={bleed}
                  onChange={(e) => setBleed(parseFloat(e.target.value))}
                  className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                >
                  {BLEED_OPTIONS.map((v) => (
                    <option key={v} value={v}>{v}"</option>
                  ))}
                </select>
              </div>

              {/* DPI */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">DPI</label>
                <select
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value))}
                  className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                >
                  {DPI_OPTIONS.map((d) => (
                    <option key={d} value={d}>{d} DPI</option>
                  ))}
                </select>
              </div>

              {/* Printer */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Printer</label>
                <select
                  value={printer}
                  onChange={(e) => setPrinter(e.target.value)}
                  className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                >
                  {PRINTERS.map((p) => (
                    <option key={p.id} value={p.id}>{p.model} ({p.maxWidth}")</option>
                  ))}
                </select>
              </div>

              {/* Quantity */}
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Quantity</label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 text-center focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
                  />
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(100, q + 1))}
                    className="rounded-lg border border-arc-border-1 bg-arc-bg-1 px-2 py-1.5 text-xs text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>{/* close two-column grid */}

        {/* ═══════════ PREVIEW — FULL WIDTH ═══════════ */}
        {fileMeta && (
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-3">
            <div className="flex gap-1 rounded-lg bg-arc-bg-1 p-0.5">
              {PREVIEW_TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setPreviewTab(tab)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    previewTab === tab
                      ? 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/30'
                      : 'text-arc-text-3 hover:text-arc-text-2'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-center w-full" style={{ height: 400 }}>
              <div
                className="relative rounded-lg border border-arc-border-1 overflow-hidden flex items-center justify-center h-full"
                style={{
                  aspectRatio: `${panelW} / ${panelH}`,
                  maxWidth: '100%',
                  background: previewTab === 'Substrate'
                    ? (SUBSTRATE_SWATCHES[selectedMaterial.substrate_surface] ?? SUBSTRATE_SWATCHES.gloss_white)
                    : '#ffffff',
                }}
              >
                <div
                  className="w-3/4 h-3/4 rounded bg-arc-bg-3/60 border border-arc-border-1 flex items-center justify-center"
                  style={{ transform: previewTab === 'Transfer Paper' && mirror ? 'scaleX(-1)' : undefined }}
                >
                  <svg className="w-12 h-12 text-arc-text-3/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                  </svg>
                </div>
                {previewTab === 'Substrate' ? (
                  <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between">
                    <span className="rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">{panelW}" x {panelH}" @ {dpi} DPI</span>
                    <span className="rounded bg-emerald-500/80 px-2 py-1 text-[10px] font-bold text-white">STCC: dR={selectedMaterial.stcc_delta_r} dG={selectedMaterial.stcc_delta_g} dB={selectedMaterial.stcc_delta_b}</span>
                  </div>
                ) : (
                  <>
                    {mirror && <div className="absolute top-2 left-2 rounded bg-[#f77f00]/90 px-2 py-1 text-[10px] font-bold text-white uppercase tracking-wider">Mirrored</div>}
                    <div className="absolute inset-3 border-2 border-dashed border-red-400/30 rounded pointer-events-none" />
                    <div className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-1 text-[9px] font-mono text-white/70">Bleed: {bleed}"</div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

          {/* ── Sublimation Controls (ChromaLux / shared) ────────── */}
          {substrateTab === 'ChromaLux' && (
            <SublimationControls
              mirrorEnabled={mirror}
              onMirrorChange={setMirror}
              pressProfile={{
                press_temp_f: selectedMaterial.press_temp_f,
                press_time_seconds: selectedMaterial.dwell_seconds,
                press_pressure: `${selectedMaterial.pressure_psi} PSI`,
                cooling_time_seconds: selectedMaterial.cooling_time_seconds,
              }}
              inkDensity={{
                cyan_limit: selectedMaterial.cyan_limit,
                magenta_limit: selectedMaterial.magenta_limit,
                yellow_limit: selectedMaterial.yellow_limit,
                black_limit: selectedMaterial.black_limit,
                light_cyan_limit: selectedMaterial.light_cyan_limit,
                light_magenta_limit: selectedMaterial.light_magenta_limit,
                total_ink_limit: selectedMaterial.ink_limit_pct,
                shadow_threshold: 10,
                shadow_compression: selectedMaterial.dot_gain_pct,
              }}
              stcc={{
                active: true,
                delta_r: selectedMaterial.stcc_delta_r,
                delta_g: selectedMaterial.stcc_delta_g,
                delta_b: selectedMaterial.stcc_delta_b,
              }}
            />
          )}

          {/* ── Submit ────────────────────────────────────────────── */}
          <div className="space-y-3">
            {/* Success banner */}
            {submitSuccess && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 space-y-2">
                <p className="text-sm font-medium text-emerald-400">
                  Sublimation job submitted successfully.
                </p>
                <p className="text-xs font-mono text-emerald-400/80">Job ID: {submitSuccess.jobId}</p>
                <button
                  onClick={handleReset}
                  className="mt-2 rounded-lg border border-emerald-500/30 px-4 py-1.5 text-xs font-medium text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                >
                  Submit Another
                </button>
              </div>
            )}

            {/* Error */}
            {submitError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3">
                <p className="text-xs text-red-400">{submitError}</p>
              </div>
            )}

            {/* Summary */}
            <div className="text-sm text-arc-text-3">
              {uploadResult?.filePath ? (
                <>
                  <span className="font-medium text-arc-text-1">{qty}</span> x {panelSize} on{' '}
                  <span className="font-medium text-arc-text-1">{selectedMaterial.name || 'selected substrate'}</span>
                  {selectedPrinter && (
                    <span className="ml-1">via {selectedPrinter.model}</span>
                  )}
                </>
              ) : (
                'Upload artwork to get started.'
              )}
            </div>

            <button
              disabled={!canSubmit}
              onClick={handleSubmit}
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
                'Submit Sublimation Job'
              )}
            </button>
          </div>

        {/* end of layout */}
      </div>
    </div>
  );
}
