'use client';

import type { ToolId } from './ToolPalette';
import type { BlendMode } from '../../lib/paint/BrushPresets';
import type { EyedropperColor, LineResult } from './useToolDispatch';
import type { LassoVariant } from '../../lib/selection/LassoTool';
import type { DodgeBurnMode, TonalRange } from '../../lib/paint/DodgeBurnTool';
import type { SelectionMode } from '../../lib/selection/SelectionMask';

// ── Props ──────────────────────────────────────────────────────────────────

export type CurvesChannel = 'rgb' | 'r' | 'g' | 'b';

export interface ToolOptionsBarProps {
  activeTool: ToolId;

  // Brush / Eraser / Mask painting
  brushSize: number;
  onBrushSizeChange: (v: number) => void;
  brushHardness: number;
  onBrushHardnessChange: (v: number) => void;
  brushOpacity: number;
  onBrushOpacityChange: (v: number) => void;
  brushFlow: number;
  onBrushFlowChange: (v: number) => void;
  blendMode: BlendMode;
  onBlendModeChange: (v: BlendMode) => void;

  // Gradient mask
  gradientType?: 'linear' | 'radial';
  onGradientTypeChange?: (v: 'linear' | 'radial') => void;
  gradientDirection?: 'angular' | 'horizontal' | 'vertical';
  onGradientDirectionChange?: (v: 'angular' | 'horizontal' | 'vertical') => void;

  // Soft proof / Gamut warning
  softProofEnabled?: boolean;
  onSoftProofToggle?: () => void;
  gamutWarningEnabled?: boolean;
  onGamutWarningToggle?: () => void;

  // Crop
  cropAspect?: string;
  onCropAspectChange?: (v: string) => void;
  hasCropPreview?: boolean;
  hasCropApplied?: boolean;
  onCropApply?: () => void;
  onCropCancel?: () => void;
  onCropClear?: () => void;

  // WB Picker
  wbSampleRadius?: number;
  onWbSampleRadiusChange?: (v: number) => void;

  // Curves
  curvesChannel?: CurvesChannel;
  onCurvesChannelChange?: (v: CurvesChannel) => void;

  // HSL / Color Mix
  hslTargetHue?: number;
  onHslTargetHueChange?: (v: number) => void;

  // Range masks (luma / chroma / color picker)
  rangeMaskMin?: number;
  rangeMaskMax?: number;
  onRangeMaskMinChange?: (v: number) => void;
  onRangeMaskMaxChange?: (v: number) => void;
  rangeMaskSmoothness?: number;
  onRangeMaskSmoothnessChange?: (v: number) => void;

  // Color Picker Mask
  colorPickerTolerance?: number;
  onColorPickerToleranceChange?: (v: number) => void;

  // Eyedropper readback
  eyedropperColor?: EyedropperColor | null;

  // Straighten result
  straightenResult?: LineResult | null;

  // Ruler result
  rulerResult?: LineResult | null;
  onRulerStraighten?: () => void;
  onRulerUnrotate?: () => void;
  hasRotation?: boolean;

  // ── Marquee ──
  marqueeShape?: 'rectangle' | 'ellipse';
  onMarqueeShapeChange?: (v: 'rectangle' | 'ellipse') => void;
  marqueeFeather?: number;
  onMarqueeFeatherChange?: (v: number) => void;
  marqueeFixedRatio?: boolean;
  onMarqueeFixedRatioChange?: (v: boolean) => void;
  marqueeMode?: SelectionMode;
  onMarqueeModeChange?: (v: SelectionMode) => void;

  // ── Lasso ──
  lassoVariant?: LassoVariant;
  onLassoVariantChange?: (v: LassoVariant) => void;
  lassoFeather?: number;
  onLassoFeatherChange?: (v: number) => void;
  lassoAntiAlias?: boolean;
  onLassoAntiAliasChange?: (v: boolean) => void;
  lassoMode?: SelectionMode;
  onLassoModeChange?: (v: SelectionMode) => void;

