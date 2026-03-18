import Link from 'next/link';

/* ── Dashboard (Shared) ──────────────────────────────────────────── */

const statCards = [
  { label: 'Active Orders', value: '—', color: 'amber' },
  { label: 'Pending Proofs', value: '—', color: 'blue' },
  { label: 'Open Quotes', value: '—', color: 'purple' },
  { label: 'Assets', value: '—', color: 'emerald' },
];

const quickActions = [
  { href: '/upload', label: 'Upload Files', desc: 'Add new images to your asset library' },
  { href: '/build', label: 'Start a Print', desc: 'Configure paper, size, and finish' },
  { href: '/quotes/new', label: 'Request a Quote', desc: 'Get pricing for large or custom projects' },
  { href: '/orders', label: 'View Orders', desc: 'Track production and shipping status' },
];

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      {/* Hero */}
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">
          Dashboard
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Museum-grade fine-art printing. Upload, proof, and order.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <div
            key={s.label}
            className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5"
          >
            <div className="text-xs text-arc-text-3 uppercase tracking-wider mb-2">
              {s.label}
            </div>
            <div className="text-2xl font-semibold text-arc-text-1">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-2 uppercase tracking-wider mb-3">
          Quick Actions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickActions.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="group rounded-xl border border-arc-border-1 bg-arc-bg-2 hover:bg-arc-bg-3 hover:border-[#f77f00]/20 p-5 transition-all duration-200"
            >
              <div className="text-sm font-medium text-arc-text-1 group-hover:text-[#f77f00] transition-colors mb-1">
                {a.label}
              </div>
              <div className="text-xs text-arc-text-3">{a.desc}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Orders */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-arc-text-1">Recent Orders</h3>
            <Link href="/orders" className="text-xs text-[#f77f00] hover:text-[#f99d2a]">View all →</Link>
          </div>
          <div className="text-sm text-arc-text-3 py-8 text-center">
            No orders yet. <Link href="/upload" className="text-[#f77f00] hover:underline">Upload your first file</Link> to get started.
          </div>
        </div>

        {/* Recent Quotes */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-arc-text-1">Recent Quotes</h3>
            <Link href="/quotes" className="text-xs text-[#f77f00] hover:text-[#f99d2a]">View all →</Link>
          </div>
          <div className="text-sm text-arc-text-3 py-8 text-center">
            No quotes yet. <Link href="/quotes/new" className="text-[#f77f00] hover:underline">Request a quote</Link> for custom projects.
          </div>
        </div>
      </div>
    </div>
  );
}
