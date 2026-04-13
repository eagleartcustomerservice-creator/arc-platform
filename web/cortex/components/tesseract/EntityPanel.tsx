'use client';

import { useRef, useState } from 'react';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS, PORTAL_NODES } from '../../lib/tesseract/topologyConfig';
import type { ModuleStatsData } from '../../hooks/useModuleStatsCortex';

/* ── Module → action routing ─────────────────────────────────────── */

interface ModuleAction {
  label: string;
  href: string;
  severity?: 'info' | 'warn' | 'error';
}

/** Map module IDs to their admin/ops portal pages */
const MODULE_ADMIN_ROUTES: Record<string, string> = {
  'vision-analysis':       '/admin/efos/color/qa',
  'defect-detection':      '/admin/efos/color/qa',
  'fingerprint-service':   '/masters',
  'metadata-extractor':    '/masters',
  'quality-scoring':       '/admin/efos/color/qa',
  'derivative-factory':    '/efos/derivatives',
  'print-state-machine':   '/efos-print',
  'stcc-engine':           '/admin/efos/color/pipelines',
  'sublimation-pipeline':  '/efos/print-jobs',
  'deep-zoom-tiles':       '/masters',
  'certificate-pdf':       '/certifications',
  'fraud-detection':       '/fraud-detection',
  'rights-engine':         '/contracts',
  'order-matching-engine': '/fractional-ownership',
  'recommendation-engine': '/marketplace',
  'passport-service':      '/asset-passports',
  'cortex-ai-engine':      '/health',
  'turnaround-prediction': '/monitoring',
  'hybrid-search':         '/analytics',
  'etl-orchestrator':      '/workflows',
  'fsma-engine':           '/efos/print-jobs',
  'gso-io-engine':         '/efos/print-jobs',
  'pm-ctc-engine':         '/admin/efos/color/pipelines',
  'avms-scan-gateway':     '/audit',
  'vgs-risk-engine':       '/governance',
  'ave-authorship':        '/certifications',
  'gar-registry':          '/chain-registry',
  'amie-intelligence':     '/analytics',
  'ace-curator':           '/marketplace',
  'epcv-watermark':        '/efos/anchors',
};

