'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import { useEffect, useCallback, type ReactNode } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

type ToolbarItem =
  | 'bold' | 'italic' | 'underline'
  | 'heading' | 'bulletList' | 'orderedList'
  | 'link' | 'blockquote' | 'horizontalRule';

export interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  maxHeight?: string;
  disabled?: boolean;
  error?: boolean;
  toolbar?: ToolbarItem[];
  className?: string;
}

const DEFAULT_TOOLBAR: ToolbarItem[] = [
  'bold', 'italic', 'underline', 'heading',
  'bulletList', 'orderedList', 'link', 'blockquote',
];

// ── Toolbar Button ────────────────────────────────────────────────────────────

function ToolbarButton({
  active, onClick, disabled, title, children,
}: {
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`
        inline-flex items-center justify-center w-7 h-7
        rounded-[var(--arc-radius-small)] text-xs transition-colors
        ${active
          ? 'bg-[var(--arc-gold-dim)] text-[var(--arc-gold-1)]'
          : 'text-[var(--arc-text-3)] hover:text-[var(--arc-text-1)] hover:bg-[var(--arc-bg-3)]'
        }
        disabled:opacity-40 disabled:pointer-events-none
      `}
    >
      {children}
    </button>
  );
}

// ── Inline SVG Icons ──────────────────────────────────────────────────────────

const icons: Record<ToolbarItem, ReactNode> = {
  bold: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 4h8a4 4 0 014 4 4 4 0 01-4 4H6zm0 8h9a4 4 0 014 4 4 4 0 01-4 4H6z" stroke="currentColor" strokeWidth="2" fill="none"/>
    </svg>
  ),
  italic: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/>
    </svg>
  ),
  underline: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 3v7a6 6 0 006 6 6 6 0 006-6V3"/><line x1="4" y1="21" x2="20" y2="21"/>
    </svg>
  ),
  heading: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 4v16M18 4v16M6 12h12"/>
    </svg>
  ),
  bulletList: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/>
      <circle cx="4" cy="6" r="1.5" fill="currentColor"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/>
    </svg>
  ),
  orderedList: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="10" y1="6" x2="20" y2="6"/><line x1="10" y1="12" x2="20" y2="12"/><line x1="10" y1="18" x2="20" y2="18"/>
      <text x="3" y="8" fontSize="7" fill="currentColor" stroke="none" fontFamily="sans-serif">1</text>
      <text x="3" y="14" fontSize="7" fill="currentColor" stroke="none" fontFamily="sans-serif">2</text>
      <text x="3" y="20" fontSize="7" fill="currentColor" stroke="none" fontFamily="sans-serif">3</text>
    </svg>
  ),
  link: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/>
      <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/>
    </svg>
  ),
  blockquote: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M4.583 17.321C3.553 16.227 3 15 3 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311C9.591 11.71 11 13.2 11 15c0 1.855-1.5 3.4-3.354 3.4-1.223 0-2.388-.592-3.063-1.079zM14.583 17.321C13.553 16.227 13 15 13 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311C19.591 11.71 21 13.2 21 15c0 1.855-1.5 3.4-3.354 3.4-1.223 0-2.388-.592-3.063-1.079z"/>
    </svg>
  ),
  horizontalRule: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="3" y1="12" x2="21" y2="12"/>
    </svg>
  ),
};

// ── Main Component ────────────────────────────────────────────────────────────

export function RichTextEditor({
  value,
  onChange,
  placeholder = '',
  minHeight = '120px',
  maxHeight = '400px',
  disabled = false,
  error = false,
  toolbar = DEFAULT_TOOLBAR,
  className = '',
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Link.configure({ openOnClick: false, HTMLAttributes: { class: 'arc-rte-link' } }),
      Placeholder.configure({ placeholder }),
      Underline,
    ],
    content: value,
    editable: !disabled,
    onUpdate: ({ editor: e }) => {
      onChange(e.getHTML());
    },
  });

  // Sync external value changes
  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value !== current) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  // Sync disabled state
  useEffect(() => {
    if (editor) editor.setEditable(!disabled);
  }, [disabled, editor]);

  const setLink = useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href;
    const url = window.prompt('URL', prev || 'https://');
    if (url === null) return;
    if (url === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor]);

  if (!editor) return null;

  const toolbarActions: Record<ToolbarItem, { toggle: () => void; active: boolean }> = {
    bold:           { toggle: () => editor.chain().focus().toggleBold().run(),           active: editor.isActive('bold') },
    italic:         { toggle: () => editor.chain().focus().toggleItalic().run(),         active: editor.isActive('italic') },
    underline:      { toggle: () => editor.chain().focus().toggleUnderline().run(),      active: editor.isActive('underline') },
    heading:        { toggle: () => editor.chain().focus().toggleHeading({ level: 2 }).run(), active: editor.isActive('heading', { level: 2 }) },
    bulletList:     { toggle: () => editor.chain().focus().toggleBulletList().run(),     active: editor.isActive('bulletList') },
    orderedList:    { toggle: () => editor.chain().focus().toggleOrderedList().run(),    active: editor.isActive('orderedList') },
    link:           { toggle: setLink,                                                   active: editor.isActive('link') },
    blockquote:     { toggle: () => editor.chain().focus().toggleBlockquote().run(),     active: editor.isActive('blockquote') },
    horizontalRule: { toggle: () => editor.chain().focus().setHorizontalRule().run(),    active: false },
  };

  return (
    <div
      className={`
        rounded-[var(--arc-radius-small)] border overflow-hidden
        ${error ? 'border-[var(--arc-danger)]' : 'border-[var(--arc-border-1)]'}
        ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
        ${className}
      `}
    >
      {/* Toolbar */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-[var(--arc-border-1)] bg-[var(--arc-bg-2)]">
        {toolbar.map((item) => {
          const action = toolbarActions[item];
          return (
            <ToolbarButton
              key={item}
              active={action.active}
              onClick={action.toggle}
              disabled={disabled}
              title={item.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}
            >
              {icons[item]}
            </ToolbarButton>
          );
        })}
      </div>

      {/* Editor */}
      <div
        className="bg-[var(--arc-bg-3)] overflow-y-auto px-3 py-2"
        style={{ minHeight, maxHeight }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
