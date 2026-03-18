'use client';

import { useState, useCallback } from 'react';
import { api } from '../../shared/lib/api-client';

// ── Types ─────────────────────────────────────────────────────────────────────

export type CalibrationStep = 'setup' | 'scan' | 'results';

export interface CalibrationState {
  step: CalibrationStep;
  sessionId: string | null;
  materialId: string;
  gridSize: number;
  chart: any | null;
  importSamples: any[] | null;
  analysis: any | null;
  isLoading: boolean;
  error: string | null;
}

const INITIAL_STATE: CalibrationState = {
  step: 'setup',
  sessionId: null,
  materialId: '',
  gridSize: 7,
  chart: null,
  importSamples: null,
  analysis: null,
  isLoading: false,
  error: null,
};

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useCalibrationSession() {
  const [state, setState] = useState<CalibrationState>(INITIAL_STATE);

  /** Helper: set loading + clear previous error */
  const startLoading = useCallback(() => {
    setState((s) => ({ ...s, isLoading: true, error: null }));
  }, []);

  /** Helper: clear loading flag */
  const stopLoading = useCallback(() => {
    setState((s) => ({ ...s, isLoading: false }));
  }, []);

  /** Helper: set error message and clear loading */
  const setError = useCallback((message: string) => {
    setState((s) => ({ ...s, isLoading: false, error: message }));
  }, []);

  /**
   * Create a new calibration session.
   * Calls the API, stores sessionId and chart, stays on 'setup' step.
   */
  const createSession = useCallback(async (materialId: string, gridSize: number) => {
    startLoading();
    try {
      const result = await api.eagleCalibration.createSession(materialId, gridSize);
      if (!result?.ok) {
        setError(result?.reason ?? result?.error ?? 'Failed to create session');
        return;
      }

      const sessionId: string = result.session_id;

      // Immediately fetch the chart for this session
      let chart: any = null;
      try {
        const chartResult = await api.eagleCalibration.generateChart(sessionId);
        if (chartResult?.ok) {
          chart = chartResult.chart ?? null;
        }
      } catch {
        // Chart fetch failure is non-fatal — step can proceed without it
      }

      setState((s) => ({
        ...s,
        isLoading: false,
        error: null,
        sessionId,
        materialId,
        gridSize,
        chart,
        step: 'setup',
      }));
    } catch (err: any) {
      setError(err?.message ?? 'Unexpected error creating session');
    }
  }, [startLoading, setError]);

  /**
   * Mark the session as printed.
   * Advances the workflow to the 'scan' step.
   */
  const markPrinted = useCallback(async () => {
    if (!state.sessionId) {
      setError('No active session — create one first');
      return;
    }
    startLoading();
    try {
      const result = await api.eagleCalibration.markPrinted(state.sessionId);
      if (!result?.ok) {
        setError(result?.reason ?? result?.error ?? 'Failed to mark session as printed');
        return;
      }
      setState((s) => ({ ...s, isLoading: false, error: null, step: 'scan' }));
    } catch (err: any) {
      setError(err?.message ?? 'Unexpected error marking session as printed');
    }
  }, [state.sessionId, startLoading, setError]);

  /**
   * Upload a CSV measurement file.
   * Stores the import preview samples; does NOT advance the step.
   */
  const importFile = useCallback(async (file: File) => {
    if (!state.sessionId) {
      setError('No active session — create one first');
      return;
    }
    startLoading();
    try {
      const result = await api.eagleCalibration.importMeasurements(state.sessionId, file);
      if (!result?.ok) {
        setError(result?.reason ?? result?.error ?? 'Failed to import measurements');
        return;
      }
      setState((s) => ({
        ...s,
        isLoading: false,
        error: null,
        importSamples: result.samples ?? [],
      }));
    } catch (err: any) {
      setError(err?.message ?? 'Unexpected error importing measurements');
    }
  }, [state.sessionId, startLoading, setError]);

  /**
   * Run ΔE analysis on all patches.
   * Stores analysis results and advances to the 'results' step.
   */
  const analyze = useCallback(async () => {
    if (!state.sessionId) {
      setError('No active session — create one first');
      return;
    }
    startLoading();
    try {
      const result = await api.eagleCalibration.analyze(state.sessionId);
      if (!result?.ok) {
        setError(result?.reason ?? result?.error ?? 'Analysis failed');
        return;
      }
      setState((s) => ({
        ...s,
        isLoading: false,
        error: null,
        analysis: result,
        step: 'results',
      }));
    } catch (err: any) {
      setError(err?.message ?? 'Unexpected error during analysis');
    }
  }, [state.sessionId, startLoading, setError]);

  /**
   * Apply drift correction to the press profile.
   * Returns the old/new shift values from the API response.
   */
  const applyCorrection = useCallback(async (): Promise<{ old_shifts: any; new_shifts: any } | null> => {
    if (!state.sessionId) {
      setError('No active session — create one first');
      return null;
    }
    startLoading();
    try {
      const result = await api.eagleCalibration.applyCorrection(state.sessionId);
      if (!result?.ok) {
        setError(result?.reason ?? result?.error ?? 'Failed to apply correction');
        return null;
      }
      stopLoading();
      return { old_shifts: result.old_shifts, new_shifts: result.new_shifts };
    } catch (err: any) {
      setError(err?.message ?? 'Unexpected error applying correction');
      return null;
    }
  }, [state.sessionId, startLoading, stopLoading, setError]);

  /**
   * Reset all state back to the initial setup step.
   */
  const reset = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  return {
    state,
    createSession,
    markPrinted,
    importFile,
    analyze,
    applyCorrection,
    reset,
  };
}

export default useCalibrationSession;
