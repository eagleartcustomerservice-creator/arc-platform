// web/chroma-artist-portal/components/CmaCanvas.tsx
'use client';
import { useEffect, useRef } from 'react';
import { EngineCore, BrushEngine } from '@arc/chroma-engine';
import type { Tool, BrushSettings, HsbColor, Layer, UndoEntry } from '@/hooks/useEditorState';
import { hsbToRgb } from './editor/ColorPanel';

interface Props {
  docWidth: number;
  docHeight: number;
  activeTool?: Tool;
  brushSettings?: BrushSettings;
  foregroundColor?: HsbColor;
  isPanningRef?: React.MutableRefObject<boolean>;
  layers?: Layer[];
  activeLayerId?: string;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
}

// Keep active props in a ref so the render loop and pointer handlers
// always see the latest values without re-mounting.
interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
}

const DEFAULT_BRUSH: BrushSettings = { size: 30, opacity: 100, hardness: 80, flow: 100 };
const DEFAULT_COLOR: HsbColor = { h: 0, s: 0, b: 0, a: 100 };
const DEFAULT_PANNING_REF: React.MutableRefObject<boolean> = { current: false };

export function CmaCanvas({
  docWidth, docHeight,
  activeTool = 'brush',
  brushSettings = DEFAULT_BRUSH,
  foregroundColor = DEFAULT_COLOR,
  isPanningRef = DEFAULT_PANNING_REF,
  layers = [],
  activeLayerId = '',
  onReady, onStrokeEnd, onColorPicked,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EngineCore | null>(null);
  const brushRef  = useRef<BrushEngine | null>(null);
  const liveRef   = useRef<LiveProps>({ activeTool, brushSettings, foregroundColor, isPanningRef, activeLayerId, onStrokeEnd, onColorPicked });
  const onReadyRef = useRef(onReady);

  // Keep live ref up-to-date every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => {
    liveRef.current = { activeTool, brushSettings, foregroundColor, isPanningRef, activeLayerId, onStrokeEnd, onColorPicked };
  });

  // Mount / unmount effect (runs once per docWidth/docHeight change)
  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas: HTMLCanvasElement = canvasRef.current;

    let engine: EngineCore;
    let brush: BrushEngine;
    try {
      engine = new EngineCore(canvas);
      brush  = new BrushEngine(engine, docWidth, docHeight);
    } catch (e) {
      console.error('[CmaCanvas] init failed:', e);
      return;
    }
    engineRef.current = engine;
    brushRef.current  = brush;

    engine.viewport.setImageSize(docWidth, docHeight);
    engine.viewport.attach(canvas, () => {});

    let fitted = false;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0]?.contentRect ?? {};
      if (!width || !height) return;
      engine.resize(width, height);
      if (!fitted) { engine.viewport.fit(); fitted = true; }
    });
    ro.observe(canvas.parentElement ?? canvas);

    // White background texture
    const bgPixels = new Uint8Array(docWidth * docHeight * 4).fill(255);
    const bgTex = engine.textures.loadRawPixels('doc_bg', bgPixels, docWidth, docHeight);

    // Pointer events for painting
    let painting = false;

    function pointerDown(e: PointerEvent) {
      const { activeTool, isPanningRef } = liveRef.current;
      if (isPanningRef.current) return; // ViewportController handles pan
      if (activeTool !== 'brush' && activeTool !== 'eraser') return;
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      brush.beginStroke();
      paintDab(e);
    }

    function pointerMove(e: PointerEvent) {
      if (!painting) return;
      paintDab(e);
    }

    function pointerUp(e: PointerEvent) {
      if (!painting) return;
      painting = false;
      paintDab(e);
      const pixels = brush.endStroke();
      liveRef.current.onStrokeEnd?.({
        layerId: liveRef.current.activeLayerId,
        pixels,
      });
    }

    function pointerCancel() {
      if (!painting) return;
      painting = false;
      brush.endStroke(); // discard pixels — cancelled stroke gets no undo entry
    }

    function paintDab(e: PointerEvent) {
      const { brushSettings, foregroundColor, activeTool } = liveRef.current;
      const doc = engine.screenToDoc(e.clientX, e.clientY);
      if (!doc) return;
      const [r, g, bl] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
      const alpha = Math.round(foregroundColor.a / 100 * 255);
      brush.addDab(
        doc.x, doc.y,
        brushSettings.size / 2,
        brushSettings.hardness,
        [r, g, bl, alpha],
        (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100, // combined opacity×flow as 0–100; BrushEngine normalises to 0–1 internally
        activeTool === 'eraser',
      );
    }

    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);

    // Render loop
    const { gl } = engine;
    engine.startRenderLoop(() => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.1, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      engine.drawCheckerboard();
      engine.drawWithViewport(bgTex.texture, docWidth, docHeight);
      engine.drawWithViewport(brush.getTexture(), docWidth, docHeight);
    });

    onReadyRef.current?.(engine, brush);

    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      ro.disconnect();
      engine.viewport.detach(canvas);
      engine.textures.release('doc_bg');
      brush.destroy();
      engine.destroy();
      engineRef.current = null;
      brushRef.current  = null;
    };
  }, [docWidth, docHeight]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ display: 'block', cursor: activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair' : 'default' }}
    />
  );
}
