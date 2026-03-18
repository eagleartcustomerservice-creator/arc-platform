'use client';

import Link from 'next/link';

/* ── Asset Detail ────────────────────────────────────────────────── */

export default function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/assets" className="text-sm text-arc-text-3 hover:text-arc-text-2">← Assets</Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Preview */}
        <div className="lg:col-span-2 rounded-xl border border-arc-border-1 bg-arc-bg-2 aspect-[4/3] flex items-center justify-center">
          <div className="text-center text-arc-text-3">
            <div className="text-5xl mb-3">🖼</div>
            <div className="text-sm">Full-resolution preview</div>
          </div>
        </div>

        {/* Metadata */}
        <div className="space-y-4">
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1">File Info</h2>
            {[
              ['Filename', 'landscape_morning.tiff'],
              ['Dimensions', '7200 × 4800 px'],
              ['DPI', '300'],
              ['Color Space', 'AdobeRGB'],
              ['Bit Depth', '16-bit'],
              ['Profile', 'Adobe RGB (1998)'],
              ['File Size', '198.4 MB'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between text-sm">
                <span className="text-arc-text-3">{k}</span>
                <span className="text-arc-text-1 font-mono text-xs">{v}</span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Preflight</h2>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
                ✓ All checks passed
              </span>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-arc-text-3">
              <li>✓ Resolution ≥ 300 DPI at print size</li>
              <li>✓ Embedded ICC profile detected</li>
              <li>✓ Bit depth ≥ 8</li>
              <li>✓ Color space supported</li>
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <Link
              href="/build"
              className="block text-center px-4 py-2.5 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-medium transition-colors"
            >
              Build a Print →
            </Link>
            <Link
              href="/quotes/new"
              className="block text-center px-4 py-2.5 rounded-lg border border-arc-border-2 hover:border-[#f77f00]/30 text-arc-text-2 hover:text-arc-text-1 text-sm transition-all"
            >
              Request Quote
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
