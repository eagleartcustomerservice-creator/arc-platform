'use client';

import { useRef, useState, useCallback } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';

interface MergeThumbnail {
  id: string;
  file: File;
  name: string;
  previewUrl: string;
  sizeBytes: number;
}

interface MergeResult {
  merge_id: string;
  file_name: string;
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;
  download_url: string;
  alignment: {
    offset_x: number;
    offset_y: number;
    rotation_deg: number;
    confidence: number;
  };
}

type MergeStage = 'idle' | 'uploading' | 'aligning' | 'blending' | 'encoding' | 'done' | 'error';

interface PhotomergePanelProps {
  onMergeComplete?: (downloadUrl: string, fileName: string) => void;
  onClose?: () => void;
}

export function PhotomergePanel({ onMergeComplete, onClose }: PhotomergePanelProps) {
  const [thumbnails, setThumbnails] = useState<MergeThumbnail[]>([]);
  const [selectedPair, setSelectedPair] = useState<[string, string] | null>(null);
  const [positionHint, setPositionHint] = useState<'left-right' | 'top-bottom' | 'auto'>('auto');
  const [mergeStage, setMergeStage] = useState<MergeStage>('idle');
  const [mergeResult, setMergeResult] = useState<MergeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddFiles = useCallback((files: FileList | File[]) => {
    const newThumbs: MergeThumbnail[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['tif', 'tiff', 'png', 'jpg', 'jpeg'].includes(ext)) continue;
      newThumbs.push({
        id: `thumb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        sizeBytes: file.size,
      });
    }
    setThumbnails((prev) => [...prev, ...newThumbs]);
  }, []);

  const handleThumbnailClick = useCallback((id: string) => {
    setSelectedPair((prev) => {
      if (!prev) return [id, ''];
      if (prev[0] === id) return null;
      if (!prev[1]) return [prev[0], id];
      return [id, ''];
    });
  }, []);

  const handleRemoveThumbnail = useCallback((id: string) => {
    setThumbnails((prev) => {
      const t = prev.find((th) => th.id === id);
      if (t?.previewUrl) URL.revokeObjectURL(t.previewUrl);
      return prev.filter((th) => th.id !== id);
    });
    setSelectedPair((prev) => {
      if (!prev) return null;
      if (prev[0] === id || prev[1] === id) return null;
      return prev;
    });
  }, []);

  const handleMergePair = useCallback(async () => {
    if (!selectedPair || !selectedPair[0] || !selectedPair[1]) return;
    const thumbA = thumbnails.find((t) => t.id === selectedPair[0]);
    const thumbB = thumbnails.find((t) => t.id === selectedPair[1]);
    if (!thumbA || !thumbB) return;

    setError(null);
    setMergeStage('uploading');

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
      if (token) configureApi({ accessToken: token });

      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
      const formData = new FormData();
      formData.append('imageA', thumbA.file);
      formData.append('imageB', thumbB.file);
      formData.append('position_hint', positionHint);
      formData.append('overlap_pct', '25');

      setMergeStage('aligning');

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${baseUrl}/v1/cms/merge`, {
        method: 'POST',
        body: formData,
        headers,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as any).reason || `Server error ${res.status}`);
      }

      setMergeStage('encoding');
      const body = await res.json();

      if (!(body as any).ok) throw new Error((body as any).reason || 'Merge failed');

      const result = (body as any).data as MergeResult;
      setMergeResult(result);
      setMergeStage('done');

      setThumbnails((prev) => [
        ...prev,
        {
          id: `merged_${result.merge_id}`,
          file: new File([], result.file_name),
          name: result.file_name,
          previewUrl: '',
          sizeBytes: result.bytes,
        },
      ]);

      setSelectedPair(null);
      onMergeComplete?.(`${baseUrl}${result.download_url}`, result.file_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Merge failed');
      setMergeStage('error');
    }
  }, [selectedPair, thumbnails, positionHint, onMergeComplete]);

  const canMerge = selectedPair && selectedPair[0] && selectedPair[1] && (mergeStage === 'idle' || mergeStage === 'done' || mergeStage === 'error');

  const stageLabels: Record<MergeStage, string> = {
    idle: '',
    uploading: 'Uploading images...',
    aligning: 'Detecting alignment...',
    blending: 'Blending...',
    encoding: 'Encoding result...',
    done: 'Merge complete',
    error: 'Merge failed',
  };

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-arc-text-1">Photomerge</h2>
        {onClose && (
          <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 text-xs transition-colors">Close</button>
        )}
      </div>

      <p className="text-[10px] text-arc-text-3">
        Select two captures to merge. Work in pairs — merge two, then merge the result with the next.
      </p>

      {/* File input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".tif,.tiff,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => e.target.files && handleAddFiles(e.target.files)}
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        className="w-full rounded-lg border border-dashed border-arc-border-1 bg-arc-bg-3 px-3 py-3 text-xs text-arc-text-3 hover:border-arc-gold-border/40 hover:text-arc-text-1 transition-colors"
      >
        + Add Captures
      </button>

      {/* Thumbnails */}
      {thumbnails.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {thumbnails.map((t) => {
            const isSelected = selectedPair?.includes(t.id);
            const selIndex = selectedPair?.[0] === t.id ? 1 : selectedPair?.[1] === t.id ? 2 : 0;
            return (
              <div key={t.id} className="relative group">
                <button
                  onClick={() => handleThumbnailClick(t.id)}
                  className={`relative rounded-lg border-2 p-0.5 transition-all ${
                    isSelected
                      ? 'border-arc-gold-1 ring-1 ring-arc-gold-1/30'
                      : 'border-arc-border-1 hover:border-arc-gold-border/40'
                  }`}
                >
                  {t.previewUrl ? (
                    <img src={t.previewUrl} alt={t.name} className="w-16 h-16 object-cover rounded" />
                  ) : (
                    <div className="w-16 h-16 rounded bg-arc-bg-3 flex items-center justify-center text-[9px] text-arc-text-3 font-mono">{t.name.slice(0, 10)}</div>
                  )}
                  {selIndex > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-arc-gold-1 text-arc-black text-[9px] font-bold flex items-center justify-center">
                      {selIndex}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => handleRemoveThumbnail(t.id)}
                  className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-arc-danger text-white text-[9px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Remove"
                >
                  x
                </button>
                <p className="text-[8px] text-arc-text-3 truncate w-16 mt-0.5 text-center">{t.name}</p>
                <p className="text-[7px] text-arc-text-3/60 text-center">{(t.sizeBytes / 1024 / 1024).toFixed(0)}MB</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Position hint */}
      {thumbnails.length >= 2 && (
        <div className="space-y-1">
          <label className="text-[10px] text-arc-text-3">Layout Direction</label>
          <div className="flex gap-1">
            {(['auto', 'left-right', 'top-bottom'] as const).map((h) => (
              <button
                key={h}
                onClick={() => setPositionHint(h)}
                className={`flex-1 px-2 py-1.5 text-[10px] rounded-[var(--arc-radius-button)] font-medium transition-colors ${
                  positionHint === h
                    ? 'bg-arc-gold-1 text-arc-black'
                    : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                }`}
              >
                {h === 'auto' ? 'Auto' : h === 'left-right' ? 'L \u2192 R' : 'T \u2192 B'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Merge button */}
      {thumbnails.length >= 2 && (
        <button
          onClick={handleMergePair}
          disabled={!canMerge}
          className="w-full rounded-lg bg-arc-gold-1 text-arc-black py-2.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-arc-gold-1/90 transition-colors"
        >
          {mergeStage !== 'idle' && mergeStage !== 'done' && mergeStage !== 'error'
            ? stageLabels[mergeStage]
            : 'Merge Selected Pair'}
        </button>
      )}

      {/* Progress */}
      {mergeStage !== 'idle' && mergeStage !== 'done' && mergeStage !== 'error' && (
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-arc-gold-1 border-t-transparent" />
          <span className="text-[10px] text-arc-text-3">{stageLabels[mergeStage]}</span>
        </div>
      )}

      {/* Result */}
      {mergeResult && mergeStage === 'done' && (
        <div className="rounded-lg border border-arc-success/30 bg-arc-success/5 p-3 space-y-1">
          <p className="text-xs text-arc-success font-medium">{mergeResult.file_name} created</p>
          <p className="text-[10px] text-arc-text-3">
            {mergeResult.width.toLocaleString()} &times; {mergeResult.height.toLocaleString()}px &mdash; {(mergeResult.bytes / 1024 / 1024).toFixed(1)}MB
          </p>
          <p className="text-[10px] text-arc-text-3">
            Alignment confidence: {(mergeResult.alignment.confidence * 100).toFixed(0)}%
          </p>
        </div>
      )}

      {/* Low confidence warning */}
      {mergeResult && mergeResult.alignment.confidence < 0.7 && mergeStage === 'done' && (
        <div className="rounded-lg border border-arc-warning/30 bg-arc-warning/5 p-2">
          <p className="text-[10px] text-arc-warning">
            Low alignment confidence ({(mergeResult.alignment.confidence * 100).toFixed(0)}%).
            The images may not overlap enough or may be from different captures.
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-arc-danger/30 bg-arc-danger/5 p-2">
          <p className="text-[10px] text-arc-danger">{error}</p>
          <button onClick={() => { setError(null); setMergeStage('idle'); }} className="text-[10px] text-arc-text-3 hover:text-arc-text-1 mt-1 transition-colors">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
