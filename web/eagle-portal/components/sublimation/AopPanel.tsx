'use client';

import { useState, useEffect, useCallback } from 'react';
import api from '@arc/shared/lib/api-client';
import { GARMENT_ICONS } from './GarmentSilhouettes';

// ── Types ────────────────────────────────────────────────────────────────────

type RepeatType = 'straight' | 'half_drop' | 'brick';

interface TemplatePanel {
  panel_id: string;
  label: string;
}

interface Template {
  template_id: string;
  garment_type: string;
  garment_label: string;
  category: string;
  panels: TemplatePanel[];
}

interface PanelDimension {
  panelId: string;
  widthIn: number;
  heightIn: number;
}

interface AopConfig {
  repeatType: RepeatType;
  tileScale: number;
  garmentType: string;
  garmentSize: string;
  panels: PanelDimension[];
}

interface AopPanelProps {
  templates: Template[];
  imageUrl: string | null;
  onConfigChange: (config: AopConfig) => void;
}

// ── Constants ────────────────────────────────────────────────────────────────

const REPEAT_OPTIONS: { value: RepeatType; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'half_drop', label: 'Half-Drop' },
  { value: 'brick', label: 'Brick' },
];

const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'Custom'] as const;

const CATEGORY_ORDER = ['Tops', 'Bottoms', 'Activewear', 'Accessories'] as const;

// ── Repeat Pattern Icon ──────────────────────────────────────────────────────

function RepeatPatternIcon({ type, active }: { type: RepeatType; active: boolean }) {
  const color = active ? '#f77f00' : 'currentColor';
  const cellW = 12;
  const cellH = 12;
  const gap = 2;

  const cells: { x: number; y: number }[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let x = col * (cellW + gap);
      let y = row * (cellH + gap);

      if (type === 'half_drop' && col % 2 === 1) {
        y += (cellH + gap) / 2;
      } else if (type === 'brick' && row % 2 === 1) {
        x += (cellW + gap) / 2;
      }

      cells.push({ x, y });
    }
  }

  const viewW = 3 * cellW + 2 * gap + (type === 'brick' ? (cellW + gap) / 2 : 0);
  const viewH = 3 * cellH + 2 * gap + (type === 'half_drop' ? (cellH + gap) / 2 : 0);

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="w-8 h-8"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {cells.map((c, i) => (
        <rect
          key={i}
          x={c.x}
          y={c.y}
          width={cellW}
          height={cellH}
          rx={1}
          stroke={color}
          strokeWidth={1}
          fill={active ? `${color}20` : 'transparent'}
        />
      ))}
    </svg>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

