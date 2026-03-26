'use client';

interface LayerItem {
  id: string;
  type: string;
  name: string;
  visible: boolean;
}

interface LayersTabProps {
  layers: LayerItem[];
  onSelect: (id: string) => void;
  onMoveLayer: (id: string, dir: 'up' | 'down') => void;
  onToggleVisibility: (id: string) => void;
  onDeleteLayer: (id: string) => void;
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '\u2026' : s;
}

export default function LayersTab({
  layers,
  onSelect,
  onMoveLayer,
  onToggleVisibility,
  onDeleteLayer,
}: LayersTabProps) {
  if (layers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <svg
          className="w-10 h-10 text-arc-text-3 mb-3"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6.429 9.75 2.25 12l4.179 2.25m0-4.5 5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L12 12.75 6.429 9.75m11.142 0 4.179 2.25-9.75 5.25-9.75-5.25 4.179-2.25"
          />
        </svg>
        <p className="text-sm text-arc-text-3">Add images or text to start designing</p>
      </div>
    );
  }

  // Reversed so top layer shows first in the UI
  const reversed = [...layers].reverse();

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-2">
        Layers ({layers.length})
      </p>
      {reversed.map((layer) => {
        const isImage = layer.type === 'image';
        return (
          <div
            key={layer.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(layer.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onSelect(layer.id);
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-arc-bg-2 hover:bg-arc-bg-3 cursor-pointer transition-colors group"
          >
            {/* Type icon */}
            <span className="text-sm flex-shrink-0 w-5 text-center" aria-hidden="true">
              {isImage ? '\uD83D\uDCF7' : 'Aa'}
            </span>

            {/* Name */}
            <span
              className={`flex-1 text-sm truncate ${
                layer.visible ? 'text-arc-text-1' : 'text-arc-text-3 line-through'
              }`}
            >
              {truncate(layer.name, 20)}
            </span>

            {/* Visibility toggle */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleVisibility(layer.id);
              }}
              className={`p-1 rounded transition-colors ${
                layer.visible ? 'text-arc-text-3 hover:text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2'
              }`}
              aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
            >
              {layer.visible ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12c1.292 4.338 5.31 7.5 10.066 7.5.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                </svg>
              )}
            </button>

            {/* Move up */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMoveLayer(layer.id, 'up');
              }}
              className="p-1 rounded text-arc-text-3 hover:text-arc-text-1 transition-colors"
              aria-label="Move layer up"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
              </svg>
            </button>

            {/* Move down */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMoveLayer(layer.id, 'down');
              }}
              className="p-1 rounded text-arc-text-3 hover:text-arc-text-1 transition-colors"
              aria-label="Move layer down"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
              </svg>
            </button>

            {/* Delete */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteLayer(layer.id);
              }}
              className="p-1 rounded text-arc-text-3 hover:text-red-500 transition-colors"
              aria-label="Delete layer"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
