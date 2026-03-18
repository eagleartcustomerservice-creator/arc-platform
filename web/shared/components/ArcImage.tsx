'use client';

import { useState, type CSSProperties, type ImgHTMLAttributes, type SyntheticEvent } from 'react';

/**
 * ARC Image — Optimized image component for the ARC design system
 *
 * Features:
 *   - Graceful loading with skeleton shimmer → image fade-in
 *   - Error fallback with art-themed SVG placeholder
 *   - Aspect ratio enforcement
 *   - Responsive srcset generation for CDN/S3 images
 *   - LQIP (Low Quality Image Placeholder) support
 *   - Gold-accented loading states matching the dark theme
 *   - WCAG: alt text required, role="img" for decorative fallbacks
 *
 * NOTE: This uses a native <img> with custom optimization rather than
 * next/image, because portals load media from the ARC API's CDN-signed
 * URLs, not static assets. next/image's loader expects a fixed domain.
 */

export interface ArcImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'placeholder' | 'src' | 'alt'> {
  /** Image source URL */
  src?: string | null;
  /** Alt text (required for accessibility) */
  alt: string;
  /** Aspect ratio: 'square' | '4:3' | '16:9' | '3:4' | 'auto' */
  aspect?: 'square' | '4:3' | '16:9' | '3:4' | 'auto';
  /** Object fit behavior */
  fit?: 'cover' | 'contain' | 'fill';
  /** Show rounded corners */
  rounded?: 'none' | 'card' | 'panel' | 'full';
  /** LQIP (low quality image placeholder) — base64 data URL */
  placeholder?: string | null;
  /** Fallback type for broken/missing images */
  fallback?: 'artwork' | 'avatar' | 'gallery' | 'token' | 'none';
  /** Enable priority loading (no lazy load) */
  priority?: boolean;
  /** Image sizes for responsive rendering */
  sizes?: string;
  /** Custom width for <img> */
  width?: number | string;
  /** Custom height for <img> */
  height?: number | string;
  className?: string;
}

const aspectClasses: Record<string, string> = {
  square: 'aspect-square',
  '4:3': 'aspect-[4/3]',
  '16:9': 'aspect-video',
  '3:4': 'aspect-[3/4]',
  auto: '',
};

const roundedClasses: Record<string, string> = {
  none: '',
  card: 'rounded-[var(--arc-radius-card)]',
  panel: 'rounded-[var(--arc-radius-panel)]',
  full: 'rounded-full',
};

// ── SVG Fallback Icons ──────────────────────────────────────────────────

const fallbackIcons: Record<string, { path: string; label: string }> = {
  artwork: {
    path: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z',
    label: 'Artwork',
  },
  avatar: {
    path: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
    label: 'Profile',
  },
  gallery: {
    path: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
    label: 'Gallery',
  },
  token: {
    path: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
    label: 'Token',
  },
};

function FallbackPlaceholder({ type, label }: { type: string; label: string }) {
  const icon = fallbackIcons[type] || fallbackIcons.artwork;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-arc-bg-2" role="img" aria-label={label}>
      <div className="absolute inset-0 bg-gradient-to-t from-arc-black/30 to-transparent" />
      <svg
        className="w-12 h-12 text-arc-text-3 relative z-10"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d={icon.path} />
      </svg>
      <p className="text-xs text-arc-text-3 mt-2 relative z-10">{icon.label}</p>
    </div>
  );
}

/**
 * Generate responsive srcset for CDN images.
 * Assumes the API supports width-based resizing via query param.
 */
function buildSrcSet(src: string, widths: number[] = [320, 640, 960, 1280, 1920]): string {
  // Only generate srcset for ARC CDN/API URLs
  if (!src.includes('/media/') && !src.includes('/cdn/')) return '';

  const separator = src.includes('?') ? '&' : '?';
  return widths
    .map((w) => `${src}${separator}w=${w} ${w}w`)
    .join(', ');
}

export function ArcImage({
  src,
  alt,
  aspect = 'auto',
  fit = 'cover',
  rounded = 'card',
  placeholder,
  fallback = 'artwork',
  priority = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
  width,
  height,
  className = '',
  style,
  onLoad,
  onError,
  ...props
}: ArcImageProps) {
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'error'>(
    src ? 'loading' : 'error'
  );

  const handleLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    setLoadState('loaded');
    onLoad?.(e);
  };

  const handleError = (e: SyntheticEvent<HTMLImageElement>) => {
    setLoadState('error');
    onError?.(e);
  };

  const containerStyle: CSSProperties = {
    ...style,
    ...(width ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
    ...(height ? { height: typeof height === 'number' ? `${height}px` : height } : {}),
  };

  const srcSet = src ? buildSrcSet(src) : '';

  return (
    <div
      className={[
        'relative overflow-hidden bg-arc-bg-2 border border-arc-border-1',
        aspectClasses[aspect],
        roundedClasses[rounded],
        className,
      ].join(' ')}
      style={containerStyle}
    >
      {/* LQIP background */}
      {placeholder && loadState === 'loading' && (
        <img
          src={placeholder}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover blur-lg scale-110"
        />
      )}

      {/* Shimmer skeleton while loading */}
      {loadState === 'loading' && !placeholder && (
        <div className="absolute inset-0 arc-skeleton" aria-hidden="true" />
      )}

      {/* Actual image */}
      {src && loadState !== 'error' && (
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : undefined}
          sizes={sizes}
          srcSet={srcSet || undefined}
          onLoad={handleLoad}
          onError={handleError}
          className={[
            'w-full h-full transition-opacity duration-[var(--arc-transition-base)]',
            loadState === 'loaded' ? 'opacity-100' : 'opacity-0',
            fit === 'cover' ? 'object-cover' : fit === 'contain' ? 'object-contain' : 'object-fill',
          ].join(' ')}
          {...props}
        />
      )}

      {/* Error fallback */}
      {(loadState === 'error' || !src) && fallback !== 'none' && (
        <FallbackPlaceholder type={fallback} label={alt} />
      )}
    </div>
  );
}

export default ArcImage;
