'use client';

import { useRef, useCallback } from 'react';
import type { Vec3 } from './types';
import { VERTICES } from './DodecahedronGeometry';

/**
 * Contextual Morphing System
 *
 * The brain morphs shape based on what Cortex is doing:
 *
 *   State      | Shape            | Visual
 *   -----------|------------------|----------------------------------------
 *   idle       | Icosidodecahedron| Default — gentle breathing
 *   planning   | Unfolded tree    | Vertices spread vertically like branches
 *   recall     | Dense sphere     | Vertices contract toward center
 *   dispatch   | Orbiting frags   | Vertices separate into clusters that orbit
 *   converge   | Reconnecting     | Fragments fly back to base positions
 *
 * Returns morphed vertex positions that replace VERTICES in the render loop.
 * Transitions are smooth (interpolated over ~1 second).
 */

export type MorphState = 'idle' | 'active';

const TRANSITION_SPEED = 1.2; // full morph in ~0.8s — smooth, organic

export interface MorphHandle {
  /** Set target morph state */
  setState: (state: MorphState) => void;
  /** Current state */
  getState: () => MorphState;
  /** Tick the interpolation (call each frame with dt in seconds) */
  tick: (dt: number) => void;
  /** Get morphed vertex positions (same length as VERTICES) */
  getVertices: () => Vec3[];
  /** Current morph progress (0=previous shape, 1=target shape) */
  progress: () => number;
}

// Pre-compute target shapes once
const BASE_VERTICES: Vec3[] = VERTICES.map(v => [...v] as Vec3);

function computeCondensedVertices(): Vec3[] {
  // Contract vertices toward center — idle/resting state
  // Not too tight (0.7 of full size) so edges and particles remain readable
  const targetRadius = 0.7;
  return BASE_VERTICES.map(v => {
    const r = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
    if (r < 0.001) return [0, 0, 0] as Vec3;
    const scale = targetRadius / r;
    return [v[0] * scale, v[1] * scale, v[2] * scale] as Vec3;
  });
}

// idle = condensed sphere, active = full icosidodecahedron
const SHAPES: Record<MorphState, Vec3[]> = {
  idle: computeCondensedVertices(),
  active: BASE_VERTICES,
};

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// Smooth easing (ease-in-out cubic)
function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function useMorphState(): MorphHandle {
  const currentState = useRef<MorphState>('idle');
  const targetState = useRef<MorphState>('idle');
  const morphProgress = useRef(1.0); // 1 = fully at target
  const fromVertices = useRef<Vec3[]>(BASE_VERTICES.map(v => [...v] as Vec3));
  const currentVertices = useRef<Vec3[]>(BASE_VERTICES.map(v => [...v] as Vec3));

  const setState = useCallback((state: MorphState) => {
    if (state === targetState.current) return;

    // Snapshot current positions as "from"
    fromVertices.current = currentVertices.current.map(v => [...v] as Vec3);
    targetState.current = state;
    morphProgress.current = 0;
  }, []);

  const tick = useCallback((dt: number) => {
    if (morphProgress.current >= 1) {
      currentState.current = targetState.current;
      return;
    }

    morphProgress.current = Math.min(1, morphProgress.current + dt * TRANSITION_SPEED);
    const t = ease(morphProgress.current);
    const targetVerts = SHAPES[targetState.current];
    const fromVerts = fromVertices.current;

    for (let i = 0; i < BASE_VERTICES.length; i++) {
      currentVertices.current[i] = lerpVec3(fromVerts[i], targetVerts[i], t);
    }

    if (morphProgress.current >= 1) {
      currentState.current = targetState.current;
    }
  }, []);

  const getVertices = useCallback(() => currentVertices.current, []);
  const getState = useCallback(() => currentState.current, []);
  const progress = useCallback(() => morphProgress.current, []);

  return { setState, getState, tick, getVertices, progress };
}
