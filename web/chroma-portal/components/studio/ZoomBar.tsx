'use client';

interface ZoomBarProps {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onFit?: () => void;
  onActual?: () => void;
}

const ZOOM_STEPS = [25, 50, 75, 100, 150, 200, 300, 400];

export function ZoomBar({ zoom, onZoomChange, onFit, onActual }: ZoomBarProps) {
  const zoomIn = () => {
    const next = ZOOM_STEPS.find((s) => s > zoom);
    if (next) onZoomChange(next);
  };

  const zoomOut = () => {
    const prev = [...ZOOM_STEPS].reverse().find((s) => s < zoom);
    if (prev) onZoomChange(prev);
  };

  const fit = () => {
    if (onFit) onFit();
    else onZoomChange(100);
  };

  const actual = () => {
    if (onActual) onActual();
    else onZoomChange(100);
  };

  return (
    <div className="flex h-8 items-center justify-center gap-2 border-t border-arc-border-1 bg-arc-bg-1 px-4">
      <button
        type="button"
        onClick={zoomOut}
        disabled={zoom <= ZOOM_STEPS[0]}
        className="flex h-6 w-6 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 disabled:opacity-30 transition-colors"
        aria-label="Zoom out"
      >
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
        </svg>
      </button>

      <span className="w-12 text-center text-xs tabular-nums text-arc-text-2">{zoom}%</span>

      <button
        type="button"
        onClick={zoomIn}
        disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
        className="flex h-6 w-6 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 disabled:opacity-30 transition-colors"
        aria-label="Zoom in"
      >
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
      </button>

      <span className="mx-1 h-3 w-px bg-arc-border-2" />

      <button
        type="button"
        onClick={fit}
        className="px-2 py-0.5 text-[10px] font-medium text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
      >
        Fit
      </button>
      <button
        type="button"
        onClick={actual}
        className="px-2 py-0.5 text-[10px] font-medium text-arc-text-3 hover:text-arc-text-1 rounded transition-colors"
      >
        100%
      </button>
    </div>
  );
}
