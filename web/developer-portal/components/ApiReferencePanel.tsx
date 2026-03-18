'use client';

import { useState, useMemo, useCallback } from 'react';
import type { ApiCategory, ApiEndpoint } from '../lib/apiReference';
import { CodeBlock, JsonBlock } from './CodeBlock';

// ---------------------------------------------------------------------------
// Method Badge
// ---------------------------------------------------------------------------

const METHOD_COLORS: Record<string, string> = {
  GET: 'dev-method-get',
  POST: 'dev-method-post',
  PATCH: 'dev-method-patch',
  PUT: 'dev-method-put',
  DELETE: 'dev-method-delete',
};

function MethodBadge({ method, size = 'sm' }: { method: string; size?: 'xs' | 'sm' }) {
  const colorClass = METHOD_COLORS[method] || 'bg-arc-bg-3 text-arc-text-2';
  const sizeClass = size === 'xs'
    ? 'px-1.5 py-0.5 text-[10px] min-w-[36px]'
    : 'px-2 py-1 text-[11px] min-w-[48px]';

  return (
    <span className={`inline-flex items-center justify-center rounded-[var(--arc-radius-small)] font-mono font-semibold uppercase ${colorClass} ${sizeClass}`}>
      {method}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Required Badge
// ---------------------------------------------------------------------------

function RequiredBadge({ required }: { required: boolean }) {
  if (!required) return <span className="text-[11px] text-arc-text-3">optional</span>;
  return <span className="text-[11px] font-medium text-arc-warning">required</span>;
}

// ---------------------------------------------------------------------------
// Sidebar Item
// ---------------------------------------------------------------------------

function SidebarItem({ endpoint, isActive, onClick }: { endpoint: ApiEndpoint; isActive: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2 px-3 py-[7px] text-left rounded-[var(--arc-radius-small)] transition-all duration-150 ${
        isActive
          ? 'bg-arc-bg-3 text-arc-text-1 shadow-sm'
          : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-2'
      }`}
    >
      {isActive && <span className="w-0.5 h-4 rounded-full bg-arc-gold-1 shrink-0 -ml-1" />}
      <MethodBadge method={endpoint.method} size="xs" />
      <span className="font-mono text-[11px] truncate">{endpoint.path}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Endpoint Detail (Center Panel)
// ---------------------------------------------------------------------------

function EndpointDetail({ endpoint }: { endpoint: ApiEndpoint }) {
  return (
    <div className="space-y-8">
      {/* Title + method + path */}
      <div>
        <h2 className="text-xl font-bold text-arc-text-1">{endpoint.title}</h2>
        <div className="mt-3 flex items-center gap-2">
          <MethodBadge method={endpoint.method} />
          <code className="font-mono text-[13px] text-arc-text-1 bg-arc-bg-2 px-2.5 py-1 rounded-[var(--arc-radius-small)] border border-arc-border-1">
            {endpoint.path}
          </code>
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-arc-text-2 max-w-2xl">
          {endpoint.description}
        </p>
      </div>

      {/* Parameters */}
      {endpoint.parameters && endpoint.parameters.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
            Parameters
          </h3>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 overflow-hidden">
            <table className="w-full text-[13px]">
              <thead className="bg-arc-bg-1/80">
                <tr>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Name</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Type</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">In</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Required</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arc-border-1/50">
                {endpoint.parameters.map((param, i) => (
                  <tr key={param.name} className={i % 2 === 0 ? 'bg-arc-bg-2' : 'bg-arc-bg-2/50'}>
                    <td className="px-4 py-2.5 font-mono text-arc-gold-1 text-[12px]">{param.name}</td>
                    <td className="px-4 py-2.5 font-mono text-arc-info text-[12px]">{param.type}</td>
                    <td className="px-4 py-2.5 text-arc-text-3 text-[12px]">{param.in}</td>
                    <td className="px-4 py-2.5"><RequiredBadge required={param.required} /></td>
                    <td className="px-4 py-2.5 text-arc-text-2 text-[12px]">{param.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Request Body */}
      {endpoint.requestBody && endpoint.requestBody.fields.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
            Request Body
          </h3>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 overflow-hidden">
            <table className="w-full text-[13px]">
              <thead className="bg-arc-bg-1/80">
                <tr>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Field</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Type</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Required</th>
                  <th className="px-4 py-2.5 text-left text-[10px] uppercase tracking-[0.1em] text-arc-text-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arc-border-1/50">
                {endpoint.requestBody.fields.map((field, i) => (
                  <tr key={field.name} className={i % 2 === 0 ? 'bg-arc-bg-2' : 'bg-arc-bg-2/50'}>
                    <td className="px-4 py-2.5 font-mono text-arc-gold-1 text-[12px]">{field.name}</td>
                    <td className="px-4 py-2.5 font-mono text-arc-info text-[12px]">{field.type}</td>
                    <td className="px-4 py-2.5"><RequiredBadge required={field.required} /></td>
                    <td className="px-4 py-2.5 text-arc-text-2 text-[12px]">{field.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Responses */}
      {endpoint.responses.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
            Responses
          </h3>
          <div className="space-y-4">
            {endpoint.responses.map((resp) => (
              <div key={resp.status}>
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className={`inline-flex items-center justify-center px-2 py-0.5 rounded-[var(--arc-radius-small)] font-mono text-[11px] font-semibold ${
                      resp.status < 300
                        ? 'dev-method-get'
                        : resp.status < 500
                          ? 'dev-method-patch'
                          : 'dev-method-delete'
                    }`}
                  >
                    {resp.status}
                  </span>
                  <span className="text-[13px] text-arc-text-2">{resp.description}</span>
                </div>
                <JsonBlock code={resp.example} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Panel Component
// ---------------------------------------------------------------------------

interface ApiReferencePanelProps {
  categories: ApiCategory[];
}

export function ApiReferencePanel({ categories }: ApiReferencePanelProps) {
  const allEndpoints = useMemo(
    () => categories.flatMap(c => c.endpoints.map(e => ({ categoryId: c.id, endpoint: e }))),
    [categories],
  );

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selected = allEndpoints[selectedIndex];

  const handleSelect = useCallback((idx: number) => {
    setSelectedIndex(idx);
    setSidebarOpen(false);
  }, []);

  // Filter categories by search
  const filteredCategories = useMemo(() => {
    if (!search.trim()) return categories;
    const q = search.toLowerCase();
    return categories.map(c => ({
      ...c,
      endpoints: c.endpoints.filter(e =>
        e.path.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.method.toLowerCase().includes(q)
      ),
    })).filter(c => c.endpoints.length > 0);
  }, [categories, search]);

  // Build a running index per category for sidebar rendering
  let runningIndex = 0;

  return (
    <div className="flex min-h-screen">
      {/* Mobile sidebar toggle */}
      <div className="lg:hidden fixed top-[56px] left-0 right-0 z-20 border-b border-arc-border-1 bg-arc-bg-1/90 backdrop-blur-xl px-4 py-2">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="flex items-center gap-2 text-[13px] text-arc-text-2 hover:text-arc-text-1 transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
          <span className="font-medium">Endpoints</span>
          {selected && (
            <span className="ml-1 font-mono text-[11px] text-arc-text-3">
              {selected.endpoint.method} {selected.endpoint.path}
            </span>
          )}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'fixed inset-0 top-[96px] z-20 bg-arc-bg-1' : 'hidden'
        } lg:block w-full lg:w-64 lg:shrink-0 lg:sticky lg:top-[56px] lg:h-[calc(100vh-56px)] overflow-y-auto border-r border-arc-border-1 bg-arc-bg-1`}
      >
        <div className="p-4">
          {/* Search */}
          <div className="relative mb-4">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-arc-text-3">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Filter endpoints..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-border transition-colors"
            />
          </div>

          <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-arc-gold-1 mb-3">
            API Reference
          </h2>
          <nav className="space-y-4" aria-label="API endpoint navigation">
            {filteredCategories.map((category) => {
              const catStartIdx = categories
                .slice(0, categories.findIndex(c => c.id === category.id))
                .reduce((sum, c) => sum + c.endpoints.length, 0);

              return (
                <div key={category.id}>
                  <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
                    {category.title}
                  </p>
                  <div className="space-y-0.5">
                    {category.endpoints.map((endpoint) => {
                      const origIdx = allEndpoints.findIndex(
                        e => e.endpoint.method === endpoint.method && e.endpoint.path === endpoint.path
                      );
                      return (
                        <SidebarItem
                          key={`${endpoint.method}-${endpoint.path}`}
                          endpoint={endpoint}
                          isActive={selectedIndex === origIdx}
                          onClick={() => handleSelect(origIdx)}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Center + Right panels */}
      {selected && (
        <div className="flex-1 min-w-0 pt-12 lg:pt-0">
          <div className="flex flex-col xl:flex-row">
            {/* Center: Documentation */}
            <div className="flex-1 min-w-0 px-6 py-8 lg:px-8 xl:px-10 xl:py-10 xl:border-r xl:border-arc-border-1">
              <EndpointDetail endpoint={selected.endpoint} />
            </div>

            {/* Right: Code Examples */}
            <div className="w-full xl:w-[400px] 2xl:w-[440px] shrink-0 xl:sticky xl:top-[56px] xl:h-[calc(100vh-56px)] xl:overflow-y-auto px-6 pb-8 lg:px-8 xl:px-5 xl:py-8 bg-arc-black/40">
              <div className="space-y-6">
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
                    Request
                  </h3>
                  <CodeBlock examples={selected.endpoint.codeExamples} />
                </div>

                {selected.endpoint.responses.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">
                      Response
                    </h3>
                    <JsonBlock
                      code={selected.endpoint.responses[0].example}
                      title={`${selected.endpoint.responses[0].status} ${selected.endpoint.responses[0].description}`}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ApiReferencePanel;
