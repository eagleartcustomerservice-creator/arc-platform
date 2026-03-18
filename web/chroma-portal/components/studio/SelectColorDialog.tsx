'use client';

import { useState, useCallback, useRef, useEffect } from 'react';

export interface SelectColorDialogProps {
  targetR: number;
  targetG: number;
  targetB: number;
  /** Position near the sampled point (client/viewport coordinates) */
  posX: number;
  posY: number;
  onApply: (tolerance: number) => void;
  onCancel: () => void;
}

const DIALOG_W = 240;
const DIALOG_H = 180;

export function SelectColorDialog(props: SelectColorDialogProps) {
  const { targetR, targetG, targetB, posX, posY, onApply, onCancel } = props;
  const [tolerance, setTolerance] = useState(30);

  // --- draggable position (fixed / viewport coords) ---
  const clampX = Math.min(Math.max(posX + 12, 0), typeof window !== 'undefined' ? window.innerWidth - DIALOG_W : posX);
  const clampY = Math.min(Math.max(posY + 12, 0), typeof window !== 'undefined' ? window.innerHeight - DIALOG_H : posY);
  const [pos, setPos] = useState({ x: clampX, y: clampY });
  const dragging = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragging.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setPos({
        x: Math.min(Math.max(d.origX + dx, 0), window.innerWidth - DIALOG_W),
        y: Math.min(Math.max(d.origY + dy, 0), window.innerHeight - DIALOG_H),
      });
    };
    const onUp = () => {
      dragging.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const onDragStart = useCallback((e: React.PointerEvent) => {
    dragging.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
    e.preventDefault();
  }, [pos]);

  const handleApply = useCallback(() => {
    onApply(tolerance);
  }, [onApply, tolerance]);

  const hexColor = `#${[targetR, targetG, targetB].map((c) => c.toString(16).padStart(2, '0')).join('')}`;

  return (
    <div
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 9999, width: DIALOG_W }}
      className="rounded-lg border border-arc-border-1 bg-arc-bg-1 shadow-xl select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Drag handle */}
      <div
        className="flex cursor-grab items-center justify-between rounded-t-lg border-b border-arc-border-1 bg-arc-bg-2 px-3 py-1.5 active:cursor-grabbing"
        onPointerDown={onDragStart}
      >
        <span className="text-xs font-medium text-arc-text-2">Select Color Range</span>
        <span className="text-[10px] text-arc-text-3">drag to move</span>
      </div>

      <div className="p-3">
        {/* Color swatch */}
        <div className="mb-3 flex items-center gap-2">
          <div
            className="h-8 w-8 rounded border border-arc-border-1"
            style={{ backgroundColor: hexColor }}
          />
          <div className="text-xs text-arc-text-3">
            <div>{hexColor.toUpperCase()}</div>
            <div>RGB({targetR}, {targetG}, {targetB})</div>
          </div>
        </div>

        {/* Tolerance slider */}
        <div className="mb-3">
          <div className="mb-1 flex items-center justify-between">
            <label className="text-[10px] text-arc-text-3">Tolerance</label>
            <span className="text-[10px] text-arc-text-3">{tolerance}%</span>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            value={tolerance}
            onChange={(e) => setTolerance(Number(e.target.value))}
            className="h-1 w-full cursor-pointer accent-blue-500"
          />
        </div>

        {/* Buttons */}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded px-3 py-1 text-xs text-arc-text-3 hover:bg-arc-bg-2"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500"
            onClick={handleApply}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
