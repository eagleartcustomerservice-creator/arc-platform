'use client';

import { useState, useEffect, useCallback, useRef, useMemo, use } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import DesignCanvas from '../../../components/design/DesignCanvas';
import DesignSidebar from '../../../components/design/DesignSidebar';
import TemplatePicker from '../../../components/design/TemplatePicker';
import { ZoneSwitcher } from '../../../components/design/ZoneSwitcher';
import { ZoneActions } from '../../../components/design/ZoneActions';
import { useMultiZoneCanvas } from '../../../lib/multiZoneCanvas';
import type { DesignLayer } from '../../../lib/designCanvas';
import { GOOGLE_FONTS_URL } from '../../../lib/fonts';
import { addToCart, getCartCount } from '../../../lib/cart';
import { PricingTiers } from '../../../components/PricingTiers';
import { QuoteRequestForm } from '../../../components/QuoteRequestForm';
import { RosterEditor, type RosterEntry } from '../../../components/RosterEditor';
import { RosterPreview } from '../../../components/RosterPreview';
import dynamic from 'next/dynamic';

const ProductViewer = dynamic(
  () => import('@arc/shared/lib/product3d/ProductViewer').then(m => ({ default: m.ProductViewer })),
  { ssr: false, loading: () => <div className="w-full aspect-square bg-white/5 rounded-xl animate-pulse" /> }
)

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/* ── Product data shape ──────────────────────────────────────────── */

interface ProductSize {
  size_code: string;
  label: string;
  price_cents: number;
}

interface SizeChart {
  [sizeCode: string]: {
    front?: { w: number; h: number };
    [panelId: string]: { w: number; h: number } | undefined;
  };
}

interface ProductDetail {
  template_id: string;
  name: string;
  garment_label?: string;
  garment_type?: string;
  description?: string;
  product_type: string;
  category: string;
  geometry?: string;
  geometry_type?: string;
  material_name?: string;
  print_area_width?: number;
  print_area_height?: number;
  print_area_width_in?: number;
  print_area_height_in?: number;
  safe_zone_inset_in?: number;
  display_price_cents?: number;
  size_chart?: SizeChart | string;
  sizes: ProductSize[];
  panels?: Array<{ panel?: string; panel_id?: string; label: string }>;
}

function parseSizeChart(raw: SizeChart | string | undefined): SizeChart | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return undefined; }
  }
  return raw;
}

