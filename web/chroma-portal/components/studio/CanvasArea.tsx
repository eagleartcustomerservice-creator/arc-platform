'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import type { WebGLEngine } from '../../lib/webgl/WebGLEngine';
import type { ToolId } from './ToolPalette';
import type { ViewportState } from '../../lib/webgl/ViewportController';
import { Rulers, RULER_SIZE } from './Rulers';
import { GuidesOverlay } from './GuidesOverlay';
import type { Guide } from '../../lib/guides/GuideManager';

/** Cursor map for all tools */
const CURSOR_MAP: Partial<Record<ToolId, string>> = {
  move: 'grab',
  zoom: 'zoom-in',
  eyedropper: 'crosshair',
  brush: 'none',
  eraser: 'none',
  gradientMask: 'crosshair',
  wbPicker: 'crosshair',
  exposureDrag: 'ns-resize',
  crop: 'crosshair',
  straighten: 'crosshair',
  ruler: 'crosshair',
  marquee: 'crosshair',
  patchSampler: 'crosshair',
  colorPickerMask: 'crosshair',
  rotateView: 'grab',
  // Selection tools
  lasso: 'crosshair',
  magicWand: 'crosshair',
  quickSelect: 'none',       // brush cursor shown instead
  // Retouch tools
  cloneStamp: 'none',        // brush cursor shown
  healingBrush: 'none',      // brush cursor shown
  spotHealing: 'none',       // brush cursor shown
  dodgeBurn: 'none',         // brush cursor shown
  // Transform tools
  freeTransform: 'default',
  perspective: 'default',
  // On-canvas color tools
  levelsTool: 'crosshair',
  curvesTool: 'crosshair',
  hslTool: 'crosshair',
  colorGrading: 'crosshair',
  // Range masks
  lumaRangeMask: 'crosshair',
  chromaRangeMask: 'crosshair',
};

export type OverlayDrawFn = (ctx: CanvasRenderingContext2D, vp: ViewportState) => void;

/** Scale edit-op transform — used to map screen coords to source-texture coords */
export interface ScaleTransform {
  scale: number;   // 1–4 (1 = no scale)
  offsetX: number; // normalized -0.5..0.5
  offsetY: number; // normalized -0.5..0.5
}

interface CanvasAreaProps {
  previewUrl: string | null;
  zoom: number;
  isRendering: boolean;
  error: string | null;
  engineRef: React.MutableRefObject<WebGLEngine | null>;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
  activeTool?: ToolId;
  onPointerDown?: (e: PointerEvent, imgX: number, imgY: number) => void;
  onPointerMove?: (e: PointerEvent, imgX: number, imgY: number) => void;
  onPointerUp?: (e: PointerEvent) => void;
  brushCursorSize?: number;
  showBrushCursor?: boolean;
  onLocalImageLoad?: (file: File) => void;
  hasImage?: boolean;
  showRulers?: boolean;
  dpi?: number;
  onGuideCreate?: (orientation: 'horizontal' | 'vertical', position: number) => void;
  guides?: Guide[];
  onGuideRemove?: (id: number) => void;
  /** Zoom tool mode — controls cursor and click behavior */
  zoomMode?: 'in' | 'out';
  /** Custom overlay drawing function — called every frame when provided */
  overlayDraw?: OverlayDrawFn;
  /** Active scale edit-op params — transforms screen coords to source-texture space */
  scaleTransform?: ScaleTransform;
}

