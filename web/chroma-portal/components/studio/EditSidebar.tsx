'use client';

import { useState, useMemo, useCallback } from 'react';
import type { CmsEditGraph, CmsEditOpName } from '@arc/shared/lib/types';
import type { HistogramData } from '../../lib/webgl/HistogramComputer';
import { ExposurePanel } from './panels/ExposurePanel';
import { ContrastPanel } from './panels/ContrastPanel';
import { LevelsPanel } from './panels/LevelsPanel';
import { CurvesPanel } from './panels/CurvesPanel';
import { SaturationPanel } from './panels/SaturationPanel';
import { HslPanel } from './panels/HslPanel';
import { WhiteBalancePanel } from './panels/WhiteBalancePanel';
import { SharpenPanel } from './panels/SharpenPanel';
import { NoiseReductionPanel } from './panels/NoiseReductionPanel';
import { ClarityPanel } from './panels/ClarityPanel';
import { CropPanel } from './panels/CropPanel';
import { RotatePanel } from './panels/RotatePanel';
import { ReproductionPanel } from './panels/ReproductionPanel';
import { VibrancePanel } from './panels/VibrancePanel';
import { BrilliancePanel } from './panels/BrilliancePanel';
import { ColorGradingPanel } from './panels/ColorGradingPanel';
import { VignettePanel } from './panels/VignettePanel';
import { TintPanel } from './panels/TintPanel';
import { SplitToningPanel } from './panels/SplitToningPanel';
import { GrainPanel } from './panels/GrainPanel';
import { ColorChannelsPanel } from './panels/ColorChannelsPanel';
import { ReplaceColorPanel } from './panels/ReplaceColorPanel';
import { PolarizationPanel } from './panels/PolarizationPanel';
import { DehazePanel } from './panels/DehazePanel';
import { DefinitionPanel } from './panels/DefinitionPanel';
import { TexturePanel } from './panels/TexturePanel';
import { DustScratchesPanel } from './panels/DustScratchesPanel';
import { ImageSizePanel } from './panels/ImageSizePanel';
import { CanvasSizePanel } from './panels/CanvasSizePanel';
import { ResamplePanel } from './panels/ResamplePanel';
import { ScalePanel } from './panels/ScalePanel';
import { analyzeImage, type AiSuggestion, type SuggestionPriority, type SuggestionCategory } from '../../lib/ai/imageAnalyzer';

interface EditSidebarProps {
  editGraph: CmsEditGraph;
  onChange: (op: CmsEditOpName, params: Record<string, unknown> | null) => void;
  histogramData?: HistogramData | null;
  backendSafeOnly?: boolean;
  imageWidth?: number;
  imageHeight?: number;
  sessionId?: string;
  /** Current active tool (for WB sampler integration) */
  activeTool?: string;
  /** Set active tool (for WB sampler to activate eyedropper) */
  onSetTool?: (tool: string) => void;
  /** Last sampled eyedropper color */
  eyedropperColor?: { r: number; g: number; b: number } | null;
  /** Detected as-shot white balance from source image */
  asShotTemp?: number;
  asShotTint?: number;
}

function getOpParams(graph: CmsEditGraph, op: CmsEditOpName): Record<string, unknown> | undefined {
  return graph.ops.find((o) => o.op === op)?.params;
}

/**
 * Walk the edit graph and compute the effective image dimensions after
 * dimension-changing ops (crop, resample, image_size, canvas_size) are applied.
 * This lets downstream panels (canvas_size, resample, image_size) show the
 * real current dimensions rather than the original source dimensions.
 */
function computeEffectiveDimensions(
  graph: CmsEditGraph,
  sourceW: number,
  sourceH: number,
): { width: number; height: number } {
  let w = sourceW;
  let h = sourceH;
  for (const op of graph.ops) {
    switch (op.op) {
      case 'crop': {
        const rect = (
          op.params.rect_norm ?? op.params.rect
          ?? ((op.params.x != null || op.params.w != null)
            ? { x: op.params.x, y: op.params.y, w: op.params.w, h: op.params.h }
            : undefined)
        ) as { w?: number; h?: number } | undefined;
        const enabled = op.params.enabled == null ? true : Boolean(op.params.enabled);
        if (enabled && rect) {
          w = Math.round(w * Number(rect.w ?? 1));
          h = Math.round(h * Number(rect.h ?? 1));
        }
        break;
      }
      case 'resample': {
        const rw = op.params.width as number | undefined;
        const rh = op.params.height as number | undefined;
        if (rw && rh) { w = rw; h = rh; }
        break;
      }
      case 'image_size': {
        const iw = op.params.width as number | undefined;
        const ih = op.params.height as number | undefined;
        if (iw && ih) { w = iw; h = ih; }
        break;
      }
      case 'canvas_size': {
        const cw = op.params.width as number | undefined;
        const ch = op.params.height as number | undefined;
        if (cw && ch) { w = cw; h = ch; }
        break;
      }
    }
  }
  return { width: w, height: h };
}

