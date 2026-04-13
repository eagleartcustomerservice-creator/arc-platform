// web/chroma-artist-portal/components/editor/CurvesEditor.tsx
'use client';
import { useRef, useState, useEffect, useCallback } from 'react';
import type { CurvesParams, CurvePoint } from '@arc/chroma-engine';

type Channel = 'composite' | 'r' | 'g' | 'b';

interface Props {
  params: CurvesParams;
  onChange: (p: CurvesParams) => void;
  histogram?: number[]; // 256 normalized heights, optional
}

const CHANNEL_COLORS: Record<Channel, string> = {
  composite: '#67e8f9',
  r: '#e44',
  g: '#4e4',
  b: '#44e',
};

const CHANNEL_LABELS: { id: Channel; label: string }[] = [
  { id: 'composite', label: 'RGB' },
  { id: 'r', label: 'R' },
  { id: 'g', label: 'G' },
  { id: 'b', label: 'B' },
];

function buildPolyline(points: CurvePoint[], size: number): { x: number; y: number }[] {
  return points.map(([input, output]) => ({
    x: (input / 255) * size,
    y: size - (output / 255) * size,
  }));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
}

function distToSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(px, py, ax, ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return dist(px, py, ax + t * dx, ay + t * dy);
}

/**
 * Sort points by input value and return both the sorted array and a mapping
 * from sorted index → original index (stable, no value-equality lookup).
 */
function sortedWithPermutation(points: CurvePoint[]): {
  sorted: CurvePoint[];
  origIdxOf: (sortedIdx: number) => number;
} {
  const indexed = points.map((p, i) => [i, p] as [number, CurvePoint]);
  indexed.sort((a, b) => a[1][0] - b[1][0]);
  const sorted = indexed.map(([, p]) => p);
  const origIdxOf = (sortedIdx: number) => indexed[sortedIdx][0];
  return { sorted, origIdxOf };
}

