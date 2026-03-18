'use client';

import { PanelWrapper } from './panels/PanelWrapper';

const CAPTURE_CONTROLS = [
  { label: 'Aperture', value: 'f/8.0' },
  { label: 'Shutter Speed', value: '1/125s' },
  { label: 'ISO', value: '100' },
  { label: 'Focus Mode', value: 'Manual' },
  { label: 'White Balance', value: 'Custom' },
  { label: 'Color Space', value: 'AdobeRGB' },
  { label: 'Picture Profile', value: 'Flat' },
  { label: 'Reproduction Mode', value: 'Museum' },
  { label: 'Bit Depth', value: '16-bit' },
] as const;

export function CapturePanel() {
  return (
    <div>
      {/* Camera status */}
      <div className="border-b border-arc-border-1 px-3 py-3">
        <div className="flex items-center gap-2 mb-2">
          <span className="h-2 w-2 rounded-full bg-arc-text-3" />
          <span className="text-xs font-medium text-arc-text-3">Camera not connected</span>
        </div>
        <p className="text-[11px] text-arc-text-3">
          Connect a tethered camera to enable live capture controls.
        </p>
      </div>

      {/* Live view placeholder */}
      <div className="border-b border-arc-border-1 px-3 py-3">
        <div className="aspect-[4/3] rounded-[var(--arc-radius-card)] bg-arc-bg-3 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-arc-text-3">
            <svg className="h-8 w-8 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" />
            </svg>
            <span className="text-[10px]">Live View</span>
          </div>
        </div>
      </div>

      {/* Camera controls (disabled) */}
      <PanelWrapper title="Camera Controls">
        <div className="space-y-2 opacity-40 pointer-events-none">
          {CAPTURE_CONTROLS.map((ctrl) => (
            <div key={ctrl.label} className="flex items-center justify-between">
              <span className="text-[11px] text-arc-text-3">{ctrl.label}</span>
              <span className="text-[11px] text-arc-text-2 tabular-nums">{ctrl.value}</span>
            </div>
          ))}
        </div>
      </PanelWrapper>

      {/* Capture button (disabled) */}
      <div className="px-3 py-3">
        <button
          type="button"
          disabled
          className="w-full rounded-[var(--arc-radius-button)] bg-arc-bg-3 py-2.5 text-xs font-semibold text-arc-text-3 opacity-40"
        >
          Capture Frame
        </button>
      </div>
    </div>
  );
}
