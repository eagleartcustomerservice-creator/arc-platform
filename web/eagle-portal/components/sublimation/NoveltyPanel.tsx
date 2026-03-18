'use client';

import { useState, useEffect } from 'react';
import { NOVELTY_ICONS } from './NoveltySilhouettes';

// ── Types ────────────────────────────────────────────────────────────────────

interface NoveltyTemplate {
  template_id: string;
  garment_type: string;
  garment_label: string;
  category: string;
  product_type: string;
  geometry_type: string;
  print_area_width_in: number | null;
  print_area_height_in: number | null;
  safe_zone_inset_in: number;
  bleed_in: number;
  wrap_circumference_in: number | null;
  material_id: string;
}

interface NoveltyConfig {
  templateId: string;
  garmentType: string;
  printAreaWidthIn: number;
  printAreaHeightIn: number;
  bleedIn: number;
  geometryType: string;
  wrapCircumferenceIn?: number;
  materialId: string;
}

interface NoveltyPanelProps {
  templates: NoveltyTemplate[];
  imageUrl: string | null;
  onConfigChange: (config: NoveltyConfig) => void;
}

// ── Constants ────────────────────────────────────────────────────────────────

type NoveltyCategory = 'drinkware' | 'home_decor' | 'accessories';

const CATEGORY_TABS: { key: NoveltyCategory; label: string }[] = [
  { key: 'drinkware', label: 'Drinkware' },
  { key: 'home_decor', label: 'Home & D\u00e9cor' },
  { key: 'accessories', label: 'Accessories' },
];

