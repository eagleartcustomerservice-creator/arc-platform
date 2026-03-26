'use client';

import { useState, useRef, useCallback } from 'react';

interface UploadedFile {
  name: string;
  dataUrl: string;
  file: File;
}

interface UploadTabProps {
  onAddImage: (file: File) => void;
}

const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'];

export default function UploadTab({ onAddImage }: UploadTabProps) {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(
    (file: File) => {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        alert('Unsupported file type. Please use JPEG, PNG, SVG, or WebP.');
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        alert('File exceeds 25 MB limit.');
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        setUploadedFiles((prev) => [...prev, { name: file.name, dataUrl, file }]);
        onAddImage(file);
      };
      reader.readAsDataURL(file);
    },
    [onAddImage],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const files = Array.from(e.dataTransfer.files);
      files.forEach(processFile);
    },
    [processFile],
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      files.forEach(processFile);
      // Reset so the same file can be re-selected
      e.target.value = '';
    },
    [processFile],
  );

  const handleDelete = useCallback((index: number) => {
    setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleThumbnailClick = useCallback(
    (uf: UploadedFile) => {
      onAddImage(uf.file);
    },
    [onAddImage],
  );

  return (
    <div className="space-y-4">
      {/* Drag-and-drop zone */}
      <div
        role="button"
        tabIndex={0}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
          dragOver ? 'border-[#f77f00] bg-[#f77f00]/10' : 'border-arc-border-1 bg-arc-bg-3/50 hover:border-[#f77f00]/40'
        }`}
      >
        <svg
          className="mx-auto mb-2 text-arc-text-3"
          width="32"
          height="32"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z"
          />
        </svg>
        <p className="text-sm font-medium text-arc-text-2">Drop images here or click to browse</p>
        <p className="text-xs text-arc-text-3 mt-1">JPEG, PNG, SVG, WebP &mdash; max 25 MB</p>
      </div>

      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Add Image button */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="w-full py-2 px-4 rounded-lg border border-arc-border-2 text-arc-text-2 text-sm font-semibold hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
      >
        Add Image
      </button>

      {/* Thumbnail library */}
      {uploadedFiles.length > 0 && (
        <div>
          <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">
            Uploaded ({uploadedFiles.length})
          </p>
          <div className="grid grid-cols-3 gap-2">
            {uploadedFiles.map((uf, i) => (
              <div
                key={`${uf.name}-${i}`}
                className="relative group aspect-square rounded-lg overflow-hidden border border-arc-border-1 cursor-pointer hover:border-[#f77f00] transition-colors"
                onClick={() => handleThumbnailClick(uf)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleThumbnailClick(uf);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={uf.dataUrl}
                  alt={uf.name}
                  className="w-full h-full object-cover"
                />
                {/* Delete button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(i);
                  }}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label={`Remove ${uf.name}`}
                >
                  &times;
                </button>
                {/* File name */}
                <div className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[10px] px-1 py-0.5 truncate">
                  {uf.name}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
