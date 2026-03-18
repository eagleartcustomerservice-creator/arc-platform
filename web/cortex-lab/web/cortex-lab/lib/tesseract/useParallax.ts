'use client';

import { useRef, useEffect, useCallback } from 'react';

/**
 * Depth-Aware Parallax System
 *
 * Tracks mouse position relative to canvas center and outputs per-layer
 * offsets creating a holographic "peering into" effect:
 *
 *   Layer        | Multiplier | Effect
 *   -------------|------------|------------------------------------
 *   Starfield    | 0.015      | Barely shifts — deep background
 *   Matrix rain  | 0.04       | Subtle column offset
 *   Particles    | 0.08       | Moderate shift — mid-depth
 *   Brain core   | 0.12       | Most pronounced — foreground object
 *
 * On mobile, uses DeviceOrientationEvent (gyroscope) instead of mouse.
 */

export interface ParallaxOffset {
  x: number;
  y: number;
}

export interface ParallaxLayers {
  starfield: ParallaxOffset;
  rain: ParallaxOffset;
  particles: ParallaxOffset;
  brain: ParallaxOffset;
}

const STAR_MULT = 0.003;
const RAIN_MULT = 0.006;
const PARTICLE_MULT = 0.012;
const BRAIN_MULT = 0.018;

// Smoothing factor — higher = more sluggish (subtle, organic feel)
const LERP_FACTOR = 0.04;

export function useParallax(
  canvasWidth: number,
  canvasHeight: number,
) {
  // Raw normalized offset (-1..1 from center)
  const rawRef = useRef<ParallaxOffset>({ x: 0, y: 0 });
  // Smoothed offset (interpolated each frame)
  const smoothRef = useRef<ParallaxOffset>({ x: 0, y: 0 });
  // Output layers
  const layersRef = useRef<ParallaxLayers>({
    starfield: { x: 0, y: 0 },
    rain: { x: 0, y: 0 },
    particles: { x: 0, y: 0 },
    brain: { x: 0, y: 0 },
  });

  const isMobile = useRef(false);

  // Mouse tracking
  const onMouseMove = useCallback((clientX: number, clientY: number, rect: DOMRect) => {
    if (isMobile.current) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Normalize to -1..1
    rawRef.current = {
      x: (clientX - cx) / (rect.width / 2),
      y: (clientY - cy) / (rect.height / 2),
    };
  }, []);

  // Gyroscope tracking (mobile)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    isMobile.current = isTouchDevice;

    if (!isTouchDevice) return;

    const handler = (e: DeviceOrientationEvent) => {
      const beta = e.beta ?? 0;   // -180..180 (front-back tilt)
      const gamma = e.gamma ?? 0; // -90..90 (left-right tilt)
      // Normalize to -1..1, damped range
      rawRef.current = {
        x: Math.max(-1, Math.min(1, gamma / 30)),
        y: Math.max(-1, Math.min(1, (beta - 45) / 30)), // assume ~45° resting angle
      };
    };

    // Request permission on iOS 13+
    const doe = DeviceOrientationEvent as any;
    if (typeof doe.requestPermission === 'function') {
      doe.requestPermission().then((perm: string) => {
        if (perm === 'granted') {
          window.addEventListener('deviceorientation', handler);
        }
      }).catch(() => {});
    } else {
      window.addEventListener('deviceorientation', handler);
    }

    return () => {
      window.removeEventListener('deviceorientation', handler);
    };
  }, []);

  /**
   * Call each animation frame. Smooths raw input and computes
   * per-layer offsets in pixels.
   */
  const tick = useCallback(() => {
    const raw = rawRef.current;
    const smooth = smoothRef.current;

    // Exponential smoothing
    smooth.x += (raw.x - smooth.x) * LERP_FACTOR;
    smooth.y += (raw.y - smooth.y) * LERP_FACTOR;

    const hw = canvasWidth / 2;
    const hh = canvasHeight / 2;

    layersRef.current = {
      starfield: { x: smooth.x * hw * STAR_MULT, y: smooth.y * hh * STAR_MULT },
      rain:      { x: smooth.x * hw * RAIN_MULT, y: smooth.y * hh * RAIN_MULT },
      particles: { x: smooth.x * hw * PARTICLE_MULT, y: smooth.y * hh * PARTICLE_MULT },
      brain:     { x: smooth.x * hw * BRAIN_MULT, y: smooth.y * hh * BRAIN_MULT },
    };
  }, [canvasWidth, canvasHeight]);

  return {
    onMouseMove,
    tick,
    layers: layersRef,
  };
}
