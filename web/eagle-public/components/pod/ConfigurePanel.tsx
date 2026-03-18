'use client';

/**
 * ConfigurePanel — Aspect-ratio-locked size generation
 *
 * Reads the uploaded image dimensions, locks the ratio, and generates
 * proportional print sizes at that exact ratio. Also offers standard
 * sizes grouped separately.
 */

import { useMemo } from 'react';
import { Card } from '../Card';
import { Badge } from '../Badge';

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40 transition-colors';

const labelClass = 'block text-xs text-arc-text-3 mb-1';

export interface ConfigState {
  sizeId: string;
  sizeLabel: string;
  sizeW: number;
  sizeH: number;
  paperId: string;
  productType: string;
  quantity: number;
}

interface SizeOption {
  id: string;
  label: string;
  width_in: number;
  height_in: number;
  dpi: number | null;
  group: 'proportional' | 'standard';
}

interface ConfigurePanelProps {
  config: ConfigState;
  onChange: (c: ConfigState) => void;
  sizes: Array<{ size_id: string; label: string; width_in: number; height_in: number }>;
  papers: Array<{ paper_id: string; label: string; category: string }>;
  imageWidth?: number;
  imageHeight?: number;
  imagePreview?: string;
}

const PRODUCT_TYPES = [
  { value: 'flat_print', label: 'Flat Print' },
  { value: 'canvas_print', label: 'Gallery-Wrap Canvas' },
  { value: 'metal_print', label: 'ChromaLuxe Metal' },
  { value: 'acrylic_print', label: 'Acrylic Face-Mount' },
  { value: 'dibond_print', label: 'Aluminium Dibond' },
];

