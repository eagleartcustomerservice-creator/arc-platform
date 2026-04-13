'use client';
import React, { useEffect } from 'react';
import type { Tool } from '@/hooks/useEditorState';

interface Props {
  activeTool: Tool;
  onToolChange: (tool: Tool) => void;
  onBrushSizeChange: (delta: number) => void;
  isPanningRef: React.MutableRefObject<boolean>;
}

const TOOLS: { tool: Tool; label: string; key: string; icon: React.ReactNode }[] = [
  {
    tool: 'brush', label: 'Brush (B)', key: 'b',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
      </svg>
    ),
  },
  {
    tool: 'eraser', label: 'Eraser (E)', key: 'e',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916" />
      </svg>
    ),
  },
  {
    tool: 'move', label: 'Move (V)', key: 'v',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
      </svg>
    ),
  },
  {
    tool: 'eyedropper', label: 'Eyedropper (I)', key: 'i',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.5 8.5l-9 9a2.121 2.121 0 01-3-3l9-9" />
        <path d="M18.5 5.5l-3-3 1.5-1.5 3 3" />
        <path d="M3.5 19.5l1 2.5 2.5-1" />
      </svg>
    ),
  },
  {
    tool: 'fill', label: 'Fill (G)', key: 'g',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.232 5.232l3.536 3.536M9 11l6-6 3.536 3.536L12.5 15H9v-3z" />
        <path d="M3 21s1.5-1.5 3-1.5 3 1.5 3 1.5-1.5 1.5-3 1.5S3 21 3 21z" />
      </svg>
    ),
  },
  {
    tool: 'marquee', label: 'Marquee (M)', key: 'm',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 2">
        <rect x="3" y="3" width="18" height="18" rx="1" />
      </svg>
    ),
  },
  {
    tool: 'lasso', label: 'Lasso (L)', key: 'l',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4C7 4 3 7.5 3 12c0 3 2 5.5 5 6.5M21 12c0-4.4-4-8-9-8" />
        <path d="M8 18.5C9.5 20 11 21 12 21c2.5 0 4.5-1.5 4.5-4 0-2-1.5-3-4.5-3" />
      </svg>
    ),
  },
  {
    tool: 'rect', label: 'Rectangle (R)', key: 'r',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="18" height="12" rx="1" />
      </svg>
    ),
  },
  {
    tool: 'text', label: 'Text (T)', key: 't',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6h16M12 6v13M8 19h8" />
      </svg>
    ),
  },
  {
    tool: 'crop', label: 'Crop (C)', key: 'c',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 2v14a2 2 0 002 2h14M18 22V8a2 2 0 00-2-2H2" />
      </svg>
    ),
  },
];

const KEY_MAP: Record<string, Tool> = Object.fromEntries(
  TOOLS.map(t => [t.key, t.tool])
);

export function LeftToolbar({ activeTool, onToolChange, onBrushSizeChange, isPanningRef }: Props) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;
      if (e.key === ' ') {
        e.preventDefault();
        isPanningRef.current = true;
        return;
      }
      if (e.key === '[' && !e.repeat) { onBrushSizeChange(-5); return; }
      if (e.key === ']' && !e.repeat) { onBrushSizeChange(5); return; }
      const tool = KEY_MAP[e.key.toLowerCase()];
      if (tool) onToolChange(tool);
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === ' ') isPanningRef.current = false;
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onToolChange, onBrushSizeChange, isPanningRef]);

  return (
    <div className="w-12 bg-arc-bg-1 border-r border-arc-border-1 shrink-0 flex flex-col items-center py-2 gap-1">
      {TOOLS.map(({ tool, label, icon }) => {
        const isActive = activeTool === tool;
        return (
          <button
            key={tool}
            title={label}
            aria-pressed={isActive}
            onClick={() => onToolChange(tool)}
            className={[
              'w-8 h-8 rounded flex items-center justify-center transition-colors',
              '[&_svg]:w-[18px] [&_svg]:h-[18px]',
              isActive
                ? 'bg-[#67e8f9]/15 border border-[#67e8f9]/50 text-[#67e8f9]'
                : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1 border border-transparent',
            ].join(' ')}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );
}