  // ── Magic Wand ──
  magicWandTolerance?: number;
  onMagicWandToleranceChange?: (v: number) => void;
  magicWandContiguous?: boolean;
  onMagicWandContiguousChange?: (v: boolean) => void;
  magicWandFeather?: number;
  onMagicWandFeatherChange?: (v: number) => void;

  // ── Magic Wand Mode ──
  magicWandMode?: SelectionMode;
  onMagicWandModeChange?: (v: SelectionMode) => void;

  // ── Quick Select ──
  quickSelectMode?: SelectionMode;
  onQuickSelectModeChange?: (v: SelectionMode) => void;

  // ── Clone Stamp ──
  cloneAligned?: boolean;
  onCloneAlignedChange?: (v: boolean) => void;
  cloneSourceSet?: boolean;
  cloneSourcePos?: { x: number; y: number } | null;
  cloneSourcePickMode?: boolean;
  onCloneSourcePickModeToggle?: () => void;

  // ── Dodge/Burn ──
  dodgeBurnMode?: DodgeBurnMode;
  onDodgeBurnModeChange?: (v: DodgeBurnMode) => void;
  dodgeBurnRange?: TonalRange;
  onDodgeBurnRangeChange?: (v: TonalRange) => void;
  dodgeBurnExposure?: number;
  onDodgeBurnExposureChange?: (v: number) => void;

  // ── Transform ──
  freeTransformRotation?: number;
  freeTransformScale?: number;

  // ── Perspective ──
  onPerspectiveReset?: () => void;

  // ── Zoom ──
  zoomMode?: 'in' | 'out';
  onZoomModeChange?: (v: 'in' | 'out') => void;
  onZoomFit?: () => void;
  onZoomActual?: () => void;

  // ── On-canvas color tool zone ──
  colorToolZone?: string | null;
}

// ── Subpanels ──────────────────────────────────────────────────────────────

function Slider(props: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="flex items-center gap-1.5 text-[10px] text-arc-text-2">
      <span className="w-14 shrink-0 text-right">{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
        className="h-1 w-16 cursor-pointer accent-arc-gold-1"
      />
      <span className="w-8 font-mono">{props.unit === '%' ? `${Math.round(props.value * 100)}%` : props.value.toFixed(props.step < 1 ? 1 : 0)}</span>
    </label>
  );
}

function Checkbox(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1 text-[10px] text-arc-text-2 cursor-pointer">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} className="accent-arc-gold-1" />
      <span>{props.label}</span>
    </label>
  );
}

function SmallSelect<T extends string>(props: { label: string; value: T; options: Array<{ label: string; value: T }>; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-[10px] text-arc-text-2">
      <span className="w-14 shrink-0 text-right">{props.label}</span>
      <select
        className="rounded border border-arc-border-1 bg-arc-bg-2 px-1 py-0.5 text-[10px] text-arc-text-1"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as T)}
      >
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

function BrushOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <Slider label="Hardness" value={props.brushHardness} min={0} max={1} step={0.05} onChange={props.onBrushHardnessChange} unit="%" />
      <Slider label="Opacity" value={props.brushOpacity} min={0} max={1} step={0.05} onChange={props.onBrushOpacityChange} unit="%" />
      <Slider label="Flow" value={props.brushFlow} min={0} max={1} step={0.05} onChange={props.onBrushFlowChange} unit="%" />
      <SmallSelect label="Blend" value={props.blendMode} onChange={props.onBlendModeChange} options={[
        { label: 'Normal', value: 'normal' },
        { label: 'Multiply', value: 'multiply' },
        { label: 'Screen', value: 'screen' },
        { label: 'Overlay', value: 'overlay' },
        { label: 'Soft Light', value: 'softLight' },
      ]} />
    </>
  );
}

function EraserOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <Slider label="Hardness" value={props.brushHardness} min={0} max={1} step={0.05} onChange={props.onBrushHardnessChange} unit="%" />
      <Slider label="Opacity" value={props.brushOpacity} min={0} max={1} step={0.05} onChange={props.onBrushOpacityChange} unit="%" />
    </>
  );
}

