'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { setDraft, type AssetMeta, type PreflightCheck } from '../../lib/orderDraft';
import { OrderStepper } from '../../components/OrderStepper';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/** Ensure a guest customer record exists, return its ID */
async function ensureGuestCustomer(): Promise<string> {
  const existing = sessionStorage.getItem('eagle_customer_id');
  if (existing && existing !== 'guest') return existing;
  try {
    const res = await fetch(`${API}/v1/eagle/customer/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'guest@eagle.local', full_name: 'Guest Customer' }),
    });
    const json = await res.json();
    const id = json?.data?.customer?.id;
    if (id) {
      sessionStorage.setItem('eagle_customer_id', id);
      return id;
    }
  } catch { /* best-effort */ }
  return 'guest';
}

type UploadStatus = 'idle' | 'uploading' | 'preflight' | 'done' | 'error';

interface UploadEntry {
  file: File;
  status: UploadStatus;
  progress: number;
  error?: string;
  asset?: AssetMeta;
  preflight?: { status: string; checks: PreflightCheck[] };
}

function formatSize(bytes: number): string {
  if (bytes > 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes > 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}

function PreflightBadge({ check }: { check: PreflightCheck }) {
  const colors: Record<string, string> = {
    info:    'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    warning: 'bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/20',
    error:   'bg-red-500/10 text-red-400 border-red-500/20',
  };
  const cls = check.passed ? colors.info : (colors[check.severity] ?? colors.warning);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${cls}`}>
      {check.passed ? '\u2713' : check.severity === 'error' ? '\u2715' : '\u26a0'} {check.message}
    </span>
  );
}

