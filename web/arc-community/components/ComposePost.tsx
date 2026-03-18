'use client';

import { useState } from 'react';
import type { ForumCategory } from '../lib/types';
import { CATEGORY_LABELS } from '../lib/types';

interface ComposePostProps {
  onSubmit: (category: ForumCategory, title: string, body: string, isQuestion: boolean) => Promise<boolean>;
  onCancel: () => void;
  defaultCategory?: ForumCategory;
}

const CATEGORIES: ForumCategory[] = ['market', 'artist_spotlight', 'collecting', 'technical', 'platform_news', 'general'];

export function ComposePost({ onSubmit, onCancel, defaultCategory }: ComposePostProps) {
  const [category, setCategory] = useState<ForumCategory>(defaultCategory ?? 'general');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isQuestion, setIsQuestion] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = title.trim().length >= 3 && body.trim().length >= 5;

  async function handleSubmit() {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    const ok = await onSubmit(category, title.trim(), body.trim(), isQuestion);
    setSubmitting(false);
    if (ok) {
      setTitle('');
      setBody('');
    }
  }

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-arc-text-1">Create a post</h3>
        <button onClick={onCancel} className="text-arc-text-3 hover:text-arc-text-1 transition-colors">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="p-4 space-y-3">
        {/* Category + question toggle */}
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ForumCategory)}
            className="px-3 py-1.5 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 focus:border-arc-gold-border focus:outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-arc-text-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isQuestion}
              onChange={(e) => setIsQuestion(e.target.checked)}
              className="rounded border-arc-border-1 bg-arc-bg-2 text-arc-gold-1 focus:ring-arc-gold-1"
            />
            This is a question
          </label>
        </div>

        {/* Title */}
        <input
          type="text"
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />

        {/* Body */}
        <textarea
          placeholder="What's on your mind?"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          className="w-full px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none resize-none"
        />

        {/* Actions */}
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg text-sm text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
            className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? 'Posting...' : 'Post'}
          </button>
        </div>
      </div>
    </div>
  );
}
