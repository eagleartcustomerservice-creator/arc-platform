/** Brush preset definitions for the paint engine */

export interface BrushPreset {
  name: string;
  size: number;       // diameter in pixels
  hardness: number;   // 0-1 (0=soft, 1=hard)
  opacity: number;    // 0-1
  flow: number;       // 0-1
  spacing: number;    // fraction of diameter (0.1-1.0)
  textured: boolean;
}

export const BRUSH_PRESETS: BrushPreset[] = [
  { name: 'Round Soft', size: 20, hardness: 0, opacity: 1, flow: 1, spacing: 0.15, textured: false },
  { name: 'Round Hard', size: 20, hardness: 1, opacity: 1, flow: 1, spacing: 0.1, textured: false },
  { name: 'Soft Large', size: 100, hardness: 0, opacity: 0.5, flow: 0.5, spacing: 0.15, textured: false },
  { name: 'Airbrush', size: 50, hardness: 0, opacity: 0.2, flow: 0.3, spacing: 0.05, textured: false },
  { name: 'Textured', size: 30, hardness: 0.5, opacity: 1, flow: 1, spacing: 0.2, textured: true },
  { name: 'Fine Detail', size: 3, hardness: 1, opacity: 1, flow: 1, spacing: 0.1, textured: false },
  { name: 'Soft Eraser', size: 40, hardness: 0, opacity: 1, flow: 1, spacing: 0.15, textured: false },
  { name: 'Hard Eraser', size: 20, hardness: 1, opacity: 1, flow: 1, spacing: 0.1, textured: false },
];

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'softLight';

export const BLEND_MODE_LABELS: Record<BlendMode, string> = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  softLight: 'Soft Light',
};