const GEOMETRY_BADGE: Record<string, { label: string; color: string }> = {
  cylindrical_wrap: { label: 'Cylindrical', color: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  flat:             { label: 'Flat',        color: 'bg-gray-500/15 text-gray-400 border-gray-500/30' },
  round:            { label: 'Round',       color: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
  tapered:          { label: 'Tapered',     color: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
};

// ── Component ────────────────────────────────────────────────────────────────

export function NoveltyPanel({ templates, imageUrl, onConfigChange }: NoveltyPanelProps) {
  const [category, setCategory] = useState<NoveltyCategory>('drinkware');
  const [selectedId, setSelectedId] = useState('');

  // Filter templates by active category
  const filtered = templates.filter((t) => t.category === category);

  const selected = templates.find((t) => t.template_id === selectedId) ?? null;

  // Emit config whenever selection changes
  useEffect(() => {
    if (!selected) return;
    const config: NoveltyConfig = {
      templateId: selected.template_id,
      garmentType: selected.garment_type,
      printAreaWidthIn: selected.print_area_width_in ?? 0,
      printAreaHeightIn: selected.print_area_height_in ?? 0,
      bleedIn: selected.bleed_in,
      geometryType: selected.geometry_type,
      materialId: selected.material_id,
    };
    if (selected.wrap_circumference_in != null) {
      config.wrapCircumferenceIn = selected.wrap_circumference_in;
    }
    onConfigChange(config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const areaW = selected?.print_area_width_in ?? 0;
  const areaH = selected?.print_area_height_in ?? 0;
  const geo = selected?.geometry_type ?? 'flat';
  const safeInset = selected?.safe_zone_inset_in ?? 0;
  const bleedIn = selected?.bleed_in ?? 0;
  const circumference = selected?.wrap_circumference_in ?? 0;

  return (
    <div className="space-y-4">
      {/* ── Category sub-tab buttons ─────────────────────────── */}
      <div className="flex gap-1 rounded-lg bg-arc-bg-1 p-0.5">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setCategory(tab.key)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              category === tab.key
                ? 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/30'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Product card grid (2-col) ────────────────────────── */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {filtered.map((tmpl) => {
            const Icon = NOVELTY_ICONS[tmpl.template_id];
            const isSelected = selectedId === tmpl.template_id;
            const badge = GEOMETRY_BADGE[tmpl.geometry_type] ?? GEOMETRY_BADGE.flat;
            const w = tmpl.print_area_width_in;
            const h = tmpl.print_area_height_in;

            return (
              <button
                key={tmpl.template_id}
                onClick={() => setSelectedId(tmpl.template_id)}
                className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 transition-all ${
                  isSelected
                    ? 'border-[#f77f00]/40 bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                    : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                }`}
              >
                {Icon ? (
                  <Icon className="h-[50px] w-[40px] text-arc-text-2" />
                ) : (
                  <div className="h-[50px] w-[40px] rounded bg-arc-bg-3" />
                )}
                <span className="text-[10px] font-medium text-arc-text-1 text-center leading-tight">
                  {tmpl.garment_label}
                </span>
                {w != null && h != null && (
                  <span className="text-[9px] font-mono text-arc-text-3">
                    {w}&quot; x {h}&quot;
                  </span>
                )}
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider rounded-full border ${badge.color}`}
                >
                  {badge.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-arc-border-1 bg-arc-bg-1/50 p-6 text-center">
          <p className="text-xs text-arc-text-3">No products in this category.</p>
        </div>
      )}

      {/* ── Flat Preview — geometry-aware ─────────────────────── */}
      {selected && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Preview</p>

          {/* flat geometry */}
          {geo === 'flat' && (
            <div
              className="relative rounded-lg border border-arc-border-1 bg-arc-bg-1 overflow-hidden flex items-center justify-center"
              style={{
                aspectRatio: areaW > 0 && areaH > 0 ? `${areaW} / ${areaH}` : '1 / 1',
                minHeight: 140,
              }}
            >
              {/* Bleed border (outer) */}
              <div
                className="absolute border-2 border-dashed border-red-400/30 rounded pointer-events-none"
                style={{
                  inset: 4,
                }}
              />
              {/* Safe zone border (inner) */}
              <div
                className="absolute border-2 border-dashed border-blue-400/30 rounded pointer-events-none"
                style={{
                  inset: safeInset > 0 ? `${Math.max(8, safeInset * 16)}px` : 16,
                }}
              />
              {imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="Product preview"
                  className="absolute inset-0 w-full h-full object-contain"
                />
              )}
              {!imageUrl && (
                <svg className="w-10 h-10 text-arc-text-3/20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                </svg>
              )}
              {/* Overlay badge */}
              <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between">
                <span className="rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">
                  {areaW}&quot; x {areaH}&quot; &middot; flat
                </span>
                <span className="rounded bg-black/60 px-2 py-1 text-[9px] font-mono text-white/70">
                  Bleed: {bleedIn}&quot;
                </span>
              </div>
            </div>
          )}

          {/* cylindrical_wrap geometry */}
          {geo === 'cylindrical_wrap' && (
            <div
              className="relative rounded-lg border border-arc-border-1 bg-arc-bg-1 overflow-hidden flex items-center justify-center"
              style={{
                aspectRatio: circumference > 0 && areaH > 0 ? `${circumference} / ${areaH}` : '3 / 1',
                minHeight: 140,
              }}
            >
              {imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="Wrap preview"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              {!imageUrl && (
                <svg className="w-10 h-10 text-arc-text-3/20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                </svg>
              )}
              {/* Vertical dashed center line (seam) */}
              <div className="absolute top-0 bottom-0 left-1/2 w-0 border-l-2 border-dashed border-[#f77f00]/40 pointer-events-none" />
              {/* Overlay badge */}
              <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between">
                <span className="rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">
                  {areaW}&quot; x {areaH}&quot; &middot; cylindrical
                </span>
                <span className="rounded bg-black/60 px-2 py-1 text-[9px] font-mono text-white/70">
                  Bleed: {bleedIn}&quot;
                </span>
              </div>
            </div>
          )}
          {geo === 'cylindrical_wrap' && circumference > 0 && (
            <p className="text-[10px] text-arc-text-3 text-center">
              Wraps {circumference}&quot; circumference
            </p>
          )}

          {/* round geometry */}
          {geo === 'round' && (
            <div className="flex flex-col items-center gap-2">
              <div
                className="relative border border-arc-border-1 bg-arc-bg-1 overflow-hidden flex items-center justify-center"
                style={{
                  width: 180,
                  height: 180,
                  borderRadius: '50%',
                }}
              >
                {imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt="Round preview"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                {!imageUrl && (
                  <svg className="w-10 h-10 text-arc-text-3/20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                  </svg>
                )}
                {/* Inner dashed circle (safe zone) */}
                <div
                  className="absolute border-2 border-dashed border-blue-400/30 pointer-events-none"
                  style={{
                    inset: safeInset > 0 ? `${Math.max(8, safeInset * 16)}px` : 16,
                    borderRadius: '50%',
                  }}
                />
              </div>
              <span className="rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">
                {areaW}&quot; x {areaH}&quot; &middot; round | Bleed: {bleedIn}&quot;
              </span>
            </div>
          )}

          {/* tapered geometry */}
          {geo === 'tapered' && (
            <div
              className="relative rounded-lg border border-arc-border-1 bg-arc-bg-1 overflow-hidden flex items-center justify-center"
              style={{
                aspectRatio: areaW > 0 && areaH > 0 ? `${areaW} / ${areaH}` : '4 / 3',
                minHeight: 140,
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  clipPath: 'polygon(5% 0, 95% 0, 100% 100%, 0 100%)',
                  overflow: 'hidden',
                }}
              >
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt="Tapered preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-arc-bg-3/30" />
                )}
              </div>
              {/* Tapered outline */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                <polygon
                  points="5,0 95,0 100,100 0,100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.5"
                  className="text-arc-text-3/30"
                />
              </svg>
              {/* Overlay badge */}
              <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between z-10">
                <span className="rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">
                  {areaW}&quot; x {areaH}&quot; &middot; tapered
                </span>
                <span className="rounded bg-black/60 px-2 py-1 text-[9px] font-mono text-white/70">
                  Bleed: {bleedIn}&quot;
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
