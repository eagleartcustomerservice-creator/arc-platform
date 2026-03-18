'use client';

import { useRef, useEffect, useState, useCallback } from 'react';

export type RulerUnit = 'in' | 'cm';

interface RulersProps {
  /** Viewport zoom factor (1 = 100%) */
  zoom: number;
  /** Viewport pan offset in canvas pixels */
  panX: number;
  panY: number;
  /** Canvas element dimensions in CSS pixels */
  canvasWidth: number;
  canvasHeight: number;
  /** Source image DPI (default 300) */
  dpi: number;
  visible: boolean;
  onGuideCreate?: (orientation: 'horizontal' | 'vertical', position: number) => void;
}

/** Temporary guide being dragged from ruler into canvas */
interface DragGuide {
  orientation: 'horizontal' | 'vertical';
  screenPos: number;  // CSS px position for the preview line
  imgPos: number;     // image-space position (for final creation)
}

export const RULER_SIZE = 22;
const BG = '#1e1e1e';
const TICK_COLOR = '#666';
const LABEL_COLOR = '#999';
const UNIT_BTN_BG = '#333';

/**
 * Photoshop-style rulers along top and left edges.
 * Ticks are labelled in inches or centimeters and scale proportionally with zoom.
 */
export function Rulers({ zoom, panX, panY, canvasWidth, canvasHeight, dpi, visible, onGuideCreate }: RulersProps) {
  const hRef = useRef<HTMLCanvasElement>(null);
  const vRef = useRef<HTMLCanvasElement>(null);
  const [unit, setUnit] = useState<RulerUnit>('in');
  const [dragGuide, setDragGuide] = useState<DragGuide | null>(null);
  const dragRef = useRef<DragGuide | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Drag from ruler to create guide
  const handleRulerMouseDown = useCallback((orientation: 'horizontal' | 'vertical') => {
    const handleMouseMove = (e: MouseEvent) => {
      const container = containerRef.current?.parentElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      let guide: DragGuide;
      if (orientation === 'horizontal') {
        const screenPos = e.clientY - rect.top;
        // Canvas starts at RULER_SIZE from container top — subtract offset before
        // converting to image space so the guide aligns with the image, not the ruler
        const imgPos = (screenPos - RULER_SIZE - panY) / zoom;
        guide = { orientation, screenPos, imgPos };
      } else {
        const screenPos = e.clientX - rect.left;
        const imgPos = (screenPos - RULER_SIZE - panX) / zoom;
        guide = { orientation, screenPos, imgPos };
      }
      dragRef.current = guide;
      setDragGuide(guide);
    };
    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      const final = dragRef.current;
      dragRef.current = null;
      setDragGuide(null);
      if (final) {
        onGuideCreate?.(final.orientation, final.imgPos);
      }
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, [zoom, panX, panY, onGuideCreate]);

  const cmPerInch = 2.54;

  useEffect(() => {
    if (!visible) return;
    drawRuler('horizontal');
    drawRuler('vertical');
  }, [zoom, panX, panY, canvasWidth, canvasHeight, visible, unit, dpi]);

  /**
   * Convert image pixels → physical units (inches or cm).
   * One image pixel = 1/dpi inches.
   * On screen, one image pixel occupies `zoom` canvas pixels.
   * So one physical unit = dpi * zoom canvas pixels (for inches).
   */
  function physicalPixelsPerUnit(): number {
    const pxPerInch = dpi * zoom;
    return unit === 'cm' ? pxPerInch / cmPerInch : pxPerInch;
  }

  function drawRuler(axis: 'horizontal' | 'vertical') {
    const isH = axis === 'horizontal';
    const canvas = isH ? hRef.current : vRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const length = isH ? canvasWidth : canvasHeight;

    canvas.width = isH ? length * dpr : RULER_SIZE * dpr;
    canvas.height = isH ? RULER_SIZE * dpr : length * dpr;
    canvas.style.width = `${isH ? length : RULER_SIZE}px`;
    canvas.style.height = `${isH ? RULER_SIZE : length}px`;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, isH ? length : RULER_SIZE, isH ? RULER_SIZE : length);

    // Bottom/right border line
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (isH) {
      ctx.moveTo(0, RULER_SIZE - 0.5);
      ctx.lineTo(length, RULER_SIZE - 0.5);
    } else {
      ctx.moveTo(RULER_SIZE - 0.5, 0);
      ctx.lineTo(RULER_SIZE - 0.5, length);
    }
    ctx.stroke();

    // Tick spacing
    const ppUnit = physicalPixelsPerUnit(); // canvas pixels per physical unit
    const { majorStep, minorDiv } = getTickSpacing(ppUnit);
    const pan = isH ? panX : panY;

    // Range in physical units visible on screen
    const startUnit = -pan / ppUnit;
    const endUnit = (length - pan) / ppUnit;
    const first = Math.floor(startUnit / majorStep) * majorStep;

    ctx.strokeStyle = TICK_COLOR;
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = '9px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.lineWidth = 1;

    for (let val = first; val <= endUnit + majorStep; val += majorStep) {
      const screenPos = val * ppUnit + pan;
      if (screenPos < -50 || screenPos > length + 50) continue;

      // Major tick
      const majorLen = 10;
      drawTick(ctx, isH, screenPos, RULER_SIZE, majorLen);

      // Label
      const label = formatLabel(val);
      if (isH) {
        ctx.textAlign = 'left';
        ctx.fillText(label, screenPos + 2, 9);
      } else {
        ctx.save();
        ctx.translate(9, screenPos + 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.fillText(label, 0, 0);
        ctx.restore();
      }

      // Minor ticks
      const minorStep = majorStep / minorDiv;
      for (let m = 1; m < minorDiv; m++) {
        const minorVal = val + minorStep * m;
        const minorScreen = minorVal * ppUnit + pan;
        if (minorScreen < 0 || minorScreen > length) continue;

        // Half-tick is slightly longer
        const isHalf = minorDiv % 2 === 0 && m === minorDiv / 2;
        const minorLen = isHalf ? 6 : 3;
        drawTick(ctx, isH, minorScreen, RULER_SIZE, minorLen);
      }
    }
  }

  function drawTick(ctx: CanvasRenderingContext2D, isH: boolean, pos: number, rulerSize: number, tickLen: number) {
    ctx.beginPath();
    if (isH) {
      ctx.moveTo(Math.round(pos) + 0.5, rulerSize);
      ctx.lineTo(Math.round(pos) + 0.5, rulerSize - tickLen);
    } else {
      ctx.moveTo(rulerSize, Math.round(pos) + 0.5);
      ctx.lineTo(rulerSize - tickLen, Math.round(pos) + 0.5);
    }
    ctx.stroke();
  }

  function formatLabel(val: number): string {
    const abs = Math.abs(val);
    if (abs < 0.01) return '0';
    // Show one decimal for small values, integers for large
    if (abs < 1) return val.toFixed(2);
    if (abs < 10) return val.toFixed(1);
    return String(Math.round(val));
  }

  if (!visible) return null;

  return (
    <div ref={containerRef}>
      {/* Horizontal ruler (top) — drag down to create horizontal guide */}
      <canvas
        ref={hRef}
        className="absolute top-0 z-20 cursor-s-resize"
        style={{ left: RULER_SIZE, height: RULER_SIZE }}
        onMouseDown={() => handleRulerMouseDown('horizontal')}
      />
      {/* Vertical ruler (left) — drag right to create vertical guide */}
      <canvas
        ref={vRef}
        className="absolute left-0 z-20 cursor-e-resize"
        style={{ top: RULER_SIZE, width: RULER_SIZE }}
        onMouseDown={() => handleRulerMouseDown('vertical')}
      />
      {/* Corner unit toggle */}
      <button
        type="button"
        className="absolute top-0 left-0 z-30 flex items-center justify-center text-[8px] font-bold uppercase tracking-wide text-arc-text-3 hover:text-arc-text-1 transition-colors"
        style={{ width: RULER_SIZE, height: RULER_SIZE, background: UNIT_BTN_BG }}
        onClick={() => setUnit((u) => (u === 'in' ? 'cm' : 'in'))}
        title={`Switch to ${unit === 'in' ? 'centimeters' : 'inches'}`}
      >
        {unit}
      </button>
      {/* Drag preview guide line */}
      {dragGuide && (
        dragGuide.orientation === 'horizontal' ? (
          <div
            className="absolute left-0 right-0 z-25 pointer-events-none"
            style={{ top: dragGuide.screenPos - 0.5 }}
          >
            <div className="w-full h-px bg-cyan-400 shadow-[0_0_4px_rgba(103,232,249,0.6)]" />
          </div>
        ) : (
          <div
            className="absolute top-0 bottom-0 z-25 pointer-events-none"
            style={{ left: dragGuide.screenPos - 0.5 }}
          >
            <div className="h-full w-px bg-cyan-400 shadow-[0_0_4px_rgba(103,232,249,0.6)]" />
          </div>
        )
      )}
    </div>
  );
}

/**
 * Choose major tick spacing and minor subdivisions based on
 * how many screen pixels one physical unit occupies.
 */
function getTickSpacing(pxPerUnit: number): { majorStep: number; minorDiv: number } {
  // Target: major ticks ~60-150px apart on screen
  const targetPx = 80;
  const raw = targetPx / pxPerUnit; // physical units per target spacing

  // Snap to a "nice" number
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;

  let step: number;
  let div: number;

  if (norm < 1.5) {
    step = mag;
    div = 10; // e.g. 1 inch → 10 minor ticks (1/10")
  } else if (norm < 3.5) {
    step = 2 * mag;
    div = 4; // e.g. 2 inches → 4 minor ticks (1/2")
  } else if (norm < 7.5) {
    step = 5 * mag;
    div = 5;
  } else {
    step = 10 * mag;
    div = 10;
  }

  return { majorStep: step, minorDiv: div };
}
