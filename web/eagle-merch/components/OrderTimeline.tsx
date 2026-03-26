'use client';

import { useState } from 'react';

/* ── Types ─────────────────────────────────────────────────────────── */

interface JobStatus {
  jobId: string;
  state: string;
}

interface TimelineItem {
  productName: string;
  size: string;
  quantity: number;
  jobStatuses?: JobStatus[];
}

interface Props {
  orderStatus: string;
  items?: TimelineItem[];
}

/* ── Constants ─────────────────────────────────────────────────────── */

const ORDER_STAGES = ['Confirmed', 'Processing', 'Shipped', 'Delivered'] as const;

const STATUS_STAGE_MAP: Record<string, number> = {
  confirmed: 0,
  processing: 1,
  shipped: 2,
  delivered: 3,
};

const SUBLIMATION_STAGES = [
  'queued',
  'transfer_printing',
  'heat_press',
  'cooling',
  'inspection',
  'authentication',
  'completed',
] as const;

const SUBLIMATION_LABELS: Record<string, string> = {
  queued: 'Queued',
  transfer_printing: 'Printing',
  heat_press: 'Heat Press',
  cooling: 'Cooling',
  inspection: 'Inspection',
  authentication: 'Auth',
  completed: 'Done',
};

/* ── Component ─────────────────────────────────────────────────────── */

export function OrderTimeline({ orderStatus, items }: Props) {
  const [showDetails, setShowDetails] = useState(false);
  const currentStage = STATUS_STAGE_MAP[orderStatus] ?? 0;

  return (
    <div>
      {/* 4-stage vertical timeline */}
      <div className="flex flex-col gap-0">
        {ORDER_STAGES.map((stage, idx) => {
          const isPast = idx < currentStage;
          const isCurrent = idx === currentStage;
          const isFuture = idx > currentStage;
          const isLast = idx === ORDER_STAGES.length - 1;

          return (
            <div key={stage} className="flex items-start gap-3">
              {/* Dot + line */}
              <div className="flex flex-col items-center">
                <div
                  className={`w-4 h-4 rounded-full flex-shrink-0 ${
                    isPast
                      ? 'bg-green-500'
                      : isCurrent
                        ? 'bg-[#f77f00] animate-pulse shadow-[0_0_8px_rgba(247,127,0,0.4)]'
                        : 'border-2 border-arc-border-1 bg-arc-bg-3'
                  }`}
                />
                {!isLast && (
                  <div
                    className={`w-0.5 h-8 ${
                      isPast ? 'bg-green-500' : 'bg-arc-border-1'
                    }`}
                  />
                )}
              </div>

              {/* Label */}
              <span
                className={`text-sm font-medium pt-0.5 ${
                  isPast
                    ? 'text-green-600'
                    : isCurrent
                      ? 'text-[#f77f00]'
                      : isFuture
                        ? 'text-arc-text-3'
                        : ''
                }`}
              >
                {stage}
              </span>
            </div>
          );
        })}
      </div>

      {/* Production details toggle */}
      {items && items.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="text-sm font-medium text-[#f77f00] hover:text-[#e06f00] transition-colors"
          >
            {showDetails ? 'Hide production details' : 'Show production details'}
          </button>

          {showDetails && (
            <div className="mt-3 space-y-4">
              {items.map((item, itemIdx) => (
                <div key={itemIdx} className="bg-arc-bg-2 rounded-lg p-3">
                  <p className="text-sm font-medium text-arc-text-1 mb-2">
                    {item.productName} ({item.size}) &times; {item.quantity}
                  </p>

                  {/* Per-unit sublimation pipeline */}
                  {Array.from({ length: item.quantity }).map((_, unitIdx) => {
                    const job = item.jobStatuses?.[unitIdx];
                    const jobState = job?.state ?? 'queued';
                    const stageIdx = SUBLIMATION_STAGES.indexOf(jobState as typeof SUBLIMATION_STAGES[number]);
                    const activeIdx = stageIdx >= 0 ? stageIdx : 0;

                    return (
                      <div key={unitIdx} className="mb-2 last:mb-0">
                        <p className="text-xs text-arc-text-3 mb-1">Unit {unitIdx + 1}</p>
                        <div className="flex items-center gap-1">
                          {SUBLIMATION_STAGES.map((s, sIdx) => {
                            const done = sIdx < activeIdx;
                            const current = sIdx === activeIdx;

                            return (
                              <div key={s} className="flex items-center gap-1" title={SUBLIMATION_LABELS[s]}>
                                <div
                                  className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                                    done
                                      ? 'bg-green-500'
                                      : current
                                        ? 'bg-[#f77f00]'
                                        : 'border border-arc-border-1 bg-arc-bg-1'
                                  }`}
                                />
                                {sIdx < SUBLIMATION_STAGES.length - 1 && (
                                  <div
                                    className={`w-3 h-0.5 ${
                                      done ? 'bg-green-500' : 'bg-arc-border-1'
                                    }`}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
