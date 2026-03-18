'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '@arc/shared/lib/api-client';

interface EntityInspectorProps {
  entityId: string | null;
  onClose: () => void;
}

interface InvestigationData {
  entity_id: string;
  type: string;
  name: string;
  details: Record<string, unknown>;
  connections: Array<{ entity_id: string; type: string; relation: string }>;
}

export function EntityInspector({ entityId, onClose }: EntityInspectorProps) {
  const [data, setData] = useState<InvestigationData | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchEntity = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const result = await api.cortex.investigate(id);
      setData(result as InvestigationData);
    } catch {
      setData(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (entityId) fetchEntity(entityId);
    else setData(null);
  }, [entityId, fetchEntity]);

  return (
    <AnimatePresence>
      {entityId && (
        <motion.div
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="absolute top-0 right-0 bottom-0 w-80 border-l border-arc-border-1 bg-arc-bg-1 z-10 flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1">
            <h3 className="text-xs font-semibold text-arc-text-1">Entity Inspector</h3>
            <button
              onClick={onClose}
              className="text-arc-text-3 hover:text-arc-text-1 transition-colors text-sm"
            >
              ×
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {loading && (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-4 rounded bg-arc-bg-3 animate-pulse" />
                ))}
              </div>
            )}

            {!loading && data && (
              <>
                <div>
                  <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">ID</span>
                  <p className="text-xs font-mono text-arc-text-1 break-all">{data.entity_id}</p>
                </div>
                <div>
                  <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Type</span>
                  <p className="text-xs text-arc-text-1 capitalize">{data.type}</p>
                </div>
                <div>
                  <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Name</span>
                  <p className="text-xs text-arc-text-1">{data.name}</p>
                </div>

                {data.details && Object.keys(data.details).length > 0 && (
                  <div>
                    <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Details</span>
                    <div className="mt-1 space-y-1">
                      {Object.entries(data.details).map(([k, v]) => (
                        <div key={k} className="flex items-start justify-between gap-2">
                          <span className="text-[10px] text-arc-text-3 shrink-0">{k}</span>
                          <span className="text-[10px] text-arc-text-1 text-right break-all">
                            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {data.connections && data.connections.length > 0 && (
                  <div>
                    <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Connections</span>
                    <div className="mt-1 space-y-1.5">
                      {data.connections.map((conn, i) => (
                        <div
                          key={i}
                          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2.5 py-1.5 text-[10px]"
                        >
                          <span className="text-arc-text-3">{conn.relation}</span>
                          <span className="text-arc-text-1 ml-1">{conn.entity_id.slice(0, 12)}</span>
                          <span className="text-arc-text-3 ml-1 capitalize">({conn.type})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {!loading && !data && entityId && (
              <p className="text-xs text-arc-text-3">No data found for this entity</p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
