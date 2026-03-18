'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getDraft, setDraft } from '../../lib/orderDraft';
import { OrderStepper } from '../../components/OrderStepper';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/* ── Print size catalog (matches EFOS RIP) ────────────────────────── */

const PRINT_SIZES = [
  { code: '5x7',   w: 5,  h: 7,  label: '5 x 7"',   category: 'small' },
  { code: '8x10',  w: 8,  h: 10, label: '8 x 10"',   category: 'small' },
  { code: '8x12',  w: 8,  h: 12, label: '8 x 12"',   category: 'small' },
  { code: '11x14', w: 11, h: 14, label: '11 x 14"',   category: 'medium' },
  { code: '12x16', w: 12, h: 16, label: '12 x 16"',   category: 'medium' },
  { code: '12x18', w: 12, h: 18, label: '12 x 18"',   category: 'medium' },
  { code: '16x20', w: 16, h: 20, label: '16 x 20"',   category: 'large' },
  { code: '16x24', w: 16, h: 24, label: '16 x 24"',   category: 'large' },
  { code: '18x24', w: 18, h: 24, label: '18 x 24"',   category: 'large' },
  { code: '20x24', w: 20, h: 24, label: '20 x 24"',   category: 'large' },
  { code: '20x30', w: 20, h: 30, label: '20 x 30"',   category: 'large' },
  { code: '24x30', w: 24, h: 30, label: '24 x 30"',   category: 'xl' },
  { code: '24x36', w: 24, h: 36, label: '24 x 36"',   category: 'xl' },
  { code: '30x40', w: 30, h: 40, label: '30 x 40"',   category: 'xl' },
  { code: '36x48', w: 36, h: 48, label: '36 x 48"',   category: 'xl' },
  { code: '40x60', w: 40, h: 60, label: '40 x 60"',   category: 'xl' },
  { code: '8x8',   w: 8,  h: 8,  label: '8 x 8"',     category: 'square' },
  { code: '12x12', w: 12, h: 12, label: '12 x 12"',   category: 'square' },
  { code: '16x16', w: 16, h: 16, label: '16 x 16"',   category: 'square' },
  { code: '20x20', w: 20, h: 20, label: '20 x 20"',   category: 'square' },
  { code: '24x24', w: 24, h: 24, label: '24 x 24"',   category: 'square' },
  { code: '30x30', w: 30, h: 30, label: '30 x 30"',   category: 'square' },
  { code: '12x36', w: 12, h: 36, label: '12 x 36"',   category: 'panoramic' },
  { code: '16x48', w: 16, h: 48, label: '16 x 48"',   category: 'panoramic' },
  { code: '20x60', w: 20, h: 60, label: '20 x 60"',   category: 'panoramic' },
] as const;

const PAPER_OPTIONS = [
  { id: 'fine_art_matte', name: 'Fine Art Matte',    finish: 'matte',   rate: 0.15 },
  { id: 'baryta',         name: 'Baryta Fine Art',   finish: 'baryta',  rate: 0.22 },
  { id: 'metallic',       name: 'Metallic Pearl',    finish: 'metallic', rate: 0.20 },
  { id: 'archival_glossy', name: 'Archival Glossy',  finish: 'gloss',   rate: 0.18 },
  { id: 'canvas',         name: 'Gallery Canvas',    finish: 'canvas',  rate: 0.25 },
] as const;

/* ── Helpers ──────────────────────────────────────────────────────── */

/** Landscape-normalized aspect ratio (always >= 1) */
function normalizedAspect(w: number, h: number): number {
  return w >= h ? w / h : h / w;
}

type FitGroup = 'Best Fit' | 'Slight Crop' | 'Needs Crop';

interface SizeOption {
  size: typeof PRINT_SIZES[number];
  paper: typeof PAPER_OPTIONS[number];
  group: FitGroup;
  effectiveDpi: number;
  dpiOk: boolean;
  price: number;
  specId: string;
}

/* ── Page ─────────────────────────────────────────────────────────── */

type Orientation = 'portrait' | 'landscape';