export function CanvasArea({
  previewUrl,
  zoom,
  isRendering,
  error,
  engineRef,
  onCanvasReady,
  activeTool,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  brushCursorSize = 0,
  showBrushCursor = false,
  onLocalImageLoad,
  hasImage = false,
  showRulers = true,
  dpi = 300,
  onGuideCreate,
  guides = [],
  onGuideRemove,
  zoomMode = 'in',
  overlayDraw,
  scaleTransform,
}: CanvasAreaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorPosRaw = useRef({ x: 0, y: 0 });
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  const cursorRafRef = useRef<number | null>(null);
  const [cursorActive, setCursorActive] = useState(false);

  // Pointer down tracking for grab→grabbing cursor
  const [isPointerDown, setIsPointerDown] = useState(false);

  // Alt key tracking for zoom cursor (zoom-in ↔ zoom-out)
  const [altHeld, setAltHeld] = useState(false);

  // Viewport state for rulers
  const [vpState, setVpState] = useState({ panX: 0, panY: 0, zoom: 1, canvasW: 0, canvasH: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onCanvasReady?.(canvas);

    const resizeObserver = new ResizeObserver(() => {
      engineRef.current?.resize();
      // Update ruler dimensions on resize
      const rect = canvas.getBoundingClientRect();
      setVpState((prev) => ({ ...prev, canvasW: rect.width, canvasH: rect.height }));
    });
    resizeObserver.observe(canvas);

    return () => {
      resizeObserver.disconnect();
      if (cursorRafRef.current !== null) cancelAnimationFrame(cursorRafRef.current);
    };
  }, [onCanvasReady, engineRef]);

  // Sync viewport state for rulers after each render
  const syncViewport = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const s = engine.viewport.getState();
    setVpState((prev) => {
      if (prev.panX === s.panX && prev.panY === s.panY && prev.zoom === s.zoom
        && prev.canvasW === s.canvasWidth && prev.canvasH === s.canvasHeight) return prev;
      return { panX: s.panX, panY: s.panY, zoom: s.zoom, canvasW: s.canvasWidth, canvasH: s.canvasHeight };
    });
  }, [engineRef]);

  // Re-sync rulers when zoom prop changes (from ZoomBar or shortcuts)
  useEffect(() => {
    syncViewport();
  }, [zoom, syncViewport]);

  // Listen for wheel events on canvas (scroll-zoom and trackpad pan)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = () => {
      // Sync after a microtask so the viewport has updated
      requestAnimationFrame(syncViewport);
    };
    canvas.addEventListener('wheel', handleWheel, { passive: true });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [syncViewport]);

  // Track Alt key for zoom cursor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setAltHeld(e.altKey);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);

  // Overlay canvas RAF loop — draws custom overlays (marquee, crop, straighten line, etc.)
  const overlayDrawRef = useRef(overlayDraw);
  overlayDrawRef.current = overlayDraw;

  useEffect(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    let rafId: number;
    let marchOffset = 0;

    const tick = () => {
      const ctx = overlay.getContext('2d');
      if (!ctx) return;

      // Size overlay to its own CSS box (not the container — overlay is inset by rulerOffset)
      {
        const dpr = window.devicePixelRatio || 1;
        const rect = overlay.getBoundingClientRect();
        const w = Math.round(rect.width * dpr);
        const h = Math.round(rect.height * dpr);
        if (overlay.width !== w || overlay.height !== h) {
          overlay.width = w;
          overlay.height = h;
          overlay.style.width = `${rect.width}px`;
          overlay.style.height = `${rect.height}px`;
          ctx.scale(dpr, dpr);
        }
      }

      ctx.clearRect(0, 0, overlay.width, overlay.height);
      marchOffset = (marchOffset + 0.2) % 16;

      if (overlayDrawRef.current && engineRef.current) {
        const vp = engineRef.current.viewport.getState();
        ctx.save();
        ctx.lineDashOffset = -marchOffset;
        overlayDrawRef.current(ctx, vp);
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef]);

  /** Convert screen coordinates to source-texture image-space coordinates.
   *  Accounts for both viewport pan/zoom AND the scale edit-op homography. */
  const screenToImage = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const engine = engineRef.current;
    if (!engine) return { x: 0, y: 0 };
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const state = engine.viewport.getState();
    const canvasX = clientX - rect.left;
    const canvasY = clientY - rect.top;
    // Output-space image coords (what the user sees after scale edit op)
    let imgX = (canvasX - state.panX) / state.zoom;
    let imgY = (canvasY - state.panY) / state.zoom;
    // If a scale edit op is active, map output coords → source-texture coords.
    // EXCEPT for crop: the crop shader runs after scale in the pipeline, so it
    // operates on the scale shader's output. Crop needs output-space coords,
    // not source-space coords — otherwise the crop rect is double-scaled.
    if (scaleTransform && scaleTransform.scale !== 1 && activeTool !== 'crop') {
      const { scale: s, offsetX: ox, offsetY: oy } = scaleTransform;
      const w = state.imageWidth;
      const h = state.imageHeight;
      const invS = 1 / s;
      const cx = 0.5 * (1 - invS);
      imgX = imgX * invS + w * (cx - ox);
      imgY = imgY * invS + h * (cx - oy);
    }
    return { x: imgX, y: imgY };
  }, [engineRef, scaleTransform, activeTool]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    setIsPointerDown(true);
    const { x, y } = screenToImage(e.clientX, e.clientY);
    onPointerDown?.(e.nativeEvent, x, y);
  }, [screenToImage, onPointerDown]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    cursorPosRaw.current = { x: e.clientX, y: e.clientY };
    if (!cursorActive) setCursorActive(true);
    // Throttle cursor state updates to one per animation frame
    if (showBrushCursor && cursorRafRef.current === null) {
      cursorRafRef.current = requestAnimationFrame(() => {
        setCursorPos({ ...cursorPosRaw.current });
        cursorRafRef.current = null;
      });
    }
    const { x, y } = screenToImage(e.clientX, e.clientY);
    onPointerMove?.(e.nativeEvent, x, y);
    syncViewport();
  }, [screenToImage, onPointerMove, showBrushCursor, syncViewport]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    setIsPointerDown(false);
    onPointerUp?.(e.nativeEvent);
    syncViewport();
  }, [onPointerUp, syncViewport]);

  // Cursor style based on active tool + pointer state
  const baseCursor = activeTool ? (CURSOR_MAP[activeTool] ?? 'default') : 'default';
  const cursorStyle = (() => {
    // Grab → grabbing when dragging (move + rotateView)
    if ((activeTool === 'move' || activeTool === 'rotateView') && isPointerDown) return 'grabbing';
    // Zoom: use zoomMode, Alt inverts
    if (activeTool === 'zoom') {
      const wantOut = (zoomMode === 'out') !== altHeld;
      return wantOut ? 'zoom-out' : 'zoom-in';
    }
    return baseCursor;
  })();

  const rulersVisible = showRulers && hasImage;
  const rulerOffset = rulersVisible ? RULER_SIZE : 0;

  return (
    <div ref={containerRef} className="relative flex-1 overflow-hidden bg-[#1e1e1e]">
      {/* Rulers */}
      <Rulers
        zoom={vpState.zoom}
        panX={vpState.panX}
        panY={vpState.panY}
        canvasWidth={vpState.canvasW}
        canvasHeight={vpState.canvasH}
        dpi={dpi}
        visible={rulersVisible}
        onGuideCreate={onGuideCreate}
      />

      {/* Guide lines */}
      <GuidesOverlay
        guides={guides}
        zoom={vpState.zoom}
        panX={vpState.panX + rulerOffset}
        panY={vpState.panY + rulerOffset}
        visible={rulersVisible}
        onRemoveGuide={onGuideRemove}
      />

      {/* WebGL Canvas — inset by ruler size when rulers visible */}
      <canvas
        ref={canvasRef}
        className="absolute"
        style={{
          top: rulerOffset,
          left: rulerOffset,
          width: `calc(100% - ${rulerOffset}px)`,
          height: `calc(100% - ${rulerOffset}px)`,
          cursor: cursorStyle,
          zIndex: 1,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      />

      {/* Canvas2D overlay for marching ants, guides, etc. */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute z-10"
        style={{
          top: rulerOffset,
          left: rulerOffset,
          width: `calc(100% - ${rulerOffset}px)`,
          height: `calc(100% - ${rulerOffset}px)`,
        }}
      />

      {/* Brush cursor overlay — hidden until pointer has entered the canvas */}
      {showBrushCursor && brushCursorSize > 0 && cursorActive && (
        <div
          className="pointer-events-none fixed z-30 rounded-full border border-white/50"
          style={{
            left: cursorPos.x - brushCursorSize / 2,
            top: cursorPos.y - brushCursorSize / 2,
            width: brushCursorSize,
            height: brushCursorSize,
            mixBlendMode: 'difference',
          }}
        />
      )}

      {/* Spinner overlay during rendering */}
      {isRendering && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
            <p className="text-sm text-arc-text-2">Rendering preview...</p>
          </div>
        </div>
      )}

      {/* Error message */}
      {error && !isRendering && (
        <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2">
          <div className="rounded-[var(--arc-radius-button)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-2 text-sm text-arc-danger">
            {error}
          </div>
        </div>
      )}

      {/* Drop zone / file picker when no image loaded */}
      {!hasImage && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-arc-text-3 z-5 p-8"
          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const file = e.dataTransfer.files?.[0];
            if (file && (file.type.startsWith('image/') || /\.tiff?$/i.test(file.name))) onLocalImageLoad?.(file);
          }}
        >
          <svg className="h-16 w-16 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={0.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
          </svg>
          <p className="text-sm font-medium text-arc-text-2">Drop an image here to start editing</p>
          <p className="text-xs text-arc-text-3">or</p>
          <label className="cursor-pointer rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-4 py-2 text-sm font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors">
            Choose File
            <input
              type="file"
              accept="image/jpeg,image/png,image/tiff,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLocalImageLoad?.(file);
              }}
            />
          </label>
          <p className="text-[11px] text-arc-text-3 mt-2">JPEG, PNG, TIFF, WebP supported</p>
        </div>
      )}
    </div>
  );
}
