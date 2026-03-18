'use client';

import { useState } from 'react';
import { UnfreezeBindingModal } from './UnfreezeBindingModal';

type FreezeStatus = {
  scope_type: 'printer' | 'queue';
  scope_id: string;
  code: string;
  state: string;
  is_frozen: boolean;
  frozen_reason: string | null;
  frozen_action_id: string | null;
  frozen_at: string | null;
};

type Props = {
  binding: FreezeStatus;
  onUnfrozen?: () => void;
};

export function FrozenBindingBadge({ binding, onUnfrozen }: Props) {
  const [unfreezeOpen, setUnfreezeOpen] = useState(false);

  return (
    <div className="rounded-2xl border p-3 text-sm space-y-2">
      <div className="text-sm font-semibold">Active Binding</div>
      <div className="text-xs font-mono text-gray-600">
        {binding.scope_type}/{binding.scope_id} ({binding.code})
      </div>

      {binding.is_frozen ? (
        <div className="rounded-xl border border-red-200 p-2 bg-red-50 text-red-700 text-xs font-mono space-y-1">
          <div className="font-semibold">FROZEN</div>
          <div>{binding.frozen_reason ?? '\u2014'}</div>
          {binding.frozen_action_id && <div>action: {binding.frozen_action_id}</div>}
          {binding.frozen_at && <div>frozen at: {binding.frozen_at}</div>}
        </div>
      ) : (
        <div className="rounded-xl border border-green-200 p-2 bg-green-50 text-green-700 text-xs font-mono">
          ACTIVE &middot; not frozen
        </div>
      )}

      <div className="flex gap-2">
        <button
          className="rounded-xl border px-3 py-2 text-xs disabled:opacity-40"
          onClick={() => setUnfreezeOpen(true)}
          disabled={!binding.is_frozen}
          title="Governed unfreeze (ticket + reason, approvals if production)"
        >
          Unfreeze&hellip;
        </button>
      </div>

      <UnfreezeBindingModal
        open={unfreezeOpen}
        onClose={() => setUnfreezeOpen(false)}
        scopeType={binding.scope_type}
        scopeId={binding.scope_id}
        onExecuted={() => {
          setUnfreezeOpen(false);
          onUnfrozen?.();
        }}
      />
    </div>
  );
}
