'use client';

/**
 * UploadZone — Drag-and-drop file upload with dimension detection
 *
 * Matches Chroma upload pattern: rounded-xl border-dashed with orange highlights.
 */

import { useRef, useState, useCallback } from 'react';
import { Card } from '../Card';

export interface UploadedFile {
  file: File;
  preview: string;
  width: number;
  height: number;
}

interface UploadZoneProps {
  onFile: (f: UploadedFile) => void;
  current?: UploadedFile | null;
}

export function UploadZone({ onFile, current }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  const processFile = useCallback(
    (file: File) => {
      setError('');
      if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
        setError('Please upload an image (TIFF, JPEG, PNG, PSD) or PDF.');
        return;
      }
      if (file.size > 500 * 1024 * 1024) {
        setError('File exceeds 500 MB limit.');
        return;
      }

      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        onFile({ file, preview: url, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => {
        // Non-image (e.g. PDF) — use placeholder dimensions
        onFile({ file, preview: url, width: 0, height: 0 });
      };
      img.src = url;
    },
    [onFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
        Upload Your File
      </h3>

      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`rounded-xl border-2 border-dashed p-12 text-center cursor-pointer transition-all ${
          dragging
            ? 'border-[#f77f00] bg-[#f77f00]/5'
            : 'border-arc-border-2 hover:border-[#f77f00]/40 hover:bg-arc-bg-3/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.pdf,.tiff,.tif,.psd"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) processFile(file);
          }}
        />

        <svg
          className="mx-auto h-10 w-10 text-arc-text-3"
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

        <p className="mt-3 text-sm font-medium text-arc-text-1">
          Drop your file here or{' '}
          <span className="text-[#f77f00]">browse</span>
        </p>
        <p className="mt-1 text-xs text-arc-text-3">
          TIFF, PSD, JPEG, PNG, PDF — up to 500 MB
        </p>
      </div>

      {error && (
        <p className="text-xs text-red-400">{error}</p>
      )}

      {/* Preview */}
      {current && (
        <Card>
          <div className="flex items-center gap-4">
            {current.file.type.startsWith('image/') ? (

              <img
                src={current.preview}
                alt="Preview"
                className="h-16 w-16 rounded-lg object-cover border border-arc-border-1"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-arc-bg-3 border border-arc-border-1">
                <span className="text-xs font-mono text-arc-text-3">PDF</span>
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-arc-text-1 truncate">{current.file.name}</p>
              <p className="text-xs text-arc-text-3">
                {(current.file.size / 1024 / 1024).toFixed(1)} MB
                {current.width > 0 && ` · ${current.width} × ${current.height} px`}
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                URL.revokeObjectURL(current.preview);
                onFile(null as unknown as UploadedFile);
              }}
              className="rounded-lg p-1.5 text-arc-text-3 hover:text-red-400 hover:bg-red-400/10 transition-colors"
              aria-label="Remove file"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
