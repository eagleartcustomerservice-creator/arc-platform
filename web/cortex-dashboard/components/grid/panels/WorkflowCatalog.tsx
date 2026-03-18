'use client';

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '@arc/shared/lib/api-client';
import type { WorkflowDefinition } from '../useGridData';

interface WorkflowCatalogProps {
  workflows: WorkflowDefinition[];
  onLaunched: () => void;
}

export function WorkflowCatalog({ workflows, onLaunched }: WorkflowCatalogProps) {
  const [launching, setLaunching] = useState<string | null>(null);
  const [showParams, setShowParams] = useState<string | null>(null);
  const [params, setParams] = useState<Record<string, string>>({});

  const handleLaunch = useCallback(async (wf: WorkflowDefinition) => {
    // If workflow has params and form not shown yet, show form
    if (wf.params && wf.params.length > 0 && showParams !== wf.id) {
      setShowParams(wf.id);
      setParams({});
      return;
    }

    setLaunching(wf.id);
    try {
      await api.cortex.governanceWorkflowExecute(wf.id, Object.keys(params).length > 0 ? params : undefined);
      onLaunched();
      setShowParams(null);
      setParams({});
    } catch { /* ignore */ }
    setLaunching(null);
  }, [showParams, params, onLaunched]);

  if (workflows.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-arc-text-3">No workflows defined</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-3">
      {workflows.map((wf) => (
        <div
          key={wf.id}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-3"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-arc-text-1">{wf.name}</span>
            <button
              onClick={() => handleLaunch(wf)}
              disabled={launching === wf.id}
              className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
            >
              {launching === wf.id ? 'Launching...' : 'Launch'}
            </button>
          </div>
          <p className="text-[10px] text-arc-text-3 mb-1.5">{wf.description}</p>
          <div className="flex gap-1 flex-wrap">
            {wf.steps.map((step) => (
              <span
                key={step}
                className="inline-flex rounded-[var(--arc-radius-pill)] bg-arc-bg-1 px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-arc-text-3 border border-arc-border-1"
              >
                {step}
              </span>
            ))}
          </div>

          {/* Parameter form */}
          <AnimatePresence>
            {showParams === wf.id && wf.params && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mt-2 space-y-1.5 overflow-hidden"
              >
                {wf.params.map((param) => (
                  <div key={param.name} className="flex items-center gap-2">
                    <label className="text-[10px] text-arc-text-3 w-20 shrink-0">{param.name}</label>
                    <input
                      type="text"
                      value={params[param.name] ?? ''}
                      onChange={(e) => setParams((p) => ({ ...p, [param.name]: e.target.value }))}
                      className="flex-1 rounded border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-[10px] text-arc-text-1 focus:border-arc-gold-border focus:outline-none"
                      placeholder={param.required ? 'Required' : 'Optional'}
                    />
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}
