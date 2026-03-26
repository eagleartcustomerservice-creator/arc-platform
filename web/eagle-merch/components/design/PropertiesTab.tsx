'use client';

import { useState, useEffect, useCallback } from 'react';
import { FONT_FAMILIES, COLOR_SWATCHES } from '../../lib/fonts';

interface PropertiesTabProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedObject: any | null;
  pixelsPerInch: number;
  onUpdateSelected: (props: Record<string, unknown>) => void;
  onDeleteSelected: () => void;
}

export default function PropertiesTab({
  selectedObject,
  pixelsPerInch,
  onUpdateSelected,
  onDeleteSelected,
}: PropertiesTabProps) {
  const [lockAspect, setLockAspect] = useState(true);

  // Position in inches
  const [xIn, setXIn] = useState(0);
  const [yIn, setYIn] = useState(0);

  // Size in inches
  const [wIn, setWIn] = useState(0);
  const [hIn, setHIn] = useState(0);

  // Rotation & opacity
  const [rotation, setRotation] = useState(0);
  const [opacity, setOpacity] = useState(100);

  // Text properties
  const [fontFamily, setFontFamily] = useState('Inter');
  const [fontSize, setFontSize] = useState(36);
  const [fill, setFill] = useState('#000000');
  const [fontWeight, setFontWeight] = useState<'normal' | 'bold'>('normal');
  const [fontStyle, setFontStyle] = useState<'normal' | 'italic'>('normal');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('left');

  const ppi = pixelsPerInch || 72;
  const isText = selectedObject && (selectedObject.type === 'i-text' || selectedObject.type === 'text' || selectedObject.type === 'textbox');

  // Sync from selectedObject
  useEffect(() => {
    if (!selectedObject) return;
    setXIn((selectedObject.left ?? 0) / ppi);
    setYIn((selectedObject.top ?? 0) / ppi);
    setWIn(((selectedObject.width ?? 0) * (selectedObject.scaleX ?? 1)) / ppi);
    setHIn(((selectedObject.height ?? 0) * (selectedObject.scaleY ?? 1)) / ppi);
    setRotation(selectedObject.angle ?? 0);
    setOpacity(Math.round((selectedObject.opacity ?? 1) * 100));

    if (isText) {
      setFontFamily(selectedObject.fontFamily ?? 'Inter');
      setFontSize(selectedObject.fontSize ?? 36);
      setFill(selectedObject.fill ?? '#000000');
      setFontWeight(selectedObject.fontWeight === 'bold' || selectedObject.fontWeight === 700 ? 'bold' : 'normal');
      setFontStyle(selectedObject.fontStyle === 'italic' ? 'italic' : 'normal');
      setTextAlign(selectedObject.textAlign ?? 'left');
    }
  }, [selectedObject, ppi, isText]);

  const update = useCallback(
    (props: Record<string, unknown>) => {
      onUpdateSelected(props);
    },
    [onUpdateSelected],
  );

  /* ── Position ──────────────────────────────────────────────── */
  const handleX = (v: number) => {
    setXIn(v);
    update({ left: v * ppi });
  };
  const handleY = (v: number) => {
    setYIn(v);
    update({ top: v * ppi });
  };

  /* ── Size ───────────────────────────────────────────────────── */
  const handleWidth = (v: number) => {
    if (v <= 0) return;
    const origW = (selectedObject?.width ?? 1) * (selectedObject?.scaleX ?? 1);
    const origH = (selectedObject?.height ?? 1) * (selectedObject?.scaleY ?? 1);
    const newScaleX = (v * ppi) / (selectedObject?.width ?? 1);
    const props: Record<string, unknown> = { scaleX: newScaleX };
    setWIn(v);
    if (lockAspect && origW > 0) {
      const ratio = origH / origW;
      const newH = v * ratio;
      const newScaleY = (newH * ppi) / (selectedObject?.height ?? 1);
      props.scaleY = newScaleY;
      setHIn(newH);
    }
    update(props);
  };

  const handleHeight = (v: number) => {
    if (v <= 0) return;
    const origW = (selectedObject?.width ?? 1) * (selectedObject?.scaleX ?? 1);
    const origH = (selectedObject?.height ?? 1) * (selectedObject?.scaleY ?? 1);
    const newScaleY = (v * ppi) / (selectedObject?.height ?? 1);
    const props: Record<string, unknown> = { scaleY: newScaleY };
    setHIn(v);
    if (lockAspect && origH > 0) {
      const ratio = origW / origH;
      const newW = v * ratio;
      const newScaleX = (newW * ppi) / (selectedObject?.width ?? 1);
      props.scaleX = newScaleX;
      setWIn(newW);
    }
    update(props);
  };

  /* ── Scale presets ──────────────────────────────────────────── */
  const handleScale = (pct: number) => {
    const factor = pct / 100;
    update({ scaleX: factor, scaleY: factor });
    if (selectedObject) {
      setWIn(((selectedObject.width ?? 0) * factor) / ppi);
      setHIn(((selectedObject.height ?? 0) * factor) / ppi);
    }
  };

  /* ── Rotation ───────────────────────────────────────────────── */
  const handleRotation = (v: number) => {
    setRotation(v);
    update({ angle: v });
  };

  /* ── Opacity ────────────────────────────────────────────────── */
  const handleOpacity = (v: number) => {
    setOpacity(v);
    update({ opacity: v / 100 });
  };

  /* ── Text helpers ───────────────────────────────────────────── */
  const handleFontFamily = (v: string) => { setFontFamily(v); update({ fontFamily: v }); };
  const handleFontSize = (v: number) => { const c = Math.min(200, Math.max(8, v)); setFontSize(c); update({ fontSize: c }); };
  const handleFill = (v: string) => { setFill(v); update({ fill: v }); };
  const handleBold = () => { const n = fontWeight === 'bold' ? 'normal' : 'bold'; setFontWeight(n); update({ fontWeight: n }); };
  const handleItalic = () => { const n = fontStyle === 'italic' ? 'normal' : 'italic'; setFontStyle(n); update({ fontStyle: n }); };
  const handleAlign = (v: 'left' | 'center' | 'right') => { setTextAlign(v); update({ textAlign: v }); };

  /* ── Empty state ────────────────────────────────────────────── */
  if (!selectedObject) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <svg
          className="w-10 h-10 text-arc-text-3 mb-3"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75"
          />
        </svg>
        <p className="text-sm text-arc-text-3">Select an object on the canvas to edit its properties</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Position ─────────────────────────────────────────── */}
      <div>
        <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">Position (inches)</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs text-arc-text-3">X</span>
            <input
              type="number"
              step={0.01}
              value={Number(xIn.toFixed(2))}
              onChange={(e) => handleX(Number(e.target.value))}
              className="w-full border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-arc-text-3">Y</span>
            <input
              type="number"
              step={0.01}
              value={Number(yIn.toFixed(2))}
              onChange={(e) => handleY(Number(e.target.value))}
              className="w-full border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
            />
          </label>
        </div>
      </div>

      {/* ── Size ─────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider">Size (inches)</p>
          <button
            type="button"
            onClick={() => setLockAspect(!lockAspect)}
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              lockAspect
                ? 'border-[#f77f00] text-[#f77f00] bg-[#f77f00]/10'
                : 'border-arc-border-1 text-arc-text-3'
            }`}
            aria-label={lockAspect ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
          >
            {lockAspect ? '\uD83D\uDD12 Locked' : '\uD83D\uDD13 Free'}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs text-arc-text-3">W</span>
            <input
              type="number"
              step={0.01}
              min={0.01}
              value={Number(wIn.toFixed(2))}
              onChange={(e) => handleWidth(Number(e.target.value))}
              className="w-full border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-arc-text-3">H</span>
            <input
              type="number"
              step={0.01}
              min={0.01}
              value={Number(hIn.toFixed(2))}
              onChange={(e) => handleHeight(Number(e.target.value))}
              className="w-full border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
            />
          </label>
        </div>
      </div>

      {/* ── Scale Presets ────────────────────────────────────── */}
      <div>
        <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">Scale Presets</p>
        <div className="flex gap-1.5">
          {[50, 75, 100, 125, 150].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => handleScale(pct)}
              className="flex-1 py-1.5 text-xs rounded-lg border border-arc-border-1 text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
            >
              {pct}%
            </button>
          ))}
        </div>
      </div>

      {/* ── Rotation ─────────────────────────────────────────── */}
      <div>
        <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">Rotation</p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            step={1}
            value={Math.round(rotation)}
            onChange={(e) => handleRotation(Number(e.target.value))}
            className="flex-1 border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
          />
          <span className="text-xs text-arc-text-3">deg</span>
          <button
            type="button"
            onClick={() => handleRotation(rotation - 90)}
            className="p-1.5 rounded-lg border border-arc-border-1 text-arc-text-3 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
            aria-label="Rotate -90 degrees"
          >
            &#x21BA;
          </button>
          <button
            type="button"
            onClick={() => handleRotation(rotation + 90)}
            className="p-1.5 rounded-lg border border-arc-border-1 text-arc-text-3 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
            aria-label="Rotate +90 degrees"
          >
            &#x21BB;
          </button>
        </div>
      </div>

      {/* ── Opacity ──────────────────────────────────────────── */}
      <div>
        <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">
          Opacity &mdash; {opacity}%
        </p>
        <input
          type="range"
          min={0}
          max={100}
          value={opacity}
          onChange={(e) => handleOpacity(Number(e.target.value))}
          className="w-full accent-[#f77f00]"
        />
      </div>

      {/* ── Text properties (only for text objects) ──────────── */}
      {isText && (
        <>
          <div className="border-t border-arc-border-1 pt-4">
            <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-3">
              Text Properties
            </p>

            {/* Font family */}
            <label className="block mb-3">
              <span className="text-xs text-arc-text-3 mb-1 block">Font Family</span>
              <select
                value={fontFamily}
                onChange={(e) => handleFontFamily(e.target.value)}
                className="w-full border border-arc-border-1 rounded-lg px-3 py-2 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f} value={f} style={{ fontFamily: f }}>
                    {f}
                  </option>
                ))}
              </select>
            </label>

            {/* Font size */}
            <label className="block mb-3">
              <span className="text-xs text-arc-text-3 mb-1 block">Font Size</span>
              <input
                type="number"
                min={8}
                max={200}
                value={fontSize}
                onChange={(e) => handleFontSize(Number(e.target.value))}
                className="w-full border border-arc-border-1 rounded-lg px-3 py-2 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none"
              />
            </label>

            {/* Color swatches */}
            <div className="mb-3">
              <span className="text-xs text-arc-text-3 mb-1.5 block">Color</span>
              <div className="grid grid-cols-5 gap-2 mb-2">
                {COLOR_SWATCHES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    onClick={() => handleFill(s.hex)}
                    title={s.name}
                    className={`w-8 h-8 rounded-full border transition-all ${
                      fill.toLowerCase() === s.hex.toLowerCase()
                        ? 'border-[#f77f00] scale-110 ring-1 ring-[#f77f00]'
                        : 'border-arc-border-1 hover:border-arc-text-3'
                    }`}
                    style={{ backgroundColor: s.hex }}
                    aria-label={s.name}
                  />
                ))}
              </div>
              <input
                type="text"
                value={fill}
                onChange={(e) => {
                  const v = e.target.value;
                  setFill(v);
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) update({ fill: v });
                }}
                placeholder="#000000"
                className="w-full border border-arc-border-1 rounded-lg px-3 py-2 text-sm bg-arc-bg-3 text-arc-text-1 focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none font-mono"
              />
            </div>

            {/* Bold / Italic */}
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={handleBold}
                className={`flex-1 py-2 rounded-lg border text-sm font-bold transition-colors ${
                  fontWeight === 'bold'
                    ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                    : 'border-arc-border-1 text-arc-text-2 hover:border-arc-text-3'
                }`}
              >
                B
              </button>
              <button
                type="button"
                onClick={handleItalic}
                className={`flex-1 py-2 rounded-lg border text-sm italic transition-colors ${
                  fontStyle === 'italic'
                    ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                    : 'border-arc-border-1 text-arc-text-2 hover:border-arc-text-3'
                }`}
              >
                I
              </button>
            </div>

            {/* Alignment */}
            <div className="flex gap-2">
              {(['left', 'center', 'right'] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  onClick={() => handleAlign(align)}
                  className={`flex-1 py-2 rounded-lg border text-sm transition-colors ${
                    textAlign === align
                      ? 'border-[#f77f00] bg-[#f77f00]/10 text-[#f77f00]'
                      : 'border-arc-border-1 text-arc-text-2 hover:border-arc-text-3'
                  }`}
                  aria-label={`Align ${align}`}
                >
                  {align === 'left' && (
                    <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" d="M3 6h18M3 12h12M3 18h16" />
                    </svg>
                  )}
                  {align === 'center' && (
                    <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" d="M3 6h18M6 12h12M4 18h16" />
                    </svg>
                  )}
                  {align === 'right' && (
                    <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" d="M3 6h18M9 12h12M5 18h16" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Delete ────────────────────────────────────────────── */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onDeleteSelected}
          className="w-full py-2.5 px-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm font-semibold hover:bg-red-500/20 transition-colors"
        >
          Delete Object
        </button>
      </div>
    </div>
  );
}
