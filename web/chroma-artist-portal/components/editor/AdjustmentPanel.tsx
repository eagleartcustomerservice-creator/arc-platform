// web/chroma-artist-portal/components/editor/AdjustmentPanel.tsx
'use client';
import { CurvesEditor } from './CurvesEditor';
import type {
  LevelsParams,
  HueSatParams,
  BrightnessContrastParams,
  ColorBalanceParams,
  VibranceParams,
  CurvesParams,
} from '@arc/chroma-engine';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, step = 1, onChange }: SliderProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex justify-between items-center">
        <span className="text-[9px] text-arc-text-3 uppercase tracking-wide">{label}</span>
        <span className="text-[9px] text-arc-text-2 w-10 text-right tabular-nums">
          {Number.isInteger(step) ? value : value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full accent-[#67e8f9] h-1"
      />
    </div>
  );
}

type Props =
  | { type: 'levels';              params: LevelsParams;             onChange: (p: LevelsParams) => void }
  | { type: 'hue_sat';             params: HueSatParams;             onChange: (p: HueSatParams) => void }
  | { type: 'brightness_contrast'; params: BrightnessContrastParams; onChange: (p: BrightnessContrastParams) => void }
  | { type: 'color_balance';       params: ColorBalanceParams;       onChange: (p: ColorBalanceParams) => void }
  | { type: 'vibrance';            params: VibranceParams;           onChange: (p: VibranceParams) => void }
  | { type: 'curves';              params: CurvesParams;             onChange: (p: CurvesParams) => void };

export function AdjustmentPanel(props: Props) {
  const { type, params, onChange } = props;

  if (type === 'levels') {
    const set = (key: keyof LevelsParams, value: number) =>
      onChange({ ...params, [key]: value });
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Black Point" value={params.blackPoint} min={0} max={253} onChange={v => set('blackPoint', v)} />
        <Slider label="White Point" value={params.whitePoint} min={2} max={255} onChange={v => set('whitePoint', v)} />
        <Slider label="Gamma" value={params.gamma} min={0.1} max={10} step={0.01} onChange={v => set('gamma', v)} />
        <Slider label="Output Black" value={params.outputBlack} min={0} max={255} onChange={v => set('outputBlack', v)} />
        <Slider label="Output White" value={params.outputWhite} min={0} max={255} onChange={v => set('outputWhite', v)} />
      </div>
    );
  }

  if (type === 'hue_sat') {
    const set = (key: keyof HueSatParams, value: number) =>
      onChange({ ...params, [key]: value });
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Hue" value={params.hue} min={-180} max={180} onChange={v => set('hue', v)} />
        <Slider label="Saturation" value={params.saturation} min={-100} max={100} onChange={v => set('saturation', v)} />
        <Slider label="Lightness" value={params.lightness} min={-100} max={100} onChange={v => set('lightness', v)} />
      </div>
    );
  }

  if (type === 'brightness_contrast') {
    const set = (key: keyof BrightnessContrastParams, value: number) =>
      onChange({ ...params, [key]: value });
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Brightness" value={params.brightness} min={-150} max={150} onChange={v => set('brightness', v)} />
        <Slider label="Contrast" value={params.contrast} min={-150} max={150} onChange={v => set('contrast', v)} />
      </div>
    );
  }

  if (type === 'color_balance') {
    const setChannel = (region: keyof ColorBalanceParams, ch: 0 | 1 | 2, v: number) => {
      const arr = [...params[region]] as [number, number, number];
      arr[ch] = v;
      onChange({ ...params, [region]: arr });
    };
    return (
      <div className="flex flex-col gap-4 p-3">
        {(['shadows', 'midtones', 'highlights'] as const).map(region => (
          <div key={region} className="flex flex-col gap-2">
            <span className="text-[9px] text-arc-text-3 uppercase tracking-wide">{region}</span>
            <Slider label="R" value={params[region][0]} min={-100} max={100} onChange={v => setChannel(region, 0, v)} />
            <Slider label="G" value={params[region][1]} min={-100} max={100} onChange={v => setChannel(region, 1, v)} />
            <Slider label="B" value={params[region][2]} min={-100} max={100} onChange={v => setChannel(region, 2, v)} />
          </div>
        ))}
      </div>
    );
  }

  if (type === 'vibrance') {
    const set = (key: keyof VibranceParams, value: number) =>
      onChange({ ...params, [key]: value });
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Vibrance" value={params.vibrance} min={-100} max={100} onChange={v => set('vibrance', v)} />
        <Slider label="Saturation" value={params.saturation} min={-100} max={100} onChange={v => set('saturation', v)} />
      </div>
    );
  }

  if (type === 'curves') {
    return (
      <div className="p-2">
        <CurvesEditor
          params={params}
          onChange={onChange}
        />
      </div>
    );
  }

  return null;
}
