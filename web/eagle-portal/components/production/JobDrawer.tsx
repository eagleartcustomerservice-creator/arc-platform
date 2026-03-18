'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { ProductionTimeline, type TimelineEntry } from './ProductionTimeline';

// ── State ordering by technology ─────────────────────────────────
const SUBLIMATION_STATES = [
  'queued',
  'transfer_printing',
  'heat_press',
  'cooling',
  'inspection',
  'authentication',
  'completed',
  'failed',
];

const AQUEOUS_STATES = ['queued', 'printing', 'QC', 'completed', 'failed'];

// ── State badge colors ──────────────────────────────────────────
const STATE_BADGE: Record<string, string> = {
  queued: 'bg-gray-500/10 text-gray-400',
  printing: 'bg-blue-500/10 text-blue-400',
  transfer_printing: 'bg-blue-500/10 text-blue-400',
  heat_press: 'bg-[#f77f00]/10 text-[#f77f00]',
  cooling: 'bg-cyan-500/10 text-cyan-400',
  inspection: 'bg-yellow-500/10 text-yellow-400',
  QC: 'bg-yellow-500/10 text-yellow-400',
  authentication: 'bg-purple-500/10 text-purple-400',
  completed: 'bg-emerald-500/10 text-emerald-400',
  complete: 'bg-emerald-500/10 text-emerald-400',
  CLOSED: 'bg-emerald-500/10 text-emerald-400',
  failed: 'bg-red-500/10 text-red-400',
  FAILED: 'bg-red-500/10 text-red-400',
};

// ── Technology badge styles ──────────────────────────────────────
const TECH_BADGE: Record<string, string> = {
  aqueous: 'bg-blue-500/10 text-blue-400',
  solvent: 'bg-emerald-500/10 text-emerald-400',
  sublimation: 'bg-[#f77f00]/10 text-[#f77f00]',
};

// ── Props ────────────────────────────────────────────────────────
interface JobDrawerProps {
  jobId: string;
  onClose: () => void;
  onAction: () => void;
}

// ── Helper: build timeline entries ──────────────────────────────
function buildTimeline(job: any): TimelineEntry[] {
  const tech = job.technology ?? 'aqueous';
  const stateOrder = tech === 'sublimation' ? SUBLIMATION_STATES : AQUEOUS_STATES;
  const currentState = job.production_state ?? job.status ?? 'queued';

  const currentIdx = stateOrder.indexOf(currentState);

  return stateOrder.map((state, idx) => {
    const isPast = currentIdx >= 0 && idx < currentIdx;
    const isCurrent = idx === currentIdx;
    const isFuture = currentIdx < 0 ? idx > 0 : idx > currentIdx;

    // Try to find a matching event for this state
    const event = (job.events ?? []).find(
      (e: any) => e.to_state === state || e.state === state,
    );

    return {
      state,
      timestamp: isCurrent
        ? job.state_changed_at ?? job.updated_at ?? null
        : event?.timestamp ?? event?.created_at ?? null,
      duration: event?.duration ?? null,
      isCurrent,
      isFuture,
    };
  });
}