export default function BuildPrintPage() {
  const router = useRouter();
  const [draft, setDraftState] = useState<import('../../lib/orderDraft').OrderDraft>({});
  useEffect(() => { setDraftState(getDraft()); }, []);
  const [selectedPaper, setSelectedPaper] = useState(PAPER_OPTIONS[0].id);
  const [selectedSpecId, setSelectedSpecId] = useState('');
  const [cropMode, setCropMode] = useState<'fit' | 'fill'>('fit');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const asset = draft.asset;
  const assetW = asset?.width_px ?? 0;
  const assetH = asset?.height_px ?? 0;

  // Auto-detect orientation from image; default landscape if wider than tall
  const [orientation, setOrientation] = useState<Orientation>(
    () => (assetW > assetH ? 'landscape' : 'portrait'),
  );

  /** Apply orientation to a print size — swap w/h for landscape (skip square sizes) */
  function oriented(w: number, h: number): { pw: number; ph: number } {
    const isSquare = w === h;
    if (isSquare) return { pw: w, ph: h };
    // Catalog sizes are stored portrait (w < h). Swap for landscape.
    if (orientation === 'landscape') return { pw: Math.max(w, h), ph: Math.min(w, h) };
    return { pw: Math.min(w, h), ph: Math.max(w, h) };
  }

  /* ── Build options from image dimensions ─────────────── */
  const options = useMemo<SizeOption[]>(() => {
    if (!assetW || !assetH) return [];
    const imgAspect = normalizedAspect(assetW, assetH);
    const paper = PAPER_OPTIONS.find((p) => p.id === selectedPaper) ?? PAPER_OPTIONS[0];

    return PRINT_SIZES.map((size) => {
      const { pw, ph } = oriented(size.w, size.h);
      const sizeAspect = normalizedAspect(pw, ph);
      const diff = Math.abs(sizeAspect - imgAspect) / imgAspect;
      const group: FitGroup = diff < 0.05 ? 'Best Fit' : diff < 0.20 ? 'Slight Crop' : 'Needs Crop';

      // Effective DPI: use the longer pixel edge / longer print edge
      const longPx = Math.max(assetW, assetH);
      const longIn = Math.max(pw, ph);
      const effectiveDpi = Math.round(longPx / longIn);

      const price = Math.round(pw * ph * paper.rate * 100) / 100;
      const specId = `${size.code}_${orientation}_${paper.id}`;

      return { size, paper, group, effectiveDpi, dpiOk: effectiveDpi >= 150, price, specId };
    }).sort((a, b) => {
      const order: Record<FitGroup, number> = { 'Best Fit': 0, 'Slight Crop': 1, 'Needs Crop': 2 };
      if (order[a.group] !== order[b.group]) return order[a.group] - order[b.group];
      // Within group: sort by size (area)
      return (a.size.w * a.size.h) - (b.size.w * b.size.h);
    });
  }, [assetW, assetH, selectedPaper, orientation]);

  // Auto-select first Best Fit option on mount / paper change
  useEffect(() => {
    if (options.length > 0 && !options.find((o) => o.specId === selectedSpecId)) {
      setSelectedSpecId(options[0].specId);
    }
  }, [options, selectedSpecId]);

  const selected = options.find((o) => o.specId === selectedSpecId);
  const unitPrice = selected?.price ?? 0;
  const total = unitPrice * quantity;

  /* ── Submit ─────────────────────────────────────────── */
  const handleSubmit = useCallback(async () => {
    if (!selected || !draft.asset_id) {
      setError('Please select a print size. Make sure you uploaded a file first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const customerId = sessionStorage.getItem('eagle_customer_id') ?? 'guest';
    const { pw, ph } = oriented(selected.size.w, selected.size.h);
    const borderIn = (() => {
      const le = Math.max(pw, ph);
      return le < 10 ? 0.25 : le <= 18 ? 1 : le <= 24 ? 2 : le <= 36 ? 2.5 : le <= 40 ? 3 : 4;
    })();
    try {
      // 1. Create product spec so the order item FK resolves
      const finishMap: Record<string, string> = { canvas: 'lustre' };
      const dbFinish = finishMap[selected.paper.finish] ?? selected.paper.finish;
      const specRes = await fetch(`${API}/v1/eagle/customer/specs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${selected.size.code} ${selected.paper.name}`,
          paper_type: selected.paper.id,
          size_name: selected.size.code,
          width_inches: pw,
          height_inches: ph,
          border_type: borderIn > 0 ? 'white' : 'none',
          border_inches: borderIn,
          finish: dbFinish,
          min_dpi: 150,
          base_price_usd: selected.price / quantity,
        }),
      });
      const specJson = await specRes.json();
      const specId: string = specJson?.data?.spec?.id ?? selected.specId;

      // 2. Create order
      const orderRes = await fetch(`${API}/v1/eagle/customer/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId, lane: 'individual' }),
      });
      const orderJson = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderJson?.reason ?? orderJson?.error ?? 'Failed to create order');
      const orderId: string = (orderJson?.data?.order ?? orderJson?.order)?.id;

      // 3. Add line item with DB-backed spec_id and asset_id
      const itemRes = await fetch(`${API}/v1/eagle/customer/orders/${orderId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: draft.asset_id,
          spec_id: specId,
          crop_mode: cropMode,
          quantity,
        }),
      });
      const itemJson = await itemRes.json();
      if (!itemRes.ok) throw new Error(itemJson?.reason ?? itemJson?.error ?? 'Failed to add item');
      const itemId: string = (itemJson?.data?.item ?? itemJson?.item)?.id;

      setDraft({
        order_id: orderId,
        order_item_id: itemId,
        spec_id: specId,
        spec_name: `${pw} x ${ph}" — ${selected.paper.name}`,
        crop_mode: cropMode,
        quantity,
      });
      router.push('/proofs');
    } catch (e: any) {
      setError(e.message ?? 'Unexpected error');
    } finally {
      setSubmitting(false);
    }
  }, [selected, draft.asset_id, cropMode, orientation, quantity, router]);

  /* ── Render ─────────────────────────────────────────── */
  const groupOrder: FitGroup[] = ['Best Fit', 'Slight Crop', 'Needs Crop'];
  const groupColors: Record<FitGroup, string> = {
    'Best Fit': 'text-emerald-400',
    'Slight Crop': 'text-[#f77f00]',
    'Needs Crop': 'text-red-400',
  };

  return (
    <div className="space-y-6">
      <OrderStepper current="build" />
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Build Your Print</h1>
        <p className="text-sm text-arc-text-3 mt-1">Sizes are auto-matched to your image proportions. Select a paper and size below.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Preview + asset info + paper */}
        <div className="lg:col-span-2 space-y-4">
          {/* Preview — centered on paper with proportional border */}
          <div className="flex justify-center">
            {(() => {
              const sel = selected;
              const { pw, ph } = sel ? oriented(sel.size.w, sel.size.h) : { pw: 4, ph: 3 };
              const sizeLabel = sel ? `${pw} x ${ph}"` : '';

              // Border size in inches based on paper size
              const longEdge = Math.max(pw, ph);
              const borderIn = longEdge < 10 ? 0.25 : longEdge <= 18 ? 1 : longEdge <= 24 ? 2 : longEdge <= 36 ? 2.5 : longEdge <= 40 ? 3 : 4;

              // Image area after subtracting border from each side
              const imgW = Math.max(pw - borderIn * 2, 1);
              const imgH = Math.max(ph - borderIn * 2, 1);

              // Border as percentage of each axis (top/bottom % is relative to height, left/right % to width)
              const bLeft = (borderIn / pw) * 100;
              const bTop = (borderIn / ph) * 100;

              return (
                <div className="rounded-xl border border-arc-border-1 bg-white relative overflow-hidden w-full max-w-sm" style={{ aspectRatio: `${pw} / ${ph}` }}>
                  {/* Paper surface with proportional border — use inset so % resolves against correct axis */}
                  <div className="absolute flex items-center justify-center" style={{ top: `${bTop}%`, right: `${bLeft}%`, bottom: `${bTop}%`, left: `${bLeft}%` }}>
                    {asset?.id ? (
                      <img
                        src={`${API}/v1/eagle/customer/assets/${asset.id}/preview`}
                        alt={asset.filename}
                        className="max-w-full max-h-full object-contain"
                        style={cropMode === 'fill' ? { width: '100%', height: '100%', objectFit: 'cover' } : {}}
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      <div className="text-center text-neutral-400">
                        {sel ? (
                          <>
                            <div className="text-sm text-neutral-500 font-medium">{sizeLabel}</div>
                            <div className="text-xs text-neutral-400 mt-1">{sel.paper.name} — {sel.paper.finish}</div>
                          </>
                        ) : (
                          <div className="text-sm">Select a print size from the panel</div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Size + DPI + border overlay */}
                  {sel && (
                    <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm rounded-lg px-3 py-1.5 z-10">
                      <div className="text-xs font-medium text-white">{sizeLabel}</div>
                      <div className={`text-[10px] ${sel.dpiOk ? 'text-emerald-400' : 'text-[#f77f00]'}`}>{sel.effectiveDpi} DPI</div>
                      <div className="text-[10px] text-white/60">{borderIn}&quot; border · {imgW} x {imgH}&quot; image</div>
                    </div>
                  )}
                  {/* Fit / Fill toggle */}
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex rounded-lg border border-neutral-300 overflow-hidden bg-white/80 backdrop-blur-sm z-10">
                    <button onClick={() => setCropMode('fit')} className={`px-3 py-1.5 text-xs ${cropMode === 'fit' ? 'bg-neutral-200 text-neutral-800' : 'text-neutral-500'}`}>Fit</button>
                    <button onClick={() => setCropMode('fill')} className={`px-3 py-1.5 text-xs ${cropMode === 'fill' ? 'bg-neutral-200 text-neutral-800' : 'text-neutral-500'}`}>Fill</button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Uploaded file + Orientation — side by side */}
          <div className="flex gap-3">
            {asset ? (
              <div className="flex-1 min-w-0 rounded-lg border border-arc-border-1 bg-arc-bg-2 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-arc-text-1 truncate">{asset.filename}</div>
                    <div className="text-[10px] text-arc-text-3 mt-0.5">
                      {asset.width_px} x {asset.height_px} px
                      {asset.dpi ? ` · ${asset.dpi} DPI` : ''}
                      {asset.color_space ? ` · ${asset.color_space}` : ''}
                    </div>
                  </div>
                  <Link href="/upload" className="text-[10px] text-[#f77f00] hover:text-[#f99d2a] shrink-0">Change</Link>
                </div>
              </div>
            ) : (
              <div className="flex-1 rounded-lg border border-[#f77f00]/20 bg-[#f77f00]/5 px-3 py-2.5 text-xs text-[#f77f00]">
                No file uploaded. <Link href="/upload" className="underline">Upload first</Link>.
              </div>
            )}

            {/* Orientation toggle */}
            <div className="shrink-0 rounded-lg border border-arc-border-1 bg-arc-bg-2 px-1 py-1 flex items-center gap-1">
              <button
                onClick={() => setOrientation('portrait')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[10px] font-medium transition-all ${orientation === 'portrait' ? 'bg-[#f77f00]/10 text-[#f77f00]' : 'text-arc-text-3 hover:text-arc-text-1'}`}
              >
                <svg width="10" height="14" viewBox="0 0 10 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="1" width="8" height="12" rx="1" /></svg>
                Portrait
              </button>
              <button
                onClick={() => setOrientation('landscape')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[10px] font-medium transition-all ${orientation === 'landscape' ? 'bg-[#f77f00]/10 text-[#f77f00]' : 'text-arc-text-3 hover:text-arc-text-1'}`}
              >
                <svg width="14" height="10" viewBox="0 0 14 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="1" width="12" height="8" rx="1" /></svg>
                Landscape
              </button>
            </div>
          </div>

          {/* Paper Type */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Paper Type</h3>
            <div className="flex flex-wrap gap-2">
              {PAPER_OPTIONS.map((paper) => (
                <button
                  key={paper.id}
                  onClick={() => setSelectedPaper(paper.id)}
                  className={`px-3 py-2 rounded-lg border transition-all ${selectedPaper === paper.id ? 'border-[#f77f00]/40 bg-[#f77f00]/5' : 'border-arc-border-1 hover:border-arc-border-2'}`}
                >
                  <div className="text-xs font-medium text-arc-text-1">{paper.name}</div>
                  <div className="text-[10px] text-arc-text-3">{paper.finish}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Config panel */}
        <div className="space-y-4">
          {/* Print Sizes — grouped by fit */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Print Size</h3>
            {!asset && <div className="text-xs text-arc-text-3">Upload a file to see matching sizes.</div>}
            {asset && options.length === 0 && <div className="text-xs text-arc-text-3">No matching sizes found.</div>}
            {asset && options.length > 0 && (
              <div className="space-y-4 max-h-[400px] overflow-y-auto pr-1">
                {groupOrder.filter((g) => options.some((o) => o.group === g)).map((group) => (
                  <div key={group}>
                    <div className={`text-[10px] font-semibold uppercase tracking-wider mb-2 ${groupColors[group]}`}>{group}</div>
                    <div className="space-y-1.5">
                      {options.filter((o) => o.group === group).map((opt) => {
                        const { pw, ph } = oriented(opt.size.w, opt.size.h);
                        return (
                          <button
                            key={opt.specId}
                            onClick={() => setSelectedSpecId(opt.specId)}
                            className={`w-full text-left p-3 rounded-lg border transition-all ${selectedSpecId === opt.specId ? 'border-[#f77f00]/40 bg-[#f77f00]/5' : 'border-arc-border-1 hover:border-arc-border-2'}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-arc-text-1">{pw} x {ph}&quot;</span>
                              <span className="text-xs text-arc-text-1">${opt.price.toFixed(2)}</span>
                            </div>
                            <div className={`text-[10px] mt-0.5 ${opt.dpiOk ? 'text-emerald-400' : 'text-[#f77f00]'}`}>
                              {opt.effectiveDpi} DPI effective {opt.dpiOk ? '' : '— below 150 DPI minimum'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quantity */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Quantity</h3>
            <div className="flex items-center gap-3">
              <button onClick={() => setQuantity(Math.max(1, quantity - 1))} className="w-8 h-8 rounded-lg border border-arc-border-2 text-arc-text-2 hover:text-arc-text-1 flex items-center justify-center">-</button>
              <span className="text-lg font-medium text-arc-text-1 w-12 text-center">{quantity}</span>
              <button onClick={() => setQuantity(quantity + 1)} className="w-8 h-8 rounded-lg border border-arc-border-2 text-arc-text-2 hover:text-arc-text-1 flex items-center justify-center">+</button>
            </div>
            {quantity >= 10 && (
              <div className="mt-2 text-xs text-[#f77f00]">
                10+ prints? <Link href="/quotes/new" className="underline">Request a volume quote</Link>.
              </div>
            )}
          </div>

          {/* Order summary */}
          {selected && (() => {
            const { pw, ph } = oriented(selected.size.w, selected.size.h);
            return (
            <div className="rounded-xl border border-[#f77f00]/20 bg-[#f77f00]/5 p-5">
              <div className="text-xs text-arc-text-3 mb-3 uppercase tracking-wider">Order Summary</div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-arc-text-2">{pw} x {ph}&quot; — {selected.paper.name}</span>
              </div>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-arc-text-2">Unit price</span>
                <span className="text-arc-text-1">${unitPrice.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm mb-3">
                <span className="text-arc-text-2">Quantity</span>
                <span className="text-arc-text-1">x{quantity}</span>
              </div>
              <div className="border-t border-[#f77f00]/20 pt-3 flex justify-between font-semibold">
                <span className="text-arc-text-1">Total</span>
                <span className="text-[#f77f00]">${total.toFixed(2)}</span>
              </div>
            </div>
            );
          })()}

          {error && <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">{error}</div>}

          <button
            onClick={handleSubmit}
            disabled={submitting || !selectedSpecId}
            className="w-full text-center px-4 py-3 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] disabled:opacity-50 disabled:cursor-not-allowed text-black text-sm font-semibold transition-colors"
          >
            {submitting ? 'Creating Order...' : 'Generate Proof'}
          </button>
        </div>
      </div>
    </div>
  );
}
