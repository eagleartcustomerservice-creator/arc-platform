'use client';

import { useState, useEffect } from 'react';

interface Template {
  template_design_id: string;
  name: string;
  category: string;
  product_types: string;
  geometry_types: string;
  thumbnail_url: string | null;
}

type CategoryFilter = 'all' | 'layout' | 'themed';

interface TemplatesTabProps {
  productType: string;
  geometryType: string;
  onApplyTemplate: (designJson: string) => void;
}

const FILTER_PILLS: { key: CategoryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'layout', label: 'Layouts' },
  { key: 'themed', label: 'Themed' },
];

export default function TemplatesTab({
  productType,
  geometryType,
  onApplyTemplate,
}: TemplatesTabProps) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<CategoryFilter>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/eagle/merch/templates');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const list: Template[] = json?.data?.templates ?? json?.templates ?? json?.data ?? [];
        if (!cancelled) setTemplates(list);
      } catch {
        // Silently fail
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /* Filter by product type */
  const byProduct = templates.filter((t) => {
    const pt = t.product_types ?? '';
    return pt === 'all' || pt.includes(productType);
  });

  /* Filter by category */
  const filtered = byProduct.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'layout') return t.category === 'layout';
    return t.category !== 'layout';
  });

  const handleSelect = async (id: string) => {
    if (!window.confirm('This will replace your current design. Continue?')) return;

    try {
      const res = await fetch(`/api/eagle/merch/templates/${id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const designJson: string =
        json?.data?.template?.design_json ??
        json?.data?.design_json ??
        json?.design_json ??
        '';
      if (designJson) {
        onApplyTemplate(designJson);
      }
    } catch {
      // Silently fail
    }
  };

  return (
    <div className="space-y-4">
      {/* Category filter pills */}
      <div className="flex gap-2">
        {FILTER_PILLS.map((pill) => (
          <button
            key={pill.key}
            type="button"
            onClick={() => setFilter(pill.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === pill.key
                ? 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/40'
                : 'bg-arc-bg-3 text-arc-text-3 border border-arc-border-1 hover:text-arc-text-2'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <div className="w-5 h-5 rounded-full border-2 border-arc-border-1 border-t-[#f77f00] animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-center text-arc-text-3 text-sm py-6">
          No templates available.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filtered.map((t) => (
            <button
              key={t.template_design_id}
              type="button"
              onClick={() => handleSelect(t.template_design_id)}
              className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-2 cursor-pointer hover:border-[#f77f00]/30 transition-all text-left"
            >
              <div className="aspect-square bg-arc-bg-3 rounded flex items-center justify-center mb-1.5">
                <span className="text-[10px] text-arc-text-3 px-1 text-center leading-tight">{t.name}</span>
              </div>
              <p className="text-xs text-arc-text-2 truncate">{t.name}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