function GradientMaskOptions(props: ToolOptionsBarProps) {
  const isLinear = (props.gradientType ?? 'linear') === 'linear';
  return (
    <>
      <SmallSelect label="Type" value={props.gradientType ?? 'linear'} onChange={(v) => props.onGradientTypeChange?.(v)} options={[
        { label: 'Linear', value: 'linear' },
        { label: 'Radial', value: 'radial' },
      ]} />
      {isLinear && (
        <SmallSelect label="Direction" value={props.gradientDirection ?? 'angular'} onChange={(v) => props.onGradientDirectionChange?.(v)} options={[
          { label: 'Angular', value: 'angular' },
          { label: 'Horizontal', value: 'horizontal' },
          { label: 'Vertical', value: 'vertical' },
        ]} />
      )}
      <Slider label="Feather" value={props.brushHardness} min={0} max={1} step={0.05} onChange={props.onBrushHardnessChange} unit="%" />
    </>
  );
}

function WBPickerOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Radius" value={props.wbSampleRadius ?? 5} min={1} max={25} step={1} onChange={(v) => props.onWbSampleRadiusChange?.(v)} />
      <span className="text-arc-text-3/60">Click neutral point on image</span>
    </>
  );
}

function CurvesOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <SmallSelect label="Channel" value={props.curvesChannel ?? 'rgb'} onChange={(v) => props.onCurvesChannelChange?.(v)} options={[
        { label: 'RGB', value: 'rgb' },
        { label: 'Red', value: 'r' },
        { label: 'Green', value: 'g' },
        { label: 'Blue', value: 'b' },
      ]} />
      {props.colorToolZone && <span className="text-arc-text-3/60">{props.colorToolZone}</span>}
    </>
  );
}

function HSLOptions(props: ToolOptionsBarProps) {
  const hue = props.hslTargetHue ?? 0;
  const hueLabels = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta'];
  const hueIdx = Math.round((hue / 360) * 8) % 8;
  return (
    <>
      <Slider label="Hue" value={hue} min={0} max={360} step={1} onChange={(v) => props.onHslTargetHueChange?.(v)} />
      <span className="text-arc-text-3/60">{props.colorToolZone ?? hueLabels[hueIdx]}</span>
    </>
  );
}

function RangeMaskOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Min" value={props.rangeMaskMin ?? 0} min={0} max={1} step={0.01} onChange={(v) => props.onRangeMaskMinChange?.(v)} unit="%" />
      <Slider label="Max" value={props.rangeMaskMax ?? 1} min={0} max={1} step={0.01} onChange={(v) => props.onRangeMaskMaxChange?.(v)} unit="%" />
      <Slider label="Smooth" value={props.rangeMaskSmoothness ?? 0.1} min={0} max={1} step={0.01} onChange={(v) => props.onRangeMaskSmoothnessChange?.(v)} unit="%" />
    </>
  );
}

function ColorPickerMaskOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Tolerance" value={props.colorPickerTolerance ?? 32} min={1} max={128} step={1} onChange={(v) => props.onColorPickerToleranceChange?.(v)} />
      <span className="text-arc-text-3/60">Click to sample, Shift+click to add</span>
    </>
  );
}

function SoftProofOptions(props: ToolOptionsBarProps) {
  return (
    <button
      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
        props.softProofEnabled
          ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-gold-1'
          : 'border-arc-border-1 text-arc-text-3'
      }`}
      onClick={props.onSoftProofToggle}
    >
      {props.softProofEnabled ? 'Proof ON' : 'Proof OFF'}
    </button>
  );
}

function GamutWarningOptions(props: ToolOptionsBarProps) {
  return (
    <button
      className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
        props.gamutWarningEnabled
          ? 'border-red-400 bg-red-500/20 text-red-400'
          : 'border-arc-border-1 text-arc-text-3'
      }`}
      onClick={props.onGamutWarningToggle}
    >
      {props.gamutWarningEnabled ? 'Gamut ON' : 'Gamut OFF'}
    </button>
  );
}

