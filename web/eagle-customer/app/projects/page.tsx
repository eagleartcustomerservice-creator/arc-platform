import Link from 'next/link';

/* ── Projects Dashboard (Lane B) ─────────────────────────────────── */

const MOCK_PROJECTS = [
  {
    id: 'equo_001',
    name: 'Spring Exhibition — 24 Prints',
    status: 'Production',
    progress: 65,
    items: 24,
    printed: 16,
    shipped: 0,
    deadline: 'Mar 15, 2024',
    sla: 'on_track',
  },
  {
    id: 'equo_003',
    name: 'Artist Retrospective Catalog',
    status: 'Proofing',
    progress: 30,
    items: 3,
    printed: 0,
    shipped: 0,
    deadline: 'Apr 1, 2024',
    sla: 'on_track',
  },
];

function SLABadge({ sla }: { sla: string }) {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    on_track: { bg: 'bg-emerald-500/20', text: 'text-emerald-400', label: 'On Track' },
    at_risk:  { bg: 'bg-[#f77f00]/20',   text: 'text-[#f77f00]',   label: 'At Risk' },
    breached: { bg: 'bg-red-500/20',      text: 'text-red-400',     label: 'Breached' },
  };
  const s = map[sla] ?? map.on_track;
  return (
    <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

export default function ProjectsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Projects</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Active commercial projects with production progress and SLA tracking.
        </p>
      </div>

      <div className="space-y-4">
        {MOCK_PROJECTS.map((p) => (
          <div key={p.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-semibold text-arc-text-1">{p.name}</h3>
                  <SLABadge sla={p.sla} />
                </div>
                <div className="text-xs text-arc-text-3 mt-0.5">
                  {p.status} · Deadline: {p.deadline}
                </div>
              </div>
              <Link
                href={`/quotes/${p.id}`}
                className="text-xs text-[#f77f00] hover:text-[#f99d2a]"
              >
                View Details →
              </Link>
            </div>

            {/* Progress bar */}
            <div className="mb-3">
              <div className="flex justify-between text-xs text-arc-text-3 mb-1">
                <span>Progress</span>
                <span>{p.progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-arc-bg-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#f77f00] to-[#f99d2a] transition-all"
                  style={{ width: `${p.progress}%` }}
                />
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-arc-text-3">Total Items</div>
                <div className="text-arc-text-1 font-medium">{p.items}</div>
              </div>
              <div>
                <div className="text-arc-text-3">Printed</div>
                <div className="text-arc-text-1 font-medium">{p.printed}</div>
              </div>
              <div>
                <div className="text-arc-text-3">Shipped</div>
                <div className="text-arc-text-1 font-medium">{p.shipped}</div>
              </div>
              <div>
                <div className="text-arc-text-3">Remaining</div>
                <div className="text-arc-text-1 font-medium">{p.items - p.printed}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
