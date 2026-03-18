'use client';

import { useState } from 'react';
import type { ForumCategory, EntityType } from '../../lib/forumTypes';
import { CATEGORY_LABELS } from '../../lib/forumTypes';

interface Props {
  onSubmit: (category: ForumCategory, title: string, body: string, isQuestion: boolean, entityType?: EntityType, entityId?: string) => Promise<boolean>;
  defaultEntityType?: EntityType;
  defaultEntityId?: string;
  onCancel?: () => void;
}

export function CreateThreadForm({ onSubmit, defaultEntityType, defaultEntityId, onCancel }: Props) {
  const [category, setCategory] = useState<ForumCategory>('general');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isQuestion, setIsQuestion] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    const ok = await onSubmit(category, title.trim(), body.trim(), isQuestion, defaultEntityType, defaultEntityId);
    setSubmitting(false);
    if (ok) {
      setTitle('');
      setBody('');
      setIsQuestion(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-3">
      <h3 className="text-sm font-semibold text-arc-text-1">New Thread</h3>

      <div className="flex gap-3">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ForumCategory)}
          className="px-3 py-1.5 text-xs rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
        >
          {(Object.entries(CATEGORY_LABELS) as [ForumCategory, string][]).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-arc-text-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isQuestion}
            onChange={(e) => setIsQuestion(e.target.checked)}
            className="rounded border-arc-border-1"
          />
          Q&A
        </label>
      </div>

      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Thread title"
        className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
      />

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        placeholder="Write your post..."
        className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 resize-none"
      />

      <div className="flex justify-end gap-3">
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-1.5 text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!title.trim() || !body.trim() || submitting}
          className="px-4 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors disabled:opacity-40"
        >
          {submitting ? 'Posting...' : 'Post Thread'}
        </button>
      </div>
    </form>
  );
}
