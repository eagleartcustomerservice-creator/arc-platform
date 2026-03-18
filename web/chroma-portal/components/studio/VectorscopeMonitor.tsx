'use client';

import { useEffect, useRef, useState } from 'react';
import type { VectorscopeData, ScopeMode } from '../../lib/webgl/VectorscopeComputer';
import { drawVectorscope, type ScopeZoom } from '../../lib/webgl/drawVectorscope';

export type { ScopeZoom };

interface VectorscopeMonitorProps {
  data: VectorscopeData | null;
  zoom: ScopeZoom;
  onZoomChange: (zoom: ScopeZoom) => void;
  mode: ScopeMode;
  onModeChange: (mode: ScopeMode) => void;
}

const CANVAS_SIZE = 200;
const DEFAULT_GAIN = 2.0;
const MIN_GAIN = 0.25;
const MAX_GAIN = 4.0;
const GAIN_STEP = 0.05;

const DEFAULT_SKIN_ANGLE = 123;
const MIN_SKIN_ANGLE = 90;
const MAX_SKIN_ANGLE = 160;

const DEFAULT_BOX_PX = 10;
const MIN_BOX_PX = 4;
const MAX_BOX_PX = 20;

/* ── localStorage helpers ─────────────────────────────── */

function loadNum(key: string, fallback: number, min: number, max: number): number {
  try {
    const v = localStorage.getItem(key);
    if (v) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= min && n <= max) return n;
    }
  } catch {
    // localStorage unavailable
  }
  return fallback;
}

function saveNum(key: string, value: number): void {
  try { localStorage.setItem(key, String(value)); } catch { /* noop */ }
}

function loadBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === 'true') return true;
    if (v === 'false') return false;
  } catch { /* noop */ }
  return fallback;
}

function saveBool(key: string, value: boolean): void {
  try { localStorage.setItem(key, String(value)); } catch { /* noop */ }
}

/* ── React component ───────────────────────────────────── */

