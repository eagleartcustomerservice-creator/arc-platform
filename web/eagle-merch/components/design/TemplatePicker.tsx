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

interface TemplatePickerProps {
  productType: string;
  geometryType: string;
  onSelect: (designJson: string) => void;
  onSkip: () => void;
}

export default function TemplatePicker({
  productType,
  geometryType,
  onSelect,
  onSkip,
}: TemplatePickerProps) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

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
        // Silently fail — picker still shows "Start from Scratch"
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /* Filter templates by product type */
  const filtered = templates.filter((t) => {
    const pt = t.product_types ?? '';
    return pt === 'all' || pt.includes(productType);
  });

  const layouts = filtered.filter((t) => t.category === 'layout');
  const themed = filtered.filter((t) => t.category !== 'layout');

  const handleSelect = async (id: string) => {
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
        onSelect(designJson);
      }
    } catch {
      // Silently fail
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-arc-bg-1 rounded-2xl max-w-[900px] w-full max-h-[80vh] overflow-y-auto p-6 border border-arc-border-1 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-arc-text-1">Choose a Starting Point</h2>
          <button
            type="button"
            onClick={onSkip}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors p-1"
            aria-label="Close"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Start from Scratch */}
        <button
          type="button"
          onClick={onSkip}
          className="w-full py-3 border-2 border-dashed border-arc-border-1 rounded-xl text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors mb-6"
        >
          Start from Scratch
        </button>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-6 h-6 rounded-full border-2 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : (
          <>
            {/* Layouts */}
            {layouts.length > 0 && (
              <div className="mb-6">
                <h3 className="text-sm uppercase tracking-wider text-arc-text-3 mb-3">Layouts</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {layouts.map((t) => (
                    <button
                      key={t.template_design_id}
                      type="button"
                      onClick={() => handleSelect(t.template_design_id)}
                      className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden cursor-pointer hover:border-[#f77f00]/30 transition-all group text-left"
                    >
                      <div className="aspect-square bg-arc-bg-3 flex items-center justify-center">
                        <span className="text-xs text-arc-text-3 px-2 text-center">{t.name}</span>
                      </div>
                      <div className="p-2">
                        <p className="text-sm text-arc-text-1 truncate">{t.name}</p>
                        <p className="text-xs text-[#f77f00] opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                          Use This
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Themed Designs */}
            {themed.length > 0 && (
              <div>
                <h3 className="text-sm uppercase tracking-wider text-arc-text-3 mb-3">Themed Designs</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {themed.map((t) => (
                    <button
                      key={t.template_design_id}
                      type="button"
                      onClick={() => handleSelect(t.template_design_id)}
                      className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden cursor-pointer hover:border-[#f77f00]/30 transition-all group text-left"
                    >
                      <div className="aspect-square bg-arc-bg-3 flex items-center justify-center">
                        <span className="text-xs text-arc-text-3 px-2 text-center">{t.name}</span>
                      </div>
                      <div className="p-2">
                        <p className="text-sm text-arc-text-1 truncate">{t.name}</p>
                        <p className="text-xs text-[#f77f00] opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                          Use This
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filtered.length === 0 && (
              <p className="text-center text-arc-text-3 py-8">
                No templates available for this product type.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
