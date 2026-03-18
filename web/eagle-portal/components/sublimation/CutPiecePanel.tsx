'use client';

import { useState, useEffect, useCallback } from 'react';
import api from '@arc/shared/lib/api-client';
import { GARMENT_ICONS } from './GarmentSilhouettes';

// ── Types ────────────────────────────────────────────────────────────────────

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

interface CutPieceConfig {
  garmentType: string;
  garmentSize: string;
  panels: PanelDimension[];
  registrationMarks: boolean;
}

interface CutPiecePanelProps {
  templates: Template[];
  imageUrl: string | null;
  onConfigChange: (config: CutPieceConfig) => void;
}

// ── Constants ────────────────────────────────────────────────────────────────

const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'Custom'] as const;

const CATEGORY_ORDER = ['Tops', 'Bottoms', 'Activewear', 'Accessories'] as const;

// ── Component ────────────────────────────────────────────────────────────────

export function CutPiecePanel({ templates, imageUrl, onConfigChange }: CutPiecePanelProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [panelDimensions, setPanelDimensions] = useState<PanelDimension[]>([]);
  const [registrationMarks, setRegistrationMarks] = useState(true);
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

  // Fetch full template (with size chart) when garment is selected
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

  // Build panel dimensions from size chart or defaults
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
        // Default dimensions when no size chart available
        return { panelId: p.panel_id, widthIn: 16, heightIn: 24 };
      });
    },
    [templates],
  );

  // Update panels when template, size, or size chart changes
  useEffect(() => {
    if (!selectedTemplateId) return;
    const dims = buildPanelDimensions(selectedTemplateId, selectedSize, sizeChart);
    setPanelDimensions(dims);
  }, [selectedTemplateId, selectedSize, sizeChart, buildPanelDimensions]);

  // Emit config on any change
  useEffect(() => {
    if (!selectedTemplateId) return;
    const tmpl = templates.find((t) => t.template_id === selectedTemplateId);
    if (!tmpl) return;
    onConfigChange({
      garmentType: tmpl.garment_type,
      garmentSize: selectedSize,
      panels: panelDimensions,
      registrationMarks,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateId, selectedSize, panelDimensions, registrationMarks]);

  function handleTemplateSelect(templateId: string) {
    setSelectedTemplateId(templateId);
    setSizeChart(null);
  }

  function handleCustomDimensionChange(panelId: string, field: 'widthIn' | 'heightIn', value: number) {
    setPanelDimensions((prev) =>
      prev.map((p) => (p.panelId === panelId ? { ...p, [field]: value } : p)),
    );
  }

  const selectedTemplate = templates.find((t) => t.template_id === selectedTemplateId);
  const isCustom = selectedSize === 'Custom';

  // Find the primary (front) panel for preview aspect ratio
  const frontPanel = panelDimensions.find((p) => p.panelId.includes('front')) ?? panelDimensions[0];

  return (
    <div className="space-y-4">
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

      {/* ── Panel List ────────────────────────────────────────── */}
      {selectedTemplate && panelDimensions.length > 0 && (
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
                  {isCustom ? (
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
                  ) : (
                    <span className="text-[11px] font-mono text-arc-text-3">
                      {dim.widthIn}" x {dim.heightIn}"
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Registration Marks ────────────────────────────────── */}
      {selectedTemplate && (
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={registrationMarks}
            onChange={(e) => setRegistrationMarks(e.target.checked)}
            className="accent-[#f77f00] w-4 h-4"
          />
          <span className="text-sm text-arc-text-2">Registration marks</span>
        </label>
      )}

      {/* ── Preview ───────────────────────────────────────────── */}
      {selectedTemplate && imageUrl && frontPanel && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Preview</p>
          <div
            className="relative rounded-lg border border-arc-border-1 bg-arc-bg-1 overflow-hidden flex items-center justify-center"
            style={{
              aspectRatio: `${frontPanel.widthIn} / ${frontPanel.heightIn}`,
              minHeight: 160,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Panel preview"
              className="absolute inset-0 w-full h-full object-contain"
            />
            <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-[10px] font-mono text-white">
              {frontPanel.widthIn}" x {frontPanel.heightIn}"
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
