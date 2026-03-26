'use client';

interface ProductPreviewProps {
  productType: string;
  productName: string;
  geometry?: string;          // 'flat' | 'cylindrical_wrap' | 'round' | 'tapered' | default flat
  printAreaWidth?: number;    // inches
  printAreaHeight?: number;   // inches
  uploadedImage: string | null;
  placementMode: 'fit' | 'fill';
}

/**
 * Shape-aware product preview container.
 *
 * Garments use a 18:28 front-panel rectangle by default.
 * Novelties use their print_area geometry (flat, cylindrical_wrap, round, tapered).
 */
export function ProductPreview({
  productType,
  productName,
  geometry,
  printAreaWidth,
  printAreaHeight,
  uploadedImage,
  placementMode,
}: ProductPreviewProps) {
  const isGarment = productType === 'garment';
  const geo = geometry ?? 'flat';

  /* Aspect ratio */
  const pw = printAreaWidth ?? (isGarment ? 18 : 10);
  const ph = printAreaHeight ?? (isGarment ? 28 : 10);
  const aspectRatio = `${pw} / ${ph}`;

  /* Geometry-specific styling */
  let containerClasses = 'relative overflow-hidden bg-arc-bg-2 w-full';
  let containerStyle: React.CSSProperties = { aspectRatio };

  if (geo === 'round') {
    containerClasses += ' rounded-full';
    containerStyle = { aspectRatio: '1 / 1' };
  } else if (geo === 'cylindrical_wrap') {
    containerClasses += ' rounded-2xl';
  } else if (geo === 'tapered') {
    containerStyle = {
      ...containerStyle,
      clipPath: 'polygon(5% 0, 95% 0, 100% 100%, 0 100%)',
    };
  } else {
    containerClasses += ' rounded-xl';
  }

  return (
    <div className={containerClasses} style={containerStyle}>
      {uploadedImage ? (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url(${uploadedImage})`,
            backgroundSize: placementMode === 'fit' ? 'contain' : 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
          }}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4">
          {/* Upload cloud icon */}
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#d1d5db"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 14.899A7 7 0 1115.71 8h1.79a4.5 4.5 0 012.5 8.242" />
            <path d="M12 12v9" />
            <path d="M16 16l-4-4-4 4" />
          </svg>
          <span className="text-arc-text-3 text-sm text-center">Upload your design</span>
        </div>
      )}

      {/* Product name label */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/40 to-transparent px-4 py-3">
        <span className="text-white text-xs font-medium drop-shadow-sm">{productName}</span>
      </div>
    </div>
  );
}
