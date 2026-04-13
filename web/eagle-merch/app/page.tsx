'use client';

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { MerchHeader } from '../components/MerchHeader';
import { MerchFooter } from '../components/MerchFooter';
import { ProductCard } from '../components/ProductCard';
import { getCartCount } from '../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/* -- Category mapping --------------------------------------------------- */

const FILTER_CATEGORIES = ['all', 'apparel', 'drinkware', 'home_decor', 'accessories'] as const;
type FilterCategory = typeof FILTER_CATEGORIES[number];

const FILTER_LABELS: Record<FilterCategory, string> = {
  all: 'All',
  apparel: 'Apparel',
  drinkware: 'Drinkware',
  home_decor: 'Home & D\u00e9cor',
  accessories: 'Accessories',
};

/** Map garment sub-categories to our filter categories */
function toFilterCategory(cat: string): FilterCategory {
  const map: Record<string, FilterCategory> = {
    tops: 'apparel',
    bottoms: 'apparel',
    activewear: 'apparel',
    accessories: 'accessories',
    drinkware: 'drinkware',
    home_decor: 'home_decor',
  };
  return map[cat] ?? 'accessories';
}

/* -- Product type from API ---------------------------------------------- */

interface CatalogProduct {
  template_id: string;
  name: string;
  product_type: string;
  category: string;
  sizes: { size_code: string; label: string; price_cents: number }[];
  description?: string;
}

/* -- Static content ----------------------------------------------------- */

const STATS = [
  { value: '10K+', label: 'Products Printed' },
  { value: '99.4%', label: 'Quality Rating' },
  { value: '48hr', label: 'Avg Turnaround' },
  { value: '150+', label: 'Product Types' },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Choose Your Product',
    desc: 'Browse our catalog of premium blanks — apparel, drinkware, home goods, and more.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
  },
  {
    step: '02',
    title: 'Upload Your Design',
    desc: 'Use our built-in design studio or upload print-ready artwork. We support PNG, PSD, and TIFF.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    step: '03',
    title: 'We Print & Ship',
    desc: 'Museum-grade dye-sublimation printing with vibrant, permanent color. Ships in 2\u20133 business days.',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
      </svg>
    ),
  },
];

const FEATURES = [
  { title: 'Dye-Sublimation Printing', desc: 'Ink infused directly into the substrate — no peeling, cracking, or fading. Colors stay vivid wash after wash.' },
  { title: 'No Minimums', desc: 'Order a single custom mug or 10,000 branded tees. Same quality, same attention to detail.' },
  { title: 'Design Studio', desc: 'Built-in editor with multi-zone support, text tools, and layer management. No design software needed.' },
  { title: 'B2B & Bulk Pricing', desc: 'Volume discounts, roster personalization, and Net 30 terms for verified business accounts.' },
  { title: 'Color Accuracy', desc: 'ICC-profiled workflow with soft proofing. What you see on screen is what you get in print.' },
  { title: 'Premium Blanks', desc: 'Bella+Canvas, Next Level, and other top-tier blanks. No cheap polyester — only fabrics worth printing on.' },
];

const CATEGORY_HIGHLIGHTS = [
  {
    name: 'Apparel',
    desc: 'T-shirts, hoodies, tank tops, and activewear. All-over and panel sublimation on premium polyester and poly-blend fabrics.',
    count: '60+ styles',
    href: '?category=apparel',
  },
  {
    name: 'Drinkware',
    desc: 'Mugs, tumblers, water bottles, and shot glasses. Full-wrap sublimation with dishwasher-safe results.',
    count: '25+ styles',
    href: '?category=drinkware',
  },
  {
    name: 'Home & D\u00e9cor',
    desc: 'Pillows, blankets, coasters, ornaments, and canvas prints. Transform any space with custom artwork.',
    count: '40+ styles',
    href: '?category=home_decor',
  },
  {
    name: 'Accessories',
    desc: 'Phone cases, tote bags, mouse pads, and more. Everyday items elevated with your custom designs.',
    count: '30+ styles',
    href: '?category=accessories',
  },
];

