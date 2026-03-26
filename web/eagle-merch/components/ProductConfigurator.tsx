'use client';

import { useRef, useState } from 'react';

/* ── Types ──────────────────────────────────────────────────────── */

interface ProductSize {
  size_code: string;
  label: string;
  price_cents: number;
}

interface ProductData {
  template_id: string;
  name: string;
  description?: string;
  product_type: string;
  category: string;
  material_name?: string;
  print_area_width?: number;
  print_area_height?: number;
  sizes: ProductSize[];
}

interface ProductConfiguratorProps {
  product: ProductData;
  uploadedImage: string | null;
  setUploadedImage: (url: string | null) => void;
  selectedSize: string;
  setSelectedSize: (size: string) => void;
  placementMode: 'fit' | 'fill';
  setPlacementMode: (mode: 'fit' | 'fill') => void;
  quantity: number;
  setQuantity: (q: number) => void;
  onAddToCart: () => void;
}

/* ── Helpers ─────────────────────────────────────────────────────── */

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'];
const ACCEPTED_EXT = '.jpg,.jpeg,.png,.svg,.webp';

function humanFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ── Component ───────────────────────────────────────────────────── */

export function ProductConfigurator({
  product,
  uploadedImage,
  setUploadedImage,
  selectedSize,
  setSelectedSize,
  placementMode,
  setPlacementMode,
  quantity,
  setQuantity,
  onAddToCart,
}: ProductConfiguratorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number>(0);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const isNovelty = product.product_type !== 'garment';
  const sizes = product.sizes;
  const currentSize = sizes.find(s => s.size_code === selectedSize) ?? sizes[0];
  const unitPriceCents = currentSize?.price_cents ?? 0;
  const totalCents = unitPriceCents * quantity;

  /* File upload handler */
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      alert('Please upload a JPEG, PNG, SVG, or WebP image.');
      return;
    }
    setFileName(file.name);
    setFileSize(file.size);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-6">
      {/* Title + description */}
      <div>
        <h2 className="text-xl font-semibold text-arc-text-1">{product.name}</h2>
        {product.description && (
          <p className="mt-1 text-sm text-arc-text-3">{product.description}</p>
        )}
      </div>

      {/* Size selector */}
      <div>
        <h3 className="text-sm font-medium text-arc-text-2 mb-2">Size</h3>
        <div className="flex flex-wrap gap-2">
          {isNovelty && sizes.length <= 1 ? (
            <button
              className="px-4 py-2 rounded-lg text-sm font-medium border bg-[#f77f00]/10 border-[#f77f00]/40 text-[#f77f00]"
            >
              One Size
            </button>
          ) : (
            sizes.map((s) => (
              <button
                key={s.size_code}
                onClick={() => setSelectedSize(s.size_code)}
                className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
                  selectedSize === s.size_code
                    ? 'bg-[#f77f00]/10 border-[#f77f00]/40 text-[#f77f00]'
                    : 'bg-arc-bg-1 border-arc-border-1 text-arc-text-3 hover:border-arc-border-1'
                }`}
              >
                {s.label}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Upload zone */}
      <div>
        <h3 className="text-sm font-medium text-arc-text-2 mb-2">Design Upload</h3>
        {!uploadedImage ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full border-2 border-dashed border-arc-border-1 rounded-xl p-8 text-center cursor-pointer hover:border-[#f77f00] transition-colors"
          >
            <svg
              className="mx-auto mb-3"
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9ca3af"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 14.899A7 7 0 1115.71 8h1.79a4.5 4.5 0 012.5 8.242" />
              <path d="M12 12v9" />
              <path d="M16 16l-4-4-4 4" />
            </svg>
            <p className="text-sm text-arc-text-3">Click to upload your design</p>
            <p className="text-xs text-arc-text-3 mt-1">JPEG, PNG, SVG, or WebP</p>
          </button>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-arc-border-1 bg-arc-bg-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-arc-text-2 font-medium truncate">{fileName}</p>
              <p className="text-xs text-arc-text-3">{humanFileSize(fileSize)}</p>
            </div>
            <button
              onClick={() => {
                setUploadedImage(null);
                setFileName(null);
                setFileSize(0);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="text-sm font-medium text-[#f77f00] shrink-0"
            >
              Change
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_EXT}
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Placement mode: Fit / Fill */}
      <div>
        <h3 className="text-sm font-medium text-arc-text-2 mb-2">Placement</h3>
        <div className="inline-flex rounded-lg border border-arc-border-1 overflow-hidden">
          {(['fit', 'fill'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setPlacementMode(mode)}
              className={`px-5 py-2 text-sm font-medium transition-all ${
                placementMode === mode
                  ? 'bg-[#f77f00]/10 text-[#f77f00]'
                  : 'bg-arc-bg-1 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {mode === 'fit' ? 'Fit' : 'Fill'}
            </button>
          ))}
        </div>
        <p className="text-xs text-arc-text-3 mt-1">
          {placementMode === 'fit'
            ? 'Entire design visible, may show background.'
            : 'Design fills the print area, edges may be cropped.'}
        </p>
      </div>

      {/* Quantity */}
      <div>
        <h3 className="text-sm font-medium text-arc-text-2 mb-2">Quantity</h3>
        <div className="inline-flex items-center gap-3">
          <button
            onClick={() => setQuantity(Math.max(1, quantity - 1))}
            className="w-9 h-9 rounded-lg border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 flex items-center justify-center text-lg"
          >
            &minus;
          </button>
          <span className="text-lg font-medium text-arc-text-1 w-10 text-center">{quantity}</span>
          <button
            onClick={() => setQuantity(Math.min(500, quantity + 1))}
            className="w-9 h-9 rounded-lg border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 flex items-center justify-center text-lg"
          >
            +
          </button>
        </div>
      </div>

      {/* Price */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 px-4 py-3">
        <div className="flex items-baseline gap-2">
          <span className="text-sm text-arc-text-3">{formatDollars(unitPriceCents)} &times; {quantity}</span>
          <span className="text-arc-text-3">=</span>
          <span className="text-lg font-bold text-arc-text-1">{formatDollars(totalCents)}</span>
        </div>
      </div>

      {/* Add to Cart */}
      <button
        onClick={onAddToCart}
        disabled={!uploadedImage}
        className={`w-full py-3 rounded-xl text-white font-semibold text-center transition-colors ${
          uploadedImage
            ? 'bg-[#f77f00] hover:bg-[#e06f00] cursor-pointer'
            : 'bg-arc-bg-2 text-arc-text-3 cursor-not-allowed'
        }`}
      >
        Add to Cart
      </button>

      {/* Product details (collapsible) */}
      <div className="border-t border-arc-border-1 pt-4">
        <button
          onClick={() => setDetailsOpen(!detailsOpen)}
          className="flex items-center justify-between w-full text-sm font-medium text-arc-text-2"
        >
          Product Details
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`transition-transform ${detailsOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        {detailsOpen && (
          <dl className="mt-3 space-y-2 text-sm">
            {product.material_name && (
              <div className="flex justify-between">
                <dt className="text-arc-text-3">Material</dt>
                <dd className="text-arc-text-2 font-medium">{product.material_name}</dd>
              </div>
            )}
            {product.print_area_width != null && product.print_area_height != null && (
              <div className="flex justify-between">
                <dt className="text-arc-text-3">Print Area</dt>
                <dd className="text-arc-text-2 font-medium">{product.print_area_width}&quot; &times; {product.print_area_height}&quot;</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </div>
  );
}
