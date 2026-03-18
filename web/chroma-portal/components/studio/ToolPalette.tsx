'use client';

import { useState } from 'react';

// ── Tool ID union ──────────────────────────────────────────────────────────
// Every tool maps to one of 3 primitives: Global Op, Mask, or Layer action.

export type ToolId =
  // Navigation & Interaction
  | 'move' | 'zoom' | 'rotateView' | 'eyedropper'
  // Selection & Masking
  | 'marquee' | 'lasso' | 'magicWand' | 'quickSelect'
  | 'brush' | 'eraser'
  | 'gradientMask' | 'lumaRangeMask' | 'chromaRangeMask' | 'colorPickerMask'
  // Color & Tone (on-canvas interactive tools)
  | 'wbPicker' | 'exposureDrag' | 'levelsTool' | 'curvesTool' | 'hslTool' | 'colorGrading'
  // Transform & Geometry
  | 'crop' | 'straighten' | 'perspective' | 'freeTransform'
  // Retouch (v2)
  | 'spotHealing' | 'healingBrush' | 'cloneStamp'
  // QA & Measurement
  | 'softProof' | 'gamutWarning' | 'patchSampler' | 'ruler'
  // Governance/Workflow
  | 'commitRecipe' | 'raiseIncident'
  // Legacy compat
  | 'dodgeBurn' | 'warp' | 'calibration';

// ── Tool definition ────────────────────────────────────────────────────────

interface ToolDef {
  id: ToolId;
  label: string;
  shortcut?: string;
  icon: string; // SVG path data
  /** Kernel primitive this tool produces */
  primitive?: 'op' | 'mask' | 'layer' | 'view' | 'workflow';
}

// ── Grouped tool stacks ────────────────────────────────────────────────────

