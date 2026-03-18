'use client';

import { useState } from 'react';

interface Props {
  onSubmit: (body: string) => Promise<boolean>;
  placeholder?: string;
}

export function ReplyComposer({ onSubmit, placeholder = 'Write a reply...' }: Props) {
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSubmitting(true);
    const ok = await onSubmit(body.trim());
    setSubmitting(false);
    if (ok) setBody('');
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 resize-none mb-3"
      />
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!body.trim() || submitting}
          className="px-4 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors disabled:opacity-40"
        >
          {submitting ? 'Posting...' : 'Reply'}
        </button>
      </div>
    </form>
  );
}
