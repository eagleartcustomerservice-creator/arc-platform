'use client';

/**
 * Collaborative Editor
 *
 * Real-time collaborative text editing with conflict resolution
 */

import { useState, useEffect, useRef } from 'react';

interface Edit {
  userId: string;
  userName: string;
  color: string;
  position: number;
  timestamp: number;
}

interface CollaborativeEditorProps {
  initialContent?: string;
  placeholder?: string;
  onSave?: (content: string) => void;
}

export function CollaborativeEditor({
  initialContent = '',
  placeholder = 'Start typing...',
  onSave,
}: CollaborativeEditorProps) {
  const [content, setContent] = useState(initialContent);
  const [activeEdits, setActiveEdits] = useState<Edit[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // TODO: Replace with actual WebSocket collaborative editing

    // Simulate other users editing
    const interval = setInterval(() => {
      if (Math.random() > 0.7) {
        const mockEdit: Edit = {
          userId: `user-${Math.floor(Math.random() * 3) + 1}`,
          userName: ['Sarah Chen', 'Mike Johnson', 'Emily Rodriguez'][Math.floor(Math.random() * 3)],
          color: ['#3b82f6', '#10b981', '#f59e0b'][Math.floor(Math.random() * 3)],
          position: Math.floor(Math.random() * content.length),
          timestamp: Date.now(),
        };

        setActiveEdits(prev => [...prev, mockEdit]);

        // Remove edit indicator after 2 seconds
        setTimeout(() => {
          setActiveEdits(prev => prev.filter(e => e.timestamp !== mockEdit.timestamp));
        }, 2000);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [content.length]);

  // Auto-save after 2 seconds of no typing
  useEffect(() => {
    if (content === initialContent) return;

    const timeout = setTimeout(() => {
      handleSave();
    }, 2000);

    return () => clearTimeout(timeout);
  }, [content, initialContent]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // TODO: Replace with actual API call
      await new Promise(resolve => setTimeout(resolve, 500));
      onSave?.(content);
      setLastSaved(new Date());
    } catch (error) {
      console.error('Failed to save:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value);

    // TODO: Send cursor position and changes to WebSocket
  };

  const getRelativeTime = (date: Date) => {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    if (seconds < 5) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ago`;
  };

  return (
    <div className="border border-arc-border-2 rounded-[var(--arc-radius-button)] overflow-hidden bg-arc-bg-2">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-arc-border-1 bg-arc-bg-1">
        <div className="flex items-center gap-4">
          {/* Active Editors */}
          {activeEdits.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2">
                {Array.from(new Set(activeEdits.map(e => e.userId)))
                  .slice(0, 3)
                  .map((userId) => {
                    const edit = activeEdits.find(e => e.userId === userId)!;
                    return (
                      <div
                        key={userId}
                        className="h-6 w-6 rounded-full ring-2 ring-white flex items-center justify-center text-white text-xs font-semibold"
                        style={{ backgroundColor: edit.color }}
                        title={`${edit.userName} is editing`}
                      >
                        {edit.userName.split(' ').map(n => n[0]).join('')}
                      </div>
                    );
                  })}
              </div>
              <span className="text-xs text-arc-text-2">
                {activeEdits.length === 1 ? '1 person' : `${activeEdits.length} people`} editing
              </span>
            </div>
          )}

          {/* Formatting Tools */}
          <div className="flex items-center gap-1 border-l border-arc-border-2 pl-4">
            <button
              className="p-1.5 text-arc-text-2 hover:bg-arc-bg-3 rounded transition-colors"
              title="Bold"
            >
              <span className="font-bold">B</span>
            </button>
            <button
              className="p-1.5 text-arc-text-2 hover:bg-arc-bg-3 rounded transition-colors"
              title="Italic"
            >
              <span className="italic">I</span>
            </button>
            <button
              className="p-1.5 text-arc-text-2 hover:bg-arc-bg-3 rounded transition-colors"
              title="Underline"
            >
              <span className="underline">U</span>
            </button>
          </div>
        </div>

        {/* Save Status */}
        <div className="flex items-center gap-3">
          {isSaving && (
            <div className="flex items-center gap-2 text-xs text-arc-text-2">
              <div className="animate-spin h-3 w-3 border-2 border-arc-info border-t-transparent rounded-full"></div>
              Saving...
            </div>
          )}
          {!isSaving && lastSaved && (
            <div className="flex items-center gap-1 text-xs text-arc-text-2">
              <span className="text-arc-success">✓</span>
              Saved {getRelativeTime(lastSaved)}
            </div>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-3 py-1 bg-arc-info text-white text-xs font-medium rounded hover:bg-arc-info disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Save Now
          </button>
        </div>
      </div>

      {/* Editor */}
      <div className="relative">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleChange}
          placeholder={placeholder}
          className="w-full h-64 p-4 resize-none focus:outline-none font-mono text-sm"
        />

        {/* Edit Indicators */}
        {activeEdits.map((edit) => (
          <div
            key={edit.timestamp}
            className="absolute pointer-events-none animate-pulse"
            style={{
              top: Math.floor(edit.position / 80) * 20 + 16, // Approximate line height
              left: (edit.position % 80) * 9 + 16, // Approximate char width
            }}
          >
            <div
              className="h-4 w-0.5"
              style={{ backgroundColor: edit.color }}
            />
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-arc-border-1 bg-arc-bg-1">
        <div className="flex items-center gap-4 text-xs text-arc-text-2">
          <span>{content.length} characters</span>
          <span>{content.split(/\s+/).filter(Boolean).length} words</span>
          <span>{content.split('\n').length} lines</span>
        </div>
        <div className="text-xs text-arc-text-3">
          💡 Changes are auto-saved every 2 seconds
        </div>
      </div>
    </div>
  );
}