const BACKEND_SAFE_EDIT_OPS = new Set<CmsEditOpName>([
  'white_balance',
  'exposure',
  'curves',
  'curves_v1',
  'curves_v2',
  'levels',
  'hsl',
  'saturation',
  'contrast',
  'clarity',
  'crop',
  'rotate',
  'sharpen',
  'reproduction',
]);

export function EditSidebar({ editGraph, onChange, histogramData, backendSafeOnly = false, imageWidth = 0, imageHeight = 0, sessionId, activeTool, onSetTool, eyedropperColor, asShotTemp, asShotTint }: EditSidebarProps) {
  const supports = (op: CmsEditOpName) => !backendSafeOnly || BACKEND_SAFE_EDIT_OPS.has(op);
  const { width: effectiveW, height: effectiveH } = computeEffectiveDimensions(editGraph, imageWidth, imageHeight);

  // AI Suggestions — client-side histogram analysis
  const [aiOpen, setAiOpen] = useState(false);
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const suggestions = useMemo(() => {
    if (!histogramData) return [];
    return analyzeImage(histogramData, editGraph);
  }, [histogramData, editGraph]);

  const visibleSuggestions = suggestions.filter((s) => !dismissed.has(s.id));
  const criticalCount = visibleSuggestions.filter((s) => s.priority === 'critical').length;
  const totalCount = visibleSuggestions.length;

  const handleApply = useCallback((s: AiSuggestion) => {
    onChange(s.op as CmsEditOpName, s.params);
    setAppliedIds((prev) => new Set(prev).add(s.id));
  }, [onChange]);

  const handleDismiss = useCallback((id: string) => {
    setDismissed((prev) => new Set(prev).add(id));
  }, []);

  const handleApplyAll = useCallback(() => {
    const critical = visibleSuggestions.filter((s) => s.priority === 'critical' || s.priority === 'recommended');
    for (const s of critical) {
      onChange(s.op as CmsEditOpName, s.params);
      setAppliedIds((prev) => new Set(prev).add(s.id));
    }
  }, [visibleSuggestions, onChange]);

  return (
    <div className="divide-y divide-arc-border-1">
      {/* AI Suggestions */}
      <details open={aiOpen} onToggle={(e) => setAiOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-arc-bg-3/50 transition-colors select-none">
          <div className="flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-arc-gold-1">
              <path d="M12 2L2 7l10 5 10-5-10-5z" />
              <path d="M2 17l10 5 10-5" />
              <path d="M2 12l10 5 10-5" />
            </svg>
            <span className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1">AI Analysis</span>
          </div>
          <div className="flex items-center gap-1.5">
            {!histogramData && (
              <span className="text-[10px] text-arc-text-3">awaiting image</span>
            )}
            {histogramData && criticalCount > 0 && (
              <span className="flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-arc-danger text-[10px] font-bold text-white px-1">
                {criticalCount}
              </span>
            )}
            {histogramData && criticalCount === 0 && totalCount > 0 && (
              <span className="flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-arc-gold-dim text-[10px] font-bold text-arc-gold-1 px-1">
                {totalCount}
              </span>
            )}
            {histogramData && totalCount === 0 && (
              <span className="flex items-center gap-1 text-[10px] text-arc-success font-medium">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                OK
              </span>
            )}
          </div>
        </summary>

        <div className="px-3 pb-3">
          {!histogramData && (
            <div className="flex items-center gap-2 py-3">
              <div className="w-3 h-3 rounded-full border-2 border-arc-text-3 border-t-transparent animate-spin" />
              <span className="text-xs text-arc-text-3">Waiting for histogram data...</span>
            </div>
          )}

          {histogramData && totalCount === 0 && (
            <div className="py-3 text-center">
              <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-arc-success-dim mb-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-arc-success">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <p className="text-xs font-medium text-arc-success">Image looks great</p>
              <p className="text-[10px] text-arc-text-3 mt-0.5">No corrections needed</p>
            </div>
          )}

          {histogramData && totalCount > 0 && (
            <div className="space-y-2 pt-1">
              {/* Apply all button */}
              {visibleSuggestions.filter((s) => s.priority !== 'optional' && !appliedIds.has(s.id)).length > 1 && (
                <button
                  onClick={handleApplyAll}
                  className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim text-[11px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black transition-colors"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                  </svg>
                  Apply All Recommended
                </button>
              )}

              {/* Suggestion cards */}
              {visibleSuggestions.map((s) => {
                const isApplied = appliedIds.has(s.id);
                return (
                  <div
                    key={s.id}
                    className={`relative rounded-[var(--arc-radius-small)] border transition-all ${
                      isApplied
                        ? 'border-arc-success/30 bg-arc-success-dim/50'
                        : s.priority === 'critical'
                          ? 'border-arc-danger/30 bg-arc-danger-dim/30'
                          : s.priority === 'recommended'
                            ? 'border-arc-gold-border bg-arc-bg-3'
                            : 'border-arc-border-1 bg-arc-bg-3/50'
                    }`}
                  >
                    {/* Header row */}
                    <div className="flex items-start gap-2 px-2.5 pt-2 pb-1">
                      {/* Priority indicator */}
                      <span className={`mt-0.5 shrink-0 w-1.5 h-1.5 rounded-full ${
                        isApplied
                          ? 'bg-arc-success'
                          : s.priority === 'critical'
                            ? 'bg-arc-danger'
                            : s.priority === 'recommended'
                              ? 'bg-arc-gold-1'
                              : 'bg-arc-text-3'
                      }`} />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className={`text-[11px] font-semibold truncate ${isApplied ? 'text-arc-success' : 'text-arc-text-1'}`}>
                            {isApplied ? `\u2713 ${s.title}` : s.title}
                          </p>
                          {/* Dismiss button */}
                          {!isApplied && (
                            <button
                              onClick={() => handleDismiss(s.id)}
                              className="shrink-0 text-arc-text-3 hover:text-arc-text-1 transition-colors"
                              title="Dismiss"
                            >
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                            </button>
                          )}
                        </div>
                        <p className="text-[10px] text-arc-text-3 leading-snug mt-0.5">{s.description}</p>

                        {/* Metric badge */}
                        {s.metric && (
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-mono font-medium ${
                              s.priority === 'critical'
                                ? 'bg-arc-danger-dim text-arc-danger'
                                : 'bg-arc-bg-2 text-arc-text-2'
                            }`}>
                              {s.metric.label}: {s.metric.value}
                            </span>
                            <span className="text-[9px] text-arc-text-3">ideal {s.metric.ideal}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action row */}
                    {!isApplied && (
                      <div className="px-2.5 pb-2 pt-1">
                        <button
                          onClick={() => handleApply(s)}
                          className={`w-full flex items-center justify-center gap-1 rounded-[var(--arc-radius-small)] py-1 text-[10px] font-semibold transition-colors ${
                            s.priority === 'critical'
                              ? 'bg-arc-danger/20 text-arc-danger hover:bg-arc-danger hover:text-white'
                              : s.priority === 'recommended'
                                ? 'bg-arc-gold-dim text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black'
                                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
                          }`}
                        >
                          Apply Fix
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Confidence footer */}
              <div className="flex items-center justify-between pt-1.5">
                <span className="text-[9px] text-arc-text-3">
                  {visibleSuggestions.length} suggestion{visibleSuggestions.length !== 1 ? 's' : ''} from histogram analysis
                </span>
                {dismissed.size > 0 && (
                  <button
                    onClick={() => setDismissed(new Set())}
                    className="text-[9px] text-arc-text-3 hover:text-arc-text-1 underline underline-offset-2 transition-colors"
                  >
                    Show dismissed
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </details>
      {supports('reproduction') && (
        <ReproductionPanel
          params={getOpParams(editGraph, 'reproduction')}
          onChange={(p) => onChange('reproduction', p)}
        />
      )}
      {supports('exposure') && (
        <ExposurePanel
          params={getOpParams(editGraph, 'exposure')}
          onChange={(p) => onChange('exposure', p)}
        />
      )}
      {supports('contrast') && (
        <ContrastPanel
          params={getOpParams(editGraph, 'contrast')}
          onChange={(p) => onChange('contrast', p)}
        />
      )}
      {supports('white_balance') && (
        <WhiteBalancePanel
          params={getOpParams(editGraph, 'white_balance')}
          onChange={(p) => onChange('white_balance', p)}
          samplerActive={activeTool === 'wbPicker'}
          onSamplerToggle={(active) => onSetTool?.(active ? 'wbPicker' : 'move')}
          asShotTemp={asShotTemp}
          asShotTint={asShotTint}
        />
      )}
      {supports('saturation') && (
        <SaturationPanel
          params={getOpParams(editGraph, 'saturation')}
          onChange={(p) => onChange('saturation', p)}
        />
      )}
      {supports('vibrance') && (
        <VibrancePanel
          params={getOpParams(editGraph, 'vibrance')}
          onChange={(p) => onChange('vibrance', p)}
        />
      )}
      {supports('brilliance') && (
        <BrilliancePanel
          params={getOpParams(editGraph, 'brilliance')}
          onChange={(p) => onChange('brilliance', p)}
        />
      )}
      {supports('curves') && (
        <CurvesPanel
          params={getOpParams(editGraph, 'curves')}
          onChange={(p) => onChange('curves', p)}
          histogramData={histogramData}
        />
      )}
      {supports('clarity') && (
        <ClarityPanel
          params={getOpParams(editGraph, 'clarity')}
          onChange={(p) => onChange('clarity', p)}
        />
      )}
      {supports('definition') && (
        <DefinitionPanel
          params={getOpParams(editGraph, 'definition')}
          onChange={(p) => onChange('definition', p)}
        />
      )}
      {supports('texture') && (
        <TexturePanel
          params={getOpParams(editGraph, 'texture')}
          onChange={(p) => onChange('texture', p)}
        />
      )}
      {supports('sharpen') && (
        <SharpenPanel
          params={getOpParams(editGraph, 'sharpen')}
          onChange={(p) => onChange('sharpen', p)}
        />
      )}
      {supports('grain') && (
        <GrainPanel
          params={getOpParams(editGraph, 'grain')}
          onChange={(p) => onChange('grain', p)}
        />
      )}
      {supports('dehaze') && (
        <DehazePanel
          params={getOpParams(editGraph, 'dehaze')}
          onChange={(p) => onChange('dehaze', p)}
        />
      )}
      {supports('noise_reduction') && (
        <NoiseReductionPanel
          params={getOpParams(editGraph, 'noise_reduction')}
          onChange={(p) => onChange('noise_reduction', p)}
        />
      )}
      {supports('dust_scratches') && (
        <DustScratchesPanel
          params={getOpParams(editGraph, 'dust_scratches')}
          onChange={(p) => onChange('dust_scratches', p)}
        />
      )}
      {supports('levels') && (
        <LevelsPanel
          params={getOpParams(editGraph, 'levels')}
          onChange={(p) => onChange('levels', p)}
          histogramData={histogramData}
        />
      )}
      {supports('hsl') && (
        <HslPanel
          params={getOpParams(editGraph, 'hsl')}
          onChange={(p) => onChange('hsl', p)}
        />
      )}
      {supports('color_grading') && (
        <ColorGradingPanel
          params={getOpParams(editGraph, 'color_grading')}
          onChange={(p) => onChange('color_grading', p)}
        />
      )}
      {supports('split_toning') && (
        <SplitToningPanel
          params={getOpParams(editGraph, 'split_toning')}
          onChange={(p) => onChange('split_toning', p)}
        />
      )}
      {supports('tint') && (
        <TintPanel
          params={getOpParams(editGraph, 'tint')}
          onChange={(p) => onChange('tint', p)}
        />
      )}
      {supports('color_channels') && (
        <ColorChannelsPanel
          params={getOpParams(editGraph, 'color_channels')}
          onChange={(p) => onChange('color_channels', p)}
        />
      )}
      {supports('replace_color') && (
        <ReplaceColorPanel
          params={getOpParams(editGraph, 'replace_color')}
          onChange={(p) => onChange('replace_color', p)}
        />
      )}
      {supports('vignette') && (
        <VignettePanel
          params={getOpParams(editGraph, 'vignette')}
          onChange={(p) => onChange('vignette', p)}
        />
      )}
      {supports('polarization') && (
        <PolarizationPanel
          params={getOpParams(editGraph, 'polarization')}
          onChange={(p) => onChange('polarization', p)}
        />
      )}

      {supports('image_size') && (
        <ImageSizePanel
          params={getOpParams(editGraph, 'image_size')}
          onChange={(p) => onChange('image_size', p)}
          imageWidth={effectiveW}
          imageHeight={effectiveH}
        />
      )}
      {supports('canvas_size') && (
        <CanvasSizePanel
          params={getOpParams(editGraph, 'canvas_size')}
          onChange={(p) => onChange('canvas_size', p)}
          imageWidth={effectiveW}
          imageHeight={effectiveH}
        />
      )}
      {supports('resample') && (
        <ResamplePanel
          params={getOpParams(editGraph, 'resample')}
          onChange={(p) => onChange('resample', p)}
          imageWidth={effectiveW}
          imageHeight={effectiveH}
        />
      )}
      {supports('scale') && (
        <ScalePanel
          params={getOpParams(editGraph, 'scale')}
          onChange={(p) => onChange('scale', p)}
        />
      )}
      {supports('crop') && (
        <CropPanel
          params={getOpParams(editGraph, 'crop')}
          onChange={(p) => onChange('crop', p)}
        />
      )}
      {supports('rotate') && (
        <RotatePanel
          params={getOpParams(editGraph, 'rotate')}
          onChange={(p) => onChange('rotate', p)}
        />
      )}
    </div>
  );
}
