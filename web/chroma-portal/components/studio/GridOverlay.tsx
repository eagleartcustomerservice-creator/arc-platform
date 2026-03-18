'use client';

import { useRef, useEffect } from 'react';

interface GridOverlayProps {
  zoom: number;
  panX: number;
  panY: number;
  imageWidth: number;
  imageHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  horizontalLines: number[];
  verticalLines: number[];
  visible: boolean;
}

export function GridOverlay({
  zoom, panX, panY, imageWidth, imageHeight, canvasWidth, canvasHeight,
  horizontalLines, verticalLines, visible,
}: GridOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    ctx.strokeStyle = 'rgba(100, 200, 255, 0.2)';
    ctx.lineWidth = 1;

    // Vertical lines
    for (const x of verticalLines) {
      const screenX = x * zoom + panX;
      if (screenX < 0 || screenX > canvasWidth) continue;
      ctx.beginPath();
      ctx.moveTo(screenX, Math.max(0, panY));
      ctx.lineTo(screenX, Math.min(canvasHeight, imageHeight * zoom + panY));
      ctx.stroke();
    }

    // Horizontal lines
    for (const y of horizontalLines) {
      const screenY = y * zoom + panY;
      if (screenY < 0 || screenY > canvasHeight) continue;
      ctx.beginPath();
      ctx.moveTo(Math.max(0, panX), screenY);
      ctx.lineTo(Math.min(canvasWidth, imageWidth * zoom + panX), screenY);
      ctx.stroke();
    }
  }, [zoom, panX, panY, imageWidth, imageHeight, canvasWidth, canvasHeight, horizontalLines, verticalLines, visible]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10"
    />
  );
}
