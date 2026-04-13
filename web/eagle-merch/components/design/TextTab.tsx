'use client';

import { useState, useEffect, useCallback } from 'react';
import { FONT_FAMILIES, COLOR_SWATCHES } from '../../lib/fonts';

interface TextTabProps {
  onAddText: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedObject: any | null;
  onUpdateSelected: (props: Record<string, unknown>) => void;
}

export default function TextTab({ onAddText, selectedObject, onUpdateSelected }: TextTabProps) {
  const [fontFamily, setFontFamily] = useState('Inter');
  const [fontSize, setFontSize] = useState(36);
  const [fill, setFill] = useState('#000000');
  const [fontWeight, setFontWeight] = useState<'normal' | 'bold'>('normal');
  const [fontStyle, setFontStyle] = useState<'normal' | 'italic'>('normal');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('left');

  const isTextSelected = selectedObject && (selectedObject.type === 'i-text' || selectedObject.type === 'text' || selectedObject.type === 'textbox');

  // Sync controls when selected object changes
  useEffect(() => {
    if (!isTextSelected) return;
    setFontFamily(selectedObject.fontFamily ?? 'Inter');
    setFontSize(selectedObject.fontSize ?? 36);
    setFill(selectedObject.fill ?? '#000000');
    setFontWeight(selectedObject.fontWeight === 'bold' || selectedObject.fontWeight === 700 ? 'bold' : 'normal');
    setFontStyle(selectedObject.fontStyle === 'italic' ? 'italic' : 'normal');
    setTextAlign(selectedObject.textAlign ?? 'left');
  }, [selectedObject, isTextSelected]);

  const update = useCallback(
    (props: Record<string, unknown>) => {
      onUpdateSelected(props);
    },
    [onUpdateSelected],
  );

  const handleFontFamily = (v: string) => {
    setFontFamily(v);
    update({ fontFamily: v });
  };

  const handleFontSize = (v: number) => {
    const clamped = Math.min(200, Math.max(8, v));
    setFontSize(clamped);
    update({ fontSize: clamped });
  };

  const handleFill = (v: string) => {
    setFill(v);
    update({ fill: v });
  };

  const handleBold = () => {
    const next = fontWeight === 'bold' ? 'normal' : 'bold';
    setFontWeight(next);
    update({ fontWeight: next });
  };

  const handleItalic = () => {
    const next = fontStyle === 'italic' ? 'normal' : 'italic';
    setFontStyle(next);
    update({ fontStyle: next });
  };

  const handleAlign = (v: 'left' | 'center' | 'right') => {
    setTextAlign(v);
    update({ textAlign: v });
  };

  return (
    <div className="space-y-4">
      {/* Add Text button */}
      <button
        type="button"
        onClick={onAddText}
        className="w-full py-2.5 px-4 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-semibold transition-colors"
      >
        Add Text
      </button>

      {/* Divider */}
      <div className="border-t border-arc-border-1" />

      {/* Font controls */}
      <div className={isTextSelected ? '' : 'opacity-40 pointer-events-none'}>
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
          {/* Hex input */}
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
    </div>
  );
}
