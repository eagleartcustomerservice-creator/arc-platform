'use client';

import type { Guide } from '../../lib/guides/GuideManager';

interface GuidesOverlayProps {
  guides: Guide[];
  zoom: number;
  panX: number;
  panY: number;
  visible: boolean;
  onMoveGuide?: (id: number, position: number) => void;
  onRemoveGuide?: (id: number) => void;
}

export function GuidesOverlay({ guides, zoom, panX, panY, visible, onMoveGuide, onRemoveGuide }: GuidesOverlayProps) {
  if (!visible || guides.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[15]">
      {guides.map((guide) => {
        if (guide.orientation === 'vertical') {
          const x = guide.position * zoom + panX;
          return (
            <div
              key={guide.id}
              className="pointer-events-auto absolute top-0 bottom-0 cursor-ew-resize"
              style={{
                left: x - 1,
                width: 3,
              }}
              onDoubleClick={() => onRemoveGuide?.(guide.id)}
            >
              <div className="h-full w-px bg-cyan-400/60 mx-auto" />
            </div>
          );
        } else {
          const y = guide.position * zoom + panY;
          return (
            <div
              key={guide.id}
              className="pointer-events-auto absolute left-0 right-0 cursor-ns-resize"
              style={{
                top: y - 1,
                height: 3,
              }}
              onDoubleClick={() => onRemoveGuide?.(guide.id)}
            >
              <div className="w-full h-px bg-cyan-400/60 my-auto" />
            </div>
          );
        }
      })}
    </div>
  );
}
