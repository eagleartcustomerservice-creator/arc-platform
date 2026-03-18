'use client';

import { useRef } from 'react';
import type { BreathingHandle, BreathingState } from './types';

export function useBreathing(
  taskCount: number,
  isStreaming: boolean,
): React.MutableRefObject<BreathingHandle> {
  // Store inputs in refs so the tick closure always reads latest values
  // (the ref.current === null guard means tick() is created once, so it
  // would capture stale values if we read taskCount/isStreaming directly)
  const taskCountRef = useRef(taskCount);
  const isStreamingRef = useRef(isStreaming);
  taskCountRef.current = taskCount;
  isStreamingRef.current = isStreaming;

  const ref = useRef<BreathingHandle>(null!);

  if (ref.current === null) {
    let elapsed = 0;

    const state: BreathingState = {
      breathScale: 1.0,
      glowPhase: 0.5,
      colorTemp: 0,
    };

    ref.current = {
      state,
      tick(dt: number) {
        const clampedCount = Math.min(
          taskCountRef.current + (isStreamingRef.current ? 2 : 0), 15
        );
        const cycleDuration = Math.max(4.0 * Math.exp(-0.18 * clampedCount), 0.6);
        const amp = Math.min(0.04 + 0.008 * clampedCount, 0.12);

        elapsed += dt;
        const phase = (elapsed / cycleDuration) * Math.PI * 2;

        state.breathScale = 1.0 + amp * Math.sin(phase);
        state.glowPhase = 0.5 + 0.5 * Math.sin(phase);
        state.colorTemp = Math.min(clampedCount / 12, 1.0);
      },
    };
  }

  return ref as React.MutableRefObject<BreathingHandle>;
}