interface ToolGroup {
  label: string;
  tools: ToolDef[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    label: 'NAV',
    tools: [
      { id: 'move', label: 'Pan / Move', shortcut: 'V', primitive: 'view', icon: 'M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z' },
      { id: 'zoom', label: 'Zoom', shortcut: 'Z', primitive: 'view', icon: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z' },
      { id: 'rotateView', label: 'Rotate View', shortcut: 'R', primitive: 'view', icon: 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z' },
      { id: 'eyedropper', label: 'Pixel Inspector', shortcut: 'I', primitive: 'view', icon: 'M20.71 5.63l-2.34-2.34a1 1 0 00-1.41 0l-3.12 3.12-1.42-1.42-1.41 1.42 1.41 1.41-7.07 7.07a1 1 0 000 1.42l2.34 2.34a1 1 0 001.41 0l7.07-7.07 1.42 1.41 1.41-1.41-1.41-1.42 3.12-3.12a1 1 0 000-1.41z' },
    ],
  },
  {
    label: 'MASK',
    tools: [
      { id: 'brush', label: 'Brush Mask', shortcut: 'B', primitive: 'mask', icon: 'M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2 2.21 0 4-1.79 4-4 0-1.66-1.34-3-3-3zm13.71-9.37l-1.34-1.34a.996.996 0 00-1.41 0L9 12.25 11.75 15l8.96-8.96a.996.996 0 000-1.41z' },
      { id: 'eraser', label: 'Eraser Mask', shortcut: 'E', primitive: 'mask', icon: 'M15.14 3c-.51 0-1.02.2-1.41.59L2.59 14.73c-.78.77-.78 2.04 0 2.83L5.03 20h4.94l8.49-8.49c.78-.78.78-2.05 0-2.83l-1.91-1.91-1.41 1.41 1.91 1.91-3.54 3.54-2.12-2.12 6.36-6.36-1.2-1.2c-.39-.39-.9-.59-1.41-.59z' },
      { id: 'gradientMask', label: 'Gradient Mask', shortcut: 'G', primitive: 'mask', icon: 'M3 3h18v18H3V3zm2 2v14h14V5H5zm0 0l14 14' },
      { id: 'lumaRangeMask', label: 'Luminance Range', shortcut: undefined, primitive: 'mask', icon: 'M12 3a9 9 0 109 9c0-4.97-4.03-9-9-9zm0 16a7 7 0 010-14v14z' },
      { id: 'chromaRangeMask', label: 'Chroma Range', shortcut: undefined, primitive: 'mask', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm-5-9h10v2H7z' },
      { id: 'colorPickerMask', label: 'Color Picker Mask', shortcut: 'K', primitive: 'mask', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm0-14c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm0 10c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4z' },
      { id: 'marquee', label: 'Marquee Select', shortcut: 'M', primitive: 'mask', icon: 'M3 3h18v18H3z' },
      { id: 'lasso', label: 'Lasso Select', shortcut: 'J', primitive: 'mask', icon: 'M17 15.5c.5 0 1 .5 1 1v1c0 .5-.5 1-1 1H7c-.5 0-1-.5-1-1v-1c0-.5.5-1 1-1h10zM5.5 8C6.33 8 7 7.33 7 6.5S6.33 5 5.5 5 4 5.67 4 6.5 4.67 8 5.5 8zM3 12l8-8 4 4-8 8-4-4z' },
      { id: 'magicWand', label: 'Magic Wand', shortcut: undefined, primitive: 'mask', icon: 'M7.5 5.6L10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7l2.5-1.4zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14l-2.5 1.4zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5L22 2zM14.37 7.29L12.4 9.26l2.34 2.34 1.97-1.97-2.34-2.34zM10.97 7.87L2.29 16.55a1.003 1.003 0 000 1.42l2.34 2.34c.39.39 1.02.39 1.41 0l8.69-8.69-3.76-3.75z' },
      { id: 'quickSelect', label: 'Quick Select', shortcut: undefined, primitive: 'mask', icon: 'M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0013 21c4.97 0 9-4.03 9-9s-4.03-9-9-9z' },
    ],
  },
  {
    label: 'RETOUCH',
    tools: [
      { id: 'cloneStamp', label: 'Clone Stamp', shortcut: 'S', primitive: 'mask', icon: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z' },
      { id: 'healingBrush', label: 'Healing Brush', shortcut: undefined, primitive: 'mask', icon: 'M17.73 12.02l3.98-3.98a.996.996 0 000-1.41l-4.34-4.34a.996.996 0 00-1.41 0l-3.98 3.98L8 2.29 6.59 3.7l3.98 3.98L2.29 16a.996.996 0 000 1.41l4.34 4.34c.39.39 1.02.39 1.41 0l8.29-8.29 3.98 3.98L21.7 16l-3.97-3.98zM7.32 19.03L4.97 16.68 12.66 9l2.34 2.34-7.68 7.69z' },
      { id: 'spotHealing', label: 'Spot Healing', shortcut: undefined, primitive: 'mask', icon: 'M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-1.99.9-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2zm-4.42 4.8L12 14.5l-3.58 2.3 1.08-4.12-3.29-2.69 4.24-.25L12 5.8l1.54 3.95 4.24.25-3.29 2.69 1.09 4.11z' },
      { id: 'dodgeBurn', label: 'Dodge / Burn', shortcut: 'O', primitive: 'mask', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18V4c4.41 0 8 3.59 8 8s-3.59 8-8 8z' },
    ],
  },
  {
    label: 'COLOR',
    tools: [
      { id: 'wbPicker', label: 'WB Picker', shortcut: 'W', primitive: 'op', icon: 'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z' },
      { id: 'exposureDrag', label: 'Exposure/Contrast', shortcut: 'X', primitive: 'op', icon: 'M20 8.69V4h-4.69L12 .69 8.69 4H4v4.69L.69 12 4 15.31V20h4.69L12 23.31 15.31 20H20v-4.69L23.31 12 20 8.69zM12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6 6 2.69 6 6-2.69 6-6 6zm0-10c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4z' },
      { id: 'levelsTool', label: 'Levels', shortcut: 'L', primitive: 'op', icon: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z' },
      { id: 'curvesTool', label: 'Curves', shortcut: 'C', primitive: 'op', icon: 'M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z' },
      { id: 'hslTool', label: 'HSL / Color Mix', shortcut: undefined, primitive: 'op', icon: 'M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-1 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z' },
      { id: 'colorGrading', label: 'Color Grading', shortcut: undefined, primitive: 'op', icon: 'M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10 10-4.49 10-10S17.51 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm3-8c0 1.66-1.34 3-3 3s-3-1.34-3-3 1.34-3 3-3 3 1.34 3 3z' },
    ],
  },
  {
    label: 'GEO',
    tools: [
      { id: 'crop', label: 'Crop', shortcut: undefined, primitive: 'op', icon: 'M7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7zM17 7h2V3h-2v4zm0 10H9V9h8v8z' },
      { id: 'straighten', label: 'Straighten', shortcut: undefined, primitive: 'op', icon: 'M21 6H3v2h18V6zM3 18h18v-2H3v2zm9-10l-4 4h3v4h2v-4h3l-4-4z' },
      { id: 'perspective', label: 'Perspective', shortcut: 'P', primitive: 'op', icon: 'M5 3l2 18h10l2-18H5zm3 16l-1-14h10l-1 14H8z' },
      { id: 'freeTransform', label: 'Transform', shortcut: 'T', primitive: 'op', icon: 'M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zm0 16H5V5h14v14zM7 7h2v2H7zm8 0h2v2h-2zm-8 8h2v2H7zm8 0h2v2h-2z' },
    ],
  },
  {
    label: 'QA',
    tools: [
      { id: 'softProof', label: 'Soft Proof', shortcut: 'F', primitive: 'view', icon: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z' },
      { id: 'gamutWarning', label: 'Gamut Warning', shortcut: undefined, primitive: 'view', icon: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z' },
      { id: 'patchSampler', label: 'Patch Sampler', shortcut: 'Q', primitive: 'view', icon: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zM7 10h2v7H7zm4-3h2v10h-2zm4 6h2v4h-2z' },
      { id: 'ruler', label: 'Measure', shortcut: 'U', primitive: 'view', icon: 'M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 10H3V8h2v4h2V8h2v4h2V8h2v4h2V8h2v4h2V8h2v4h1v2z' },
    ],
  },
  {
    label: 'OPS',
    tools: [
      { id: 'commitRecipe', label: 'Commit Recipe', shortcut: undefined, primitive: 'workflow', icon: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z' },
      { id: 'raiseIncident', label: 'Raise Incident', shortcut: undefined, primitive: 'workflow', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z' },
    ],
  },
];

// Flat lookup for backward compat
export const ALL_TOOLS: ToolDef[] = TOOL_GROUPS.flatMap((g) => g.tools);

export function getToolDef(id: ToolId): ToolDef | undefined {
  return ALL_TOOLS.find((t) => t.id === id);
}

// ── Implementation status ──────────────────────────────────────────────────
// Tools in this set have pointer dispatch, shortcut, and options wired.

const IMPLEMENTED_TOOLS = new Set<ToolId>([
  // Nav
  'move', 'zoom', 'rotateView', 'eyedropper',
  // Mask / Selection
  'brush', 'eraser', 'gradientMask', 'colorPickerMask', 'marquee',
  'lasso', 'magicWand', 'quickSelect',
  'lumaRangeMask', 'chromaRangeMask',
  // Retouch
  'cloneStamp', 'healingBrush', 'spotHealing', 'dodgeBurn',
  // Color (on-canvas interactive)
  'wbPicker', 'exposureDrag', 'levelsTool', 'curvesTool', 'hslTool', 'colorGrading',
  // Geometry
  'crop', 'straighten', 'freeTransform', 'perspective',
  // QA
  'softProof', 'gamutWarning', 'patchSampler', 'ruler',
  // Workflow
  'commitRecipe', 'raiseIncident',
]);

/**
 * Tools that currently emit ops outside backend parity-safe render/export paths.
 * Keep visible in demo/local mode, hide in backend-connected mode.
 */
const BACKEND_UNSAFE_TOOLS = new Set<ToolId>([
  'perspective',
  'freeTransform',
  'colorGrading',
]);

export function isImplementedTool(tool: ToolId): boolean {
  return IMPLEMENTED_TOOLS.has(tool);
}

export function isBackendSafeTool(tool: ToolId): boolean {
  return !BACKEND_UNSAFE_TOOLS.has(tool);
}

// ── Component ──────────────────────────────────────────────────────────────

interface ToolPaletteProps {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  backendSafeOnly?: boolean;
}

export function ToolPalette({ activeTool, onToolChange, backendSafeOnly = false }: ToolPaletteProps) {
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);

  return (
      <div className="flex h-9 shrink-0 items-center border-b border-arc-border-1 bg-arc-bg-1 px-1 overflow-x-auto gap-0.5">
      {TOOL_GROUPS.map((group, gi) => {
        const visibleTools = group.tools.filter(
          (t) => isImplementedTool(t.id) && (!backendSafeOnly || isBackendSafeTool(t.id)),
        );
        if (visibleTools.length === 0) return null;

        return (
          <div key={group.label} className="flex items-center">
            {/* Group divider */}
            {gi > 0 && <div className="mx-1 h-5 border-l border-arc-border-1" />}

            {/* Group label */}
            <div
              className="relative"
              onMouseEnter={() => setHoveredGroup(group.label)}
              onMouseLeave={() => setHoveredGroup(null)}
            >
              {hoveredGroup === group.label && (
                <div className="absolute left-0 top-8 z-50 whitespace-nowrap rounded border border-arc-border-1 bg-arc-bg-2 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-arc-text-3">
                  {group.label}
                </div>
              )}
            </div>

            {visibleTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                title={`${tool.label}${tool.shortcut ? ` (${tool.shortcut})` : ''}`}
                onClick={() => onToolChange(tool.id)}
                className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                  activeTool === tool.id
                    ? 'bg-arc-gold-1/20 text-arc-gold-1'
                    : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3'
                }`}
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={tool.icon} />
                </svg>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
