import type { ShortcutBinding } from './ShortcutManager';

export const DEFAULT_BINDINGS: ShortcutBinding[] = [
  // History
  { key: 'z', meta: true, action: 'undo', label: 'Undo', category: 'History' },
  { key: 'z', meta: true, shift: true, action: 'redo', label: 'Redo', category: 'History' },

  // View
  { key: '0', meta: true, action: 'fit', label: 'Fit to Screen', category: 'View' },
  { key: '1', meta: true, action: 'actual', label: 'Actual Pixels (100%)', category: 'View' },
  { key: '+', meta: true, action: 'zoomIn', label: 'Zoom In', category: 'View' },
  { key: '-', meta: true, action: 'zoomOut', label: 'Zoom Out', category: 'View' },
  { key: 'h', action: 'toggleHistogram', label: 'Toggle Histogram', category: 'View' },
  { key: 'r', meta: true, action: 'toggleRulers', label: 'Toggle Rulers', category: 'View' },
  { key: ';', meta: true, action: 'toggleGuides', label: 'Toggle Guides', category: 'View' },
  { key: "'", meta: true, action: 'toggleGrid', label: 'Toggle Grid', category: 'View' },

  // Tools — Navigation
  { key: 'h', action: 'tool_move', label: 'Hand / Pan', category: 'Tools' },
  { key: 'v', action: 'tool_move', label: 'Pan / Move', category: 'Tools' },
  { key: 'z', action: 'tool_zoom', label: 'Zoom Tool', category: 'Tools' },
  { key: 'r', action: 'tool_rotateView', label: 'Rotate View', category: 'Tools' },
  { key: 'i', action: 'tool_eyedropper', label: 'Pixel Inspector', category: 'Tools' },

  // Tools — Masking
  { key: 'b', action: 'tool_brush', label: 'Brush Mask', category: 'Tools' },
  { key: 'e', action: 'tool_eraser', label: 'Eraser Mask', category: 'Tools' },
  { key: 'g', action: 'tool_gradientMask', label: 'Gradient Mask', category: 'Tools' },
  { key: 'k', action: 'tool_colorPickerMask', label: 'Color Picker Mask', category: 'Tools' },
  { key: 'l', shift: true, action: 'tool_lumaRangeMask', label: 'Luminance Range Mask', category: 'Tools' },
  { key: 'c', shift: true, action: 'tool_chromaRangeMask', label: 'Chroma Range Mask', category: 'Tools' },
  { key: 'm', action: 'tool_marquee', label: 'Marquee Select', category: 'Tools' },

  // Tools — Color & Tone (on-canvas interactive)
  { key: 'w', action: 'tool_wbPicker', label: 'WB Picker', category: 'Tools' },
  { key: 'x', action: 'tool_exposureDrag', label: 'Exposure/Contrast', category: 'Tools' },
  { key: 'l', action: 'tool_levelsTool', label: 'Levels Tool', category: 'Tools' },
  { key: 'c', action: 'tool_curvesTool', label: 'Curves Tool', category: 'Tools' },
  { key: 'g', shift: true, action: 'tool_colorGrading', label: 'Color Grading', category: 'Tools' },

  // Tools — Geometry
  { key: 'r', shift: true, action: 'tool_straighten', label: 'Straighten', category: 'Tools' },
  { key: 'p', action: 'tool_perspective', label: 'Perspective', category: 'Tools' },
  { key: 't', action: 'tool_freeTransform', label: 'Transform', category: 'Tools' },

  // Tools — QA
  { key: 'f', action: 'tool_softProof', label: 'Soft Proof', category: 'Tools' },
  { key: 'f', shift: true, action: 'tool_gamutWarning', label: 'Gamut Warning', category: 'Tools' },
  { key: 'q', action: 'tool_patchSampler', label: 'Patch Sampler', category: 'Tools' },
  { key: 'u', action: 'tool_ruler', label: 'Measure', category: 'Tools' },

  // Legacy tool bindings (v2 — kept for shortcut overlay)
  { key: 's', action: 'tool_cloneStamp', label: 'Clone Stamp', category: 'Tools' },
  { key: 'o', action: 'tool_dodgeBurn', label: 'Dodge/Burn', category: 'Tools' },
  { key: 'j', action: 'tool_spotHealing', label: 'Spot Healing', category: 'Tools' },

  // Brush
  { key: '[', action: 'brushSizeDown', label: 'Decrease Brush Size', category: 'Brush' },
  { key: ']', action: 'brushSizeUp', label: 'Increase Brush Size', category: 'Brush' },
  { key: '[', shift: true, action: 'brushHardnessDown', label: 'Decrease Hardness', category: 'Brush' },
  { key: ']', shift: true, action: 'brushHardnessUp', label: 'Increase Hardness', category: 'Brush' },

  // Selection
  { key: 'a', meta: true, action: 'selectAll', label: 'Select All', category: 'Selection' },
  { key: 'd', meta: true, action: 'deselect', label: 'Deselect', category: 'Selection' },
  { key: 'i', meta: true, shift: true, action: 'invertSelection', label: 'Invert Selection', category: 'Selection' },
  { key: 's', alt: true, action: 'selectSubject', label: 'Select Subject', category: 'Selection' },
  { key: 's', alt: true, shift: true, action: 'selectBackground', label: 'Select Background', category: 'Selection' },
  { key: 'f', alt: true, action: 'selectForeground', label: 'Select Foreground', category: 'Selection' },
  { key: 'k', alt: true, action: 'selectSky', label: 'Select Sky', category: 'Selection' },
  { key: 'c', alt: true, action: 'selectColor', label: 'Select Color', category: 'Selection' },

  // Layers
  { key: 'n', meta: true, shift: true, action: 'newLayer', label: 'New Layer', category: 'Layers' },
  { key: 'e', meta: true, action: 'mergeDown', label: 'Merge Down', category: 'Layers' },
  { key: 'e', meta: true, shift: true, action: 'flattenLayers', label: 'Flatten Image', category: 'Layers' },

  // Color / Proof
  { key: 'y', meta: true, action: 'toggleSoftProof', label: 'Toggle Soft Proofing', category: 'Color' },
  { key: '\\', action: 'toggleMaskView', label: 'Toggle Mask View', category: 'View' },
  { key: 'v', shift: true, action: 'cycleRenderViewMode', label: 'Cycle Render View Mode', category: 'View' },
  { key: 'd', shift: true, action: 'cycleDeltaMode', label: 'Cycle Delta Mode', category: 'View' },

  // Workflow
  { key: 'Enter', meta: true, action: 'commitRecipe', label: 'Commit Recipe', category: 'Workflow' },

  // Help
  { key: '?', shift: true, action: 'showHelp', label: 'Show Shortcuts', category: 'Help' },
];