export default function CatalogPage() {
  const searchParams = useSearchParams();
  const urlCategory = searchParams.get('category') as FilterCategory | null;

  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterCategory>(urlCategory && FILTER_CATEGORIES.includes(urlCategory) ? urlCategory : 'all');
  const [cartCount, setCartCount] = useState(0);

  /* Sync filter when URL category changes */
  useEffect(() => {
    if (urlCategory && FILTER_CATEGORIES.includes(urlCategory)) {
      setActiveFilter(urlCategory);
    }
  }, [urlCategory]);

  /* Fetch catalog */
  useEffect(() => {
    setCartCount(getCartCount());
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API}/eagle/merch/catalog`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const items: CatalogProduct[] = json?.data?.products ?? json?.products ?? [];
        if (!cancelled) setProducts(items);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load catalog');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /* Client-side filtering */
  const filtered = useMemo(() => {
    if (activeFilter === 'all') return products;
    return products.filter(p => toFilterCategory(p.category) === activeFilter);
  }, [products, activeFilter]);

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative py-14 sm:py-20 px-4 overflow-hidden">
        {/* Atmospheric glows */}
        <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 30%, rgba(247,127,0,0.10) 0%, transparent 55%)' }} aria-hidden="true" />
        <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 20% 80%, rgba(100,50,200,0.04) 0%, transparent 50%)' }} aria-hidden="true" />

        <div className="relative max-w-5xl mx-auto">
          <div className="flex flex-col lg:flex-row items-center gap-10 lg:gap-16">
            {/* Logo */}
            <div className="relative shrink-0">
              <div
                className="absolute inset-0 rounded-full blur-3xl animate-[glow-pulse_3s_ease-in-out_infinite]"
                style={{ background: 'radial-gradient(circle, rgba(247,127,0,0.18) 0%, transparent 70%)' }}
                aria-hidden="true"
              />
              <img
                src="/eagle-logo.png"
                alt="Eagle Merch Studio"
                className="relative h-[160px] sm:h-[200px] w-auto drop-shadow-[0_0_40px_rgba(247,127,0,0.15)]"
              />
            </div>

            {/* Copy */}
            <div className="text-center lg:text-left flex-1">
              <h1 className="flex flex-col gap-1" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
                <span
                  className="text-4xl sm:text-5xl font-bold tracking-tight leading-none"
                  style={{
                    background: 'linear-gradient(135deg, #ffffff 0%, #ffffff 60%, #f77f00 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}
                >
                  EAGLE
                </span>
                <span className="text-sm sm:text-base font-medium text-white/40 tracking-[0.3em] uppercase">
                  Merch Studio
                </span>
              </h1>

              <p className="mt-4 text-base sm:text-lg text-white/50 max-w-lg">
                Premium dye-sublimation printing on apparel, drinkware, home d&eacute;cor, and accessories.
                Vibrant, permanent color that never fades.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row items-center lg:items-start gap-3">
                <a
                  href="#products"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] px-7 py-3 text-sm font-semibold text-black transition-all shadow-[0_0_25px_rgba(247,127,0,0.3)] hover:shadow-[0_0_35px_rgba(247,127,0,0.5)]"
                >
                  Browse Products
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </a>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 text-sm font-medium text-white/50 hover:text-white/80 transition-colors"
                >
                  How It Works
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>
          </div>

          {/* Stats row */}
          <div className="mt-12 grid grid-cols-2 sm:grid-cols-4 gap-4">
            {STATS.map((s) => (
              <div key={s.label} className="text-center bg-white/[0.03] border border-white/[0.06] rounded-xl px-4 py-4">
                <div className="text-2xl sm:text-3xl font-bold text-[#f77f00]" style={{ fontFamily: 'Inter Tight, sans-serif' }}>{s.value}</div>
                <div className="mt-1 text-xs text-white/40">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        <style dangerouslySetInnerHTML={{ __html: `
          @keyframes glow-pulse {
            0%, 100% { opacity: 0.6; }
            50% { opacity: 1; }
          }
        `}} />
      </section>

      {/* ── Category Highlights ──────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-12">
        <h2 className="text-2xl font-bold text-white/90 mb-2" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
          Shop by Category
        </h2>
        <p className="text-sm text-white/40 mb-8">
          Over 150 product types across four categories — all available for custom sublimation printing.
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CATEGORY_HIGHLIGHTS.map((cat) => (
            <a
              key={cat.name}
              href={cat.href}
              className="group relative rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 transition-all hover:border-[#f77f00]/30 hover:bg-white/[0.04]"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-white/80 group-hover:text-[#f77f00] transition-colors">{cat.name}</h3>
                <span className="text-[10px] font-medium text-white/30 bg-white/5 px-2 py-0.5 rounded-full">{cat.count}</span>
              </div>
              <p className="text-xs text-white/35 leading-relaxed">{cat.desc}</p>
              <span className="mt-3 inline-block text-[10px] font-medium text-[#f77f00] opacity-0 group-hover:opacity-100 transition-opacity">
                Browse {cat.name} &rarr;
              </span>
            </a>
          ))}
        </div>
      </section>

      {/* ── Product Catalog ──────────────────────────────────────────── */}
      <section id="products" className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-12">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold text-white/90" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
              All Products
            </h2>
            <p className="text-sm text-white/40 mt-1">
              {loading ? 'Loading...' : `${filtered.length} product${filtered.length !== 1 ? 's' : ''} available`}
            </p>
          </div>

          {/* Category filter pills — glass morphism */}
          <div className="flex flex-wrap gap-2">
            {FILTER_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveFilter(cat)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-all ${
                  activeFilter === cat
                    ? 'bg-[#f77f00]/15 text-[#f77f00] border border-[#f77f00]/40 shadow-[0_0_12px_rgba(247,127,0,0.15)]'
                    : 'bg-white/5 backdrop-blur-sm text-white/50 border border-white/10 hover:border-white/20 hover:text-white/70'
                }`}
              >
                {FILTER_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* States */}
        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 rounded-full border-4 border-white/10 border-t-[#f77f00] animate-spin" role="status" aria-label="Loading products" />
          </div>
        )}

        {error && (
          <div className="text-center py-20">
            <p className="text-white/50">Could not load products.</p>
            <p className="text-sm text-white/30 mt-1">{error}</p>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="text-center py-20">
            <p className="text-white/50">No products found in this category.</p>
            <button onClick={() => setActiveFilter('all')} className="mt-2 text-sm font-medium text-[#f77f00] hover:underline">
              View all products
            </button>
          </div>
        )}

        {/* Product grid */}
        {!loading && !error && filtered.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filtered.map((p) => {
              const minPrice = p.sizes.length > 0
                ? Math.min(...p.sizes.map(s => s.price_cents))
                : 0;
              return (
                <ProductCard
                  key={p.template_id}
                  templateId={p.template_id}
                  name={p.name}
                  startingPriceCents={minPrice}
                  category={p.category}
                  productType={p.product_type}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* ── How It Works ─────────────────────────────────────────────── */}
      <section id="how-it-works" className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-16">
        <div className="text-center mb-12">
          <h2 className="text-2xl font-bold text-white/90" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
            How It Works
          </h2>
          <p className="text-sm text-white/40 mt-2 max-w-md mx-auto">
            From design to delivery in three simple steps. No minimums, no setup fees.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-6">
          {HOW_IT_WORKS.map((item) => (
            <div
              key={item.step}
              className="relative rounded-xl border border-white/[0.06] bg-white/[0.02] p-6 text-center"
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#f77f00]/10 border border-[#f77f00]/20 text-[#f77f00] mb-4">
                {item.icon}
              </div>
              <div className="text-[10px] font-bold text-[#f77f00] tracking-widest uppercase mb-2">Step {item.step}</div>
              <h3 className="text-sm font-semibold text-white/80 mb-2">{item.title}</h3>
              <p className="text-xs text-white/35 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Features Grid ────────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-12">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold text-white/90" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
              Why Eagle
            </h2>
            <p className="text-sm text-white/40 mt-1">
              Professional-grade sublimation backed by enterprise infrastructure.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5"
            >
              <h3 className="text-sm font-semibold text-white/80 mb-2">{f.title}</h3>
              <p className="text-xs text-white/35 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Bottom CTA Banner ────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto w-full px-6 lg:px-8 py-12">
        <div className="relative rounded-2xl border border-[#f77f00]/20 bg-gradient-to-r from-[#f77f00]/5 via-[#f77f00]/10 to-[#f77f00]/5 overflow-hidden p-8 sm:p-12 text-center">
          <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 50%, rgba(247,127,0,0.08) 0%, transparent 60%)' }} aria-hidden="true" />
          <div className="relative">
            <h2 className="text-xl sm:text-2xl font-bold text-white/90" style={{ fontFamily: 'Inter Tight, sans-serif' }}>
              Ready to Create Something Amazing?
            </h2>
            <p className="mt-3 text-sm text-white/50 max-w-md mx-auto">
              Start designing your custom products today. No account required for browsing — sign up when you&apos;re ready to order.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <a
                href="#products"
                className="inline-flex items-center gap-2 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] px-7 py-3 text-sm font-semibold text-black transition-all shadow-[0_0_25px_rgba(247,127,0,0.3)] hover:shadow-[0_0_35px_rgba(247,127,0,0.5)]"
              >
                Start Designing
              </a>
              <a
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-medium text-white/50 hover:text-white/80 transition-colors border border-white/10 rounded-xl px-7 py-3 hover:border-white/20"
              >
                Sign In
              </a>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4" />
      <MerchFooter />
    </div>
  );
}
