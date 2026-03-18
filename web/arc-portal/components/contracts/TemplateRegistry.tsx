/**
 * Template Registry Component
 *
 * List and manage contract templates.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { ContractTemplate } from '@arc/shared/lib/types';

interface TemplateRegistryProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function TemplateRegistry({ autoRefresh = false, refreshInterval = 60000 }: TemplateRegistryProps) {
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplates = async () => {
    try {
      const res = await request<{ ok: boolean; data: { templates: ContractTemplate[]; total: number } }>(
        '/arc/licensing/templates',
      );
      if (res.ok && res.data) {
        setTemplates(res.data.templates || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch templates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
    if (autoRefresh) {
      const interval = setInterval(fetchTemplates, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-4 bg-arc-bg-3 rounded w-1/4 mb-4" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-12 bg-arc-bg-3 rounded mb-2" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
        <p className="text-arc-danger font-semibold">Error loading templates</p>
        <p className="text-arc-text-2 text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Contract Templates</h2>
          <p className="text-sm text-arc-text-2 mt-1">DOCX templates for generating deal documents</p>
        </div>
        <span className="px-3 py-1 bg-arc-gold-dim text-arc-gold-1 text-sm font-semibold rounded-[var(--arc-radius-pill)]">
          {templates.length} templates
        </span>
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-5xl mb-4">📝</div>
          <p className="text-arc-text-2 text-lg">No contract templates</p>
          <p className="text-arc-text-3 text-sm mt-2">Templates define the structure for licensing documents</p>
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {templates.map((t) => (
            <div key={t.template_id} className="px-6 py-4 hover:bg-arc-bg-3 duration-[var(--arc-transition-fast)] flex justify-between items-center">
              <div>
                <div className="font-medium text-arc-text-1">{t.name}</div>
                <div className="text-xs text-arc-text-3 mt-1">
                  v{t.version} &middot; {t.doc_format} &middot; {new Date(t.created_at).toLocaleDateString()}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${t.is_active ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
                  {t.is_active ? 'Active' : 'Inactive'}
                </span>
                <span className="text-xs text-arc-text-3 font-mono">{t.template_id.slice(0, 12)}...</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
