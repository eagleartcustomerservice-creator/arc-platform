'use client';

import { useEffect, useRef, useState } from 'react';
import type { WaveformData, RgbParadeData } from '../../lib/webgl/WaveformComputer';
import { drawLumaWaveform, drawRgbParade } from '../../lib/webgl/drawWaveform';

export type WaveformMode = 'luma' | 'parade';

interface WaveformMonitorProps {
  waveform: WaveformData | null;
  parade: RgbParadeData | null;
  mode: WaveformMode;
  onModeChange: (mode: WaveformMode) => void;
}

const CANVAS_H = 128;

export function WaveformMonitor({
  waveform,
  parade,
  mode,
  onModeChange,
}: WaveformMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(256);
  const containerRef = useRef<HTMLDivElement>(null);

  // Track container width for responsive canvas
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) setCanvasWidth(w);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Draw when data or mode changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (mode === 'luma' && waveform) {
      drawLumaWaveform(canvas, waveform);
    } else if (mode === 'parade' && parade) {
      drawRgbParade(canvas, parade);
    }
  }, [waveform, parade, mode, canvasWidth]);

  return (
    <div className="border-t border-arc-border-1 px-3 py-2 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">
          Waveform
        </span>
        <div className="flex gap-0.5">
          <button
            type="button"
            onClick={() => onModeChange('luma')}
            className={`px-1.5 py-0.5 text-[9px] rounded transition-colors ${
              mode === 'luma'
                ? 'bg-arc-gold-1 text-arc-black font-medium'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            Luma
          </button>
          <button
            type="button"
            onClick={() => onModeChange('parade')}
            className={`px-1.5 py-0.5 text-[9px] rounded transition-colors ${
              mode === 'parade'
                ? 'bg-arc-gold-1 text-arc-black font-medium'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            RGB Parade
          </button>
        </div>
      </div>

      <div ref={containerRef} className="w-full">
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={CANVAS_H}
          className="w-full rounded border border-arc-border-1"
          style={{ imageRendering: 'pixelated' }}
        />
      </div>

      {/* Scale labels */}
      <div className="flex justify-between text-[8px] text-arc-text-3 px-0.5">
        <span>0</span>
        <span>64</span>
        <span>128</span>
        <span>192</span>
        <span>255</span>
      </div>
    </div>
  );
}
