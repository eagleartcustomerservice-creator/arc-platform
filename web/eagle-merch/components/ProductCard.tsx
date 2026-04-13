'use client';

import Link from 'next/link';

interface ProductCardProps {
  templateId: string;
  name: string;
  startingPriceCents: number;
  category: string;
  productType: string;
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    tops: 'Apparel',
    bottoms: 'Apparel',
    activewear: 'Apparel',
    accessories: 'Accessories',
    drinkware: 'Drinkware',
    home_decor: 'Home & D\u00e9cor',
  };
  return map[cat] ?? cat.charAt(0).toUpperCase() + cat.slice(1).replace(/_/g, ' ');
}

/* ── SVG Product Silhouettes ──────────────────────────────────────────── */

function TShirtSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <path
        d="M38 20 L28 28 L18 38 L28 42 L34 36 L34 100 L86 100 L86 36 L92 42 L102 38 L92 28 L82 20 L70 26 C66 28 54 28 50 26 Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function HoodieSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <path
        d="M42 18 C42 18 48 10 60 10 C72 10 78 18 78 18 L82 20 L92 28 L102 38 L92 42 L86 36 L86 100 L34 100 L34 36 L28 42 L18 38 L28 28 L38 20 Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M50 20 C54 26 60 30 60 40 C60 30 66 26 70 20" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

function MugSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect x="25" y="30" width="55" height="65" rx="4" stroke="currentColor" strokeWidth="1.5" />
      <path d="M80 45 C95 45 100 55 100 62 C100 69 95 80 80 80" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M25 98 L80 98" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function HatSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <path
        d="M20 72 C20 72 30 70 60 70 C90 70 100 72 100 72 L105 78 L15 78 Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M30 70 C30 45 40 30 60 30 C80 30 90 45 90 70"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M60 30 L60 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function PosterSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect x="25" y="20" width="70" height="80" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <line x1="25" y1="32" x2="95" y2="32" stroke="currentColor" strokeWidth="0.75" opacity="0.5" />
      <rect x="35" y="42" width="50" height="35" rx="1" stroke="currentColor" strokeWidth="0.75" opacity="0.5" />
      <line x1="35" y1="86" x2="70" y2="86" stroke="currentColor" strokeWidth="0.75" opacity="0.5" />
    </svg>
  );
}

function PhoneCaseSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect x="35" y="15" width="50" height="90" rx="8" stroke="currentColor" strokeWidth="1.5" />
      <rect x="40" y="25" width="40" height="65" rx="2" stroke="currentColor" strokeWidth="0.75" opacity="0.5" />
      <circle cx="60" cy="100" r="3" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

function ToteBagSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect x="25" y="40" width="70" height="65" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M42 40 C42 25 50 18 60 18 C70 18 78 25 78 40" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function DefaultSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect x="30" y="30" width="60" height="60" rx="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M50 55 L60 45 L70 55 L65 55 L65 70 L55 70 L55 55 Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" opacity="0.5" />
    </svg>
  );
}

function ProductSilhouette({ productType, className }: { productType: string; className?: string }) {
  switch (productType) {
    case 'garment': return <TShirtSilhouette className={className} />;
    case 'hoodie': return <HoodieSilhouette className={className} />;
    case 'mug': return <MugSilhouette className={className} />;
    case 'tumbler': return <MugSilhouette className={className} />;
    case 'hat':
    case 'cap': return <HatSilhouette className={className} />;
    case 'poster':
    case 'canvas': return <PosterSilhouette className={className} />;
    case 'phone_case': return <PhoneCaseSilhouette className={className} />;
    case 'tote_bag': return <ToteBagSilhouette className={className} />;
    case 'coaster': return <MugSilhouette className={className} />;
    case 'pillow': return <PosterSilhouette className={className} />;
    case 'ornament': return <DefaultSilhouette className={className} />;
    case 'plate': return <DefaultSilhouette className={className} />;
    default: return <DefaultSilhouette className={className} />;
  }
}

/* ── Card Component ───────────────────────────────────────────────────── */

export function ProductCard({ templateId, name, startingPriceCents, category, productType }: ProductCardProps) {
  return (
    <Link
      href={`/product/${templateId}`}
      className="group rounded-xl border border-white/5 bg-[#141622] overflow-hidden transition-all duration-300 flex flex-col hover:-translate-y-1 hover:border-[#f77f00]/30 hover:shadow-[0_8px_30px_rgba(247,127,0,0.1)]"
    >
      {/* Silhouette area with atmospheric glow */}
      <div className="aspect-[4/3] relative flex items-center justify-center overflow-hidden">
        {/* Subtle radial glow behind silhouette */}
        <div
          className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{ background: 'radial-gradient(circle, rgba(247,127,0,0.08) 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <ProductSilhouette
          productType={productType}
          className="w-16 h-16 sm:w-20 sm:h-20 text-white/[0.12] group-hover:text-white/[0.22] transition-colors duration-300"
        />
      </div>

      {/* Info */}
      <div className="p-4 flex flex-col gap-2 flex-1 border-t border-white/5">
        <h3 className="text-sm font-semibold text-white/90 leading-snug line-clamp-2 group-hover:text-[#f77f00] transition-colors duration-300">
          {name}
        </h3>

        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[#f77f00]">
            From {formatDollars(startingPriceCents)}
          </span>
        </div>

        <span className="inline-block self-start bg-white/5 backdrop-blur-sm text-white/40 text-[10px] font-medium px-2.5 py-0.5 rounded-full border border-white/10">
          {categoryLabel(category)}
        </span>

        <span className="mt-auto text-xs text-white/30 group-hover:text-[#f77f00] transition-colors duration-300">
          Customize &rarr;
        </span>
      </div>
    </Link>
  );
}