function EyedropperOptions(props: ToolOptionsBarProps) {
  const c = props.eyedropperColor;
  return (
    <>
      {c ? (
        <>
          <div
            className="h-5 w-5 rounded border border-arc-border-1"
            style={{ backgroundColor: `rgb(${c.r}, ${c.g}, ${c.b})` }}
          />
          <span className="font-mono text-arc-text-1">R:{c.r} G:{c.g} B:{c.b}</span>
          <span className="font-mono text-arc-text-3">#{c.r.toString(16).padStart(2, '0')}{c.g.toString(16).padStart(2, '0')}{c.b.toString(16).padStart(2, '0')}</span>
        </>
      ) : (
        <span className="text-arc-text-3/60">Click to sample color</span>
      )}
    </>
  );
}

function StraightenOptions(props: ToolOptionsBarProps) {
  const r = props.straightenResult;
  return (
    <>
      {r ? (
        <span className="font-mono text-arc-text-1">Angle: {r.angle.toFixed(1)}° → correction: {(-r.angle).toFixed(1)}°</span>
      ) : (
        <span className="text-arc-text-3/60">Draw a line along the horizon</span>
      )}
    </>
  );
}

function RulerOptions(props: ToolOptionsBarProps) {
  const r = props.rulerResult;
  return (
    <>
      {r ? (
        <>
          <span className="font-mono text-arc-text-1">{r.distance.toFixed(0)}px / {r.angle.toFixed(1)}°</span>
          {Math.abs(r.angle) > 0.05 && (
            <button
              type="button"
              onClick={props.onRulerStraighten}
              className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] font-semibold text-arc-text-2 hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
              title={`Apply ${(-r.angle).toFixed(1)}° rotation correction`}
            >
              Straighten ({(-r.angle).toFixed(1)}°)
            </button>
          )}
        </>
      ) : (
        <span className="text-arc-text-3/60">Click and drag to measure</span>
      )}
      {props.hasRotation && (
        <button
          type="button"
          onClick={props.onRulerUnrotate}
          className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] font-semibold text-arc-text-2 hover:border-red-400 hover:text-red-400 transition-colors"
          title="Remove rotation correction"
        >
          Reset Rotation
        </button>
      )}
    </>
  );
}

function CropOptions(props: ToolOptionsBarProps) {
  const aspects = [
    { label: 'Free', value: 'free' },
    { label: '1:1', value: '1:1' },
    { label: '4:3', value: '4:3' },
    { label: '3:2', value: '3:2' },
    { label: '16:9', value: '16:9' },
    { label: '5:4', value: '5:4' },
  ];
  return (
    <>
      <SmallSelect label="Aspect" value={props.cropAspect ?? 'free'} onChange={(v) => props.onCropAspectChange?.(v)} options={aspects} />
      {props.hasCropPreview && (
        <>
          <button
            type="button"
            onClick={props.onCropApply}
            className="rounded border border-arc-gold-border bg-arc-gold-1/20 px-2.5 py-0.5 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1/30 transition-colors"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={props.onCropCancel}
            className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] font-semibold text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
        </>
      )}
      {!props.hasCropPreview && props.hasCropApplied && (
        <button
          type="button"
          onClick={props.onCropClear}
          className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] font-semibold text-arc-text-3 hover:border-red-400 hover:text-red-400 transition-colors"
        >
          Clear Crop
        </button>
      )}
      {!props.hasCropPreview && !props.hasCropApplied && (
        <span className="text-arc-text-3/60">Click and drag to define crop area</span>
      )}
    </>
  );
}

// ── New subpanels ─────────────────────────────────────────────────────────

function MarqueeOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <SmallSelect label="Shape" value={props.marqueeShape ?? 'rectangle'} onChange={(v) => props.onMarqueeShapeChange?.(v)} options={[
        { label: 'Rectangle', value: 'rectangle' },
        { label: 'Ellipse', value: 'ellipse' },
      ]} />
      <SmallSelect label="Mode" value={props.marqueeMode ?? 'new'} onChange={(v) => props.onMarqueeModeChange?.(v)} options={[
        { label: 'New', value: 'new' },
        { label: 'Add', value: 'add' },
        { label: 'Subtract', value: 'subtract' },
        { label: 'Intersect', value: 'intersect' },
      ]} />
      <Slider label="Feather" value={props.marqueeFeather ?? 0} min={0} max={50} step={1} onChange={(v) => props.onMarqueeFeatherChange?.(v)} />
      <label className="flex items-center gap-1 text-[10px] text-arc-text-2">
        <input
          type="checkbox"
          checked={props.marqueeFixedRatio ?? false}
          onChange={(e) => props.onMarqueeFixedRatioChange?.(e.target.checked)}
          className="accent-arc-gold-1"
        />
        <span>1:1 Ratio</span>
      </label>
    </>
  );
}

function LassoOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <SmallSelect label="Variant" value={props.lassoVariant ?? 'freehand'} onChange={(v) => props.onLassoVariantChange?.(v)} options={[
        { label: 'Freehand', value: 'freehand' },
        { label: 'Polygonal', value: 'polygonal' },
        { label: 'Magnetic', value: 'magnetic' },
      ]} />
      <Slider label="Feather" value={props.lassoFeather ?? 0} min={0} max={50} step={1} onChange={(v) => props.onLassoFeatherChange?.(v)} />
      <Checkbox label="Anti-alias" checked={props.lassoAntiAlias ?? true} onChange={(v) => props.onLassoAntiAliasChange?.(v)} />
      <SmallSelect label="Mode" value={props.lassoMode ?? 'new'} onChange={(v) => props.onLassoModeChange?.(v)} options={[
        { label: 'New', value: 'new' },
        { label: 'Add', value: 'add' },
        { label: 'Subtract', value: 'subtract' },
        { label: 'Intersect', value: 'intersect' },
      ]} />
    </>
  );
}

function MagicWandOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Tolerance" value={props.magicWandTolerance ?? 32} min={0} max={255} step={1} onChange={(v) => props.onMagicWandToleranceChange?.(v)} />
      <Checkbox label="Contiguous" checked={props.magicWandContiguous ?? true} onChange={(v) => props.onMagicWandContiguousChange?.(v)} />
      <Slider label="Feather" value={props.magicWandFeather ?? 0} min={0} max={50} step={1} onChange={(v) => props.onMagicWandFeatherChange?.(v)} />
      <SmallSelect label="Mode" value={props.magicWandMode ?? 'new'} onChange={(v) => props.onMagicWandModeChange?.(v)} options={[
        { label: 'New', value: 'new' },
        { label: 'Add', value: 'add' },
        { label: 'Subtract', value: 'subtract' },
        { label: 'Intersect', value: 'intersect' },
      ]} />
    </>
  );
}

function QuickSelectOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Size" value={props.brushSize} min={1} max={200} step={1} onChange={props.onBrushSizeChange} />
      <SmallSelect label="Mode" value={props.quickSelectMode ?? 'new'} onChange={(v) => props.onQuickSelectModeChange?.(v)} options={[
        { label: 'New', value: 'new' },
        { label: 'Add', value: 'add' },
        { label: 'Subtract', value: 'subtract' },
      ]} />
    </>
  );
}

function CloneStampOptions(props: ToolOptionsBarProps) {
  const pickMode = props.cloneSourcePickMode ?? false;
  const sourceSet = props.cloneSourceSet ?? false;
  return (
    <>
      <button
        type="button"
        onClick={() => props.onCloneSourcePickModeToggle?.()}
        className={`inline-flex items-center justify-center min-w-[130px] h-[18px] px-3 rounded-full text-[10px] font-semibold whitespace-nowrap overflow-visible transition-all duration-150 ${
          pickMode
            ? 'bg-arc-gold-1 text-arc-black'
            : sourceSet
              ? 'bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-4 hover:text-arc-text-1'
              : 'bg-arc-warning-dim text-arc-warning border border-arc-warning/40 animate-pulse'
        }`}
      >
        {pickMode ? 'Click to set source...' : sourceSet ? 'Source Set' : 'Set Source'}
      </button>
      {sourceSet && props.cloneSourcePos && (
        <span className="text-arc-text-3/60 font-mono">
          ({Math.round(props.cloneSourcePos.x)}, {Math.round(props.cloneSourcePos.y)})
        </span>
      )}
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <Slider label="Hardness" value={props.brushHardness} min={0} max={1} step={0.05} onChange={props.onBrushHardnessChange} unit="%" />
      <Slider label="Opacity" value={props.brushOpacity} min={0} max={1} step={0.05} onChange={props.onBrushOpacityChange} unit="%" />
      <Checkbox label="Aligned" checked={props.cloneAligned ?? true} onChange={(v) => props.onCloneAlignedChange?.(v)} />
      <span className="text-arc-text-3/40 text-[9px]">⌥+click also sets source</span>
    </>
  );
}

