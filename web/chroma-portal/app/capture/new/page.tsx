'use client';

import Link from 'next/link';
import { useRef, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type { SpecValidationResult, ValidationStatus } from '@arc/shared/lib/types';
import { getImage, deleteImage } from '../../../lib/persistence/studioIndexedDb';
import UTIF from 'utif2';

/* ── File metadata extraction ─────────────────────────────── */

interface FileMetadata {
  pixelWidth: number;
  pixelHeight: number;
  bitDepth: number;
  iccProfile: string;
  dpi: number | null;
  format: string;
}

/** Extract pixel dimensions, bit depth, ICC profile, and DPI from an image file. */
async function extractFileMetadata(file: File): Promise<FileMetadata> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isTiff = file.type === 'image/tiff' || ext === 'tif' || ext === 'tiff';
  const format = ext || file.type.split('/').pop() || 'unknown';

  if (isTiff) {
    const buffer = await file.arrayBuffer();
    const ifds = UTIF.decode(buffer);
    if (ifds.length === 0) throw new Error('No pages in TIFF');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const page = ifds[0] as any;
    const w = (page.width ?? (Array.isArray(page.t256) ? page.t256[0] : page.t256) ?? 0) as number;
    const h = (page.height ?? (Array.isArray(page.t257) ? page.t257[0] : page.t257) ?? 0) as number;

    // Bit depth from BitsPerSample tag (t258)
    const bps = page.t258;
    const bitDepth = Array.isArray(bps) ? (bps[0] as number) : typeof bps === 'number' ? bps : 16;

    // DPI from XResolution tag (t282)
    const xRes = page.t282;
    const dpi = Array.isArray(xRes) ? (xRes[0] as number) : typeof xRes === 'number' ? xRes : null;

    // ICC profile from tag 34675
    let iccProfile = 'unknown';
    const iccTag = page.t34675;
    if (iccTag) {
      let bytes: Uint8Array | null = null;
      if (iccTag instanceof Uint8Array) bytes = iccTag;
      else if (Array.isArray(iccTag)) bytes = Uint8Array.from(iccTag as number[]);
      else if (iccTag instanceof ArrayBuffer) bytes = new Uint8Array(iccTag);

      if (bytes && bytes.length >= 128) {
        const ascii = Array.from(bytes.slice(0, 4096), (b) =>
          b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ',
        ).join('').toLowerCase();
        if (ascii.includes('adobe rgb') || ascii.includes('adobergb')) iccProfile = 'Adobe RGB (1998)';
        else if (ascii.includes('srgb') || ascii.includes('iec61966')) iccProfile = 'sRGB';
        else if (ascii.includes('prophoto') || ascii.includes('romm rgb')) iccProfile = 'ProPhoto RGB';
      }
    }

    return { pixelWidth: w, pixelHeight: h, bitDepth, iccProfile, dpi, format: 'tif' };
  }

  // Non-TIFF: use Image element to get dimensions
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        pixelWidth: img.naturalWidth,
        pixelHeight: img.naturalHeight,
        bitDepth: 8,
        iccProfile: 'unknown',
        dpi: null,
        format,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ pixelWidth: 0, pixelHeight: 0, bitDepth: 8, iccProfile: 'unknown', dpi: null, format });
    };
    img.src = url;
  });
}

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const SESSION_TYPES = [
  { value: 'museum_grade', label: 'Museum Grade', description: 'Full spectral + multispectral capture, highest fidelity' },
  { value: 'standard', label: 'Standard', description: 'Professional DSLR capture, suitable for most works' },
  { value: 'quick_scan', label: 'Quick Scan', description: 'Rapid documentation, lower resolution' },
] as const;

type SessionType = typeof SESSION_TYPES[number]['value'];

interface UploadedSourceMeta {
  objectKey: string;
  sha256: string;
  mimeType: string;
}

/* ── Equipment field row ────────────────────────────────────── */

function EquipmentField({
  label,
  id,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
      />
    </div>
  );
}

/* ── Spec Validation Badge ──────────────────────────────────── */