export default function UploadPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { ensureGuestCustomer(); }, []);

  const updateEntry = useCallback((name: string, patch: Partial<UploadEntry>) => {
    setEntries((prev) => prev.map((e) => e.file.name === name ? { ...e, ...patch } : e));
  }, []);

  const uploadFile = useCallback(async (file: File) => {
    setEntries((prev) => [...prev, { file, status: 'uploading', progress: 0 }]);

    const formData = new FormData();
    formData.append('file', file);
    const customerId = await ensureGuestCustomer();
    formData.append('customer_id', customerId);

    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API}/v1/eagle/customer/assets/upload`);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) updateEntry(file.name, { progress: Math.round((e.loaded / e.total) * 100) });
        };
        xhr.upload.onload = () => updateEntry(file.name, { status: 'preflight', progress: 100 });
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const json = JSON.parse(xhr.responseText);
              const data = json?.data ?? json;
              const asset: AssetMeta = data?.asset ?? data;
              const preflight = data?.preflight ?? { status: asset?.preflight_status ?? 'passed', checks: [] };
              setDraft({ asset_id: asset.id, asset });
              updateEntry(file.name, { status: 'done', progress: 100, asset, preflight });
              resolve();
            } catch { reject(new Error('Invalid server response')); }
          } else {
            try { const j = JSON.parse(xhr.responseText); reject(new Error(j?.reason || j?.error || `Upload failed (${xhr.status})`)); }
            catch { reject(new Error(`Upload failed (${xhr.status})`)); }
          }
        };
        xhr.onerror = () => reject(new Error('Network error'));
        xhr.send(formData);
      });
    } catch (err: any) { updateEntry(file.name, { status: 'error', error: err.message }); }
  }, [updateEntry]);

  const handleDrop = (e: React.DragEvent) => { e.preventDefault(); setDragOver(false); Array.from(e.dataTransfer.files).forEach(uploadFile); };
  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => { Array.from(e.target.files ?? []).forEach(uploadFile); e.target.value = ''; };
  const doneEntries = entries.filter((e) => e.status === 'done');
  const firstAsset = doneEntries[0]?.asset;

  return (
    <div className="space-y-6">
      <OrderStepper current="upload" />
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Upload Files</h1>
        <p className="text-sm text-arc-text-3 mt-1">Drag and drop your high-resolution images. We support TIFF, PSD, PNG, and JPEG.</p>
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`relative rounded-xl border-2 border-dashed p-12 text-center cursor-pointer transition-all duration-200 ${dragOver ? 'border-[#f77f00] bg-[#f77f00]/5' : 'border-arc-border-2 bg-arc-bg-1 hover:bg-arc-bg-2'}`}
      >
        <input ref={inputRef} type="file" multiple accept=".tiff,.tif,.psd,.png,.jpg,.jpeg" className="hidden" onChange={handleSelect} />

        <div className="text-sm text-arc-text-2 mb-1">Drop files here, or <span className="text-[#f77f00]">browse</span></div>
        <div className="text-xs text-arc-text-3">TIFF, PSD, PNG, JPEG — Up to 2 GB per file — Minimum 300 DPI recommended</div>
      </div>
      {entries.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-arc-text-2">Uploads ({entries.length})</h2>
          {entries.map((entry, i) => (
            <div key={i} className="rounded-lg border border-arc-border-1 bg-arc-bg-2 p-4">
              <div className="flex items-start justify-between mb-2 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-sm text-arc-text-1 font-medium truncate">{entry.file.name}</span>
                  <span className="text-xs text-arc-text-3 shrink-0">{formatSize(entry.file.size)}</span>
                </div>
                <div className="shrink-0 text-right">
                  {entry.status === 'uploading' && <span className="text-xs text-blue-400">Uploading {entry.progress}%…</span>}
                  {entry.status === 'preflight' && <span className="text-xs text-[#f77f00] animate-pulse">Analysing…</span>}
                  {entry.status === 'done' && entry.preflight?.status === 'passed' && <span className="text-xs text-emerald-400">✓ Preflight passed</span>}
                  {entry.status === 'done' && entry.preflight?.status === 'warnings' && <span className="text-xs text-[#f77f00]">⚠ Warnings</span>}
                  {entry.status === 'done' && entry.preflight?.status === 'failed' && <span className="text-xs text-red-400">✕ Failed</span>}
                  {entry.status === 'error' && <span className="text-xs text-red-400">✕ {entry.error}</span>}
                </div>
              </div>
              {(entry.status === 'uploading' || entry.status === 'preflight') && (
                <div className="h-1 rounded-full bg-arc-bg-3 overflow-hidden mb-3">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${entry.status === 'preflight' ? 'bg-[#f77f00] animate-pulse w-full' : 'bg-blue-500'}`}
                    style={entry.status === 'uploading' ? { width: `${entry.progress}%` } : undefined}
                  />
                </div>
              )}
              {entry.status === 'done' && entry.asset && (
                <div className="mt-2 space-y-2">
                  <div className="text-xs text-arc-text-3">
                    {entry.asset.width_px} × {entry.asset.height_px} px
                    {entry.asset.dpi ? ` · ${entry.asset.dpi} DPI` : ''}
                    {entry.asset.color_space ? ` · ${entry.asset.color_space}` : ''}
                    {entry.asset.bit_depth ? ` · ${entry.asset.bit_depth}-bit` : ''}
                  </div>
                  {entry.preflight?.checks && entry.preflight.checks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {entry.preflight.checks.map((c, ci) => <PreflightBadge key={ci} check={c} />)}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          {doneEntries.length > 0 && (
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => { if (firstAsset) setDraft({ asset_id: firstAsset.id, asset: firstAsset }); router.push('/build'); }}
                className="px-5 py-2.5 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-medium transition-colors"
              >Build Print →</button>
              <Link href="/assets" className="px-5 py-2.5 rounded-lg border border-arc-border-2 text-arc-text-2 hover:text-arc-text-1 text-sm transition-all">View in Library</Link>
            </div>
          )}
        </div>
      )}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Recommended Specifications</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          {[['Resolution','300+ DPI at print size'],['Color Space','AdobeRGB or ProPhoto RGB'],['Bit Depth','16-bit preferred'],['Format','TIFF (uncompressed) preferred']].map(([k,v]) => (
            <div key={k}><div className="text-arc-text-3 mb-0.5">{k}</div><div className="text-arc-text-2">{v}</div></div>
          ))}
        </div>
      </div>
    </div>
  );
}