function HealingBrushOptions(props: ToolOptionsBarProps) {
  const pickMode = props.cloneSourcePickMode ?? false;
  const sourceSet = props.cloneSourceSet ?? false;
  return (
    <>
      <button
        type="button"
        onClick={() => props.onCloneSourcePickModeToggle?.()}
        className={`inline-flex items-center justify-center min-w-[130px] h-[18px] px-3 rounded-full text-[10px] font-semibold whitespace-nowrap overflow-visible transition-all duration-150 ${
          pickMode
            ? 'bg-arc-gold-1 text-arc-black'
            : sourceSet
              ? 'bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-4 hover:text-arc-text-1'
              : 'bg-arc-warning-dim text-arc-warning border border-arc-warning/40 animate-pulse'
        }`}
      >
        {pickMode ? 'Click to set source...' : sourceSet ? 'Source Set' : 'Set Source'}
      </button>
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <Slider label="Hardness" value={props.brushHardness} min={0} max={1} step={0.05} onChange={props.onBrushHardnessChange} unit="%" />
      <Checkbox label="Aligned" checked={props.cloneAligned ?? true} onChange={(v) => props.onCloneAlignedChange?.(v)} />
      <span className="text-arc-text-3/40 text-[9px]">⌥+click also sets source</span>
    </>
  );
}

function SpotHealingOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <span className="text-arc-text-3/60">Paint over area to heal</span>
    </>
  );
}

function DodgeBurnOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <SmallSelect label="Mode" value={props.dodgeBurnMode ?? 'dodge'} onChange={(v) => props.onDodgeBurnModeChange?.(v)} options={[
        { label: 'Dodge', value: 'dodge' },
        { label: 'Burn', value: 'burn' },
      ]} />
      <SmallSelect label="Range" value={props.dodgeBurnRange ?? 'midtones'} onChange={(v) => props.onDodgeBurnRangeChange?.(v)} options={[
        { label: 'Shadows', value: 'shadows' },
        { label: 'Midtones', value: 'midtones' },
        { label: 'Highlights', value: 'highlights' },
      ]} />
      <Slider label="Exposure" value={props.dodgeBurnExposure ?? 50} min={0} max={100} step={1} onChange={(v) => props.onDodgeBurnExposureChange?.(v)} />
      <Slider label="Size" value={props.brushSize} min={1} max={500} step={1} onChange={props.onBrushSizeChange} />
      <Slider label="Feather" value={Math.round((1 - props.brushHardness) * 100)} min={0} max={100} step={1} onChange={(v) => props.onBrushHardnessChange(1 - v / 100)} />
    </>
  );
}

function FreeTransformOptions(props: ToolOptionsBarProps) {
  return (
    <>
      {props.freeTransformRotation != null && (
        <span className="font-mono text-arc-text-1">Rotation: {props.freeTransformRotation.toFixed(1)}°</span>
      )}
      {props.freeTransformScale != null && (
        <span className="font-mono text-arc-text-1">Scale: {Math.round(props.freeTransformScale * 100)}%</span>
      )}
      <span className="text-arc-text-3/60">Drag handles to transform</span>
    </>
  );
}