function getModuleAlerts(moduleId: string, stats: ModuleStatsData | null): ModuleAction[] {
  const actions: ModuleAction[] = [];
  if (!stats) return actions;

  const adminRoute = MODULE_ADMIN_ROUTES[moduleId] ?? '/health';
  const arcPortalBase = typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:3300`
    : 'http://localhost:3300';

  // Error alert
  if (stats.errors > 0) {
    const errRate = stats.requests > 0 ? Math.round((stats.errors / stats.requests) * 100) : 100;
    actions.push({
      label: `${stats.errors} errors (${errRate}%) — View`,
      href: `${arcPortalBase}${adminRoute}`,
      severity: errRate > 20 ? 'error' : 'warn',
    });
  }

  // High latency alert
  if (stats.avg_latency_ms > 500) {
    actions.push({
      label: `High latency: ${Math.round(stats.avg_latency_ms)}ms — Investigate`,
      href: `${arcPortalBase}/performance`,
      severity: stats.avg_latency_ms > 2000 ? 'error' : 'warn',
    });
  }

  // Stale module (no activity > 1 hour)
  if (stats.last_active) {
    const staleSec = (Date.now() - new Date(stats.last_active).getTime()) / 1000;
    if (staleSec > 3600) {
      actions.push({
        label: `Stale: no activity for ${Math.round(staleSec / 3600)}h — Check Health`,
        href: `${arcPortalBase}/health`,
        severity: staleSec > 86400 ? 'error' : 'warn',
      });
    }
  } else if (stats.requests === 0) {
    actions.push({
      label: 'No traffic — Check Configuration',
      href: `${arcPortalBase}${adminRoute}`,
      severity: 'info',
    });
  }

  return actions;
}

const SEVERITY_COLORS = {
  info: { border: 'border-cyan-400/30', bg: 'bg-cyan-400/5', text: 'text-cyan-400', dot: '#22d3ee' },
  warn: { border: 'border-amber-400/30', bg: 'bg-amber-400/5', text: 'text-amber-400', dot: '#fbbf24' },
  error: { border: 'border-red-400/30', bg: 'bg-red-400/5', text: 'text-red-400', dot: '#f87171' },
};

interface EntityPanelProps {
  entityType: 'module' | 'portal';
  entityId: string;
  anchorX: number;
  anchorY: number;
  containerRect: DOMRect;
  moduleStats: Record<string, ModuleStatsData>;
  portalHealth?: Record<string, 'online' | 'offline' | 'unknown'>;
  onClose: () => void;
  onFocus?: () => void;
  zIndex?: number;
}

function relativeTime(isoStr: string | null): string {
  if (!isoStr) return 'never';
  const diff = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// Module-level: inject fadeZoomIn keyframes once
if (typeof document !== 'undefined' && !document.getElementById('cma-fade-zoom-in')) {
  const s = document.createElement('style');
  s.id = 'cma-fade-zoom-in';
  s.textContent = `@keyframes fadeZoomIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }`;
  document.head.appendChild(s);
}

export function EntityPanel({
  entityType,
  entityId,
  anchorX,
  anchorY,
  containerRect,
  moduleStats,
  portalHealth,
  onClose,
  onFocus,
  zIndex,
}: EntityPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  const module = MODULE_NEURONS.find(m => m.id === entityId);
  const color = module ? MODULE_DOMAIN_COLORS[module.domain] : ([200, 200, 210] as [number, number, number]);
  const stats = moduleStats[entityId] ?? null;

  const isPortal = entityType === 'portal';
  const panelW = isPortal ? 320 : 260;
  const vw = containerRect.width;
  const vh = containerRect.height;
  const maxPanelH = Math.min(isPortal ? 380 : 340, vh - 16);

  const initLeft = (() => {
    let l = anchorX + 20;
    if (l + panelW > vw - 8) l = anchorX - panelW - 20;
    if (l < 8) l = 8;
    if (l + panelW > vw - 8) l = vw - panelW - 8;
    return l;
  })();
  const initTop = (() => {
    let t = anchorY < maxPanelH / 2 + 8 ? anchorY + 20 : anchorY - maxPanelH / 2;
    if (t < 8) t = 8;
    if (t + maxPanelH > vh - 8) t = vh - maxPanelH - 8;
    return t;
  })();

  const [pos, setPos] = useState({ x: initLeft, y: initTop });
  const isDragging = useRef(false);
  const dragOrigin = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  const onTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Don't capture if the click landed on an interactive element (e.g. close button)
    if ((e.target as HTMLElement).closest('button, a')) return;
    isDragging.current = true;
    dragOrigin.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocus?.();
  };

  const onTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current) return;
    const nx = dragOrigin.current.px + e.clientX - dragOrigin.current.mx;
    const ny = dragOrigin.current.py + e.clientY - dragOrigin.current.my;
    // Use live viewport size so clamp stays correct after window resize
    const liveW = window.innerWidth;
    const liveH = window.innerHeight;
    setPos({
      x: Math.max(8, Math.min(liveW - panelW - 8, nx)),
      y: Math.max(8, Math.min(liveH - 48, ny)), // keep titlebar reachable
    });
  };

  const onTitlePointerUp = () => { isDragging.current = false; };
  const onTitlePointerCancel = () => { isDragging.current = false; };

  const isActive = stats ? stats.requests > 0 : false;
  const colorStr = `rgb(${color[0]},${color[1]},${color[2]})`;

  // ── Portal panel ──────────────────────────────────────────
  if (entityType === 'portal') {
    const portal = PORTAL_NODES.find(p => p.id === entityId);
    if (!portal) return null;
    const health = portalHealth?.[entityId] ?? 'unknown';
    const CYAN: [number, number, number] = [103, 232, 249];
    const cyanStr = `rgb(${CYAN[0]},${CYAN[1]},${CYAN[2]})`;
    const healthColor = health === 'online' ? '#4ade80' : health === 'offline' ? '#ef4444' : '#888';
    const healthLabel = health === 'online' ? 'Online' : health === 'offline' ? 'Offline' : 'Unknown';

    const openPortalUrl = () => {
      if (typeof window === 'undefined') return;
      const { protocol, hostname } = window.location;
      window.open(`${protocol}//${hostname}:${portal.port}`, '_blank');
    };

    return (
      <div
        ref={panelRef}
        className="fixed"
        style={{ left: pos.x, top: pos.y, width: panelW, zIndex: zIndex ?? 50, animation: 'fadeZoomIn 200ms ease-out' }}
        onPointerDown={() => onFocus?.()}
      >
        <div className="rounded-[10px] border border-cyan-400/25 bg-[rgba(12,12,12,0.97)] shadow-2xl overflow-hidden" style={{ maxHeight: maxPanelH, overflowY: 'auto' }}>
          {/* Header */}
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-cyan-400/15"
            style={{ cursor: 'grab' }}
            onPointerDown={onTitlePointerDown}
            onPointerMove={onTitlePointerMove}
            onPointerUp={onTitlePointerUp}
            onPointerCancel={onTitlePointerCancel}
          >
            <div className="flex items-center gap-2">
              <div
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: cyanStr, boxShadow: `0 0 8px rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.4)` }}
              />
              <span className="text-[13px] font-semibold text-arc-text-1">
                {portal.name}
              </span>
            </div>
            <button
              onClick={onClose}
              className="text-arc-text-3 hover:text-arc-text-1 text-sm px-1 transition-colors"
            >
              &#x2715;
            </button>
          </div>

          {/* Description + port */}
          <div className="px-4 py-3 border-b border-cyan-400/10">
            <p className="text-[11px] text-arc-text-3 mb-2 leading-relaxed">{portal.description}</p>
            <span
              className="text-[10px] font-mono px-1.5 py-0.5 rounded"
              style={{ color: cyanStr, backgroundColor: `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.1)` }}
            >
              :{portal.port}
            </span>
          </div>

          {/* Live preview */}
          {health === 'online' && (
            <div className="px-3 py-2 border-b border-cyan-400/10">
              <div
                className="rounded-md overflow-hidden border border-cyan-400/10 bg-black relative"
                style={{ height: 160 }}
              >
                <iframe
                  src={(() => {
                    if (typeof window === 'undefined') return '';
                    const { protocol, hostname } = window.location;
                    return `${protocol}//${hostname}:${portal.port}`;
                  })()}
                  title={`${portal.name} preview`}
                  className="absolute top-0 left-0 border-0 pointer-events-none"
                  style={{
                    width: 1280,
                    height: 800,
                    transform: 'scale(0.246)',
                    transformOrigin: 'top left',
                  }}
                  sandbox="allow-same-origin allow-scripts"
                  loading="lazy"
                />
                {/* Click overlay to open portal */}
                <div
                  className="absolute inset-0 cursor-pointer group"
                  onClick={openPortalUrl}
                  title="Click to open portal"
                >
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[11px] text-white font-medium bg-black/60 px-3 py-1.5 rounded-md">
                      Open Portal
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Health + open link */}
          <div className="px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <div
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: healthColor }}
              />
              <span className="text-[10px] text-arc-text-3">{healthLabel}</span>
            </div>
            <button
              onClick={openPortalUrl}
              className="text-[10px] font-medium px-2 py-1 rounded transition-colors"
              style={{
                color: cyanStr,
                backgroundColor: `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.1)`,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.2)`)}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = `rgba(${CYAN[0]},${CYAN[1]},${CYAN[2]},0.1)`)}
            >
              Open Portal &rarr;
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Module panel ──────────────────────────────────────────
  return (
    <div
      ref={panelRef}
      className="fixed"
      style={{ left: pos.x, top: pos.y, width: panelW, zIndex: zIndex ?? 50, animation: 'fadeZoomIn 200ms ease-out' }}
      onPointerDown={() => onFocus?.()}
    >
      <div className="rounded-[10px] border border-arc-gold-border/25 bg-[rgba(12,12,12,0.97)] shadow-2xl overflow-hidden" style={{ maxHeight: maxPanelH, overflowY: 'auto' }}>
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b border-arc-gold-border/15"
          style={{ cursor: 'grab' }}
          onPointerDown={onTitlePointerDown}
          onPointerMove={onTitlePointerMove}
          onPointerUp={onTitlePointerUp}
          onPointerCancel={onTitlePointerCancel}
        >
          <div className="flex items-center gap-2">
            <div
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: colorStr, boxShadow: `0 0 8px ${colorStr}66` }}
            />
            <span className="text-[13px] font-semibold text-arc-text-1">
              {module?.name ?? entityId}
            </span>
            {module && (
              <span
                className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded"
                style={{ color: colorStr, backgroundColor: `rgba(${color[0]},${color[1]},${color[2]},0.12)` }}
              >
                {module.domain}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-arc-text-3 hover:text-arc-text-1 text-sm px-1 transition-colors"
          >
            &#x2715;
          </button>
        </div>

        {/* Description + status */}
        <div className="px-4 py-3 border-b border-arc-gold-border/10">
          {module?.description && (
            <p className="text-[11px] text-arc-text-3 mb-2 leading-relaxed">{module.description}</p>
          )}
          <div className="flex items-center gap-1.5">
            <div
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: isActive ? '#4ade80' : '#6b7280' }}
            />
            <span className="text-[10px] text-arc-text-3">{isActive ? 'active' : 'idle'}</span>
          </div>
        </div>

        {/* Stats grid */}
        <div className="px-4 py-3 border-b border-arc-gold-border/10">
          <div className="grid grid-cols-4 gap-1.5">
            <div className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
              <div className="text-sm font-bold text-arc-text-1">{stats?.requests ?? 0}</div>
              <div className="text-[8px] text-arc-text-3 uppercase tracking-wide mt-0.5">Requests</div>
            </div>
            <div className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
              <div className="text-sm font-bold" style={{ color: (stats?.errors ?? 0) > 0 ? '#f87171' : undefined }}>
                {stats?.errors ?? 0}
              </div>
              <div className="text-[8px] text-arc-text-3 uppercase tracking-wide mt-0.5">Errors</div>
            </div>
            <div className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
              <div className="text-sm font-bold text-arc-text-1">
                {stats ? Math.round(stats.avg_latency_ms) : '—'}
              </div>
              <div className="text-[8px] text-arc-text-3 uppercase tracking-wide mt-0.5">ms</div>
            </div>
            <div className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
              <div className="text-[10px] font-bold text-arc-text-1 leading-tight">
                {stats ? relativeTime(stats.last_active) : '—'}
              </div>
              <div className="text-[8px] text-arc-text-3 uppercase tracking-wide mt-0.5">Last</div>
            </div>
          </div>
        </div>

        {/* Alerts + Actions */}
        {(() => {
          const alerts = getModuleAlerts(entityId, stats);
          const adminRoute = MODULE_ADMIN_ROUTES[entityId] ?? '/health';
          const arcBase = typeof window !== 'undefined'
            ? `${window.location.protocol}//${window.location.hostname}:3300`
            : 'http://localhost:3300';

          return (
            <div className="px-4 py-3">
              {/* Alert list */}
              {alerts.length > 0 && (
                <div className="space-y-1.5 mb-3">
                  {alerts.map((a, i) => {
                    const sc = SEVERITY_COLORS[a.severity ?? 'info'];
                    return (
                      <a
                        key={i}
                        href={a.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-[10px] font-medium transition-colors hover:brightness-125 ${sc.border} ${sc.bg} ${sc.text}`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: sc.dot }} />
                        <span className="truncate">{a.label}</span>
                        <span className="ml-auto shrink-0 opacity-60">&rarr;</span>
                      </a>
                    );
                  })}
                </div>
              )}

              {/* Quick action bar */}
              <div className="flex gap-1.5">
                <a
                  href={`${arcBase}${adminRoute}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center text-[10px] font-medium py-1.5 rounded-md border border-arc-gold-border/20 bg-arc-gold-dim/[0.06] text-arc-gold-2 hover:bg-arc-gold-dim/[0.12] transition-colors"
                >
                  Open Admin
                </a>
                <a
                  href={`${arcBase}/health`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center text-[10px] font-medium py-1.5 rounded-md border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 hover:border-arc-gold-border/30 transition-colors"
                >
                  Health
                </a>
                <a
                  href={`${arcBase}/monitoring`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center text-[10px] font-medium py-1.5 rounded-md border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 hover:border-arc-gold-border/30 transition-colors"
                >
                  Logs
                </a>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