/** Generate print sizes that preserve the image's exact aspect ratio */
function buildProportionalSizes(
  imgW: number,
  imgH: number,
): SizeOption[] {
  if (imgW <= 0 || imgH <= 0) return [];

  const ar = imgW / imgH;
  const shortEdges = [6, 8, 10, 12, 16, 20, 24, 30, 36, 40, 48, 60];
  const results: SizeOption[] = [];
  const seen = new Set<string>();

  for (const shortIn of shortEdges) {
    let w: number, h: number;
    if (ar >= 1) {
      h = shortIn;
      w = Math.round(h * ar * 2) / 2;
    } else {
      w = shortIn;
      h = Math.round((w / ar) * 2) / 2;
    }

    if (w > 120 || h > 120 || w < 1 || h < 1) continue;

    const key = `${w}x${h}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const wLabel = w % 1 === 0 ? String(w) : w.toFixed(1);
    const hLabel = h % 1 === 0 ? String(h) : h.toFixed(1);
    const dpi = Math.round(Math.min(imgW / w, imgH / h));

    results.push({
      id: `prop-${key}`,
      label: `${wLabel} × ${hLabel}″`,
      width_in: w,
      height_in: h,
      dpi,
      group: 'proportional',
    });
  }

  return results;
}

export function ConfigurePanel({
  config,
  onChange,
  sizes,
  papers,
  imageWidth,
  imageHeight,
  imagePreview,
}: ConfigurePanelProps) {
  const hasImage = (imageWidth ?? 0) > 0 && (imageHeight ?? 0) > 0;
  const imgW = imageWidth ?? 0;
  const imgH = imageHeight ?? 0;

  const proportionalSizes = useMemo(
    () => (hasImage ? buildProportionalSizes(imgW, imgH) : []),
    [imgW, imgH, hasImage],
  );

  const standardSizes: SizeOption[] = useMemo(
    () =>
      sizes.map((s) => ({
        id: s.size_id,
        label: s.label,
        width_in: s.width_in,
        height_in: s.height_in,
        dpi: hasImage ? Math.round(Math.min(imgW / s.width_in, imgH / s.height_in)) : null,
        group: 'standard' as const,
      })),
    [sizes, imgW, imgH, hasImage],
  );

  const allSizes = useMemo(
    () => [...proportionalSizes, ...standardSizes],
    [proportionalSizes, standardSizes],
  );

  const selected = allSizes.find((s) => s.id === config.sizeId) ?? null;

  const update = (patch: Partial<ConfigState>) => {
    const next = { ...config, ...patch };
    // Keep sizeLabel/sizeW/sizeH in sync when sizeId changes
    if (patch.sizeId !== undefined) {
      const match = allSizes.find((s) => s.id === patch.sizeId);
      if (match) {
        next.sizeLabel = match.label;
        next.sizeW = match.width_in;
        next.sizeH = match.height_in;
      }
    }
    onChange(next);
  };

  // Preview box dimensions (max 220px)
  const previewBox = useMemo(() => {
    if (!selected || !hasImage || !imagePreview) return null;
    const boxMax = 220;
    const scale = Math.min(boxMax / selected.width_in, boxMax / selected.height_in);
    return {
      w: Math.round(selected.width_in * scale),
      h: Math.round(selected.height_in * scale),
    };
  }, [selected, hasImage, imagePreview]);

  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
        Configure Your Print
      </h3>

      {/* Detected proportions */}
      {hasImage && (
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <span className={labelClass}>Detected Proportions</span>
              <p className="text-sm font-medium text-arc-text-1">
                {imgW} × {imgH} px
                <span className="ml-2 text-xs text-arc-text-3">
                  {imgW === imgH
                    ? '1 : 1 Square'
                    : imgW > imgH
                      ? `${(imgW / imgH).toFixed(2)} : 1 Landscape`
                      : `1 : ${(imgH / imgW).toFixed(2)} Portrait`}
                </span>
              </p>
            </div>
            <Badge color="green">Locked</Badge>
          </div>
        </Card>
      )}

      {/* Size selector */}
      <Card>
        <div className="space-y-4">
          <div>
            <label htmlFor="pod-size" className={labelClass}>Print Size</label>
            <select
              id="pod-size"
              value={config.sizeId}
              onChange={(e) => update({ sizeId: e.target.value })}
              className={inputClass}
            >
              <option value="">Select a size…</option>

              {proportionalSizes.length > 0 && (
                <optgroup label="Proportional — Exact Ratio">
                  {proportionalSizes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.dpi} DPI
                    </option>
                  ))}
                </optgroup>
              )}

              <optgroup label={proportionalSizes.length > 0 ? 'Standard Sizes' : 'Sizes'}>
                {standardSizes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}{s.dpi ? ` — ${s.dpi} DPI` : ''}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* DPI badge */}
          {selected && selected.dpi !== null && (
            <div className="flex items-center gap-2">
              <Badge color={selected.dpi >= 300 ? 'green' : selected.dpi >= 150 ? 'orange' : 'default'}>
                {selected.dpi} DPI
                {selected.dpi >= 300
                  ? ' — Excellent'
                  : selected.dpi >= 200
                    ? ' — Good'
                    : selected.dpi >= 150
                      ? ' — Acceptable'
                      : ' — Low Resolution'}
              </Badge>
              {selected.group === 'proportional' && (
                <Badge color="green">Exact Ratio</Badge>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Simple visual preview */}
      {previewBox && selected && imagePreview && (
        <Card>
          <span className={labelClass}>Print Preview</span>
          <div className="mt-2 flex justify-center py-2">
            <div
              className="relative rounded border border-arc-border-1 overflow-hidden bg-arc-bg-3"
              style={{ width: previewBox.w, height: previewBox.h }}
            >
              
              <img
                src={imagePreview}
                alt="Print preview"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 border-2 border-dashed border-[#f77f00]/30 rounded pointer-events-none" />
              <div className="absolute bottom-1 right-1 bg-black/60 rounded px-1.5 py-0.5">
                <span className="text-[8px] font-mono text-white">
                  {selected.width_in}″ × {selected.height_in}″
                </span>
              </div>
            </div>
          </div>
          <p className="mt-1 text-[10px] text-arc-text-3 text-center">
            Your image at {selected.width_in}″ × {selected.height_in}″
            {selected.group === 'proportional' ? ' — no cropping needed' : ' — may be cropped to fit'}
          </p>
        </Card>
      )}

      {/* Paper & product */}
      <Card>
        <div className="space-y-4">
          <div>
            <label htmlFor="pod-paper" className={labelClass}>Paper / Substrate</label>
            <select
              id="pod-paper"
              value={config.paperId}
              onChange={(e) => update({ paperId: e.target.value })}
              className={inputClass}
            >
              <option value="">Select a paper…</option>
              {papers.map((p) => (
                <option key={p.paper_id} value={p.paper_id}>
                  {p.label} ({p.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pod-product" className={labelClass}>Product Type</label>
            <select
              id="pod-product"
              value={config.productType}
              onChange={(e) => update({ productType: e.target.value })}
              className={inputClass}
            >
              {PRODUCT_TYPES.map((pt) => (
                <option key={pt.value} value={pt.value}>{pt.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pod-qty" className={labelClass}>Quantity</label>
            <input
              id="pod-qty"
              type="number"
              min={1}
              max={9999}
              value={config.quantity}
              onChange={(e) => update({ quantity: Math.max(1, +e.target.value) })}
              className={inputClass}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
