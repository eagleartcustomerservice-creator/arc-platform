'use client';

import { PanelWrapper } from './PanelWrapper';

interface ReproductionPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

type WorkingSpace = 'adobe_rgb_1998' | 'srgb' | 'prophoto_rgb' | 'hasselblad_rgb' | 'hasselblad_lstar_rgb';
type ColorCalibration = 'factory' | 'custom';
type InputProfile = 'factory' | 'custom';
type ResponseMode = 'standard' | 'reproduction' | 'reproduction_low_gain' | 'negative';

const ADOBE_RGB_1998_PROFILE_REF = process.env.NEXT_PUBLIC_CMS_ADOBE_RGB_1998_PROFILE_REF?.trim() || null;

const RESPONSE_OPTIONS: { value: ResponseMode; label: string; description: string }[] = [
  { value: 'standard', label: 'Standard', description: 'Film-like S-curve response' },
  { value: 'reproduction', label: 'Reproduction', description: 'Linear — flat, faithful fine art reproduction' },
  { value: 'reproduction_low_gain', label: 'Reproduction Low Gain', description: 'Linear — maximum dynamic range preservation' },
  { value: 'negative', label: 'Negative', description: 'Reverse linear curve' },
];

const WORKING_SPACE_OPTIONS: { value: WorkingSpace; label: string }[] = [
  { value: 'adobe_rgb_1998', label: 'Adobe RGB (1998)' },
  { value: 'prophoto_rgb', label: 'ProPhoto RGB' },
  { value: 'hasselblad_rgb', label: 'Hasselblad RGB' },
  { value: 'hasselblad_lstar_rgb', label: 'Hasselblad L* RGB' },
  { value: 'srgb', label: 'sRGB' },
];

const WORKING_SPACE_PROFILE_REF: Record<WorkingSpace, string | null> = {
  adobe_rgb_1998: ADOBE_RGB_1998_PROFILE_REF,
  srgb: null,
  prophoto_rgb: null,
  hasselblad_rgb: null,
  hasselblad_lstar_rgb: null,
};

const CALIBRATION_OPTIONS: { value: ColorCalibration; label: string }[] = [
  { value: 'factory', label: 'Standard (Factory)' },
  { value: 'custom', label: 'Custom' },
];

const PROFILE_OPTIONS: { value: InputProfile; label: string }[] = [
  { value: 'factory', label: 'Factory' },
  { value: 'custom', label: 'Custom' },
];

function normalizeWorkingSpace(value: unknown): WorkingSpace {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'srgb') return 'srgb';
  if (raw === 'prophoto_rgb' || raw === 'prophotorgb' || raw === 'prophoto') return 'prophoto_rgb';
  if (raw === 'hasselblad_lstar_rgb') return 'hasselblad_lstar_rgb';
  if (raw === 'hasselblad_rgb') return 'hasselblad_rgb';
  if (raw === 'adobe_rgb_1998' || raw === 'adobergb1998' || raw === 'adobe-rgb-1998') return 'adobe_rgb_1998';
  return 'adobe_rgb_1998';
}

export function ReproductionPanel({ params, onChange }: ReproductionPanelProps) {
  const workingSpace = normalizeWorkingSpace(params?.working_space);
  const calibration = (params?.color_calibration as ColorCalibration) ?? 'factory';
  const profile = (params?.input_profile as InputProfile) ?? 'factory';
  const response = (params?.response as ResponseMode) ?? 'standard';

  const isActive = !!(params && (
    workingSpace !== 'adobe_rgb_1998' ||
    calibration !== 'factory' ||
    profile !== 'factory' ||
    response !== 'standard'
  ));

  const emit = (patch: Partial<Record<string, unknown>>) => {
    const nextWorkingSpace = patch.working_space !== undefined
      ? normalizeWorkingSpace(patch.working_space)
      : workingSpace;
    const next = {
      color_calibration: calibration,
      input_profile: profile,
      ...patch,
      working_space: nextWorkingSpace,
      response: (patch.response as ResponseMode | undefined) ?? response,
      working_space_profile_ref: WORKING_SPACE_PROFILE_REF[nextWorkingSpace],
    };
    // If everything is default, clear the op
    if (
      next.working_space === 'adobe_rgb_1998' &&
      next.color_calibration === 'factory' &&
      next.input_profile === 'factory' &&
      next.response === 'standard'
    ) {
      onChange(null);
    } else {
      onChange(next);
    }
  };

  return (
    <PanelWrapper title="Reproduction" active={isActive}>
      {/* Working Space */}
      <div className="mb-3">
        <label className="block text-[10px] font-medium text-arc-text-3 uppercase tracking-wide mb-1">
          Color Space
        </label>
        <div className="grid grid-cols-2 gap-1">
          {WORKING_SPACE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => emit({ working_space: opt.value })}
              className={`px-2 py-1.5 text-[10px] rounded-[var(--arc-radius-button)] font-medium transition-colors text-center ${
                workingSpace === opt.value
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Color Calibration */}
      <div className="mb-3">
        <label className="block text-[10px] font-medium text-arc-text-3 uppercase tracking-wide mb-1">
          Color Calibration
        </label>
        <div className="flex gap-1">
          {CALIBRATION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => emit({ color_calibration: opt.value })}
              className={`flex-1 px-2 py-1 text-[10px] rounded-[var(--arc-radius-button)] font-medium transition-colors ${
                calibration === opt.value
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input Profile */}
      <div className="mb-3">
        <label className="block text-[10px] font-medium text-arc-text-3 uppercase tracking-wide mb-1">
          Input Profile
        </label>
        <div className="flex gap-1">
          {PROFILE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => emit({ input_profile: opt.value })}
              className={`flex-1 px-2 py-1 text-[10px] rounded-[var(--arc-radius-button)] font-medium transition-colors ${
                profile === opt.value
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Response — hero control */}
      <div>
        <label className="block text-[10px] font-medium text-arc-text-3 uppercase tracking-wide mb-1">
          Response
        </label>
        <div className="flex flex-col gap-1.5">
          {RESPONSE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => emit({ response: opt.value })}
              className={`w-full text-left px-3 py-2 rounded-[var(--arc-radius-button)] transition-colors ${
                response === opt.value
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              <span className="block text-[11px] font-semibold">{opt.label}</span>
              <span className={`block text-[9px] mt-0.5 ${
                response === opt.value ? 'text-arc-black/70' : 'text-arc-text-3'
              }`}>
                {opt.description}
              </span>
            </button>
          ))}
        </div>
      </div>
    </PanelWrapper>
  );
}
