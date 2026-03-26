'use client';

import { useRef, useCallback } from 'react';
import type { RefObject } from 'react';
import { useDesignCanvas } from './designCanvas';
import type { DesignCanvasHandle, PrintArea } from './designCanvas';

export interface ZoneConfig {
  panelId: string;
  label: string;
  widthIn: number;
  heightIn: number;
}

export interface MultiZoneHandle {
  // Delegate all DesignCanvasHandle methods to the active zone's canvas
  canvas: DesignCanvasHandle | null;

  // Zone management
  switchZone: (zoneId: string) => Promise<void>;
  hasContent: (zoneId: string) => boolean;
  applyToAllZones: () => void;
  copyToZone: (targetId: string) => void;
  exportAllZones: () => Promise<Record<string, string>>;

  // State accessors
  activeZone: string;
  zones: ZoneConfig[];
}

interface UseMultiZoneCanvasOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  canvasWidth: number;
  canvasHeight: number;
  printArea: PrintArea;
  zones?: ZoneConfig[];
  onZoneChange?: (zoneId: string) => void;
  onSelectionChange?: (layer: import('./designCanvas').DesignLayer | null) => void;
  onCanvasModified?: () => void;
}

export function useMultiZoneCanvas(
  options: UseMultiZoneCanvasOptions,
): RefObject<MultiZoneHandle | null> {
  const { canvasRef, canvasWidth, canvasHeight, printArea, zones: zonesInput, onZoneChange, onSelectionChange, onCanvasModified } = options;

  // Normalise zones — single-zone fallback
  const zonesRef = useRef<ZoneConfig[]>(
    (zonesInput && zonesInput.length > 0)
      ? zonesInput
      : [{ panelId: 'main', label: 'Main', widthIn: printArea.widthIn, heightIn: printArea.heightIn }],
  );

  // Zone state storage: panelId → serialized Fabric JSON string
  const zoneStatesRef = useRef<Map<string, string>>(new Map());

  // Track active zone
  const activeZoneRef = useRef<string>(zonesRef.current[0].panelId);

  // Inner canvas handle (stable ref from useDesignCanvas)
  const innerHandleRef = useDesignCanvas({
    canvasRef,
    canvasWidth,
    canvasHeight,
    printArea,
    onSelectionChange,
    onCanvasModified,
  });

  // Stable handle ref returned to caller
  const handleRef = useRef<MultiZoneHandle | null>(null);

  // We rebuild the handle object once and keep it stable via useCallback-style closure.
  // Since innerHandleRef is a ref, we always read .current at call time.

  const switchZone = useCallback(async (zoneId: string): Promise<void> => {
    const inner = innerHandleRef.current;
    if (!inner) return;
    const currentZone = activeZoneRef.current;
    if (currentZone === zoneId) return;

    // 1. Serialize and save current zone state
    const serialized = inner.serializeDesign();
    zoneStatesRef.current.set(currentZone, serialized);

    // 2. Update active zone
    activeZoneRef.current = zoneId;

    // 3. Load saved state for target zone, or reset
    const savedState = zoneStatesRef.current.get(zoneId);
    if (savedState) {
      await inner.loadDesign(savedState);
    } else {
      inner.resetCanvas();
    }

    // 4. Notify caller
    onZoneChange?.(zoneId);

    // 5. Keep our handle's activeZone in sync
    if (handleRef.current) {
      (handleRef.current as { activeZone: string }).activeZone = zoneId;
    }
  }, [innerHandleRef, onZoneChange]);

  const hasContent = useCallback((zoneId: string): boolean => {
    // For the active zone, serialize live canvas
    const inner = innerHandleRef.current;
    let stateJson: string | undefined;

    if (zoneId === activeZoneRef.current && inner) {
      stateJson = inner.serializeDesign();
    } else {
      stateJson = zoneStatesRef.current.get(zoneId);
    }

    if (!stateJson) return false;
    try {
      const parsed = JSON.parse(stateJson) as { objects?: unknown[] };
      return Array.isArray(parsed.objects) && parsed.objects.length > 0;
    } catch {
      return false;
    }
  }, [innerHandleRef]);

  const applyToAllZones = useCallback((): void => {
    const inner = innerHandleRef.current;
    if (!inner) return;
    const serialized = inner.serializeDesign();
    // Save current zone too
    zoneStatesRef.current.set(activeZoneRef.current, serialized);
    // Copy to all other zones
    for (const zone of zonesRef.current) {
      if (zone.panelId !== activeZoneRef.current) {
        zoneStatesRef.current.set(zone.panelId, serialized);
      }
    }
  }, [innerHandleRef]);

  const copyToZone = useCallback((targetId: string): void => {
    const inner = innerHandleRef.current;
    if (!inner) return;
    const serialized = inner.serializeDesign();
    zoneStatesRef.current.set(targetId, serialized);
  }, [innerHandleRef]);

  const exportAllZones = useCallback(async (): Promise<Record<string, string>> => {
    const inner = innerHandleRef.current;
    if (!inner) return {};

    const result: Record<string, string> = {};
    const originalZone = activeZoneRef.current;

    for (const zone of zonesRef.current) {
      // Switch to target zone (saves current, loads target)
      if (zone.panelId !== activeZoneRef.current) {
        await switchZone(zone.panelId);
      }
      result[zone.panelId] = inner.exportDesign();
    }

    // Restore original zone
    if (activeZoneRef.current !== originalZone) {
      await switchZone(originalZone);
    }

    return result;
  }, [innerHandleRef, switchZone]);

  // Build the stable handle (lazily; reconstruct whenever deps change via a getter pattern)
  if (!handleRef.current) {
    handleRef.current = {
      get canvas() { return innerHandleRef.current; },
      switchZone,
      hasContent,
      applyToAllZones,
      copyToZone,
      exportAllZones,
      get activeZone() { return activeZoneRef.current; },
      get zones() { return zonesRef.current; },
    };
  } else {
    // Keep methods up to date (in case options change, e.g. onZoneChange)
    handleRef.current.switchZone = switchZone;
    handleRef.current.hasContent = hasContent;
    handleRef.current.applyToAllZones = applyToAllZones;
    handleRef.current.copyToZone = copyToZone;
    handleRef.current.exportAllZones = exportAllZones;
  }

  return handleRef as RefObject<MultiZoneHandle | null>;
}
