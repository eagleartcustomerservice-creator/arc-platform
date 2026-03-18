/**
 * Typed sessionStorage helpers for persisting studio UI state and demo-mode edit graphs.
 *
 * Key patterns:
 *   cms:graph:<id>  — serialized CmsEditGraph (demo mode only)
 *   cms:ui:<id>     — JSON with activeTool, zoom, brush params, showHistogram
 */

import type { CmsEditGraph } from '@arc/shared/lib/types';
import type { ToolId } from '../../components/studio/ToolPalette';
import type { BlendMode } from '../../lib/paint/BrushPresets';
import type { ScopeMode } from '../../lib/webgl/VectorscopeComputer';

export type ScopeTab = 'histogram' | 'waveform' | 'vectorscope' | 'inspector';
export type WaveformModeState = 'luma' | 'parade';
export type ScopeZoomState = 1 | 2 | 4;

export interface StudioUiState {
  activeTool: ToolId;
  zoom: number;
  brushSize: number;
  brushHardness: number;
  brushOpacity: number;
  brushFlow: number;
  blendMode: BlendMode;
  showHistogram: boolean;
  showWaveform?: boolean;
  showVectorscope?: boolean;
  scopeMode?: ScopeMode;
  activeScope?: ScopeTab;
  waveformMode?: WaveformModeState;
  scopeZoom?: ScopeZoomState;
}

/* ── Demo graph ──────────────────────────────────────── */

export function saveDemoGraph(sessionId: string, graph: CmsEditGraph): void {
  try {
    sessionStorage.setItem(`cms:graph:${sessionId}`, JSON.stringify(graph));
  } catch {
    // Quota exceeded or unavailable — silently ignore
  }
}

export function loadDemoGraph(sessionId: string): CmsEditGraph | null {
  try {
    const raw = sessionStorage.getItem(`cms:graph:${sessionId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CmsEditGraph;
  } catch {
    return null;
  }
}

/* ── UI state (both modes) ───────────────────────────── */

export function saveUiState(sessionId: string, state: StudioUiState): void {
  try {
    sessionStorage.setItem(`cms:ui:${sessionId}`, JSON.stringify(state));
  } catch {
    // Quota exceeded or unavailable — silently ignore
  }
}

export function loadUiState(sessionId: string): StudioUiState | null {
  try {
    const raw = sessionStorage.getItem(`cms:ui:${sessionId}`);
    if (!raw) return null;
    return JSON.parse(raw) as StudioUiState;
  } catch {
    return null;
  }
}

/* ── Cleanup ─────────────────────────────────────────── */

export function clearSession(sessionId: string): void {
  try {
    sessionStorage.removeItem(`cms:graph:${sessionId}`);
    sessionStorage.removeItem(`cms:ui:${sessionId}`);
  } catch {
    // Unavailable — silently ignore
  }
}
