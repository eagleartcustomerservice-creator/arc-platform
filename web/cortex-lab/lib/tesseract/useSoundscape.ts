'use client';

import { useRef, useCallback, useEffect } from 'react';

/**
 * Soundscape System
 *
 * Ambient audio tied to Cortex cognitive state:
 *   - Low drone hum that shifts pitch with task count (cognitive load)
 *   - Soft chime on task completion
 *   - Higher chime on goal completion
 *   - Subtle click on agent dispatch
 *
 * Muted by default. Call toggle() to enable/disable.
 * Uses Web Audio API — no external audio files needed.
 */

export interface SoundscapeHandle {
  /** Enable/disable audio */
  toggle: () => boolean;
  /** Whether audio is currently playing */
  isEnabled: () => boolean;
  /** Update cognitive load (0-1) — shifts ambient pitch */
  setCognitiveLoad: (load: number) => void;
  /** Fire a one-shot sound for an event type */
  playEvent: (type: 'task-complete' | 'task-fail' | 'goal-complete' | 'agent-dispatch' | 'pulse') => void;
  /** Clean up audio context */
  dispose: () => void;
}

// Musical frequencies (pentatonic scale for pleasant sound)
const NOTE_C4 = 261.63;
const NOTE_E4 = 329.63;
const NOTE_G4 = 392.00;
const NOTE_C5 = 523.25;
const NOTE_E5 = 659.25;

export function useSoundscape(): SoundscapeHandle {
  const ctxRef = useRef<AudioContext | null>(null);
  const droneRef = useRef<{ osc: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null>(null);
  const enabledRef = useRef(false);
  const loadRef = useRef(0);

  const ensureContext = useCallback(() => {
    if (ctxRef.current) return ctxRef.current;
    try {
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const startDrone = useCallback(() => {
    const ctx = ensureContext();
    if (!ctx || droneRef.current) return;

    // Oscillator → low-pass filter → gain → destination
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = 55; // A1 — deep sub-bass
    filter.type = 'lowpass';
    filter.frequency.value = 200;
    filter.Q.value = 1;
    gain.gain.value = 0;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    // Fade in slowly
    gain.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 2);

    droneRef.current = { osc, gain, filter };
  }, [ensureContext]);

  const stopDrone = useCallback(() => {
    const drone = droneRef.current;
    if (!drone) return;
    const ctx = ctxRef.current;
    if (ctx) {
      drone.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1);
      setTimeout(() => {
        try { drone.osc.stop(); } catch { /* already stopped */ }
        droneRef.current = null;
      }, 1200);
    }
  }, []);

  const setCognitiveLoad = useCallback((load: number) => {
    loadRef.current = Math.max(0, Math.min(1, load));
    const drone = droneRef.current;
    const ctx = ctxRef.current;
    if (!drone || !ctx || !enabledRef.current) return;

    // Pitch: 55Hz (idle) → 82Hz (busy) — A1 to E2
    const freq = 55 + load * 27;
    drone.osc.frequency.linearRampToValueAtTime(freq, ctx.currentTime + 0.5);

    // Filter opens with load: 200Hz → 600Hz
    drone.filter.frequency.linearRampToValueAtTime(200 + load * 400, ctx.currentTime + 0.5);

    // Volume: 0.06 (idle) → 0.10 (busy)
    drone.gain.gain.linearRampToValueAtTime(0.06 + load * 0.04, ctx.currentTime + 0.5);
  }, []);

  const playTone = useCallback((freq: number, duration: number, volume: number, type: OscillatorType = 'sine') => {
    const ctx = ctxRef.current;
    if (!ctx || !enabledRef.current) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = 0;

    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    // Quick attack, slow release (bell-like envelope)
    gain.gain.linearRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }, []);

  const playChime = useCallback((notes: number[], volume: number) => {
    notes.forEach((freq, i) => {
      setTimeout(() => playTone(freq, 0.8, volume), i * 80);
    });
  }, [playTone]);

  const playEvent = useCallback((type: 'task-complete' | 'task-fail' | 'goal-complete' | 'agent-dispatch' | 'pulse') => {
    if (!enabledRef.current) return;

    switch (type) {
      case 'task-complete':
        // Ascending two-note chime (soft)
        playChime([NOTE_E4, NOTE_G4], 0.08);
        break;
      case 'task-fail':
        // Descending minor tone
        playTone(NOTE_E4, 0.4, 0.06, 'triangle');
        setTimeout(() => playTone(NOTE_C4, 0.6, 0.05, 'triangle'), 120);
        break;
      case 'goal-complete':
        // Full ascending arpeggio (resonant)
        playChime([NOTE_C4, NOTE_E4, NOTE_G4, NOTE_C5, NOTE_E5], 0.10);
        break;
      case 'agent-dispatch':
        // Quick subtle click (high-pitched short)
        playTone(NOTE_G4 * 2, 0.08, 0.04, 'sine');
        break;
      case 'pulse':
        // Very subtle tick — for brain pulse events
        playTone(NOTE_C5, 0.05, 0.02, 'sine');
        break;
    }
  }, [playChime, playTone]);

  const toggle = useCallback((): boolean => {
    enabledRef.current = !enabledRef.current;
    if (enabledRef.current) {
      startDrone();
    } else {
      stopDrone();
    }
    return enabledRef.current;
  }, [startDrone, stopDrone]);

  const isEnabled = useCallback(() => enabledRef.current, []);

  const dispose = useCallback(() => {
    stopDrone();
    ctxRef.current?.close();
    ctxRef.current = null;
  }, [stopDrone]);

  // Cleanup on unmount
  useEffect(() => dispose, [dispose]);

  return { toggle, isEnabled, setCognitiveLoad, playEvent, dispose };
}