function PerspectiveOptions(props: ToolOptionsBarProps) {
  return (
    <>
      <span className="text-arc-text-3/60">Drag corners to correct perspective</span>
      {props.onPerspectiveReset && (
        <button
          className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
          onClick={props.onPerspectiveReset}
        >
          Reset
        </button>
      )}
    </>
  );
}

function ZoomOptions(props: ToolOptionsBarProps) {
  const mode = props.zoomMode ?? 'in';
  return (
    <>
      <div className="flex items-center rounded border border-arc-border-1 overflow-hidden">
        <button
          type="button"
          onClick={() => props.onZoomModeChange?.('in')}
          className={`px-2 py-0.5 text-[10px] font-semibold transition-colors ${
            mode === 'in' ? 'bg-arc-gold-1/20 text-arc-gold-1' : 'text-arc-text-3 hover:text-arc-text-1'
          }`}
          title="Zoom In (click to zoom in)"
        >
          <svg className="w-3.5 h-3.5 inline -mt-px" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM10.5 7.5v6m3-3h-6" />
          </svg>
        </button>
        <div className="w-px h-3 bg-arc-border-1" />
        <button
          type="button"
          onClick={() => props.onZoomModeChange?.('out')}
          className={`px-2 py-0.5 text-[10px] font-semibold transition-colors ${
            mode === 'out' ? 'bg-arc-gold-1/20 text-arc-gold-1' : 'text-arc-text-3 hover:text-arc-text-1'
          }`}
          title="Zoom Out (click to zoom out)"
        >
          <svg className="w-3.5 h-3.5 inline -mt-px" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM13.5 10.5h-6" />
          </svg>
        </button>
      </div>
      <button
        type="button"
        onClick={props.onZoomFit}
        className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
      >
        Fit
      </button>
      <button
        type="button"
        onClick={props.onZoomActual}
        className="rounded border border-arc-border-1 px-2 py-0.5 text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
      >
        100%
      </button>
      <span className="text-arc-text-3/40 text-[9px]">⌥+click inverts mode</span>
    </>
  );
}

function ColorGradingToolOptions(props: ToolOptionsBarProps) {
  return (
    <>
      {props.colorToolZone && (
        <span className="font-mono text-arc-text-1">Zone: {props.colorToolZone}</span>
      )}
      <span className="text-arc-text-3/60">Drag to shift color</span>
    </>
  );
}

function LevelsToolOptions(props: ToolOptionsBarProps) {
  return (
    <>
      {props.colorToolZone && (
        <span className="font-mono text-arc-text-1">Adjusting: {props.colorToolZone}</span>
      )}
      <span className="text-arc-text-3/60">Click & drag to adjust</span>
    </>
  );
}

// ── Tool label map ─────────────────────────────────────────────────────────

const TOOL_LABELS: Partial<Record<ToolId, string>> = {
  move: 'Hand / Pan',
  zoom: 'Zoom',
  rotateView: 'Rotate View',
  eyedropper: 'Pixel Inspector',
  brush: 'Brush Mask',
  eraser: 'Eraser Mask',
  gradientMask: 'Gradient Mask',
  lumaRangeMask: 'Luminance Range',
  chromaRangeMask: 'Chroma Range',
  colorPickerMask: 'Color Picker Mask',
  marquee: 'Marquee Select',
  lasso: 'Lasso Select',
  magicWand: 'Magic Wand',
  quickSelect: 'Quick Select',
  cloneStamp: 'Clone Stamp',
  healingBrush: 'Healing Brush',
  spotHealing: 'Spot Healing',
  dodgeBurn: 'Dodge / Burn',
  wbPicker: 'WB Picker',
  exposureDrag: 'Exposure / Contrast',
  levelsTool: 'Levels',
  curvesTool: 'Curves',
  hslTool: 'HSL / Color Mix',
  colorGrading: 'Color Grading',
  crop: 'Crop',
  straighten: 'Straighten',
  perspective: 'Perspective',
  freeTransform: 'Transform',
  softProof: 'Soft Proof',
  gamutWarning: 'Gamut Warning',
  patchSampler: 'Patch Sampler',
  ruler: 'Measure',
  commitRecipe: 'Commit Recipe',
  raiseIncident: 'Raise Incident',
};

