'use client';

import { useState } from 'react';
import { apiFetch } from '../../../../lib/api';

interface CommitRecipeModalProps {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  /** If provided, commits this existing recipe. Otherwise creates a new recipe first. */
  editRecipeId?: string | null;
  setActiveAfterCommit?: boolean;
  enqueueProofAfterCommit?: boolean;
  onCommitted?: (result: {
    edit_recipe_id: string;
    session_id: string;
    committed_at?: string;
    adjust_lut_registry_sha256?: string | null;
  }) => void;
}

export function CommitRecipeModal({
  open,
  onClose,
  sessionId,
  editRecipeId,
  setActiveAfterCommit = true,
  enqueueProofAfterCommit = false,
  onCommitted,
}: CommitRecipeModalProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [setActive, setSetActive] = useState(setActiveAfterCommit);
  const [enqueueProof, setEnqueueProof] = useState(enqueueProofAfterCommit);
  const [error, setError] = useState<string | null>(null);

  async function commitNow() {
    const msg = message.trim();
    if (msg.length < 6) {
      setError('Commit message must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      // Step 1: If no recipe id provided, create one from the latest graph
      let recipeId = editRecipeId;
      if (!recipeId) {
        const createRes = await apiFetch<any>(
          `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/edit-recipes`,
          { method: 'POST' },
        );
        const created = createRes?.data ?? createRes;
        recipeId = created?.id;
        if (!recipeId) throw new Error('Failed to create edit recipe');
      }

      // Step 2: Commit
      const commitRes = await apiFetch<any>(
        `/v1/admin/cms/edit-recipes/${encodeURIComponent(recipeId)}/commit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ commit_message: msg }),
        },
      );
      const committed = commitRes?.data ?? commitRes;

      // Step 3: Optional — set active
      if (setActive) {
        await apiFetch<any>(
          `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/active-recipe`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ recipe_id: recipeId }),
          },
        );
      }

      // Step 4: Optional — enqueue proof
      if (enqueueProof) {
        await apiFetch<any>('/v1/admin/cms/renders/proof', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            recipe_id: recipeId,
            notes: `proof from commit: ${msg}`,
          }),
        });
      }

      // Notify parent
      onCommitted?.({
        edit_recipe_id: recipeId!,
        session_id: sessionId,
        committed_at: committed?.committed_at,
        adjust_lut_registry_sha256: committed?.adjust_lut_registry_sha256 ?? null,
      });

      // Signal commit history refresh
      window.dispatchEvent(new CustomEvent('cms:committed'));

      // Reset and close
      setMessage('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-xl rounded-2xl border bg-white p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Commit Recipe</div>
            <div className="mt-1 text-xs text-gray-500">
              Freezes the recipe and locks adjustment LUT artifacts for reproducible proofs.
            </div>
          </div>
          <button
            className="rounded-lg border px-3 py-1.5 text-xs font-medium"
            onClick={onClose}
            disabled={busy}
          >
            Close
          </button>
        </div>

        <div>
          <div className="text-xs font-medium">Commit message</div>
          <textarea
            className="mt-1 w-full rounded-lg border p-3 text-xs font-mono"
            rows={3}
            placeholder="What changed? (e.g., HSL reds +2 sat, WB 5200K, curves midtone lift)"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={busy}
          />
          <div className="text-[11px] text-gray-400 mt-0.5">
            {message.trim().length}/6 min characters
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="flex items-center gap-2 rounded-lg border p-2 cursor-pointer">
            <input
              type="checkbox"
              checked={setActive}
              onChange={(e) => setSetActive(e.target.checked)}
              disabled={busy}
            />
            Set active after commit
          </label>
          <label className="flex items-center gap-2 rounded-lg border p-2 cursor-pointer">
            <input
              type="checkbox"
              checked={enqueueProof}
              onChange={(e) => setEnqueueProof(e.target.checked)}
              disabled={busy}
            />
            Enqueue proof after commit
          </label>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            className="rounded-lg border px-3 py-1.5 text-xs font-medium"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-800"
            onClick={commitNow}
            disabled={busy || message.trim().length < 6}
          >
            {busy ? 'Committing…' : 'Commit'}
          </button>
        </div>
      </div>
    </div>
  );
}
