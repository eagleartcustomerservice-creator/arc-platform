'use client';

import { useState } from 'react';
import type { WorkspaceType } from '../../lib/workspaceTypes';
import { TYPE_LABELS } from '../../lib/workspaceTypes';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (title: string, description: string | null, type: WorkspaceType) => Promise<boolean>;
}

export function CreateWorkspaceDialog({ open, onClose, onCreate }: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<WorkspaceType>('exhibition');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    const ok = await onCreate(title.trim(), description.trim() || null, type);
    setSubmitting(false);
    if (ok) {
      setTitle('');
      setDescription('');
      setType('exhibition');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-md rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 space-y-4 shadow-2xl"
      >
        <h2 className="text-lg font-semibold text-arc-text-1">Create Workspace</h2>

        <label className="block">
          <span className="text-xs font-medium text-arc-text-2 mb-1 block">Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Spring Exhibition 2026"
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-arc-text-2 mb-1 block">Description (optional)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="What is this workspace for?"
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 resize-none"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-arc-text-2 mb-1 block">Type</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as WorkspaceType)}
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
          >
            {(Object.entries(TYPE_LABELS) as [WorkspaceType, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim() || submitting}
            className="px-4 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors disabled:opacity-40"
          >
            {submitting ? 'Creating...' : 'Create Workspace'}
          </button>
        </div>
      </form>
    </div>
  );
}