// ── Tools with option subpanels ────────────────────────────────────────────

const TOOLS_WITH_OPTIONS = new Set<ToolId>([
  'zoom',
  'brush', 'eraser', 'gradientMask', 'colorPickerMask',
  'lumaRangeMask', 'chromaRangeMask',
  'wbPicker', 'curvesTool', 'hslTool',
  'softProof', 'gamutWarning', 'crop',
  'eyedropper', 'straighten', 'ruler',
  // New tools
  'marquee', 'lasso', 'magicWand', 'quickSelect',
  'cloneStamp', 'healingBrush', 'spotHealing', 'dodgeBurn',
  'freeTransform', 'perspective',
  'colorGrading', 'levelsTool',
]);

// ── Main component ─────────────────────────────────────────────────────────

export function ToolOptionsBar(props: ToolOptionsBarProps & { children?: React.ReactNode }) {
  const label = TOOL_LABELS[props.activeTool] ?? props.activeTool;
  const hasOptions = TOOLS_WITH_OPTIONS.has(props.activeTool);

  return (
    <div className="flex h-7 shrink-0 items-center gap-3 border-b border-arc-border-1 bg-arc-bg-1 px-3 text-[10px]">
      <span className="font-semibold uppercase tracking-wider text-arc-text-3">{label}</span>

      {props.activeTool === 'zoom' && <ZoomOptions {...props} />}
      {props.activeTool === 'brush' && <BrushOptions {...props} />}
      {props.activeTool === 'eraser' && <EraserOptions {...props} />}
      {props.activeTool === 'gradientMask' && <GradientMaskOptions {...props} />}
      {props.activeTool === 'colorPickerMask' && <ColorPickerMaskOptions {...props} />}
      {(props.activeTool === 'lumaRangeMask' || props.activeTool === 'chromaRangeMask') && <RangeMaskOptions {...props} />}
      {props.activeTool === 'wbPicker' && <WBPickerOptions {...props} />}
      {props.activeTool === 'curvesTool' && <CurvesOptions {...props} />}
      {props.activeTool === 'hslTool' && <HSLOptions {...props} />}
      {props.activeTool === 'softProof' && <SoftProofOptions {...props} />}
      {props.activeTool === 'gamutWarning' && <GamutWarningOptions {...props} />}
      {props.activeTool === 'crop' && <CropOptions {...props} />}
      {props.activeTool === 'eyedropper' && <EyedropperOptions {...props} />}
      {props.activeTool === 'straighten' && <StraightenOptions {...props} />}
      {props.activeTool === 'ruler' && <RulerOptions {...props} />}
      {/* New tool options */}
      {props.activeTool === 'marquee' && <MarqueeOptions {...props} />}
      {props.activeTool === 'lasso' && <LassoOptions {...props} />}
      {props.activeTool === 'magicWand' && <MagicWandOptions {...props} />}
      {props.activeTool === 'quickSelect' && <QuickSelectOptions {...props} />}
      {props.activeTool === 'cloneStamp' && <CloneStampOptions {...props} />}
      {props.activeTool === 'healingBrush' && <HealingBrushOptions {...props} />}
      {props.activeTool === 'spotHealing' && <SpotHealingOptions {...props} />}
      {props.activeTool === 'dodgeBurn' && <DodgeBurnOptions {...props} />}
      {props.activeTool === 'freeTransform' && <FreeTransformOptions {...props} />}
      {props.activeTool === 'perspective' && <PerspectiveOptions {...props} />}
      {props.activeTool === 'colorGrading' && <ColorGradingToolOptions {...props} />}
      {props.activeTool === 'levelsTool' && <LevelsToolOptions {...props} />}

      {!hasOptions && (
        <span className="text-arc-text-3/50">No options</span>
      )}

      {/* Right-aligned slot for view controls */}
      {props.children && (
        <div className="ml-auto flex items-center gap-2">
          {props.children}
        </div>
      )}
    </div>
  );
}
