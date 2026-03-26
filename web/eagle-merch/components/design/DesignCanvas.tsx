'use client';

import { useEffect, useRef } from 'react';
import type { RefObject, CSSProperties } from 'react';

export interface PrintArea {
  widthIn: number;
  heightIn: number;
  safeZoneIn: number;
}

interface DesignCanvasProps {
  printArea: PrintArea;
  geometryType: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}

/**
 * DesignCanvas renders the Fabric.js canvas element inside a proportional
 * container, plus visual overlay guides:
 *   - Safe zone dashed border (all geometry types)
 *   - Vertical center dotted line + "Wraps here" label (cylindrical)
 *   - Circular clip overlay (round)
 *
 * The canvas <canvas> element fills the container; a ResizeObserver keeps
 * the Fabric canvas dimensions in sync when the container is resized.
 */
export default function DesignCanvas({ printArea, geometryType, canvasRef }: DesignCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { widthIn, heightIn, safeZoneIn } = printArea;
  const aspectRatio = widthIn / heightIn;

  // Update container aspect ratio when printArea changes (zone switch)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.style.aspectRatio = `${widthIn} / ${heightIn}`;
    container.style.maxWidth = `min(100%, calc(80vh * ${widthIn / heightIn}))`;
  }, [widthIn, heightIn]);

  // Refit the Fabric canvas whenever the container is resized
  useEffect(() => {
    const container = containerRef.current;
    const canvasEl = canvasRef.current;
    if (!container || !canvasEl) return;

    const update = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      canvasEl.width = w;
      canvasEl.height = h;
      // Notify Fabric.js if it is already initialised on this element
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fc = (canvasEl as any).__fabric;
      if (fc) {
        fc.setWidth(w);
        fc.setHeight(h);
        fc.renderAll();
      }
    };

    const ro = new ResizeObserver(update);
    ro.observe(container);
    update(); // initial sync

    return () => ro.disconnect();
  }, [canvasRef]);

  // Safe zone inset as a percentage of the total canvas dimension
  const safeZoneXPct = (safeZoneIn / widthIn) * 100;
  const safeZoneYPct = (safeZoneIn / heightIn) * 100;

  const containerStyle: CSSProperties = {
    aspectRatio: `${widthIn} / ${heightIn}`,
    position: 'relative',
    overflow: 'hidden',
    width: '100%',
    maxWidth: `min(100%, calc(80vh * ${aspectRatio}))`,
  };

  // --- overlay styles (all pointer-events: none, absolute) ---

  const safeZoneStyle: CSSProperties = {
    position: 'absolute',
    pointerEvents: 'none',
    top: `${safeZoneYPct}%`,
    left: `${safeZoneXPct}%`,
    right: `${safeZoneXPct}%`,
    bottom: `${safeZoneYPct}%`,
    border: '1.5px dashed rgba(99, 102, 241, 0.55)',
    borderRadius: geometryType === 'round' ? '50%' : '2px',
    zIndex: 10,
  };

  const wrapLineStyle: CSSProperties = {
    position: 'absolute',
    pointerEvents: 'none',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 0,
    borderLeft: '1.5px dotted rgba(239, 68, 68, 0.65)',
    zIndex: 10,
  };

  const wrapLabelStyle: CSSProperties = {
    position: 'absolute',
    pointerEvents: 'none',
    bottom: '6px',
    left: '50%',
    transform: 'translateX(-50%)',
    fontSize: '10px',
    lineHeight: '1',
    color: 'rgba(239, 68, 68, 0.85)',
    background: 'rgba(255,255,255,0.75)',
    padding: '1px 4px',
    borderRadius: '3px',
    whiteSpace: 'nowrap',
    zIndex: 11,
  };

  const roundOverlayStyle: CSSProperties = {
    position: 'absolute',
    pointerEvents: 'none',
    inset: 0,
    borderRadius: '50%',
    border: '2px solid rgba(99, 102, 241, 0.4)',
    zIndex: 10,
  };

  const isCylindrical = geometryType === 'cylindrical' || geometryType === 'mug' || geometryType === 'bottle';
  const isRound = geometryType === 'round' || geometryType === 'button' || geometryType === 'coaster';

  return (
    <div className="flex justify-center w-full">
      <div
        ref={containerRef}
        style={containerStyle}
        className="bg-gray-50 rounded-xl border border-gray-200"
      >
        {/* Fabric.js canvas */}
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: '100%', height: '100%' }}
        />

        {/* Safe zone overlay */}
        <div style={safeZoneStyle} aria-hidden="true" />

        {/* Cylindrical: center wrap line + label */}
        {isCylindrical && (
          <>
            <div style={wrapLineStyle} aria-hidden="true" />
            <span style={wrapLabelStyle} aria-hidden="true">Wraps here</span>
          </>
        )}

        {/* Round: circular border overlay */}
        {isRound && (
          <div style={roundOverlayStyle} aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
