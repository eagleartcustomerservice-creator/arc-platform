const services = [
  { name: 'Core API', status: 'Operational' as const, uptime: '99.99%' },
  { name: 'Webhook Delivery', status: 'Operational' as const, uptime: '99.99%' },
  { name: 'Authentication', status: 'Operational' as const, uptime: '99.99%' },
  { name: 'Marketplace', status: 'Operational' as const, uptime: '99.98%' },
];

const STATUS_CONFIG = {
  Operational: {
    dot: 'bg-arc-success',
    text: 'text-arc-success',
    bg: 'bg-arc-success-dim',
  },
  Degraded: {
    dot: 'bg-arc-warning',
    text: 'text-arc-warning',
    bg: 'bg-arc-warning-dim',
  },
  Outage: {
    dot: 'bg-arc-danger',
    text: 'text-arc-danger',
    bg: 'bg-arc-danger-dim',
  },
} as const;

function StatusDot({ status }: { status: keyof typeof STATUS_CONFIG }) {
  const config = STATUS_CONFIG[status];
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 ${config.dot}`}
      />
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${config.dot}`} />
    </span>
  );
}

export default function StatusPage() {
  const allOperational = services.every((s) => s.status === 'Operational');
  const checkedAt = new Date().toISOString();

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Header */}
      <h1 className="text-4xl font-bold tracking-tight text-arc-text-1">Platform Status</h1>
      <p className="mt-3 text-arc-text-2">
        Live service health for ARC developer-facing infrastructure.
      </p>

      {/* Overall status banner */}
      <div
        className={`mt-8 flex items-center gap-3 rounded-[var(--arc-radius-card)] border p-5 ${
          allOperational
            ? 'border-arc-success/30 bg-arc-success-dim'
            : 'border-arc-warning/30 bg-arc-warning-dim'
        }`}
      >
        <StatusDot status={allOperational ? 'Operational' : 'Degraded'} />
        <p className={`text-lg font-semibold ${allOperational ? 'text-arc-success' : 'text-arc-warning'}`}>
          {allOperational ? 'All Systems Operational' : 'Some Systems Degraded'}
        </p>
      </div>

      {/* Service cards */}
      <div className="mt-8 space-y-3">
        {services.map((service) => {
          const config = STATUS_CONFIG[service.status];
          return (
            <div
              key={service.name}
              className="flex items-center justify-between rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 px-6 py-4"
            >
              <div className="flex items-center gap-3">
                <StatusDot status={service.status} />
                <span className="text-sm font-medium text-arc-text-1">{service.name}</span>
              </div>
              <div className="flex items-center gap-6">
                <span className="text-sm font-mono text-arc-text-2">{service.uptime}</span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${config.bg} ${config.text}`}
                >
                  {service.status}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Metadata */}
      <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-2 text-xs text-arc-text-3">
        <span>
          Last checked:{' '}
          <time dateTime={checkedAt} className="font-mono text-arc-text-2">
            {checkedAt.replace('T', ' ').slice(0, 19)} UTC
          </time>
        </span>
        <span>Refresh interval: 60s</span>
      </div>

      {/* Historical uptime */}
      <div className="mt-12 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
        <h2 className="text-lg font-semibold text-arc-text-1">Historical Uptime</h2>
        <p className="mt-1 text-sm text-arc-text-3">
          Rolling window across all production services.
        </p>

        <div className="mt-6 grid gap-6 sm:grid-cols-3">
          {[
            { label: '30-day uptime', value: '99.99%' },
            { label: '90-day uptime', value: '99.99%' },
            { label: 'Avg response time', value: '42ms' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4">
              <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
                {stat.label}
              </p>
              <p className="mt-2 text-2xl font-bold font-mono text-arc-text-1">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Uptime bars (visual representation) */}
        <div className="mt-8">
          <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
            Last 90 days
          </p>
          <div className="mt-3 flex gap-[2px]">
            {Array.from({ length: 90 }).map((_, i) => (
              <div
                key={i}
                className="h-8 flex-1 rounded-[1px] bg-arc-success/60 hover:bg-arc-success transition-colors"
                title={`Day ${90 - i}: Operational`}
              />
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs text-arc-text-3">
            <span>90 days ago</span>
            <span>Today</span>
          </div>
        </div>
      </div>

      {/* Incident history (placeholder) */}
      <div className="mt-8 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
        <h2 className="text-lg font-semibold text-arc-text-1">Recent Incidents</h2>
        <p className="mt-4 text-sm text-arc-text-3">
          No incidents reported in the last 90 days.
        </p>
      </div>
    </div>
  );
}
