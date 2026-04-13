'use client';

import React, { useState } from 'react';
import { useNotes } from '@/lib/personalAI/useNotes';
import type { Note } from '@/lib/personalAI/notesClient';

function relativeDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function NotesContent() {
  const { notes, digest, loading, error, createNote, pinNote, deleteNote } = useNotes();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [captureBody, setCaptureBody] = useState('');
  const [captureTags, setCaptureTags] = useState('');

  const allTags = Array.from(new Set(notes.flatMap((n) => n.tags)));

  const visible = notes.filter((n) => {
    const matchTag = !activeTag || n.tags.includes(activeTag);
    const matchSearch = !searchQuery ||
      (n.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
       n.body.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchTag && matchSearch;
  });

  const pinned = visible.filter((n) => n.pinned);
  const unpinned = visible.filter((n) => !n.pinned);
  const ordered = [...pinned, ...unpinned];

  const handleSave = async () => {
    const body = captureBody.trim();
    if (!body) return;
    const tags = captureTags.split(',').map((t) => t.trim()).filter(Boolean);
    try {
      await createNote({ body, tags });
      setCaptureBody('');
      setCaptureTags('');
    } catch {
      // leave captured content intact so user can retry
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Quick capture */}
      <div className="shrink-0 p-3 border-b border-arc-border-1">
        <textarea
          value={captureBody}
          onChange={(e) => setCaptureBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && captureBody.trim()) { e.preventDefault(); handleSave(); } }}
          placeholder="Capture a thought…"
          rows={2}
          className="w-full resize-none rounded-lg border border-arc-border-2 bg-arc-bg-3 px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-purple-500/40 transition-colors"
        />
        <div className="flex items-center gap-2 mt-1.5">
          <input
            value={captureTags}
            onChange={(e) => setCaptureTags(e.target.value)}
            placeholder="Tags (comma-separated)"
            className="flex-1 rounded border border-arc-border-2 bg-arc-bg-3 px-2 py-1 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none"
          />
          <button
            onClick={handleSave}
            disabled={!captureBody.trim()}
            className="rounded border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-[11px] text-purple-300 hover:bg-purple-500/20 disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </div>

      {/* AI Digest bar */}
      {digest && (
        <div className="shrink-0 px-3 py-2 border-b border-arc-border-1 bg-arc-bg-3/50">
          <div className="flex items-center gap-1.5">
            <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="text-[10px] text-arc-text-2">
              {digest.count} notes · Themes: {digest.themes.join(', ')}
              {digest.flagged_count > 0 && ` · ${digest.flagged_count} to follow up`}
            </span>
          </div>
        </div>
      )}

      {/* Search + tag filter */}
      <div className="shrink-0 px-3 py-2 border-b border-arc-border-1 flex flex-col gap-1.5">
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search notes…"
          className="w-full rounded border border-arc-border-2 bg-arc-bg-3 px-2 py-1 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none"
        />
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => setActiveTag(null)}
              className={`rounded-full px-2.5 py-0.5 text-[10px] border transition-colors ${!activeTag ? 'border-purple-500/40 bg-purple-500/20 text-purple-300' : 'border-arc-border-2 bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'}`}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setActiveTag(tag === activeTag ? null : tag)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] border transition-colors ${activeTag === tag ? 'border-purple-500/40 bg-purple-500/20 text-purple-300' : 'border-arc-border-2 bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'}`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Note grid */}
      <div className="flex-1 overflow-y-auto p-3 min-h-0">
        {error && (
          <p className="text-[11px] text-red-400 text-center mt-2">{error}</p>
        )}
        {loading ? (
          <p className="text-[11px] text-arc-text-3 text-center mt-8">Loading notes…</p>
        ) : ordered.length === 0 ? (
          <p className="text-[11px] text-arc-text-3 text-center mt-8">No notes yet — capture something above.</p>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          {ordered.map((note: Note) => (
            <div
              key={note.id}
              onClick={() => setExpandedId(expandedId === note.id ? null : note.id)}
              className={`rounded-lg border cursor-pointer transition-colors ${note.pinned ? 'border-purple-500/30 bg-[#0f0f1a]' : 'border-arc-border-2 bg-arc-bg-3'}`}
            >
              <div className="p-3">
                <div className="flex items-start justify-between gap-1 mb-1">
                  <span className="text-[11px] font-medium text-arc-text-1 leading-snug line-clamp-1">
                    {note.title || note.body.slice(0, 40)}
                  </span>
                  {note.pinned && <span className="text-[11px] shrink-0">📌</span>}
                </div>
                {expandedId === note.id ? (
                  <p className="text-[10px] text-arc-text-2 leading-relaxed whitespace-pre-wrap mb-2">{note.body}</p>
                ) : (
                  <p className="text-[10px] text-arc-text-3 leading-relaxed line-clamp-2">{note.body}</p>
                )}
                {note.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {note.tags.map((tag) => (
                      <span key={tag} className="rounded px-1.5 py-0.5 text-[9px] bg-purple-500/10 border border-purple-500/20 text-purple-400">{tag}</span>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between mt-2">
                  <span className="text-[9px] text-arc-text-3">{relativeDate(note.updated_at)}</span>
                  {expandedId === note.id && (
                    <div className="flex gap-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); pinNote(note.id, !note.pinned); }}
                        className="text-[9px] text-arc-text-3 hover:text-purple-400"
                      >
                        {note.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); deleteNote(note.id); setExpandedId(null); }}
                        className="text-[9px] text-arc-text-3 hover:text-red-400"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
