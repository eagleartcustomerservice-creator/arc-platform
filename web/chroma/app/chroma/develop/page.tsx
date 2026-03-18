import Link from 'next/link';

const MOCK_ASSETS = [
  { id: 'ra_demo_001', filename: 'portrait_001.arw', status: 'Draft', updated_at: '2026-02-26T01:45:00Z' },
  { id: 'ra_demo_002', filename: 'still_life_002.cr2', status: 'Locked', updated_at: '2026-02-25T19:12:00Z' },
  { id: 'ra_demo_003', filename: 'canvas_scan_003.nef', status: 'Draft', updated_at: '2026-02-25T15:09:00Z' },
];

export default function ChromaDevelopIndexPage() {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-arc-text-1 sm:text-4xl">Chroma Develop</h1>
        <p className="mt-2 text-sm text-arc-text-2">
          RAW Asset → EditRecipe v1 → Render Jobs → Lock Snapshot
        </p>
      </div>

      <div className="rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02]">
        <div className="border-b border-white/10 px-5 py-3 text-xs uppercase tracking-[0.14em] text-arc-text-3">
          Assets
        </div>
        <ul className="divide-y divide-white/10">
          {MOCK_ASSETS.map((asset) => (
            <li key={asset.id}>
              <Link
                href={`/chroma/develop/${asset.id}`}
                className="flex items-center justify-between px-5 py-4 transition hover:bg-white/[0.03]"
              >
                <div>
                  <p className="font-medium text-arc-text-1">{asset.filename}</p>
                  <p className="text-xs text-arc-text-3">{asset.id}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-arc-text-2">{asset.status}</p>
                  <p className="text-xs text-arc-text-3">{asset.updated_at}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

