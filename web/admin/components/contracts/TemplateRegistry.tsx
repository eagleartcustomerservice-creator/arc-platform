/**
 * Template Registry Component
 *
 * List and manage contract templates.
 */

'use client';

import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';
import type { ContractTemplate } from '../../../shared/lib/types';

interface TemplateRegistryProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

type TemplateListResponse = {
  ok: boolean;
  data: {
    templates: ContractTemplate[];
    total: number;
  };
};

type TemplateMutationResponse = {
  ok: boolean;
  data: {
    template: ContractTemplate;
  };
};

type Notice = {
  tone: 'success' | 'error';
  message: string;
} | null;

type CreateTemplateForm = {
  name: string;
  version: string;
  storage_uri: string;
  sha256: string;
  variables_schema_json: string;
};

const emptyCreateForm = (): CreateTemplateForm => ({
  name: '',
  version: '1',
  storage_uri: '',
  sha256: '',
  variables_schema_json: JSON.stringify({ deal: {}, terms: {}, assets: [] }, null, 2),
});

export function TemplateRegistry({ autoRefresh = false, refreshInterval = 60000 }: TemplateRegistryProps) {
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState<CreateTemplateForm>(emptyCreateForm);
  const [creating, setCreating] = useState(false);
  const [togglingTemplateId, setTogglingTemplateId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchTemplates = async () => {
    try {
      const res = await request<TemplateListResponse>(
        '/arc/licensing/templates?active_only=false&limit=500',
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

  const visibleTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return templates;
    return templates.filter((template) => (
      template.name.toLowerCase().includes(query)
      || template.template_id.toLowerCase().includes(query)
      || template.storage_uri.toLowerCase().includes(query)
      || (template.created_by ?? '').toLowerCase().includes(query)
    ));
  }, [templates, search]);

  const submitCreateTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = createForm.name.trim();
    const storageUri = createForm.storage_uri.trim();
    const sha = createForm.sha256.trim();

    if (!name || !storageUri || !sha) {
      setNotice({ tone: 'error', message: 'Name, storage URI, and SHA256 are required.' });
      return;
    }

    const version = Number.parseInt(createForm.version, 10);
    if (!Number.isFinite(version) || version < 1) {
      setNotice({ tone: 'error', message: 'Version must be an integer >= 1.' });
      return;
    }

    let normalizedSchemaJson = createForm.variables_schema_json.trim();
    try {
      normalizedSchemaJson = JSON.stringify(JSON.parse(normalizedSchemaJson));
    } catch {
      setNotice({ tone: 'error', message: 'Variables schema must be valid JSON.' });
      return;
    }

    setCreating(true);
    try {
      await request<TemplateMutationResponse>('/arc/licensing/templates', {
        method: 'POST',
        body: {
          name,
          version,
          storage_uri: storageUri,
          sha256: sha,
          variables_schema_json: normalizedSchemaJson,
        },
      });
      setNotice({ tone: 'success', message: 'Template created and activated.' });
      setCreateForm(emptyCreateForm());
      setShowCreateForm(false);
      await fetchTemplates();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create template';
      setNotice({ tone: 'error', message });
    } finally {
      setCreating(false);
    }
  };

  const toggleTemplateActive = async (template: ContractTemplate) => {
    setTogglingTemplateId(template.template_id);
    try {
      const action = template.is_active ? 'deactivate' : 'activate';
      await request<TemplateMutationResponse>(
        `/arc/licensing/templates/${encodeURIComponent(template.template_id)}/${action}`,
        { method: 'POST' },
      );
      setNotice({
        tone: 'success',
        message: template.is_active
          ? `Template ${template.name} deactivated.`
          : `Template ${template.name} activated.`,
      });
      await fetchTemplates();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update template status';
      setNotice({ tone: 'error', message });
    } finally {
      setTogglingTemplateId(null);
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
      <div className="px-6 py-4 border-b border-arc-border-1 space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-xl font-semibold text-arc-text-1">Contract Templates</h2>
            <p className="text-sm text-arc-text-2 mt-1">Manage template versions and active contract generation source</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-arc-gold-dim text-arc-gold-1 text-sm font-semibold rounded-[var(--arc-radius-pill)]">
              {templates.length} templates
            </span>
            <button
              onClick={() => {
                setShowCreateForm((current) => !current);
                setNotice(null);
              }}
              className="px-3 py-1.5 bg-arc-info hover:bg-arc-info/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)]"
            >
              {showCreateForm ? 'Close' : 'New Template'}
            </button>
          </div>
        </div>

        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Filter by name, template ID, storage URI, or creator..."
          className="w-full px-3 py-2 bg-arc-bg-3 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
        />

        {notice ? (
          <div
            className={`rounded-[var(--arc-radius-small)] border px-3 py-2 text-sm ${
              notice.tone === 'success'
                ? 'border-arc-success bg-arc-success-dim text-arc-success'
                : 'border-arc-danger bg-arc-danger-dim text-arc-danger'
            }`}
          >
            {notice.message}
          </div>
        ) : null}

        {showCreateForm ? (
          <form
            onSubmit={submitCreateTemplate}
            className="bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs text-arc-text-3 mb-1">Template Name</label>
                <input
                  value={createForm.name}
                  onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Master License Agreement"
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-arc-text-3 mb-1">Version</label>
                <input
                  value={createForm.version}
                  onChange={(event) => setCreateForm((current) => ({ ...current, version: event.target.value }))}
                  inputMode="numeric"
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-arc-text-3 mb-1">Storage URI</label>
                <input
                  value={createForm.storage_uri}
                  onChange={(event) => setCreateForm((current) => ({ ...current, storage_uri: event.target.value }))}
                  placeholder="contracts/templates/license-v3.docx"
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-arc-text-3 mb-1">SHA256</label>
                <input
                  value={createForm.sha256}
                  onChange={(event) => setCreateForm((current) => ({ ...current, sha256: event.target.value }))}
                  placeholder="hex digest"
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-arc-text-3 mb-1">Variables Schema JSON</label>
              <textarea
                value={createForm.variables_schema_json}
                onChange={(event) => setCreateForm((current) => ({ ...current, variables_schema_json: event.target.value }))}
                rows={6}
                className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creating}
                className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Template'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  setCreateForm(emptyCreateForm());
                }}
                className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {visibleTemplates.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-5xl mb-4">📝</div>
          <p className="text-arc-text-2 text-lg">{templates.length === 0 ? 'No contract templates' : 'No templates match your filter'}</p>
          <p className="text-arc-text-3 text-sm mt-2">
            {templates.length === 0
              ? 'Templates define the structure for licensing documents'
              : 'Adjust your filter to view available templates.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {visibleTemplates.map((t) => (
            <div key={t.template_id} className="px-6 py-4 hover:bg-arc-bg-3 duration-[var(--arc-transition-fast)] flex justify-between items-center gap-4">
              <div>
                <div className="font-medium text-arc-text-1">{t.name}</div>
                <div className="text-xs text-arc-text-3 mt-1">
                  v{t.version} &middot; {t.doc_format} &middot; {new Date(t.created_at).toLocaleDateString()}
                </div>
                <div className="text-xs text-arc-text-3 mt-1 font-mono truncate max-w-[40rem]">
                  {t.storage_uri}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${t.is_active ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
                  {t.is_active ? 'Active' : 'Inactive'}
                </span>
                <button
                  onClick={() => toggleTemplateActive(t)}
                  disabled={togglingTemplateId === t.template_id}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border duration-[var(--arc-transition-fast)] disabled:opacity-50 ${
                    t.is_active
                      ? 'bg-arc-bg-2 border-arc-border-1 text-arc-text-1 hover:bg-arc-bg-1'
                      : 'bg-arc-gold-dim border-arc-gold-border text-arc-gold-1 hover:bg-arc-gold-dim/80'
                  }`}
                >
                  {togglingTemplateId === t.template_id
                    ? 'Saving...'
                    : (t.is_active ? 'Deactivate' : 'Activate')}
                </button>
                <span className="text-xs text-arc-text-3 font-mono">{t.template_id.slice(0, 12)}...</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
