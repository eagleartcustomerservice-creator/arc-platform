/**
 * Deterministic stroke resampling — converts raw pointer points into
 * evenly-spaced stamps using arc-length walking.
 *
 * All coordinates are in image-normalized space [0..1].
 * This ensures mask rasterization is independent of viewport zoom,
 * canvas size, and render resolution.
 */

export interface StampPoint {
  /** X position in image-normalized space [0..1] */
  x01: number;
  /** Y position in image-normalized space [0..1] */
  y01: number;
  /** Stamp radius in image-normalized units (fraction of image width) */
  radiusN: number;
  /** Interpolated pressure [0..1] */
  pressure: number;
}

export interface ResampleInput {
  points: ReadonlyArray<{ x: number; y: number; pressure?: number }>;
  /** Radius as fraction of image width */
  radius_n: number;
  /** Spacing as fraction of image width (e.g. radius_n * spacingFactor) */
  spacing_n: number;
}

function dist2d(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Resample stroke points into evenly-spaced stamps using arc-length walking.
 *
 * The algorithm walks along the polyline of input points, emitting a stamp
 * every `spacing_n` units of arc-length. This produces deterministic output
 * regardless of pointer event frequency or display refresh rate.
 *
 * @param input - Stroke data with normalized coordinates
 * @returns Array of stamp positions with interpolated pressure
 */
export function resampleStrokeToStamps(input: ResampleInput): StampPoint[] {
  const { points, radius_n, spacing_n } = input;
  if (!points || points.length === 0) return [];

  const step = Math.max(1e-7, spacing_n);
  const stamps: StampPoint[] = [];

  // Always emit the first point
  const first = points[0];
  stamps.push({
    x01: first.x,
    y01: first.y,
    radiusN: radius_n,
    pressure: first.pressure ?? 1,
  });

  let prevX = first.x;
  let prevY = first.y;
  let prevP = first.pressure ?? 1;
  let accumDist = 0;

  for (let i = 1; i < points.length; i++) {
    const cur = points[i];
    const curP = cur.pressure ?? 1;
    let segLen = dist2d(prevX, prevY, cur.x, cur.y);

    // Skip zero-length segments
    if (segLen < 1e-9) continue;

    // Walk along segment emitting stamps at each spacing interval
    while (accumDist + segLen >= step) {
      const remaining = step - accumDist;
      const t = remaining / segLen;

      // Interpolate position and pressure
      const stampX = prevX + (cur.x - prevX) * t;
      const stampY = prevY + (cur.y - prevY) * t;
      const stampP = prevP + (curP - prevP) * t;

      stamps.push({
        x01: stampX,
        y01: stampY,
        radiusN: radius_n,
        pressure: stampP,
      });

      // Advance along segment
      prevX = stampX;
      prevY = stampY;
      prevP = stampP;
      segLen = dist2d(prevX, prevY, cur.x, cur.y);
      accumDist = 0;
    }

    accumDist += segLen;
    prevX = cur.x;
    prevY = cur.y;
    prevP = curP;
  }

  return stamps;
}

/**
 * Convert a brush size in screen/CSS pixels to normalized image radius.
 *
 * @param brushRadiusCssPx - Brush radius in CSS pixels (half the UI size slider)
 * @param zoom - Current viewport zoom level
 * @param imageWidth - Source image width in pixels
 * @returns Normalized radius as fraction of image width
 */
export function brushRadiusToNormalized(
  brushRadiusCssPx: number,
  zoom: number,
  imageWidth: number,
): number {
  if (!zoom || !imageWidth) return 0;
  const radiusImagePx = brushRadiusCssPx / zoom;
  return radiusImagePx / imageWidth;
}

/**
 * Convert a normalized radius back to image pixels (for CPU rasterization).
 *
 * @param radiusN - Normalized radius (fraction of image width)
 * @param imageWidth - Image width in pixels at render resolution
 * @returns Radius in image pixels
 */
export function normalizedRadiusToPixels(
  radiusN: number,
  imageWidth: number,
): number {
  return radiusN * imageWidth;
}

/**
 * Compute the default spacing from a normalized radius and a spacing factor.
 *
 * @param radiusN - Normalized radius
 * @param spacingFactor - Fraction of radius between stamps (0.05..0.5, default 0.25)
 * @returns Normalized spacing
 */
export function defaultSpacingN(radiusN: number, spacingFactor = 0.25): number {
  return radiusN * Math.max(0.01, Math.min(1, spacingFactor));
}
