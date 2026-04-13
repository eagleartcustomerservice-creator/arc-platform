'use client';

export interface PendingAction {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  tier: 'confirm' | 'always_confirm';
}

interface ActionConfirmBubbleProps {
  pendingAction: PendingAction;
  onConfirm: (pendingAction: PendingAction) => void;
  onCancel: () => void;
}

export function ActionConfirmBubble({ pendingAction, onConfirm, onCancel }: ActionConfirmBubbleProps) {
  return (
    <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-amber-400/70">
        Proposed Action
      </p>
      <p className="mb-3 text-sm text-arc-text-1">{pendingAction.summary}</p>
      {pendingAction.tier === 'always_confirm' && pendingAction.args.body && (
        <pre className="mb-3 max-h-32 overflow-y-auto rounded-lg bg-arc-black/50 p-2 text-xs text-arc-text-2 whitespace-pre-wrap">
          {String(pendingAction.args.body)}
        </pre>
      )}
      <div className="flex gap-2">
        <button
          onClick={() => onConfirm(pendingAction)}
          className="rounded-lg border border-amber-500/30 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/30"
        >
          Confirm
        </button>
        <button
          onClick={onCancel}
          className="rounded-lg border border-arc-border-2 bg-arc-bg-3 px-3 py-1.5 text-xs font-medium text-arc-text-2 transition-colors hover:bg-arc-bg-2"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