function StatusBadge({ status }: { status: ValidationStatus }) {
  const map: Record<ValidationStatus, string> = {
    PASS: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    CONDITIONAL_PASS: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    FAIL: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
  };
  const labels: Record<ValidationStatus, string> = {
    PASS: 'PASS',
    CONDITIONAL_PASS: 'CONDITIONAL',
    FAIL: 'FAIL',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-bold px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] border uppercase tracking-wider ${map[status]}`}>
      {labels[status]}
    </span>
  );
}

/* ── Spec Validation Result Panel ───────────────────────────── */

function SpecValidationPanel({ result }: { result: SpecValidationResult }) {
  const overallColor =
    result.overall_status === 'PASS'
      ? 'border-arc-success/40 bg-arc-success-dim'
      : result.overall_status === 'CONDITIONAL_PASS'
      ? 'border-arc-warning/40 bg-arc-warning-dim'
      : 'border-arc-danger/40 bg-arc-danger-dim';

  return (
    <div className={`rounded-[var(--arc-radius-card)] border p-4 space-y-3 ${overallColor}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-arc-text-1">File Spec Validation</p>
        <StatusBadge status={result.overall_status} />
      </div>

      {/* Field-level results */}
      <div className="space-y-2">
        {/* ICC Profile */}
        <div className="flex items-start gap-2">
          <StatusBadge status={result.icc_profile.status} />
          <div className="min-w-0">
            <p className="text-xs font-medium text-arc-text-1">ICC Profile: {result.icc_profile.profile_name}</p>
            <p className="text-xs text-arc-text-3">{result.icc_profile.message}</p>
            {result.icc_profile.action_required && (
              <p className="text-xs text-arc-warning mt-0.5">⚠ {result.icc_profile.action_required}</p>
            )}
          </div>
        </div>

        {/* Effective PPI */}
        {result.effective_ppi && (
          <div className="flex items-start gap-2">
            <StatusBadge status={result.effective_ppi.status} />
            <div className="min-w-0">
              <p className="text-xs font-medium text-arc-text-1">
                Effective PPI: {result.effective_ppi.effective_ppi.toFixed(0)}
                <span className="text-arc-text-3 font-normal ml-1">
                  (min {result.effective_ppi.min_required}, rec {result.effective_ppi.recommended})
                </span>
              </p>
              <p className="text-xs text-arc-text-3">{result.effective_ppi.message}</p>
            </div>
          </div>
        )}

        {/* Bit Depth */}
        <div className="flex items-start gap-2">
          <StatusBadge status={result.bit_depth.status} />
          <div className="min-w-0">
            <p className="text-xs font-medium text-arc-text-1">Bit Depth</p>
            {result.bit_depth.message && (
              <p className="text-xs text-arc-text-3">{result.bit_depth.message}</p>
            )}
          </div>
        </div>

        {/* Geometry */}
        {result.geometry && (
          <div className="flex items-start gap-2">
            <StatusBadge status={result.geometry.status} />
            <div className="min-w-0">
              <p className="text-xs font-medium text-arc-text-1">Geometry / Border</p>
              {result.geometry.message && (
                <p className="text-xs text-arc-text-3">{result.geometry.message}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Issues */}
      {result.issues.length > 0 && (
        <div className="pt-2 border-t border-arc-danger/20">
          <p className="text-[0.6875rem] font-semibold text-arc-danger uppercase tracking-wider mb-1">Issues</p>
          <ul className="space-y-0.5">
            {result.issues.map((issue, i) => (
              <li key={i} className="text-xs text-arc-text-2 flex items-start gap-1.5">
                <span className="text-arc-danger mt-0.5 shrink-0">✕</span>
                {issue}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Warnings */}
      {result.warnings.length > 0 && (
        <div className="pt-2 border-t border-arc-warning/20">
          <p className="text-[0.6875rem] font-semibold text-arc-warning uppercase tracking-wider mb-1">Warnings</p>
          <ul className="space-y-0.5">
            {result.warnings.map((w, i) => (
              <li key={i} className="text-xs text-arc-text-2 flex items-start gap-1.5">
                <span className="text-arc-warning mt-0.5 shrink-0">⚠</span>
                {w}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Gate message */}
      {result.overall_status === 'FAIL' && (
        <p className="text-xs text-arc-danger font-medium pt-1">
          This file cannot be ingested until all failing checks are resolved.
        </p>
      )}
      {result.requires_operator_override && (
        <p className="text-xs text-arc-warning font-medium pt-1">
          Operator override required to proceed with CONDITIONAL issues.
        </p>
      )}
      {result.overall_status === 'PASS' && (
        <p className="text-xs text-arc-success font-medium pt-1">
          ✓ File meets all print spec requirements. Ready for intake.
        </p>
      )}
    </div>
  );
}

/* ── File Upload Constants ─────────────────────────────────── */

const ACCEPTED_EXTENSIONS = '.tiff,.tif,.png,.jpg,.jpeg,.psd,.dng,.cr2,.nef,.arw';
const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/* ── Page ──────────────────────────────────────────────────── */

export default function NewCaptureSessionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Transfer from CMS derivative workflow
  const [transferData, setTransferData] = useState<{
    sourceSessionId: string;
    parentSessionId: string | null;
    label: string;
    timestamp: string;
  } | null>(null);
  const [masterMeta, setMasterMeta] = useState<FileMetadata | null>(null);
  const [derivMeta, setDerivMeta] = useState<FileMetadata | null>(null);

  useEffect(() => {
    const transferId = searchParams.get('transfer');
    if (!transferId) return;

    // Read transfer metadata
    try {
      const raw = sessionStorage.getItem(`cms-transfer-${transferId}`);
      if (raw) {
        const data = JSON.parse(raw);
        setTransferData(data);
        setNotes(`Derivative transferred from CMS session (${data.label})`);
        sessionStorage.removeItem(`cms-transfer-${transferId}`);
      }
    } catch { /* sessionStorage may be unavailable */ }

    // Load transferred image blobs from IndexedDB, extract metadata, auto-populate spec
    (async () => {
      try {
        // Master file
        const master = await getImage(`transfer-master-${transferId}`);
        if (master) {
          const masterFile = new File([master.blob], master.filename, { type: master.mime });
          setSelectedFile(masterFile);
          deleteImage(`transfer-master-${transferId}`).catch(() => {});

          // Extract and display metadata, auto-populate spec fields
          try {
            const meta = await extractFileMetadata(masterFile);
            setMasterMeta(meta);
            if (meta.pixelWidth > 0) setSpecPixelW(String(meta.pixelWidth));
            if (meta.pixelHeight > 0) setSpecPixelH(String(meta.pixelHeight));
            if (meta.bitDepth) setSpecBitDepth(String(meta.bitDepth));
            if (meta.iccProfile !== 'unknown') setSpecIcc(meta.iccProfile);
            if (meta.format) setSpecFileFormat(meta.format);
          } catch { /* metadata extraction failed — user can fill manually */ }
        }
        // Derivative file
        const deriv = await getImage(`transfer-deriv-${transferId}`);
        if (deriv) {
          const derivFile = new File([deriv.blob], deriv.filename, { type: deriv.mime });
          setDerivativeFile(derivFile);
          deleteImage(`transfer-deriv-${transferId}`).catch(() => {});

          try {
            const meta = await extractFileMetadata(derivFile);
            setDerivMeta(meta);
          } catch { /* metadata extraction failed */ }
        }
      } catch { /* IndexedDB may be unavailable */ }
    })();
  }, [searchParams]);

  // Form state
  const [sessionType, setSessionType] = useState<SessionType>('standard');
  const [notes, setNotes] = useState('');
  const [colorCalibrationId, setColorCalibrationId] = useState('');
  const [camera, setCamera] = useState('');
  const [lens, setLens] = useState('');
  const [lighting, setLighting] = useState('');
  const [tripod, setTripod] = useState('');
  const [colorChecker, setColorChecker] = useState('');

  // Artwork metadata
  const [artistLastName, setArtistLastName] = useState('');
  const [artistFirstName, setArtistFirstName] = useState('');
  const [captureDate, setCaptureDate] = useState('');
  const [originalWidth, setOriginalWidth] = useState('');
  const [originalHeight, setOriginalHeight] = useState('');
  const [description, setDescription] = useState('');
  const [copyright, setCopyright] = useState('');

  // File upload state — master + derivative
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [derivativeFile, setDerivativeFile] = useState<File | null>(null);
  const [assetTitle, setAssetTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadedMasterId, setUploadedMasterId] = useState<string | null>(null);
  const [uploadedSource, setUploadedSource] = useState<UploadedSourceMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isDerivativeDragOver, setIsDerivativeDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const derivativeInputRef = useRef<HTMLInputElement>(null);

  // Spec validation state
  const [specPixelW, setSpecPixelW] = useState('');
  const [specPixelH, setSpecPixelH] = useState('');
  const [specBitDepth, setSpecBitDepth] = useState('16');
  const [specIcc, setSpecIcc] = useState('Adobe RGB (1998)');
  const [specFileFormat, setSpecFileFormat] = useState('tif');
  const [specPrintW, setSpecPrintW] = useState('');
  const [specPrintH, setSpecPrintH] = useState('');
  const [specBorder, setSpecBorder] = useState<'B0' | 'B1' | 'B2' | 'CUSTOM'>('B1');
  const [validationResult, setValidationResult] = useState<SpecValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canValidate = selectedFile && specPixelW && specPixelH && Number(specPixelW) > 0 && Number(specPixelH) > 0;

  /* ── File handlers ───────────────────────────────────────── */

  function validateFile(file: File): string | null {
    if (file.size === 0) return 'File is empty.';
    if (file.size > MAX_FILE_SIZE) return `File exceeds 500 MB limit (${formatFileSize(file.size)}).`;
    return null;
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) { setError(err); return; }
    setSelectedFile(file);
    setUploadedMasterId(null);
    setUploadedSource(null);
    setValidationResult(null);
    setError(null);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) { setError(err); return; }
    setSelectedFile(file);
    setUploadedMasterId(null);
    setUploadedSource(null);
    setValidationResult(null);
    setError(null);
  }

  function handleRemoveFile() {
    setSelectedFile(null);
    setUploadedMasterId(null);
    setUploadedSource(null);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleDerivativeSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) { setError(err); return; }
    setDerivativeFile(file);
    setError(null);
  }

  function handleDerivativeDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDerivativeDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) { setError(err); return; }
    setDerivativeFile(file);
    setError(null);
  }

  function handleRemoveDerivative() {
    setDerivativeFile(null);
    if (derivativeInputRef.current) derivativeInputRef.current.value = '';
  }

  async function handleValidateSpec() {
    if (!canValidate) return;

    setIsValidating(true);
    setValidationError(null);
    setValidationResult(null);

    try {
      const body: Parameters<typeof api.chroma.validateIntake>[0] = {
        pixel_width: Number(specPixelW),
        pixel_height: Number(specPixelH),
        bit_depth: Number(specBitDepth) || 16,
        icc_profile_name: specIcc || 'unknown',
        file_format: specFileFormat || undefined,
        border_preset: specBorder,
        role: 'inbound',
      };

      if (specPrintW && specPrintH && Number(specPrintW) > 0 && Number(specPrintH) > 0) {
        body.print_width_in = Number(specPrintW);
        body.print_height_in = Number(specPrintH);
      }

      const result = await api.chroma.validateIntake(body);
      setValidationResult(result);
    } catch (err: unknown) {
      setValidationError(err instanceof Error ? err.message : 'Validation request failed');
    } finally {
      setIsValidating(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile || !assetTitle.trim()) return;

    // Block submit if spec was validated and failed
    if (validationResult && validationResult.overall_status === 'FAIL') {
      setError('File spec validation failed. Resolve all issues before creating a capture session.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Step 1: Upload file & create master asset (skip if already done)
      let masterId = uploadedMasterId;
      let sourceMeta = uploadedSource;

      if (!masterId) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('title', assetTitle.trim());
        if (artistLastName.trim() || artistFirstName.trim()) {
          const artistName = [artistLastName.trim(), artistFirstName.trim()].filter(Boolean).join(', ');
          formData.append('artist_name', artistName);
        }
        if (captureDate) {
          formData.append('capture_date', captureDate);
        }
        if (originalWidth) {
          formData.append('original_width_in', originalWidth);
        }
        if (originalHeight) {
          formData.append('original_height_in', originalHeight);
        }
        if (description.trim()) {
          formData.append('description', description.trim());
        }
        if (copyright.trim()) {
          formData.append('copyright', copyright.trim());
        }
        if (derivativeFile) {
          formData.append('derivative', derivativeFile);
        }

        const result = await api.masters.createWithUpload(formData, (pct) => {
          setUploadProgress(pct);
        });

        const fileMeta = result?.file as {
          object_key?: string;
          content_hash_sha256?: string;
          mime_type?: string;
        } | undefined;
        if (!fileMeta?.object_key || !fileMeta?.content_hash_sha256) {
          throw new Error('Upload succeeded but source file metadata is missing (object_key/content_hash_sha256)');
        }

        masterId = result.master_id;
        setUploadedMasterId(masterId);
        sourceMeta = {
          objectKey: fileMeta.object_key,
          sha256: fileMeta.content_hash_sha256,
          mimeType: fileMeta.mime_type || selectedFile.type || 'image/tiff',
        };
        setUploadedSource(sourceMeta);
        setUploadProgress(null);
      }

      // Step 2: Create capture session with the new master_id
      const body: Record<string, unknown> = {
        master_id: masterId,
        session_type: sessionType,
      };

      if (notes.trim()) body.notes = notes.trim();
      if (colorCalibrationId.trim()) body.color_calibration_id = colorCalibrationId.trim();

      // Only include equipment manifest if at least one field is populated
      const equipmentManifest: Record<string, string> = {};
      if (camera.trim()) equipmentManifest.camera = camera.trim();
      if (lens.trim()) equipmentManifest.lens = lens.trim();
      if (lighting.trim()) equipmentManifest.lighting = lighting.trim();
      if (tripod.trim()) equipmentManifest.tripod = tripod.trim();
      if (colorChecker.trim()) equipmentManifest.color_checker = colorChecker.trim();
      if (Object.keys(equipmentManifest).length > 0) {
        body.equipment_manifest = equipmentManifest;
      }

      const session = await api.capture.create(body);
      // Try to create CMS session and redirect to studio
      try {
        if (!sourceMeta) {
          throw new Error('Missing uploaded source metadata for CMS session bootstrap');
        }
        const cmsSession = await api.cms.createSession({
          asset_id: session.master_id,
          input_object_key: sourceMeta.objectKey,
          input_sha256: sourceMeta.sha256,
          input_mime: sourceMeta.mimeType,
          created_by: 'portal',
        });
        router.push(`/studio/${cmsSession.session_id}`);
      } catch {
        // Fallback to capture detail page if CMS creation fails
        router.push(`/capture/${session.session_id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create asset');
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/capture" className="hover:text-arc-text-1 transition-colors">
          Create Asset
        </Link>
        <span>/</span>
        <span className="text-arc-text-2">New Asset</span>
      </nav>

      <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display mb-6">
        Create New Asset
      </h1>

      {/* Transfer notice from CMS derivative */}
      {transferData && (
        <div className="rounded-[var(--arc-radius-card)] border border-[#00b4d8]/30 bg-[#00b4d8]/10 p-4 mb-6">
          <p className="text-sm font-semibold text-[#00b4d8]">Derivative Transfer</p>
          <p className="text-xs text-arc-text-3 mt-1">
            This asset was transferred from Chroma Master Studio derivative session
            &ldquo;{transferData.label}&rdquo; at {new Date(transferData.timestamp).toLocaleString()}.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ── Artwork: File Upload ──────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Artwork</h2>

          {/* Artist Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div className="space-y-1.5">
              <label htmlFor="artist_last_name" className="block text-sm font-medium text-arc-text-2">
                Artist Last Name
              </label>
              <input
                id="artist_last_name"
                type="text"
                value={artistLastName}
                onChange={(e) => setArtistLastName(e.target.value)}
                placeholder="e.g. Monet"
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="artist_first_name" className="block text-sm font-medium text-arc-text-2">
                Artist First Name
              </label>
              <input
                id="artist_first_name"
                type="text"
                value={artistFirstName}
                onChange={(e) => setArtistFirstName(e.target.value)}
                placeholder="e.g. Claude"
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Title + Date of Capture */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div className="space-y-1.5">
              <label htmlFor="asset_title" className="block text-sm font-medium text-arc-text-2">
                Title <span className="text-arc-danger">*</span>
              </label>
              <input
                id="asset_title"
                type="text"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                required
                placeholder="e.g. Sunset Over the Valley — Series III"
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="capture_date" className="block text-sm font-medium text-arc-text-2">
                Date of Capture
              </label>
              <input
                id="capture_date"
                type="date"
                value={captureDate}
                onChange={(e) => setCaptureDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Original Dimensions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div className="space-y-1.5">
              <label htmlFor="original_width" className="block text-sm font-medium text-arc-text-2">
                Original Width (in)
              </label>
              <input
                id="original_width"
                type="number"
                min={0}
                step={0.25}
                value={originalWidth}
                onChange={(e) => setOriginalWidth(e.target.value)}
                placeholder="e.g. 24"
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="original_height" className="block text-sm font-medium text-arc-text-2">
                Original Height (in)
              </label>
              <input
                id="original_height"
                type="number"
                min={0}
                step={0.25}
                value={originalHeight}
                onChange={(e) => setOriginalHeight(e.target.value)}
                placeholder="e.g. 36"
                className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5 mb-4">
            <label htmlFor="description" className="block text-sm font-medium text-arc-text-2">
              Description
            </label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="Describe the artwork — medium, style, provenance context..."
              className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors resize-none"
            />
            <p className="text-xs text-arc-text-3 text-right">{description.length} / 2000</p>
          </div>

          {/* Copyright */}
          <div className="space-y-1.5 mb-4">
            <label htmlFor="copyright" className="block text-sm font-medium text-arc-text-2">
              Copyright
            </label>
            <input
              id="copyright"
              type="text"
              value={copyright}
              onChange={(e) => setCopyright(e.target.value)}
              maxLength={500}
              placeholder="e.g. &copy; 2026 Artist Name. All rights reserved."
              className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
            />
          </div>

          {/* Master file upload zone */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-arc-text-2">
              Master Asset File <span className="text-arc-danger">*</span>
            </label>

            {uploadProgress !== null ? (
              /* Upload progress bar */
              <div className="p-4 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
                <div className="flex items-center justify-between text-xs text-arc-text-2 mb-2">
                  <span className="truncate max-w-[70%]">Uploading {selectedFile?.name}</span>
                  <span className="font-mono text-arc-gold-1">{uploadProgress}%</span>
                </div>
                <div className="h-2 bg-arc-bg-1 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-arc-gold-1 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            ) : uploadedMasterId ? (
              /* Upload complete — success state */
              <div className="flex items-center gap-3 p-3 bg-arc-success-dim border border-arc-success/25 rounded-[var(--arc-radius-card)]">
                <span className="text-arc-success text-lg shrink-0">&#10003;</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-arc-text-1 truncate">{selectedFile?.name}</p>
                  <p className="text-xs text-arc-success">
                    Asset created &mdash; {uploadedMasterId.slice(0, 8)}...
                  </p>
                </div>
              </div>
            ) : selectedFile ? (
              /* File selected — show info */
              <div className="flex items-center justify-between p-3 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-arc-text-1 truncate">{selectedFile.name}</p>
                  <p className="text-xs text-arc-text-3">
                    {formatFileSize(selectedFile.size)} &mdash; {selectedFile.type || 'unknown type'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  className="ml-3 shrink-0 text-xs font-medium text-arc-danger hover:text-arc-danger/80 transition-colors"
                >
                  Remove
                </button>
              </div>
            ) : (
              /* Drop zone — no file selected */
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-[var(--arc-radius-card)] p-8 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-arc-gold-1 bg-arc-gold-dim'
                    : 'border-arc-border-1 hover:border-arc-gold-border bg-arc-bg-3'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_EXTENSIONS}
                  onChange={handleFileSelect}
                  hidden
                />
                <div className="flex flex-col items-center gap-2">
                  <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 16v-8m0 0l-3 3m3-3l3 3M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1" />
                  </svg>
                  <p className="text-sm font-medium text-arc-text-2">
                    Drag and drop your artwork file here
                  </p>
                  <p className="text-xs text-arc-text-3">
                    or click to browse &mdash; TIFF, PNG, JPEG, PSD, RAW up to 500 MB
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Derivative file upload zone */}
          <div className="space-y-1.5 mt-4">
            <label className="block text-sm font-medium text-arc-text-2">
              Derivative File <span className="text-arc-text-3 font-normal text-xs">(optional)</span>
            </label>
            <p className="text-xs text-arc-text-3 mb-1">
              Attach a derivative version (e.g. print-ready JPEG, watermarked copy, cropped variant).
            </p>

            {derivativeFile ? (
              <div className="flex items-center justify-between p-3 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-arc-text-1 truncate">{derivativeFile.name}</p>
                  <p className="text-xs text-arc-text-3">
                    {formatFileSize(derivativeFile.size)} &mdash; {derivativeFile.type || 'unknown type'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveDerivative}
                  className="ml-3 shrink-0 text-xs font-medium text-arc-danger hover:text-arc-danger/80 transition-colors"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDerivativeDragOver(true); }}
                onDragLeave={() => setIsDerivativeDragOver(false)}
                onDrop={handleDerivativeDrop}
                onClick={() => derivativeInputRef.current?.click()}
                className={`border-2 border-dashed rounded-[var(--arc-radius-card)] p-6 text-center cursor-pointer transition-colors ${
                  isDerivativeDragOver
                    ? 'border-arc-gold-1 bg-arc-gold-dim'
                    : 'border-arc-border-1 hover:border-arc-gold-border bg-arc-bg-3'
                }`}
              >
                <input
                  ref={derivativeInputRef}
                  type="file"
                  accept={ACCEPTED_EXTENSIONS}
                  onChange={handleDerivativeSelect}
                  hidden
                />
                <div className="flex flex-col items-center gap-1.5">
                  <svg className="w-6 h-6 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 16v-8m0 0l-3 3m3-3l3 3M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1" />
                  </svg>
                  <p className="text-xs font-medium text-arc-text-2">
                    Drag derivative file here or click to browse
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ── File Spec Validation ─────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-arc-text-1">File Spec Check</h2>
              <p className="text-xs text-arc-text-3 mt-0.5">
                Optional — validate ICC profile, resolution, and bit depth before intake.
              </p>
            </div>
            {validationResult && (
              <StatusBadge status={validationResult.overall_status} />
            )}
          </div>

          {/* Detected file metadata (from transfer or future auto-detect) */}
          {(masterMeta || derivMeta) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {masterMeta && (
                <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-3 p-3 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#00b4d8]">Master Source</p>
                  <div className="space-y-0.5 text-xs text-arc-text-2">
                    <p><span className="text-arc-text-3">Dimensions:</span> {masterMeta.pixelWidth} &times; {masterMeta.pixelHeight} px</p>
                    <p><span className="text-arc-text-3">Bit Depth:</span> {masterMeta.bitDepth}-bit</p>
                    <p><span className="text-arc-text-3">ICC Profile:</span> {masterMeta.iccProfile}</p>
                    {masterMeta.dpi && <p><span className="text-arc-text-3">DPI:</span> {masterMeta.dpi}</p>}
                    <p><span className="text-arc-text-3">Format:</span> {masterMeta.format.toUpperCase()}</p>
                  </div>
                </div>
              )}
              {derivMeta && (
                <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-3 p-3 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#00b4d8]">Derivative</p>
                  <div className="space-y-0.5 text-xs text-arc-text-2">
                    <p><span className="text-arc-text-3">Dimensions:</span> {derivMeta.pixelWidth} &times; {derivMeta.pixelHeight} px</p>
                    <p><span className="text-arc-text-3">Bit Depth:</span> {derivMeta.bitDepth}-bit</p>
                    <p><span className="text-arc-text-3">ICC Profile:</span> {derivMeta.iccProfile}</p>
                    {derivMeta.dpi && <p><span className="text-arc-text-3">DPI:</span> {derivMeta.dpi}</p>}
                    <p><span className="text-arc-text-3">Format:</span> {derivMeta.format.toUpperCase()}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Manual spec fields — hidden when metadata is auto-detected from transfer */}
          {!(masterMeta || derivMeta) && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                {/* Pixel dimensions */}
                <div className="space-y-1">
                  <label htmlFor="spec_pixel_w" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    Pixel Width
                  </label>
                  <input
                    id="spec_pixel_w"
                    type="number"
                    min={1}
                    value={specPixelW}
                    onChange={(e) => { setSpecPixelW(e.target.value); setValidationResult(null); }}
                    placeholder="e.g. 8000"
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="spec_pixel_h" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    Pixel Height
                  </label>
                  <input
                    id="spec_pixel_h"
                    type="number"
                    min={1}
                    value={specPixelH}
                    onChange={(e) => { setSpecPixelH(e.target.value); setValidationResult(null); }}
                    placeholder="e.g. 5500"
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  />
                </div>

                {/* Bit depth */}
                <div className="space-y-1">
                  <label htmlFor="spec_bit_depth" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    Bit Depth
                  </label>
                  <select
                    id="spec_bit_depth"
                    value={specBitDepth}
                    onChange={(e) => { setSpecBitDepth(e.target.value); setValidationResult(null); }}
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  >
                    <option value="16">16-bit (required)</option>
                    <option value="8">8-bit (conditional)</option>
                    <option value="32">32-bit float</option>
                  </select>
                </div>

                {/* ICC Profile */}
                <div className="space-y-1">
                  <label htmlFor="spec_icc" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    ICC Profile
                  </label>
                  <select
                    id="spec_icc"
                    value={specIcc}
                    onChange={(e) => { setSpecIcc(e.target.value); setValidationResult(null); }}
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  >
                    <option value="Adobe RGB (1998)">Adobe RGB (1998) — required</option>
                    <option value="sRGB">sRGB — conditional</option>
                    <option value="ProPhoto RGB">ProPhoto RGB — conditional</option>
                    <option value="CMYK">CMYK — fail</option>
                    <option value="missing">Missing / untagged — fail</option>
                    <option value="other">Other / custom</option>
                  </select>
                </div>

                {/* File format */}
                <div className="space-y-1">
                  <label htmlFor="spec_format" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    File Format
                  </label>
                  <select
                    id="spec_format"
                    value={specFileFormat}
                    onChange={(e) => { setSpecFileFormat(e.target.value); setValidationResult(null); }}
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  >
                    <option value="tif">TIFF</option>
                    <option value="tiff">TIFF (.tiff)</option>
                    <option value="jpg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="raw">RAW</option>
                    <option value="psd">PSD</option>
                  </select>
                </div>

                {/* Border preset */}
                <div className="space-y-1">
                  <label htmlFor="spec_border" className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                    Border Preset
                  </label>
                  <select
                    id="spec_border"
                    value={specBorder}
                    onChange={(e) => { setSpecBorder(e.target.value as typeof specBorder); setValidationResult(null); }}
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                  >
                    <option value="B0">B0 — Borderless</option>
                    <option value="B1">B1 — 1″ Gallery border</option>
                    <option value="B2">B2 — 2″ Exhibit border</option>
                    <option value="CUSTOM">Custom</option>
                  </select>
                </div>
              </div>

              {/* Print size context (optional) */}
              <div className="p-3 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1 mb-4">
                <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider mb-3">
                  Print Size Context <span className="normal-case font-normal">(optional — enables PPI check)</span>
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="spec_print_w" className="block text-[0.6875rem] text-arc-text-3">
                      Print Width (inches)
                    </label>
                    <input
                      id="spec_print_w"
                      type="number"
                      min={1}
                      step={0.5}
                      value={specPrintW}
                      onChange={(e) => { setSpecPrintW(e.target.value); setValidationResult(null); }}
                      placeholder="e.g. 24"
                      className="w-full px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="spec_print_h" className="block text-[0.6875rem] text-arc-text-3">
                      Print Height (inches)
                    </label>
                    <input
                      id="spec_print_h"
                      type="number"
                      min={1}
                      step={0.5}
                      value={specPrintH}
                      onChange={(e) => { setSpecPrintH(e.target.value); setValidationResult(null); }}
                      placeholder="e.g. 16"
                      className="w-full px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* Validate button */}
              <button
                type="button"
                onClick={handleValidateSpec}
                disabled={!canValidate || isValidating}
                className="w-full py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] border border-arc-gold-border text-arc-gold-1 bg-arc-gold-dim hover:bg-arc-gold-dim/80 disabled:opacity-40 transition-colors"
              >
                {isValidating ? 'Checking spec...' : 'Validate File Spec'}
              </button>

              {!canValidate && (
                <p className="text-xs text-arc-text-3 mt-2 text-center">
                  Select a file and enter pixel dimensions to validate.
                </p>
              )}
            </>
          )}

          {/* Validation error */}
          {validationError && (
            <div className="mt-3 px-3 py-2 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-xs text-arc-danger">
              {validationError}
            </div>
          )}

          {/* Validation result */}
          {validationResult && (
            <div className="mt-4">
              <SpecValidationPanel result={validationResult} />
            </div>
          )}
        </section>

        {/* ── Session Type ────────────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Session Type</h2>

          <div className="space-y-3">
            {SESSION_TYPES.map((type) => (
              <label
                key={type.value}
                className={`flex items-start gap-3 p-3.5 rounded-[var(--arc-radius-card)] border cursor-pointer transition-colors ${
                  sessionType === type.value
                    ? 'bg-arc-gold-dim border-arc-gold-border'
                    : 'bg-arc-bg-3 border-arc-border-1 hover:border-arc-border-2'
                }`}
              >
                <input
                  type="radio"
                  name="session_type"
                  value={type.value}
                  checked={sessionType === type.value}
                  onChange={() => setSessionType(type.value)}
                  className="mt-0.5 accent-[var(--arc-gold-1)]"
                />
                <div>
                  <p className={`text-sm font-medium ${sessionType === type.value ? 'text-arc-gold-1' : 'text-arc-text-1'}`}>
                    {type.label}
                  </p>
                  <p className="text-xs text-arc-text-3 mt-0.5">{type.description}</p>
                </div>
              </label>
            ))}
          </div>
        </section>

        {/* ── Equipment Manifest ──────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-1">Equipment Manifest</h2>
          <p className="text-xs text-arc-text-3 mb-4">Optional — document the equipment used for provenance records.</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <EquipmentField
              label="Camera"
              id="camera"
              value={camera}
              onChange={setCamera}
              placeholder="e.g. Phase One IQ4 150MP"
            />
            <EquipmentField
              label="Lens"
              id="lens"
              value={lens}
              onChange={setLens}
              placeholder="e.g. Schneider 80mm LS"
            />
            <EquipmentField
              label="Lighting"
              id="lighting"
              value={lighting}
              onChange={setLighting}
              placeholder="e.g. LED 5500K diffused"
            />
            <EquipmentField
              label="Tripod / Mount"
              id="tripod"
              value={tripod}
              onChange={setTripod}
              placeholder="e.g. Gitzo GT5543LS"
            />
            <EquipmentField
              label="Color Checker"
              id="color_checker"
              value={colorChecker}
              onChange={setColorChecker}
              placeholder="e.g. X-Rite ColorChecker Passport"
            />
            <EquipmentField
              label="Color Calibration ID"
              id="color_calibration_id"
              value={colorCalibrationId}
              onChange={setColorCalibrationId}
              placeholder="e.g. CAL-2026-001"
            />
          </div>
        </section>

        {/* ── Notes ──────────────────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Notes</h2>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={5000}
            rows={4}
            placeholder="Describe any special considerations, conditions, or instructions for this capture session..."
            className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors resize-none"
          />
          <p className="text-xs text-arc-text-3 mt-1 text-right">{notes.length} / 5000</p>
        </section>

        {/* ── Error ──────────────────────────────────── */}
        {error && (
          <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
            {error}
          </div>
        )}

        {/* ── Actions ────────────────────────────────── */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={isSubmitting || !selectedFile || !assetTitle.trim() || (validationResult?.overall_status === 'FAIL')}
            className="flex-1 py-3 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
          >
            {isSubmitting
              ? uploadProgress !== null
                ? `Uploading... ${uploadProgress}%`
                : uploadedMasterId
                  ? 'Creating Session...'
                  : 'Uploading...'
              : 'Create Asset & Session'}
          </button>
          <Link
            href="/capture"
            className="px-6 py-3 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors text-center"
          >
            Cancel
          </Link>
        </div>

        {validationResult?.overall_status === 'FAIL' && (
          <p className="text-xs text-arc-danger text-center -mt-3">
            Resolve all failing spec checks before creating the session.
          </p>
        )}
      </form>
    </div>
  );
}