export function VectorscopeMonitor({
  data,
  zoom,
  onZoomChange,
  mode,
  onModeChange,
}: VectorscopeMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState(CANVAS_SIZE);
  const [showTargets, setShowTargets] = useState(() => loadBool('cms_scope_targets', true));
  const [showTargetBoxes, setShowTargetBoxes] = useState(() => loadBool('cms_scope_boxes', true));
  const [targetBoxPx, setTargetBoxPx] = useState(() => loadNum('cms_scope_box_px', DEFAULT_BOX_PX, MIN_BOX_PX, MAX_BOX_PX));
  const [showRings, setShowRings] = useState(() => loadBool('cms_scope_rings', true));
  const [showSkinLine, setShowSkinLine] = useState(() => loadBool('cms_scope_skin_line', true));
  const [showGraticule, setShowGraticule] = useState(() => loadBool('cms_scope_graticule', false));
  const [showPhaseLabels, setShowPhaseLabels] = useState(() => loadBool('cms_scope_phase_labels', true));
  const [gain, setGain] = useState(() => loadNum('cms_scope_gain', DEFAULT_GAIN, MIN_GAIN, MAX_GAIN));
  const [skinAngleDeg, setSkinAngleDeg] = useState(() =>
    loadNum('cms_scope_skin_angle', DEFAULT_SKIN_ANGLE, MIN_SKIN_ANGLE, MAX_SKIN_ANGLE),
  );

  // Persist preferences
  useEffect(() => { saveNum('cms_scope_gain', gain); }, [gain]);
  useEffect(() => { saveNum('cms_scope_skin_angle', skinAngleDeg); }, [skinAngleDeg]);
  useEffect(() => { saveNum('cms_scope_box_px', targetBoxPx); }, [targetBoxPx]);
  useEffect(() => { saveBool('cms_scope_targets', showTargets); }, [showTargets]);
  useEffect(() => { saveBool('cms_scope_boxes', showTargetBoxes); }, [showTargetBoxes]);
  useEffect(() => { saveBool('cms_scope_rings', showRings); }, [showRings]);
  useEffect(() => { saveBool('cms_scope_skin_line', showSkinLine); }, [showSkinLine]);
  useEffect(() => { saveBool('cms_scope_graticule', showGraticule); }, [showGraticule]);
  useEffect(() => { saveBool('cms_scope_phase_labels', showPhaseLabels); }, [showPhaseLabels]);

  // Track container width for responsive square canvas
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) setCanvasSize(w);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Draw when data or options change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    drawVectorscope(canvas, data, {
      showTargets,
      showTargetBoxes,
      showRings,
      showSkinLine,
      showGraticule,
      showPhaseLabels,
      zoom,
      gain,
      mode,
      skinAngleDeg,
      targetBoxPx,
    });
  }, [data, canvasSize, showTargets, showTargetBoxes, targetBoxPx, showRings, showSkinLine, showGraticule, showPhaseLabels, zoom, gain, mode, skinAngleDeg]);

  return (
    <div className="border-t border-arc-border-1 px-3 py-2 space-y-1.5">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">
          Vectorscope
        </span>
        <div className="flex items-center gap-2">
          {/* Mode selector */}
          <select
            className="bg-arc-bg-3 text-arc-text-3 text-[9px] rounded px-1 py-0.5 border border-arc-border-1"
            value={mode}
            onChange={(e) => onModeChange(e.target.value as ScopeMode)}
            title="Vectorscope chroma model"
          >
            <option value="ycbcr709">YCbCr 709</option>
            <option value="uv_simple">UV simple</option>
          </select>
        </div>
      </div>

      {/* Toggle row */}
      <div className="flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showTargets}
            onChange={(e) => setShowTargets(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">100%</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showTargetBoxes}
            onChange={(e) => setShowTargetBoxes(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">75% boxes</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showRings}
            onChange={(e) => setShowRings(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">Rings</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showSkinLine}
            onChange={(e) => setShowSkinLine(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">Skin</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showGraticule}
            onChange={(e) => setShowGraticule(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">Grat</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showPhaseLabels}
            onChange={(e) => setShowPhaseLabels(e.target.checked)}
            className="w-2.5 h-2.5 accent-arc-gold-1"
          />
          <span className="text-[9px] text-arc-text-3">Phase</span>
        </label>
      </div>

      {/* Canvas */}
      <div ref={containerRef} className="w-full">
        <canvas
          ref={canvasRef}
          width={canvasSize}
          height={canvasSize}
          className="w-full rounded border border-arc-border-1"
          style={{ imageRendering: 'pixelated', aspectRatio: '1 / 1' }}
        />
      </div>

      {/* Gain slider */}
      <div className="flex items-center gap-1.5 px-0.5">
        <span className="text-[9px] text-arc-text-3 w-7">Gain</span>
        <input
          type="range"
          min={MIN_GAIN}
          max={MAX_GAIN}
          step={GAIN_STEP}
          value={gain}
          onChange={(e) => setGain(Number(e.target.value))}
          className="flex-1 h-1 accent-arc-gold-1"
        />
        <span className="text-[9px] font-mono text-arc-text-3 w-8 text-right">
          {gain.toFixed(1)}x
        </span>
      </div>

      {/* Box size slider (only when 75% boxes enabled) */}
      {showTargetBoxes && (
        <div className="flex items-center gap-1.5 px-0.5">
          <span className="text-[9px] text-arc-text-3 w-7">Box</span>
          <input
            type="range"
            min={MIN_BOX_PX}
            max={MAX_BOX_PX}
            step={1}
            value={targetBoxPx}
            onChange={(e) => setTargetBoxPx(Number(e.target.value))}
            className="flex-1 h-1 accent-arc-gold-1"
          />
          <span className="text-[9px] font-mono text-arc-text-3 w-8 text-right">
            {targetBoxPx}px
          </span>
        </div>
      )}

      {/* Skin angle slider */}
      {showSkinLine && (
        <div className="flex items-center gap-1.5 px-0.5">
          <span className="text-[9px] text-arc-text-3 w-7">Skin</span>
          <input
            type="range"
            min={MIN_SKIN_ANGLE}
            max={MAX_SKIN_ANGLE}
            step={1}
            value={skinAngleDeg}
            onChange={(e) => setSkinAngleDeg(Number(e.target.value))}
            className="flex-1 h-1 accent-arc-gold-1"
          />
          <span className="text-[9px] font-mono text-arc-text-3 w-8 text-right">
            {skinAngleDeg}&deg;
          </span>
        </div>
      )}

      {/* Zoom selector + axis labels */}
      <div className="flex items-center justify-between text-[8px] text-arc-text-3 px-0.5">
        <span>Cb{mode === 'ycbcr709' ? '\u2032' : ''} (B-Y)</span>
        <div className="flex gap-0.5">
          {([1, 2, 4] as ScopeZoom[]).map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => onZoomChange(z)}
              className={`px-1.5 py-0.5 text-[9px] rounded transition-colors ${
                zoom === z
                  ? 'bg-arc-gold-1 text-arc-black font-medium'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {z}x
            </button>
          ))}
        </div>
        <span>Cr{mode === 'ycbcr709' ? '\u2032' : ''} (R-Y)</span>
      </div>
    </div>
  );
}