// ── Component ───────────────────────────────────────────────────
export function JobDrawer({ jobId, onClose, onAction }: JobDrawerProps) {
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [acting, setActing] = useState(false);

  // Fetch full job
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    api.eagleProduction.getJob(jobId).then((res: any) => {
      if (!cancelled) {
        setJob(res?.job ?? res);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });

    return () => { cancelled = true; };
  }, [jobId]);

  // Slide-in animation
  useEffect(() => {
    const t = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
    setTimeout(onClose, 300);
  }, [onClose]);

  // Action helpers
  const doAction = useCallback(async (fn: () => Promise<any>) => {
    setActing(true);
    try {
      await fn();
      onAction();
    } catch {
      // swallow
    } finally {
      setActing(false);
    }
  }, [onAction]);

  const handleCancel = () => doAction(() => api.eagleProduction.cancelJob(jobId));
  const handleRetry = () => doAction(() => api.eagleProduction.retryJob(jobId));
  const handleReprint = () => doAction(() => api.eagleProduction.reprintJob(jobId));

  const handlePrioritize = () =>
    doAction(() => api.eagleProduction.advanceJob(jobId, 'prioritized'));

  const handleSkipCooling = () => {
    if (!window.confirm('Skip cooling phase? This may affect print quality.')) return;
    doAction(() => api.eagleProduction.advanceJob(jobId, 'inspection'));
  };

  const handlePassInspection = () =>
    doAction(() => api.eagleProduction.advanceJob(jobId, 'authentication'));

  const handleFailInspection = () => {
    const reason = window.prompt('Reason for failure:');
    if (!reason) return;
    doAction(() => api.eagleProduction.advanceJob(jobId, 'failed', reason));
  };

  // Derive effective state
  const effectiveState = job?.production_state ?? job?.status ?? '';

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 z-40"
        onClick={handleClose}
      />

      {/* Drawer panel */}
      <div
        className={[
          'fixed top-0 right-0 h-full w-[42%] min-w-[400px] z-50',
          'bg-arc-bg-1 border-l border-arc-border-1 overflow-y-auto',
          'transition-transform duration-300 ease-out',
          open ? 'translate-x-0' : 'translate-x-full',
        ].join(' ')}
      >
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin w-8 h-8 border-2 border-arc-border-1 border-t-[#f77f00] rounded-full" />
          </div>
        ) : !job ? (
          <div className="p-6 text-arc-text-3">Job not found.</div>
        ) : (
          <div className="p-6 space-y-6">
            {/* ── Header ─────────────────────────────── */}
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-arc-text-3">
                    {job.job_id?.slice(0, 8)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${TECH_BADGE[job.technology] ?? 'bg-arc-bg-3 text-arc-text-2'}`}
                  >
                    {job.technology}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-arc-text-1">
                  {job.title ?? 'Untitled'}
                </h2>
                {job.product_type && (
                  <span className="text-xs text-arc-text-3">{job.product_type}</span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {/* Current state badge */}
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${STATE_BADGE[effectiveState] ?? 'bg-arc-bg-3 text-arc-text-2'}`}
                >
                  {effectiveState.replace(/_/g, ' ')}
                </span>

                {/* Close button */}
                <button
                  type="button"
                  onClick={handleClose}
                  className="text-arc-text-3 hover:text-arc-text-1 transition-colors text-xl leading-none"
                >
                  &times;
                </button>
              </div>
            </div>

            {/* ── Production Timeline ────────────────── */}
            <section>
              <h3 className="text-sm font-medium text-arc-text-2 mb-3">Production Timeline</h3>
              <ProductionTimeline entries={buildTimeline(job)} />
            </section>

            {/* ── Job Details ────────────────────────── */}
            <section>
              <h3 className="text-sm font-medium text-arc-text-2 mb-3">Job Details</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <Detail label="Source File" value={job.source_file_path} />
                <Detail
                  label="Dimensions"
                  value={
                    job.width_px && job.height_px
                      ? `${job.width_px} x ${job.height_px} px`
                      : null
                  }
                />
                <Detail
                  label="DPI"
                  value={
                    job.dpi_x
                      ? job.dpi_y && job.dpi_y !== job.dpi_x
                        ? `${job.dpi_x} x ${job.dpi_y}`
                        : String(job.dpi_x)
                      : null
                  }
                />
                <Detail label="Material" value={job.material_id} />
                <Detail label="Print Size" value={job.print_size} />
                <Detail label="Printer" value={job.printer} />
                {job.technology === 'sublimation' && (
                  <>
                    <Detail label="Mirror" value={job.mirror_applied ? 'Yes' : 'No'} />
                    <Detail label="STCC Shifts" value={job.stcc_shifts} />
                    <Detail label="Ink Limit" value={job.ink_limit} />
                    <Detail label="Press Profile" value={job.press_profile} />
                  </>
                )}
              </div>
            </section>

            {/* ── Sensor Data ────────────────────────── */}
            <section>
              <h3 className="text-sm font-medium text-arc-text-2 mb-3">Sensor Data</h3>
              <div className="rounded-lg border border-arc-border-1 bg-arc-bg-2 p-4 flex items-center gap-3 text-arc-text-3">
                <svg
                  className="w-5 h-5 shrink-0 opacity-50"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.348 14.652a3.75 3.75 0 010-5.304m5.304 0a3.75 3.75 0 010 5.304m-7.425 2.121a6.75 6.75 0 010-9.546m9.546 0a6.75 6.75 0 010 9.546M5.106 18.894c-3.808-3.808-3.808-9.98 0-13.788m13.788 0c3.808 3.808 3.808 9.98 0 13.788"
                  />
                </svg>
                <span className="text-xs italic">
                  Sensor data available when FSMA hardware is connected.
                </span>
              </div>
            </section>

            {/* ── Action Buttons ──────────────────────── */}
            <section>
              <h3 className="text-sm font-medium text-arc-text-2 mb-3">Actions</h3>
              <div className="flex flex-wrap gap-2">
                {effectiveState === 'queued' && (
                  <>
                    <ActionBtn label="Cancel" color="red" onClick={handleCancel} disabled={acting} />
                    <ActionBtn label="Prioritize" color="orange-outline" onClick={handlePrioritize} disabled={acting} />
                  </>
                )}
                {(effectiveState === 'printing' || effectiveState === 'transfer_printing') && (
                  <ActionBtn label="Cancel" color="red" onClick={handleCancel} disabled={acting} />
                )}
                {effectiveState === 'cooling' && (
                  <ActionBtn label="Skip Cooling" color="orange" onClick={handleSkipCooling} disabled={acting} />
                )}
                {(effectiveState === 'inspection' || effectiveState === 'QC') && (
                  <>
                    <ActionBtn label="Pass" color="green" onClick={handlePassInspection} disabled={acting} />
                    <ActionBtn label="Fail" color="red" onClick={handleFailInspection} disabled={acting} />
                  </>
                )}
                {(effectiveState === 'completed' || effectiveState === 'CLOSED') && (
                  <ActionBtn label="Reprint" color="orange-outline" onClick={handleReprint} disabled={acting} />
                )}
                {(effectiveState === 'failed' || effectiveState === 'FAILED') && (
                  <>
                    <ActionBtn label="Retry" color="orange" onClick={handleRetry} disabled={acting} />
                    <ActionBtn label="Cancel" color="red" onClick={handleCancel} disabled={acting} />
                  </>
                )}
              </div>
            </section>

            {/* ── Event Log ───────────────────────────── */}
            <section>
              <h3 className="text-sm font-medium text-arc-text-2 mb-3">Event Log</h3>
              {job.events && job.events.length > 0 ? (
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {job.events.map((ev: any, i: number) => (
                    <div
                      key={i}
                      className="flex items-baseline gap-2 text-xs text-arc-text-3"
                    >
                      <span className="font-mono text-[10px] shrink-0">
                        {ev.timestamp
                          ? new Date(ev.timestamp).toLocaleTimeString()
                          : '--'}
                      </span>
                      <span className="text-arc-text-2">
                        {ev.message ?? ev.type ?? `${ev.from_state ?? '?'} \u2192 ${ev.to_state ?? '?'}`}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-arc-text-3 italic">No events recorded yet.</p>
              )}
            </section>
          </div>
        )}
      </div>
    </>
  );
}

// ── Sub-components ──────────────────────────────────────────────

function Detail({ label, value }: { label: string; value: any }) {
  return (
    <>
      <span className="text-arc-text-3">{label}</span>
      <span className="text-arc-text-1">{value ?? '\u2014'}</span>
    </>
  );
}

const BTN_STYLES: Record<string, string> = {
  red: 'bg-red-500/10 text-red-400 hover:bg-red-500/20',
  orange: 'bg-[#f77f00]/10 text-[#f77f00] hover:bg-[#f77f00]/20',
  'orange-outline': 'border border-[#f77f00]/40 text-[#f77f00] hover:bg-[#f77f00]/10',
  green: 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20',
};

function ActionBtn({
  label,
  color,
  onClick,
  disabled,
}: {
  label: string;
  color: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${BTN_STYLES[color] ?? ''}`}
    >
      {label}
    </button>
  );
}