/* ── Page ─────────────────────────────────────────────────────────── */

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [cartCount, setCartCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [savingDesign, setSavingDesign] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(true);
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [rosterMode, setRosterMode] = useState(false);
  const [rosterEntries, setRosterEntries] = useState<RosterEntry[]>([]);

  // Design canvas state
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedLayer, setSelectedLayer] = useState<DesignLayer | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [selectedObject, setSelectedObject] = useState<any>(null);

  /* Check if template picker was already dismissed */
  useEffect(() => {
    if (typeof window !== 'undefined' && sessionStorage.getItem(`template_picker_dismissed_${id}`)) {
      setShowTemplatePicker(false);
    }
  }, [id]);

  /* Fetch product */
  useEffect(() => {
    setCartCount(getCartCount());
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API}/eagle/merch/catalog/${id}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const p: ProductDetail = json?.data?.product ?? json?.product ?? json?.data;
        if (!cancelled && p) {
          setProduct(p);
          const defaultSize = p.product_type === 'garment'
            ? (p.sizes.find(s => s.size_code === 'M') ?? p.sizes[0])
            : p.sizes[0];
          if (defaultSize) setSelectedSize(defaultSize.size_code);
        }
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load product');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  /* ── Compute print area (base, used for single-zone fallback) ── */
  const sizeChart = product ? parseSizeChart(product.size_chart) : undefined;
  const printArea = product
    ? {
        widthIn: product.print_area_width_in ?? product.print_area_width ?? sizeChart?.M?.front?.w ?? 18,
        heightIn: product.print_area_height_in ?? product.print_area_height ?? sizeChart?.M?.front?.h ?? 28,
        safeZoneIn: product.safe_zone_inset_in ?? 0.125,
      }
    : { widthIn: 18, heightIn: 28, safeZoneIn: 0.125 };

  /* ── Multi-zone: derive zones from product panels + size chart ─ */
  const zones = useMemo(() => {
    if (product?.panels && product.panels.length > 1) {
      return product.panels.map((p) => {
        const panelId = p.panel || p.panel_id || 'main';
        const sizeData = sizeChart?.[selectedSize];
        const dims = sizeData?.[panelId] ?? sizeData?.front ?? { w: 18, h: 28 };
        return { panelId, label: p.label, widthIn: dims.w, heightIn: dims.h };
      });
    }
    return [{ panelId: 'main', label: 'Design', widthIn: printArea.widthIn, heightIn: printArea.heightIn }];
  }, [product, selectedSize, printArea, sizeChart]);

  const [activeZone, setActiveZone] = useState(zones[0]?.panelId || 'main');

  /* ── Active zone print area (dynamic, changes on zone switch) ── */
  const activeZoneInfo = zones.find(z => z.panelId === activeZone) ?? zones[0];
  const activePrintArea = {
    widthIn: activeZoneInfo.widthIn,
    heightIn: activeZoneInfo.heightIn,
    safeZoneIn: product?.safe_zone_inset_in ?? 0.125,
  };

  /* Canvas dimensions — start at a reasonable default; DesignCanvas ResizeObserver will refine */
  const canvasWidth = Math.round(activePrintArea.widthIn * 50);
  const canvasHeight = Math.round(activePrintArea.heightIn * 50);

  const handleSelectionChange = useCallback((layer: DesignLayer | null) => {
    setSelectedLayer(layer);
    // We expose the layer object as the "selectedObject" so the sidebar can read props.
    // The actual Fabric object props are read via the canvas handle methods.
    setSelectedObject(layer);
  }, []);

  const [zoneImages, setZoneImages] = useState<Record<string, string>>({})
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null)
  // Stable ref so handleCanvasModified can access multiZoneHandle after it's created
  const multiZoneHandleRef = useRef<import('../../../lib/multiZoneCanvas').MultiZoneHandle | null>(null)

  const handleCanvasModified = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      if (multiZoneHandleRef.current?.canvas) {
        const exports = await multiZoneHandleRef.current.exportAllZones()
        setZoneImages(exports)
      }
    }, 100)
  }, [])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const multiZoneHandle = useMultiZoneCanvas({
    canvasRef,
    canvasWidth,
    canvasHeight,
    printArea: activePrintArea,
    zones,
    onSelectionChange: handleSelectionChange,
    onCanvasModified: handleCanvasModified,
  });

  // Keep stable ref in sync with the hook's ref value
  multiZoneHandleRef.current = multiZoneHandle.current ?? null;

  // Create a compatible canvasHandle ref for DesignSidebar (which expects RefObject<DesignCanvasHandle>)
  const canvasHandle = useMemo(() => ({
    get current() {
      return multiZoneHandle.current?.canvas ?? null;
    },
  }), [multiZoneHandle]);

  const pixelsPerInch = canvasRef.current
    ? canvasRef.current.width / activePrintArea.widthIn
    : 72;

  /* ── Pricing ─────────────────────────────────────────────────── */
  const sizeObj = product?.sizes.find(s => s.size_code === selectedSize) ?? product?.sizes[0];
  const unitPriceCents = sizeObj?.price_cents ?? product?.display_price_cents ?? 0;
  const totalCents = unitPriceCents * quantity;

  const formatPrice = (cents: number) =>
    `$${(cents / 100).toFixed(2)}`;

  /* ── Add to cart handler ─────────────────────────────────────── */
  const handleAddToCart = useCallback(async () => {
    if (!product) return;
    const size = product.sizes.find(s => s.size_code === selectedSize) ?? product.sizes[0];
    if (!size) return;

    const zoneExports = await multiZoneHandle.current?.exportAllZones() ?? {};
    const firstZone = zones[0]?.panelId ?? 'main';
    const frontImage = zoneExports[firstZone] ?? '';

    addToCart({
      templateId: product.template_id,
      productName: product.garment_label ?? product.name,
      size: size.size_code,
      quantity,
      unitPriceCents: size.price_cents,
      imageDataUrl: frontImage,
      zoneImages: Object.keys(zoneExports).length > 1 ? zoneExports : undefined,
      placementMode: 'custom',
      addedAt: new Date().toISOString(),
    });

    setCartCount(getCartCount());
    setToast('Added to cart!');
    setTimeout(() => setToast(null), 2000);
  }, [product, selectedSize, quantity, multiZoneHandle, zones]);

  /* ── Roster discount (mirrors tier pricing by entry count) ──── */
  const rosterCount = rosterEntries.length;
  const rosterDiscountPct = rosterCount >= 50 ? 15 : rosterCount >= 25 ? 10 : rosterCount >= 10 ? 5 : 0;

  /* ── Roster add-all-to-cart handler ────────────────────────── */
  const handleRosterAddAll = useCallback(async () => {
    if (!product || rosterEntries.length === 0) return;

    const zoneExports = await multiZoneHandle.current?.exportAllZones() ?? {};
    const firstZone = zones[0]?.panelId ?? 'main';
    const frontImage = zoneExports[firstZone] ?? '';
    const discountedPrice = Math.round(unitPriceCents * (1 - rosterDiscountPct / 100));

    for (const entry of rosterEntries) {
      const personalizedName = entry.number
        ? `${product.garment_label ?? product.name} — ${entry.name} #${entry.number}`
        : `${product.garment_label ?? product.name} — ${entry.name}`;

      addToCart({
        templateId: product.template_id,
        productName: personalizedName,
        size: entry.size,
        quantity: 1,
        unitPriceCents: discountedPrice,
        imageDataUrl: frontImage,
        zoneImages: Object.keys(zoneExports).length > 1 ? zoneExports : undefined,
        placementMode: 'custom',
        addedAt: new Date().toISOString(),
      });
    }

    setCartCount(getCartCount());
    setToast(`Added ${rosterEntries.length} items to cart!`);
    setTimeout(() => setToast(null), 2500);
  }, [product, rosterEntries, multiZoneHandle, zones, unitPriceCents, rosterDiscountPct]);

  /* ── Reset handler ───────────────────────────────────────────── */
  const handleReset = useCallback(() => {
    if (window.confirm('Reset your design? All changes will be lost.')) {
      multiZoneHandle.current?.canvas?.resetCanvas();
      setSelectedObject(null);
      setSelectedLayer(null);
    }
  }, [multiZoneHandle]);

  /* ── Save design handler ──────────────────────────────────────── */
  const handleSaveDesign = useCallback(async () => {
    if (!product || !multiZoneHandle.current?.canvas) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    const designName = window.prompt('Name your design:');
    if (!designName?.trim()) return;

    setSavingDesign(true);
    try {
      // Serialize the active zone's design (or all zones if multi-zone)
      const designJson = multiZoneHandle.current.canvas.serializeDesign();
      const thumbnailDataUrl = multiZoneHandle.current.canvas.exportDesign();

      const res = await fetch(`${API}/eagle/merch/account/designs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          template_id: product.template_id,
          design_name: designName.trim(),
          design_json: designJson,
          thumbnail_data_url: thumbnailDataUrl,
        }),
      });
      if (!res.ok) throw new Error('Failed to save design');
      setToast('Design saved!');
      setTimeout(() => setToast(null), 2500);
    } catch {
      setToast('Error saving design');
      setTimeout(() => setToast(null), 2500);
    } finally {
      setSavingDesign(false);
    }
  }, [product, multiZoneHandle]);

  /* ── Load saved design from query param ───────────────────────── */
  useEffect(() => {
    const designId = searchParams.get('design');
    if (!designId || !multiZoneHandle.current?.canvas) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/designs/${designId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load design');
        const data = await res.json();
        const designJson = data?.data?.design_json ?? data?.design_json;
        if (!cancelled && designJson && multiZoneHandle.current?.canvas) {
          await multiZoneHandle.current.canvas.loadDesign(designJson);
        }
      })
      .catch(() => {
        // Silently fail — design may not exist
      });

    return () => { cancelled = true; };
    // Only run once when canvas is ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loading]);

  /* ── Loading / error states ────────────────────────────────────── */

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0E0F14]">
        <MerchHeader cartCount={cartCount} />
        <div className="flex-1 flex items-center justify-center">
          <div
            className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin"
            role="status"
            aria-label="Loading product"
          />
        </div>
        <MerchFooter />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0E0F14]">
        <MerchHeader cartCount={cartCount} />
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4">
          <p className="text-arc-text-3">{error ?? 'Product not found.'}</p>
          <a href="/" className="text-sm font-medium text-[#f77f00]">
            &larr; Back to catalog
          </a>
        </div>
        <MerchFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      {/* Google Fonts for design text */}
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href={GOOGLE_FONTS_URL} />

      <MerchHeader cartCount={cartCount} />

      {/* Toast */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 bg-arc-bg-2 border border-emerald-500/30 shadow-lg rounded-xl px-5 py-3 text-sm font-medium text-emerald-400 animate-fade-in">
          {toast}
        </div>
      )}

      {/* ── Top bar (compact) ────────────────────────────────────── */}
      <div className="border-b border-arc-border-1 bg-[#0E0F14]">
        <div className="max-w-full mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-4">
          {/* Product name + breadcrumb */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <a href="/" className="text-arc-text-3 hover:text-arc-text-2 transition-colors flex-shrink-0" aria-label="Back to catalog">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </a>
            <h1 className="text-lg font-semibold text-arc-text-1 truncate">{product.name}</h1>
          </div>

          {/* Size buttons */}
          {product.sizes.length > 1 && (
            <div className="flex gap-1">
              {product.sizes.map((s) => (
                <button
                  key={s.size_code}
                  type="button"
                  onClick={() => setSelectedSize(s.size_code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    selectedSize === s.size_code
                      ? 'border-[#f77f00]/40 bg-[#f77f00]/10 text-[#f77f00]'
                      : 'border-arc-border-1 bg-arc-bg-3 text-arc-text-3 hover:border-arc-border-2'
                  }`}
                >
                  {s.label || s.size_code}
                </button>
              ))}
            </div>
          )}

          {/* Quantity */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="w-8 h-8 flex items-center justify-center bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-3 hover:border-arc-border-2 hover:text-arc-text-1 transition-colors text-lg leading-none"
              aria-label="Decrease quantity"
            >
              &minus;
            </button>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-14 text-center text-sm font-medium text-arc-text-1 bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              className="w-8 h-8 flex items-center justify-center bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-3 hover:border-arc-border-2 hover:text-arc-text-1 transition-colors text-lg leading-none"
              aria-label="Increase quantity"
            >
              +
            </button>
          </div>

          {/* Price */}
          <div className="text-right">
            <span className="text-lg font-semibold text-[#f77f00]">{formatPrice(unitPriceCents)}</span>
            {quantity > 1 && (
              <span className="text-xs text-arc-text-3 ml-1">each</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Main area: canvas + sidebar ──────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Canvas area */}
        <div className="flex-1 flex flex-col items-center justify-center p-4 bg-arc-bg-2 overflow-auto">
          {/* Zone switcher + actions (only for multi-zone products) */}
          {zones.length > 1 && (
            <div className="space-y-2 mb-3 w-full max-w-2xl">
              <ZoneSwitcher
                zones={zones}
                activeZone={activeZone}
                onSwitchZone={(zoneId) => {
                  multiZoneHandle.current?.switchZone(zoneId);
                  setActiveZone(zoneId);
                }}
                hasContent={(zoneId) => multiZoneHandle.current?.hasContent(zoneId) ?? false}
                garmentType={product?.garment_type}
              />
              <ZoneActions
                zones={zones}
                activeZone={activeZone}
                onApplyToAll={() => {
                  if (window.confirm('Copy this design to all other zones? This will overwrite existing designs.'))
                    multiZoneHandle.current?.applyToAllZones();
                }}
                onCopyToZone={(zoneId) => {
                  const label = zones.find(z => z.panelId === zoneId)?.label ?? zoneId;
                  if (window.confirm(`Copy current design to ${label}?`))
                    multiZoneHandle.current?.copyToZone(zoneId);
                }}
              />
            </div>
          )}

          <DesignCanvas
            printArea={activePrintArea}
            geometryType={product.geometry_type ?? product.geometry ?? 'flat'}
            canvasRef={canvasRef}
          />

          {/* Roster mode toggle (garment products only) */}
          {product.product_type === 'garment' && (
            <div className="w-full max-w-2xl mt-4">
              <div className="flex items-center gap-3 mb-3">
                <span className={`text-sm font-medium ${!rosterMode ? 'text-arc-text-1' : 'text-arc-text-3'}`}>
                  Individual
                </span>
                <button
                  type="button"
                  onClick={() => setRosterMode(!rosterMode)}
                  className={`relative w-11 h-6 rounded-full transition-colors ${
                    rosterMode ? 'bg-[#f77f00]' : 'bg-arc-border-1'
                  }`}
                  aria-label="Toggle roster mode"
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                      rosterMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className={`text-sm font-medium ${rosterMode ? 'text-arc-text-1' : 'text-arc-text-3'}`}>
                  Team Roster
                </span>
              </div>

              {rosterMode && (
                <div className="space-y-4">
                  <RosterEditor
                    entries={rosterEntries}
                    onEntriesChange={setRosterEntries}
                  />
                  <RosterPreview
                    entries={rosterEntries}
                    productName={product.garment_label ?? product.name}
                    unitPriceCents={unitPriceCents}
                    discountPct={rosterDiscountPct}
                    onAddAllToCart={handleRosterAddAll}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3D Preview Panel */}
        <div className="hidden xl:block w-[400px] flex-shrink-0 border-l border-white/10 bg-[#0E0F14]">
          <div className="p-4">
            <h3 className="text-sm font-medium text-white/60 mb-2">3D Preview</h3>
            <ProductViewer
              mode="studio"
              productType="tshirt"
              zones={zoneImages}
              fallbackImage={undefined}
              className="rounded-xl overflow-hidden bg-black/20"
            />
          </div>
        </div>

        {/* Sidebar */}
        <div className="w-[380px] flex-shrink-0 hidden lg:block">
          <DesignSidebar
            canvasHandle={canvasHandle}
            selectedObject={selectedObject}
            pixelsPerInch={pixelsPerInch}
            productType={product.product_type}
            geometryType={product.geometry_type ?? product.geometry ?? 'flat'}
            onApplyTemplate={(json) => {
              multiZoneHandle.current?.canvas?.resetCanvas();
              multiZoneHandle.current?.canvas?.loadDesign(json);
            }}
          />
        </div>
      </div>

      {/* ── Bottom bar ───────────────────────────────────────────── */}
      <div className="border-t border-arc-border-1 bg-[#0E0F14]">
        <div className="max-w-full mx-auto px-4 sm:px-6 py-3 space-y-2">
          {/* Pricing tiers row */}
          <PricingTiers basePriceCents={unitPriceCents} quantity={quantity} />

          <div className="flex items-center justify-between gap-4">
            <div className="text-sm text-arc-text-2">
              Total: <span className="text-lg font-bold text-[#f77f00]">{formatPrice(totalCents)}</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="px-4 py-2 rounded-lg border border-arc-border-2 text-sm font-medium text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
              >
                Reset Design
              </button>

              {/* Save Design */}
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={handleSaveDesign}
                  disabled={savingDesign}
                  className="px-4 py-2 rounded-lg border border-[#f77f00] text-[#f77f00] text-sm font-medium hover:bg-[#f77f00]/10 transition-colors disabled:opacity-50"
                >
                  {savingDesign ? 'Saving...' : 'Save Design'}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-lg border border-arc-border-2 text-sm font-medium text-arc-text-3 hover:text-[#f77f00] hover:border-[#f77f00] transition-colors"
                >
                  Log in to save
                </Link>
              )}

              {quantity >= 100 ? (
                <button
                  type="button"
                  onClick={() => setShowQuoteForm(true)}
                  className="px-6 py-3 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-semibold transition-colors shadow-[0_0_20px_rgba(247,127,0,0.2)]"
                >
                  Request Quote &rarr;
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="px-6 py-3 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-semibold transition-colors shadow-[0_0_20px_rgba(247,127,0,0.2)]"
                >
                  Add to Cart
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Quote Request Modal */}
      {showQuoteForm && product && (
        <QuoteRequestForm
          productName={product.garment_label ?? product.name}
          templateId={product.template_id}
          quantity={quantity}
          designDataUrl={multiZoneHandle.current?.canvas?.exportDesign() ?? undefined}
          onClose={() => setShowQuoteForm(false)}
          onSuccess={() => {
            setShowQuoteForm(false);
            setToast('Quote request submitted!');
            setTimeout(() => setToast(null), 2500);
          }}
        />
      )}

      {/* Template Picker Modal */}
      {showTemplatePicker && (
        <TemplatePicker
          productType={product.product_type}
          geometryType={product.geometry_type ?? product.geometry ?? 'flat'}
          onSelect={(json) => {
            multiZoneHandle.current?.canvas?.loadDesign(json);
            setShowTemplatePicker(false);
            sessionStorage.setItem(`template_picker_dismissed_${id}`, 'true');
          }}
          onSkip={() => {
            setShowTemplatePicker(false);
            sessionStorage.setItem(`template_picker_dismissed_${id}`, 'true');
          }}
        />
      )}

      <MerchFooter />
    </div>
  );
}