export function CurvesEditor({ params, onChange, histogram }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeChannel, setActiveChannel] = useState<Channel>('composite');
  const [activePointIdx, setActivePointIdx] = useState<number | null>(null);
  const [hoverPointIdx, setHoverPointIdx] = useState<number | null>(null);
  const dragRef = useRef<{ pointIdx: number } | null>(null);

  const getCanvasSize = useCallback((): number => {
    if (!canvasRef.current) return 200;
    return canvasRef.current.offsetWidth || 200;
  }, []);

  // Draw effect
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = getCanvasSize();
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const color = CHANNEL_COLORS[activeChannel];
    const points = params[activeChannel];

    // 1. Clear
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, size, size);

    // 1b. Histogram (optional)
    if (histogram) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      const barW = size / 256;
      for (let i = 0; i < 256; i++) {
        const h = (histogram[i] ?? 0) * size;
        ctx.fillRect(i * barW, size - h, barW + 0.5, h);
      }
    }

    // 2. Grid lines
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([]);
    for (let i = 1; i <= 3; i++) {
      const pos = (i / 4) * size;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }

    // 3. Dashed diagonal
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(size, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. Curve polyline — sort using permutation for stable index mapping
    const { sorted, origIdxOf } = sortedWithPermutation(points);
    const poly = buildPolyline(sorted, size);
    if (poly.length >= 2) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.stroke();
    }

    // 5. Control points — use permutation mapping for active highlight
    poly.forEach(({ x, y }, si) => {
      const origIdx = origIdxOf(si);
      const isActive = origIdx === activePointIdx;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? color : '#fff';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  }, [params, activeChannel, activePointIdx, getCanvasSize, histogram]);

  const getPixelCoords = (e: React.PointerEvent<HTMLCanvasElement>): { px: number; py: number; size: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const size = getCanvasSize();
    const px = (e.clientX - rect.left) * (size / rect.width);
    const py = (e.clientY - rect.top) * (size / rect.height);
    return { px, py, size };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try { canvasRef.current?.setPointerCapture(e.pointerId); } catch { /* jsdom: not implemented */ }
    const { px, py, size } = getPixelCoords(e);
    const points = params[activeChannel];
    const { sorted, origIdxOf } = sortedWithPermutation(points);
    const poly = buildPolyline(sorted, size);

    // Check if near an existing point
    for (let i = 0; i < poly.length; i++) {
      if (dist(px, py, poly[i].x, poly[i].y) <= 8) {
        const origIdx = origIdxOf(i);
        setActivePointIdx(origIdx);
        dragRef.current = { pointIdx: origIdx };
        return;
      }
    }

    // Check if near the polyline → add a new point
    let nearPolyline = false;
    for (let i = 0; i < poly.length - 1; i++) {
      if (distToSegment(px, py, poly[i].x, poly[i].y, poly[i + 1].x, poly[i + 1].y) <= 6) {
        nearPolyline = true;
        break;
      }
    }

    if (nearPolyline) {
      const inputVal = Math.round((px / size) * 255);
      const outputVal = Math.round(((size - py) / size) * 255);
      const newPoint: CurvePoint = [
        Math.max(0, Math.min(255, inputVal)),
        Math.max(0, Math.min(255, outputVal)),
      ];
      // After adding the new point, sort to find the new point's index in the original array
      // We append and then sort; the new point lands at index `points.length` before sort
      const newPoints = [...points, newPoint];
      const { sorted: newSorted, origIdxOf: newOrigIdxOf } = sortedWithPermutation(newPoints);
      // Find the sorted position of the new point (last appended, original index = points.length)
      const newOrigIdx = points.length;
      let newSortedIdx = 0;
      for (let i = 0; i < newSorted.length; i++) {
        if (newOrigIdxOf(i) === newOrigIdx) {
          newSortedIdx = i;
          break;
        }
      }
      onChange({ ...params, [activeChannel]: newPoints });
      setActivePointIdx(newOrigIdx);
      dragRef.current = { pointIdx: newOrigIdx };
      void newSortedIdx; // used only for position reference, drag uses original index
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { px, py, size } = getPixelCoords(e);
    const points = params[activeChannel];

    if (dragRef.current) {
      const pointIdx = dragRef.current.pointIdx;
      // Drag only changes output (y-axis), not input — sort order is preserved.
      // activePointIdx remains valid (original array index doesn't change).
      const newOutput = Math.max(0, Math.min(255, Math.round(((size - py) / size) * 255)));
      const newPoints = points.map((p, i): CurvePoint =>
        i === pointIdx ? [p[0], newOutput] : p,
      );
      onChange({ ...params, [activeChannel]: newPoints });
    } else {
      // Update hover when not dragging
      const { sorted, origIdxOf } = sortedWithPermutation(points);
      const poly = buildPolyline(sorted, size);
      const nearSortedIdx = poly.findIndex(({ x, y }) => dist(px, py, x, y) < 8);
      if (nearSortedIdx >= 0) {
        setHoverPointIdx(origIdxOf(nearSortedIdx));
      } else {
        setHoverPointIdx(null);
      }
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handlePointerLeave = () => {
    dragRef.current = null;
    setHoverPointIdx(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && activePointIdx !== null) {
      const points = params[activeChannel];
      const point = points[activePointIdx];
      // Preserve endpoints — cannot delete points at input=0 or input=255
      if (point && point[0] !== 0 && point[0] !== 255) {
        const newPoints = points.filter((_, i) => i !== activePointIdx);
        onChange({ ...params, [activeChannel]: newPoints });
        setActivePointIdx(null);
      }
    }
  };

  const handleReset = () => {
    const identity: CurvePoint[] = [[0, 0], [255, 255]];
    onChange({ ...params, [activeChannel]: identity });
    setActivePointIdx(null);
  };

  // Readout for selected or hovered point
  const readoutIdx = activePointIdx ?? hoverPointIdx;
  const readoutPoint = readoutIdx !== null ? params[activeChannel][readoutIdx] : null;

  return (
    <div
      data-testid="curves-editor"
      className="flex flex-col gap-2"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={{ outline: 'none' }}
    >
      {/* Channel tabs */}
      <div className="flex gap-1">
        {CHANNEL_LABELS.map(({ id, label }) => (
          <button
            key={id}
            data-active={activeChannel === id ? 'true' : 'false'}
            onClick={() => { setActiveChannel(id); setActivePointIdx(null); }}
            style={{
              padding: '2px 8px',
              fontSize: '10px',
              background: activeChannel === id ? CHANNEL_COLORS[id] : '#222',
              color: activeChannel === id ? '#000' : '#aaa',
              border: 'none',
              borderRadius: '3px',
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="curves-canvas"
        style={{ width: '100%', aspectRatio: '1', display: 'block', cursor: 'crosshair' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />

      {/* In/Out readout */}
      <div style={{ fontSize: '10px', color: '#aaa', minHeight: '14px' }}>
        {readoutPoint != null && (
          <><span>In: {readoutPoint[0]}</span>{'    '}<span>Out: {readoutPoint[1]}</span></>
        )}
      </div>

      {/* Reset button */}
      <button
        onClick={handleReset}
        style={{
          fontSize: '10px',
          padding: '3px 8px',
          background: '#222',
          color: '#aaa',
          border: '1px solid #333',
          borderRadius: '3px',
          cursor: 'pointer',
          alignSelf: 'flex-start',
        }}
      >
        Reset curve
      </button>
    </div>
  );
}
