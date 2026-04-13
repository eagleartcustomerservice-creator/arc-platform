'use client';

import type { ZoneConfig } from '../../lib/multiZoneCanvas';

// Abbreviate long zone labels for compact tabs
function abbreviateLabel(label: string): string {
  return label
    .replace(/\bLeft\b/i, 'L.')
    .replace(/\bRight\b/i, 'R.')
    .replace(/\bSleeve\b/i, 'Sleeve')
    .replace(/\bFront\b/i, 'Front')
    .replace(/\bBack\b/i, 'Back');
}

// Garment diagram: small card showing zone rectangles
function GarmentDiagram({
  zones,
  activeZone,
}: {
  zones: ZoneConfig[];
  activeZone: string;
}) {
  // Map panelId patterns to rough diagram positions (normalised 0-1 coords)
  const positions: Record<string, { x: number; y: number; w: number; h: number }> = {
    front:    { x: 0.15, y: 0.10, w: 0.30, h: 0.50 },
    back:     { x: 0.55, y: 0.10, w: 0.30, h: 0.50 },
    'left-sleeve':  { x: 0.00, y: 0.12, w: 0.14, h: 0.30 },
    'right-sleeve': { x: 0.86, y: 0.12, w: 0.14, h: 0.30 },
    main:     { x: 0.25, y: 0.10, w: 0.50, h: 0.60 },
  };

  const svgW = 120;
  const svgH = 70;

  return (
    <svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      aria-hidden="true"
      className="shrink-0"
    >
      {zones.map((zone) => {
        const pos = positions[zone.panelId] ?? { x: 0.2, y: 0.1, w: 0.6, h: 0.7 };
        const isActive = zone.panelId === activeZone;
        return (
          <rect
            key={zone.panelId}
            x={pos.x * svgW}
            y={pos.y * svgH}
            width={pos.w * svgW}
            height={pos.h * svgH}
            rx={2}
            fill={isActive ? 'rgba(247,127,0,0.2)' : 'rgba(255,255,255,0.06)'}
            stroke={isActive ? '#f77f00' : 'rgba(255,255,255,0.15)'}
            strokeWidth={isActive ? 1.5 : 1}
          />
        );
      })}
    </svg>
  );
}

interface ZoneSwitcherProps {
  zones: ZoneConfig[];
  activeZone: string;
  onSwitchZone: (zoneId: string) => void;
  hasContent: (zoneId: string) => boolean;
  garmentType?: string;
}

export function ZoneSwitcher({
  zones,
  activeZone,
  onSwitchZone,
  hasContent,
}: ZoneSwitcherProps) {
  // Don't render if single zone
  if (zones.length <= 1) return null;

  const activeZoneConfig = zones.find((z) => z.panelId === activeZone);

  return (
    <div className="flex flex-col gap-2">
      {/* Tab bar */}
      <div className="flex items-end gap-0 border-b border-arc-border-1 overflow-x-auto scrollbar-hide">
        {zones.map((zone) => {
          const isActive = zone.panelId === activeZone;
          const contentDot = hasContent(zone.panelId);
          return (
            <button
              key={zone.panelId}
              type="button"
              onClick={() => onSwitchZone(zone.panelId)}
              className={[
                'relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors',
                isActive
                  ? 'bg-[#f77f00]/10 text-[#f77f00] border-b-2 border-[#f77f00] -mb-px'
                  : 'text-arc-text-3 hover:text-arc-text-1 border-b-2 border-transparent -mb-px',
              ].join(' ')}
              aria-selected={isActive}
              role="tab"
            >
              {abbreviateLabel(zone.label)}
              {contentDot && (
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full bg-[#f77f00] shrink-0"
                  aria-label="has content"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Active zone info + garment diagram */}
      <div className="flex items-center gap-3 px-1">
        <p className="text-[11px] text-arc-text-3 leading-none">
          {activeZoneConfig
            ? `${activeZoneConfig.label} — ${activeZoneConfig.widthIn} × ${activeZoneConfig.heightIn} in`
            : ''}
        </p>
        <GarmentDiagram zones={zones} activeZone={activeZone} />
      </div>
    </div>
  );
}
