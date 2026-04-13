'use client';

interface Design {
  design_id: string;
  template_id: string;
  design_name: string;
  thumbnail_data_url?: string | null;
  created_at: string;
}

interface Props {
  design: Design;
  onLoad: () => void;
  onDelete: () => void;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DesignCard({ design, onLoad, onDelete }: Props) {
  function handleDelete() {
    if (window.confirm(`Delete "${design.design_name}"? This cannot be undone.`)) {
      onDelete();
    }
  }

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl overflow-hidden hover:border-arc-border-2 transition-all">
      {/* Thumbnail */}
      <div className="aspect-square bg-arc-bg-3 flex items-center justify-center overflow-hidden">
        {design.thumbnail_data_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={design.thumbnail_data_url}
            alt={design.design_name}
            className="w-full h-full object-contain"
          />
        ) : (
          <span className="text-arc-text-3 text-sm font-medium text-center px-4">
            {design.design_name}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="p-3">
        <p className="text-sm font-medium text-arc-text-1 truncate">{design.design_name}</p>
        <p className="text-xs text-arc-text-3 mt-0.5">{fmtDate(design.created_at)}</p>

        <div className="flex items-center gap-2 mt-3">
          <button
            type="button"
            onClick={onLoad}
            className="flex-1 px-3 py-1.5 rounded-lg border border-[#f77f00] text-[#f77f00] text-xs font-medium hover:bg-[#f77f00]/10 transition-colors"
          >
            Load
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="px-3 py-1.5 rounded-lg text-red-500 text-xs font-medium hover:bg-red-500/10 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
