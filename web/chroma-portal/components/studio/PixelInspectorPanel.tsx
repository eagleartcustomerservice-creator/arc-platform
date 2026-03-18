'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PixelSample, PinnedSample, PixelInspector } from '../../lib/color/PixelInspector';

interface PixelInspectorPanelProps {
  inspector: PixelInspector;
  softProofEnabled: boolean;
}

function srgb8(v: number): number {
  return Math.round(v * 255);
}

function rgbCss(rgb: readonly [number, number, number]): string {
  return `rgb(${srgb8(rgb[0])}, ${srgb8(rgb[1])}, ${srgb8(rgb[2])})`;
}

function deltaLabel(d: number): string {
  if (d < 0.005) return 'Minimal';
  if (d < 0.02) return 'Low';
  if (d < 0.05) return 'Moderate';
  return 'High';
}

function deltaColor(d: number): string {
  if (d < 0.005) return 'text-green-400';
  if (d < 0.02) return 'text-yellow-400';
  if (d < 0.05) return 'text-orange-400';
  return 'text-red-400';
}

function ChannelRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-arc-text-3 w-3">{label}</span>
      <span className="font-mono">{value.toFixed(4)}</span>
      <span className="text-arc-text-3 font-mono text-[8px] w-5 text-right">{srgb8(value)}</span>
    </div>
  );
}

function ColorSwatch({ rgb }: { rgb: readonly [number, number, number] }) {
  return (
    <div
      className="w-5 h-5 rounded border border-arc-border-1"
      style={{ backgroundColor: rgbCss(rgb) }}
      title={`sRGB ${srgb8(rgb[0])}, ${srgb8(rgb[1])}, ${srgb8(rgb[2])}`}
    />
  );
}

function SampleBlock({
  label,
  rgb,
}: {
  label: string;
  rgb: readonly [number, number, number];
}) {
  return (
    <div className="rounded border border-arc-border-1 p-1.5 space-y-0.5">
      <div className="flex items-center justify-between">
        <span className="text-[9px] uppercase text-arc-text-3 font-medium">{label}</span>
        <ColorSwatch rgb={rgb} />
      </div>
      <ChannelRow label="R" value={rgb[0]} />
      <ChannelRow label="G" value={rgb[1]} />
      <ChannelRow label="B" value={rgb[2]} />
    </div>
  );
}

function PinnedRow({
  pin,
  onRemove,
}: {
  pin: PinnedSample;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded border border-arc-border-1 px-1.5 py-1">
      <ColorSwatch rgb={pin.base} />
      <ColorSwatch rgb={pin.proof} />
      <div className="flex-1 min-w-0">
        <div className="text-[9px] text-arc-text-3 truncate">
          ({pin.imgX}, {pin.imgY})
        </div>
        <div className={`text-[9px] font-mono ${deltaColor(pin.delta)}`}>
          {pin.delta.toFixed(5)}
        </div>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="text-[9px] text-arc-text-3 hover:text-arc-text-1 px-1"
        title="Remove pin"
      >
        x
      </button>
    </div>
  );
}

export function PixelInspectorPanel({ inspector, softProofEnabled }: PixelInspectorPanelProps) {
  const [, forceUpdate] = useState(0);
  const enabled = inspector.isEnabled();

  // Subscribe to inspector changes
  useEffect(() => {
    inspector.onSampleChange(() => forceUpdate((n) => n + 1));
    return () => inspector.onSampleChange(() => {});
  }, [inspector]);

  const sample = inspector.getSample();
  const pinned = inspector.getPinnedSamples();

  const handleToggle = useCallback(() => {
    inspector.toggle();
    forceUpdate((n) => n + 1);
  }, [inspector]);

  const handlePin = useCallback(() => {
    inspector.pinCurrent();
  }, [inspector]);

  const handleClearPins = useCallback(() => {
    inspector.clearPins();
  }, [inspector]);

  return (
    <div className="border-t border-arc-border-1 px-3 py-2 space-y-2">
      {/* Header + toggle */}
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">
          Pixel Inspector
        </span>
        <button
          type="button"
          onClick={handleToggle}
          className={`px-2 py-0.5 text-[10px] rounded font-medium transition-colors ${
            enabled
              ? 'bg-arc-gold-1 text-arc-black'
              : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
          }`}
        >
          {enabled ? 'On' : 'Off'}
        </button>
      </div>

      {/* Active inspector */}
      {enabled && (
        <div className="space-y-2 text-[10px] text-arc-text-1">
          {sample ? (
            <>
              {/* Coordinates */}
              <div className="text-[9px] text-arc-text-3">
                x={sample.imgX} y={sample.imgY}
              </div>

              {/* Source (raw) + Base + Proof */}
              <div className="grid grid-cols-3 gap-1">
                <SampleBlock label="Source" rgb={sample.source} />
                <SampleBlock label="Base" rgb={sample.base} />
                <SampleBlock
                  label={softProofEnabled ? 'Proof' : 'Output'}
                  rgb={sample.proof}
                />
              </div>

              {/* Delta */}
              {softProofEnabled && (
                <div className="flex items-center justify-between rounded border border-arc-border-1 px-1.5 py-1">
                  <span className="text-[9px] uppercase text-arc-text-3 font-medium">Delta</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`font-mono ${deltaColor(sample.delta)}`}>
                      {sample.delta.toFixed(5)}
                    </span>
                    <span className={`text-[8px] ${deltaColor(sample.delta)}`}>
                      {deltaLabel(sample.delta)}
                    </span>
                  </div>
                </div>
              )}

              {/* Pin button */}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handlePin}
                  className="flex-1 rounded border border-arc-border-1 px-2 py-0.5 text-[9px] text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-colors"
                >
                  Pin Sample
                </button>
                {pinned.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearPins}
                    className="rounded border border-arc-border-1 px-2 py-0.5 text-[9px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="text-[9px] text-arc-text-3 italic">
              Hover over image to inspect pixels
            </div>
          )}

          {/* Pinned samples */}
          {pinned.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9px] uppercase text-arc-text-3 font-medium">
                Pinned ({pinned.length})
              </div>
              {pinned.map((pin) => (
                <PinnedRow
                  key={pin.id}
                  pin={pin}
                  onRemove={() => inspector.removePin(pin.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
