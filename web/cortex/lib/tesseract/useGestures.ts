'use client';

import { useRef, useCallback } from 'react';

/**
 * Gesture detection for the brain canvas.
 *
 * Recognizes three gestures:
 *   1. Circle draw  → command palette
 *   2. Swipe up     → recent tasks
 *   3. Double-tap   → ask Cortex (near center of canvas)
 *
 * Returns pointer event handlers to attach to the canvas element,
 * plus a tick() function to call each animation frame for trail decay.
 */

export type GestureType = 'circle' | 'swipe-up' | 'double-tap';

export interface GestureCallbacks {
  onCircle?: () => void;
  onSwipeUp?: () => void;
  onDoubleTap?: () => void;
}

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

const CIRCLE_MIN_POINTS = 20;
const CIRCLE_CLOSURE_THRESHOLD = 40;    // px — how close start/end must be
const CIRCLE_MIN_AREA = 2000;           // minimum bounding area to reject tiny scribbles
const SWIPE_MIN_DIST = 80;              // px vertical
const SWIPE_MAX_LATERAL = 60;           // px horizontal drift
const SWIPE_MAX_DURATION = 400;         // ms
const DOUBLE_TAP_WINDOW = 350;          // ms between taps
const DOUBLE_TAP_RADIUS = 150;          // px from center — generous target area

export function useGestures(
  cx: number,
  cy: number,
  callbacks: GestureCallbacks,
) {
  const trail = useRef<PointerSample[]>([]);
  const drawing = useRef(false);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);

  /** Trail points for visual feedback (circle gesture drawing) */
  const gestureTrail = useRef<Array<{ x: number; y: number; age: number }>>([]);

  const onPointerDown = useCallback((x: number, y: number) => {
    const now = Date.now();

    // Check double-tap near center
    if (lastTap.current) {
      const dt = now - lastTap.current.t;
      const dist = Math.sqrt((x - lastTap.current.x) ** 2 + (y - lastTap.current.y) ** 2);
      const distFromCenter = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);

      if (dt < DOUBLE_TAP_WINDOW && dist < 30 && distFromCenter < DOUBLE_TAP_RADIUS) {
        lastTap.current = null;
        callbacks.onDoubleTap?.();
        return;
      }
    }

    lastTap.current = { x, y, t: now };
    drawing.current = true;
    trail.current = [{ x, y, t: now }];
    gestureTrail.current = [];
  }, [cx, cy, callbacks]);

  const onPointerMove = useCallback((x: number, y: number) => {
    if (!drawing.current) return;
    const now = Date.now();
    trail.current.push({ x, y, t: now });
    gestureTrail.current.push({ x, y, age: 0 });
    // Limit trail length
    if (trail.current.length > 200) trail.current.shift();
    if (gestureTrail.current.length > 100) gestureTrail.current.shift();
  }, []);

  const onPointerUp = useCallback(() => {
    if (!drawing.current) return;
    drawing.current = false;

    const pts = trail.current;
    if (pts.length < 3) return;

    const first = pts[0];
    const last = pts[pts.length - 1];
    const duration = last.t - first.t;
    const dx = last.x - first.x;
    const dy = last.y - first.y;

    // Check swipe up (fast upward motion)
    if (
      duration < SWIPE_MAX_DURATION &&
      dy < -SWIPE_MIN_DIST &&
      Math.abs(dx) < SWIPE_MAX_LATERAL
    ) {
      gestureTrail.current = [];
      callbacks.onSwipeUp?.();
      return;
    }

    // Check circle (closed loop with enough points and area)
    if (pts.length >= CIRCLE_MIN_POINTS) {
      const closureDist = Math.sqrt((last.x - first.x) ** 2 + (last.y - first.y) ** 2);
      if (closureDist < CIRCLE_CLOSURE_THRESHOLD) {
        // Check bounding area
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const area = (maxX - minX) * (maxY - minY);
        if (area >= CIRCLE_MIN_AREA) {
          gestureTrail.current = [];
          callbacks.onCircle?.();
          return;
        }
      }
    }

    // No gesture matched — clear trail
    gestureTrail.current = [];
  }, [callbacks]);

  /** Call each frame to age out the visual trail */
  const tickTrail = useCallback((dt: number) => {
    const trail = gestureTrail.current;
    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].age += dt;
      if (trail[i].age > 0.6) trail.splice(i, 1);
    }
  }, []);

  /** Draw the gesture trail on a canvas context */
  const drawTrail = useCallback((ctx: CanvasRenderingContext2D) => {
    const trail = gestureTrail.current;
    if (trail.length < 2) return;

    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (let i = 1; i < trail.length; i++) {
      const alpha = Math.max(0, 1 - trail[i].age / 0.6);
      ctx.strokeStyle = `rgba(103, 232, 249, ${alpha * 0.6})`;
      ctx.lineWidth = 2;
      ctx.lineTo(trail[i].x, trail[i].y);
    }
    ctx.stroke();
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    tickTrail,
    drawTrail,
    gestureTrail,
  };
}
