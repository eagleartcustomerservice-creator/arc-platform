/**
 * Pure canvas drawing functions for waveform and RGB parade scopes.
 *
 * No React, no state — just canvas 2D operations on pre-computed data.
 * Used by WaveformMonitor.tsx and potentially admin scopes.
 */

import type { WaveformData, RgbParadeData } from './WaveformComputer';

/** Render a single-channel waveform density into a canvas region */
export function drawWaveformDensity(
  ctx: CanvasRenderingContext2D,
  data: WaveformData,
  offsetX: number,
  drawWidth: number,
  drawHeight: number,
  color: [number, number, number],
): void {
  const { density, width, max: maxDensity } = data;
  if (maxDensity === 0) return;

  const img = ctx.createImageData(drawWidth, drawHeight);
  const scaleX = width / drawWidth;
  const scaleY = 256 / drawHeight;

  for (let py = 0; py < drawHeight; py++) {
    const srcY = Math.floor(py * scaleY);

    for (let px = 0; px < drawWidth; px++) {
      const srcX = Math.floor(px * scaleX);
      const d = density[srcY * width + srcX] / maxDensity;

      // Non-linear ramp for better visibility of low-density regions
      const intensity = Math.pow(d, 0.4);
      const v = Math.round(intensity * 255);

      const i = (py * drawWidth + px) * 4;
      img.data[i + 0] = Math.round(v * (color[0] / 255));
      img.data[i + 1] = Math.round(v * (color[1] / 255));
      img.data[i + 2] = Math.round(v * (color[2] / 255));
      img.data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, offsetX, 0);
}

/** Draw reference lines at 25%, 50%, 75% */
function drawRefLines(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (const pct of [0.25, 0.5, 0.75]) {
    const y = Math.round(pct * h);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

/** Draw a luma waveform onto a canvas */
export function drawLumaWaveform(
  canvas: HTMLCanvasElement,
  data: WaveformData,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, w, h);

  drawRefLines(ctx, w, h);
  drawWaveformDensity(ctx, data, 0, w, h, [220, 220, 220]);
}

/** Draw an RGB parade (three side-by-side density panels) onto a canvas */
export function drawRgbParade(
  canvas: HTMLCanvasElement,
  parade: RgbParadeData,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, w, h);

  drawRefLines(ctx, w, h);

  // Three panels side by side
  const panelW = Math.floor(w / 3);

  // Separator lines
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath();
  ctx.moveTo(panelW, 0);
  ctx.lineTo(panelW, h);
  ctx.moveTo(panelW * 2, 0);
  ctx.lineTo(panelW * 2, h);
  ctx.stroke();

  drawWaveformDensity(ctx, parade.r, 0, panelW, h, [255, 80, 80]);
  drawWaveformDensity(ctx, parade.g, panelW, panelW, h, [80, 255, 80]);
  drawWaveformDensity(ctx, parade.b, panelW * 2, w - panelW * 2, h, [80, 80, 255]);
}