export function AopPanel({ templates, imageUrl, onConfigChange }: AopPanelProps) {
  const [repeatType, setRepeatType] = useState<RepeatType>('straight');
  const [tileScale, setTileScale] = useState(1.0);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [panelDimensions, setPanelDimensions] = useState<PanelDimension[]>([]);
  const [sizeChart, setSizeChart] = useState<Record<string, Record<string, { width_in: number; height_in: number }>> | null>(null);

  // Group templates by category
  const grouped: Record<string, Template[]> = {};
  for (const cat of CATEGORY_ORDER) {
    grouped[cat] = [];
  }
  for (const t of templates) {
    const cat = t.category || 'Accessories';
    const key = CATEGORY_ORDER.find((c) => c.toLowerCase() === cat.toLowerCase()) ?? 'Accessories';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(t);
  }

  // Fetch full template with size chart
  useEffect(() => {
    if (!selectedTemplateId) return;
    let cancelled = false;

    api.eagleSublimation.getTemplate(selectedTemplateId).then((res: any) => {
      if (cancelled) return;
      const template = res?.template ?? res?.data?.template ?? res;
      const chart = template?.size_chart_json ?? null;
      if (chart && typeof chart === 'object') {
        setSizeChart(chart);
      } else if (typeof chart === 'string') {
        try { setSizeChart(JSON.parse(chart)); } catch { setSizeChart(null); }
      } else {
        setSizeChart(null);
      }
    }).catch(() => {
      if (!cancelled) setSizeChart(null);
    });

    return () => { cancelled = true; };
  }, [selectedTemplateId]);

  // Build panel dimensions
  const buildPanelDimensions = useCallback(
    (templateId: string, size: string, chart: typeof sizeChart): PanelDimension[] => {
      const tmpl = templates.find((t) => t.template_id === templateId);
      if (!tmpl) return [];
      return tmpl.panels.map((p) => {
        if (size !== 'Custom' && chart && chart[size] && chart[size][p.panel_id]) {
          return {
            panelId: p.panel_id,
            widthIn: chart[size][p.panel_id].width_in,
            heightIn: chart[size][p.panel_id].height_in,
          };
        }
        return { panelId: p.panel_id, widthIn: 16, heightIn: 24 };
      });
    },
    [templates],
  );

  // Update panels when template / size / chart changes
  useEffect(() => {
    if (!selectedTemplateId) return;
    const dims = buildPanelDimensions(selectedTemplateId, selectedSize, sizeChart);
    setPanelDimensions(dims);
  }, [selectedTemplateId, selectedSize, sizeChart, buildPanelDimensions]);

  // Emit config on changes
  useEffect(() => {
    if (!selectedTemplateId) return;
    const tmpl = templates.find((t) => t.template_id === selectedTemplateId);
    if (!tmpl) return;
    onConfigChange({
      repeatType,
      tileScale,
      garmentType: tmpl.garment_type,
      garmentSize: selectedSize,
      panels: panelDimensions,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatType, tileScale, selectedTemplateId, selectedSize, panelDimensions]);

  function handleTemplateSelect(templateId: string) {
    setSelectedTemplateId(templateId);
    setSizeChart(null);
  }

  const selectedTemplate = templates.find((t) => t.template_id === selectedTemplateId);
  const isCustom = selectedSize === 'Custom';

  function handleCustomDimensionChange(panelId: string, field: 'widthIn' | 'heightIn', value: number) {
    setPanelDimensions((prev) =>
      prev.map((p) => (p.panelId === panelId ? { ...p, [field]: value } : p)),
    );
  }

  // Build tiled background style for garment overlay
  function tiledBgStyle(): React.CSSProperties {
    if (!imageUrl) return {};
    const basePx = 80 * tileScale;
    const base: React.CSSProperties = {
      backgroundImage: `url(${imageUrl})`,
      backgroundRepeat: 'repeat',
      backgroundSize: `${basePx}px ${basePx}px`,
    };

    if (repeatType === 'half_drop') {
      return {
        backgroundImage: `url(${imageUrl}), url(${imageUrl})`,
        backgroundRepeat: 'repeat',
        backgroundSize: `${basePx * 2}px ${basePx}px`,
        backgroundPosition: `0 0, ${basePx}px ${basePx / 2}px`,
      };
    }

    if (repeatType === 'brick') {
      return {
        backgroundImage: `url(${imageUrl}), url(${imageUrl})`,
        backgroundRepeat: 'repeat',
        backgroundSize: `${basePx}px ${basePx * 2}px`,
        backgroundPosition: `0 0, ${basePx / 2}px ${basePx}px`,
      };
    }

    return base;
  }

  const GarmentIcon = selectedTemplate ? GARMENT_ICONS[selectedTemplate.garment_type] : null;

  return (
    <div className="space-y-4">
      {/* ── Repeat Type ───────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Repeat Type
        </p>
        <div className="flex gap-2">
          {REPEAT_OPTIONS.map((opt) => {
            const active = repeatType === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setRepeatType(opt.value)}
                className={`flex flex-col items-center gap-1.5 rounded-lg border px-4 py-3 transition-all flex-1 ${
                  active
                    ? 'border-[#f77f00] bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                    : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                }`}
              >
                <RepeatPatternIcon type={opt.value} active={active} />
                <span className={`text-[10px] font-medium ${active ? 'text-[#f77f00]' : 'text-arc-text-2'}`}>
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Garment Selector ──────────────────────────────────── */}
      {CATEGORY_ORDER.map((cat) => {
        const items = grouped[cat];
        if (!items || items.length === 0) return null;
        return (
          <div key={cat} className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">{cat}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              {items.map((tmpl) => {
                const Icon = GARMENT_ICONS[tmpl.garment_type];
                const isSelected = selectedTemplateId === tmpl.template_id;
                return (
                  <button
                    key={tmpl.template_id}
                    onClick={() => handleTemplateSelect(tmpl.template_id)}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 transition-all ${
                      isSelected
                        ? 'border-[#f77f00] bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                        : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                    }`}
                  >
                    {Icon ? (
                      <Icon className="h-10 w-10 text-arc-text-2" />
                    ) : (
                      <div className="h-10 w-10 rounded bg-arc-bg-3" />
                    )}
                    <span className="text-[10px] font-medium text-arc-text-1 text-center leading-tight">
                      {tmpl.garment_label}
                    </span>
                    <span className="text-[9px] text-arc-text-3">
                      {tmpl.panels.length} panel{tmpl.panels.length !== 1 ? 's' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* ── Size Selector ─────────────────────────────────────── */}
      {selectedTemplate && (
        <div className="space-y-2">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Size
          </label>
          <select
            value={selectedSize}
            onChange={(e) => setSelectedSize(e.target.value)}
            className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-xs text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
          >
            {SIZE_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      )}

      {/* ── Custom Panel Dimensions (only in Custom mode) ──── */}
      {selectedTemplate && isCustom && panelDimensions.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Panel Dimensions
          </p>
          <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 divide-y divide-arc-border-1">
            {panelDimensions.map((dim) => {
              const panelDef = selectedTemplate.panels.find((p) => p.panel_id === dim.panelId);
              return (
                <div key={dim.panelId} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex-1 text-xs font-medium text-arc-text-1">
                    {panelDef?.label ?? dim.panelId}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={60}
                      step={0.5}
                      value={dim.widthIn}
                      onChange={(e) =>
                        handleCustomDimensionChange(dim.panelId, 'widthIn', parseFloat(e.target.value) || 1)
                      }
                      className="w-16 rounded border border-arc-border-1 bg-arc-bg-2 px-2 py-1 text-[11px] font-mono text-arc-text-1 text-center focus:border-[#f77f00] focus:outline-none"
                    />
                    <span className="text-[10px] text-arc-text-3">x</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      step={0.5}
                      value={dim.heightIn}
                      onChange={(e) =>
                        handleCustomDimensionChange(dim.panelId, 'heightIn', parseFloat(e.target.value) || 1)
                      }
                      className="w-16 rounded border border-arc-border-1 bg-arc-bg-2 px-2 py-1 text-[11px] font-mono text-arc-text-1 text-center focus:border-[#f77f00] focus:outline-none"
                    />
                    <span className="text-[10px] text-arc-text-3">in</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Tile Scale Slider ─────────────────────────────────── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Tile Scale
          </p>
          <span className="text-xs font-mono text-arc-text-1">{tileScale.toFixed(1)}x</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={3.0}
          step={0.1}
          value={tileScale}
          onChange={(e) => setTileScale(parseFloat(e.target.value))}
          className="w-full accent-[#f77f00] h-2"
        />
        <div className="flex justify-between text-[9px] text-arc-text-3">
          <span>0.5x</span>
          <span>3.0x</span>
        </div>
      </div>

      {/* ── Garment Overlay Preview ───────────────────────────── */}
      {selectedTemplate && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            All-Over Print Preview
          </p>
          <div
            className="relative rounded-lg border border-arc-border-1 overflow-hidden flex items-center justify-center bg-arc-bg-1"
            style={{ minHeight: 240, maxWidth: 360 }}
          >
            {/* Tiled pattern background layer */}
            <div
              className="absolute inset-0"
              style={tiledBgStyle()}
            />

            {/* Light overlay to reduce pattern intensity outside silhouette area */}
            <div className="absolute inset-0 bg-arc-bg-1/60" />

            {/* Garment silhouette with pattern visible through clip */}
            <div className="relative z-10 flex items-center justify-center p-6" style={{ width: '100%', height: 240 }}>
              {/* The garment-shaped cutout showing the pattern */}
              <div className="relative" style={{ width: 180, height: 200 }}>
                {/* Pattern inside the garment shape */}
                <div
                  className="absolute inset-0 rounded-lg overflow-hidden"
                  style={tiledBgStyle()}
                />
                {/* SVG outline on top */}
                {GarmentIcon && (
                  <GarmentIcon
                    className="absolute inset-0 w-full h-full text-arc-text-1 drop-shadow-sm"
                    style={{ zIndex: 2 }}
                  />
                )}
              </div>
            </div>

            {/* Scale badge */}
            <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white z-20">
              Scale: {tileScale.toFixed(1)}x | {repeatType.replace('_', '-')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
