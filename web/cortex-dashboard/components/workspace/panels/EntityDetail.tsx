'use client';

import { useState, useEffect } from 'react';
import { api } from '@arc/shared/lib/api-client';

interface EntityDetailProps {
  entityId: string | null;
}

export function EntityDetail({ entityId }: EntityDetailProps) {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [relations, setRelations] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!entityId) {
      setData(null);
      setRelations([]);
      return;
    }

    setLoading(true);
    Promise.allSettled([
      api.cortex.investigate(entityId),
      api.cortex.identityRelations(entityId),
      api.cortex.identityDegree(entityId),
    ]).then(([investResult, relResult, degResult]) => {
      if (investResult.status === 'fulfilled') {
        const d = investResult.value as Record<string, unknown>;
        const degree = degResult.status === 'fulfilled' ? (degResult.value as Record<string, unknown>)?.degree : undefined;
        setData({ ...d, degree });
      }
      if (relResult.status === 'fulfilled') {
        const r = (relResult.value as Record<string, unknown>)?.relations;
        setRelations(Array.isArray(r) ? r as Array<Record<string, unknown>> : []);
      }
      setLoading(false);
    });
  }, [entityId]);

  if (!entityId) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <p className="text-xs text-arc-text-3">Select a node to inspect</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-4 space-y-3">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-4 rounded bg-arc-bg-3 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3 overflow-y-auto">
      {data && (
        <>
          <div>
            <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">ID</span>
            <p className="text-[11px] font-mono text-arc-text-1 break-all">{entityId}</p>
          </div>
          {data.type && (
            <div>
              <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Type</span>
              <p className="text-[11px] text-arc-text-1 capitalize">{data.type as string}</p>
            </div>
          )}
          {data.name && (
            <div>
              <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Name</span>
              <p className="text-[11px] text-arc-text-1">{data.name as string}</p>
            </div>
          )}
          {data.degree !== undefined && (
            <div>
              <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Degree</span>
              <p className="text-[11px] font-mono text-arc-gold-1">{String(data.degree)}</p>
            </div>
          )}
        </>
      )}

      {relations.length > 0 && (
        <div>
          <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Relations ({relations.length})</span>
          <div className="mt-1.5 space-y-1">
            {relations.slice(0, 20).map((rel, i) => (
              <div key={i} className="text-[10px] rounded border border-arc-border-1 bg-arc-bg-3 px-2 py-1">
                <span className="text-arc-text-3">{rel.relation as string ?? rel.type as string}</span>
                <span className="text-arc-text-1 ml-1">{((rel.target ?? rel.entity_id) as string)?.slice(0, 12)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
