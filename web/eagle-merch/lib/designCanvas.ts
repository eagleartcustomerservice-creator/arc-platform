'use client';

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

// Fabric.js v6 ESM — use any for the canvas instance to avoid complex generic constraints

export interface PrintArea {
  widthIn: number;
  heightIn: number;
  safeZoneIn: number;
}

export interface DesignLayer {
  layerId: string;
  layerName: string;
  type: string;
  visible: boolean;
  index: number;
}

export interface DesignCanvasHandle {
  addImage: (file: File) => Promise<void>;
  addText: (text?: string) => void;
  updateSelected: (props: Record<string, unknown>) => void;
  deleteSelected: () => void;
  getLayers: () => DesignLayer[];
  moveLayer: (id: string, dir: 'up' | 'down') => void;
  setLayerVisibility: (id: string, visible: boolean) => void;
  exportDesign: () => string;
  serializeDesign: () => string;
  loadDesign: (json: string) => Promise<void>;
  resetCanvas: () => void;
}

interface UseDesignCanvasOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  canvasWidth: number;
  canvasHeight: number;
  printArea: PrintArea;
  onSelectionChange?: (layer: DesignLayer | null) => void;
  onCanvasModified?: () => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getLayerData(obj: any): { layerId: string; layerName: string } {
  return obj.data ?? { layerId: crypto.randomUUID(), layerName: 'Layer' };
}

export function useDesignCanvas(options: UseDesignCanvasOptions): RefObject<DesignCanvasHandle | null> {
  const { canvasRef, canvasWidth, canvasHeight, printArea, onSelectionChange, onCanvasModified } = options;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fabricCanvasRef = useRef<any>(null);
  const handleRef = useRef<DesignCanvasHandle | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!canvasRef.current) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let canvas: any = null;

    (async () => {
      const fabric = await import('fabric');

      canvas = new fabric.Canvas(canvasRef.current!, {
        width: canvasWidth,
        height: canvasHeight,
        backgroundColor: '#ffffff',
        preserveObjectStacking: true,
      });

      fabricCanvasRef.current = canvas;

      // Selection events
      const fireSelection = () => {
        if (!onSelectionChange) return;
        const active = canvas!.getActiveObject();
        if (!active) {
          onSelectionChange(null);
          return;
        }
        const data = getLayerData(active);
        const objects = canvas!.getObjects();
        const index = objects.indexOf(active);
        onSelectionChange({
          layerId: data.layerId,
          layerName: data.layerName,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          type: (active as any).type ?? 'object',
          visible: active.visible !== false,
          index,
        });
      };

      canvas.on('selection:created', fireSelection);
      canvas.on('selection:updated', fireSelection);
      canvas.on('selection:cleared', () => onSelectionChange?.(null));

      // Modification events
      const modEvents = [
        'object:modified',
        'object:added',
        'object:removed',
        'object:moving',
        'object:scaling',
      ] as const;
      if (onCanvasModified) {
        for (const evt of modEvents) {
          canvas.on(evt, onCanvasModified);
        }
      }

      // Build stable handle
      const handle: DesignCanvasHandle = {
        async addImage(file: File) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target!.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });

          const img = await fabric.FabricImage.fromURL(dataUrl);
          const scaleX = (canvasWidth * 0.5) / img.width!;
          const scaleY = (canvasHeight * 0.5) / img.height!;
          const scale = Math.min(scaleX, scaleY);

          img.set({
            left: canvasWidth / 2,
            top: canvasHeight / 2,
            originX: 'center',
            originY: 'center',
            scaleX: scale,
            scaleY: scale,
            data: {
              layerId: crypto.randomUUID(),
              layerName: file.name.replace(/\.[^.]+$/, '') || 'Image',
            },
          });

          canvas!.add(img);
          canvas!.setActiveObject(img);
          canvas!.renderAll();
        },

        addText(text = 'Your Text Here') {
          const itext = new fabric.IText(text, {
            left: canvasWidth / 2,
            top: canvasHeight / 2,
            originX: 'center',
            originY: 'center',
            fontSize: 36,
            fontFamily: 'Inter',
            fill: '#000000',
            data: {
              layerId: crypto.randomUUID(),
              layerName: 'Text',
            },
          });

          canvas!.add(itext);
          canvas!.setActiveObject(itext);
          canvas!.renderAll();
        },

        updateSelected(props: Record<string, unknown>) {
          const obj = canvas!.getActiveObject();
          if (!obj) return;
          obj.set(props as Parameters<typeof obj.set>[0]);
          canvas!.renderAll();
        },

        deleteSelected() {
          const obj = canvas!.getActiveObject();
          if (!obj) return;
          canvas!.remove(obj);
          canvas!.discardActiveObject();
          canvas!.renderAll();
        },

        getLayers(): DesignLayer[] {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return canvas!.getObjects().map((obj: any, index: number) => {
            const data = getLayerData(obj);
            return {
              layerId: data.layerId,
              layerName: data.layerName,
              type: (obj as { type?: string }).type ?? 'object',
              visible: obj.visible !== false,
              index,
            };
          });
        },

        moveLayer(id: string, dir: 'up' | 'down') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const objects: any[] = canvas!.getObjects();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const obj = objects.find((o: any) => getLayerData(o).layerId === id);
          if (!obj) return;
          const idx = objects.indexOf(obj);
          if (dir === 'up' && idx < objects.length - 1) {
            canvas!.bringObjectForward(obj);
          } else if (dir === 'down' && idx > 0) {
            canvas!.sendObjectBackwards(obj);
          }
          canvas!.renderAll();
        },

        setLayerVisibility(id: string, visible: boolean) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const obj = canvas!.getObjects().find((o: any) => getLayerData(o).layerId === id);
          if (!obj) return;
          obj.set('visible', visible);
          canvas!.renderAll();
        },

        exportDesign(): string {
          // Production multiplier: target 360 DPI from current pixel density
          const multiplier = (360 / 96) * (canvasWidth / (printArea.widthIn * 96));
          return canvas!.toDataURL({
            format: 'png',
            multiplier: Math.max(multiplier, 1),
          });
        },

        serializeDesign(): string {
          return JSON.stringify(canvas!.toJSON(['data']));
        },

        async loadDesign(json: string) {
          const parsed = JSON.parse(json);
          await canvas!.loadFromJSON(parsed);
          canvas!.renderAll();
        },

        resetCanvas() {
          canvas!.clear();
          canvas!.backgroundColor = '#ffffff';
          canvas!.renderAll();
        },
      };

      handleRef.current = handle;
    })();

    return () => {
      if (canvas) {
        if (onCanvasModified) {
          const modEvents = [
            'object:modified',
            'object:added',
            'object:removed',
            'object:moving',
            'object:scaling',
          ] as const;
          for (const evt of modEvents) {
            canvas.off(evt, onCanvasModified);
          }
        }
        canvas.dispose();
        fabricCanvasRef.current = null;
        handleRef.current = null;
      }
    };
    // canvasWidth and canvasHeight intentionally omitted — canvas is re-initialized
    // via ResizeObserver in DesignCanvas.tsx, not by toggling this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef, printArea]);

  return handleRef;
}
