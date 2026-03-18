'use client';

interface BrushCursorProps {
  x: number;
  y: number;
  size: number;
  visible: boolean;
}

export function BrushCursor({ x, y, size, visible }: BrushCursorProps) {
  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed z-30 rounded-full border border-white/50"
      style={{
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        mixBlendMode: 'difference',
      }}
    >
      {/* Crosshair center */}
      <div className="absolute left-1/2 top-1/2 h-px w-2 -translate-x-1/2 bg-white/50" />
      <div className="absolute left-1/2 top-1/2 h-2 w-px -translate-y-1/2 bg-white/50" />
    </div>
  );
}
