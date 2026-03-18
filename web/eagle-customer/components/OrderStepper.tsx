'use client';

import Link from 'next/link';
import { getDraft } from '../lib/orderDraft';

const STEPS = [
  { label: 'Upload',   href: '/upload',   key: 'asset_id'    },
  { label: 'Configure', href: '/build',   key: 'spec_id'     },
  { label: 'Proof',    href: '/proofs',   key: 'proof_id'    },
  { label: 'Checkout', href: '/checkout', key: 'order_id'    },
  { label: 'Order',    href: '/orders',   key: '_done'       },
] as const;

interface Props {
  current: 'upload' | 'build' | 'proofs' | 'checkout' | 'orders';
}

export function OrderStepper({ current }: Props) {
  const draft = getDraft();
  const currentIdx = STEPS.findIndex((s) => s.href.slice(1) === current);

  return (
    <div className="flex items-center gap-0 mb-6 overflow-x-auto">
      {STEPS.map((step, i) => {
        const isDone = i < currentIdx;
        const isActive = i === currentIdx;
        const isLocked = i > currentIdx && !draft[step.key as keyof typeof draft];

        return (
          <div key={step.href} className="flex items-center shrink-0">
            {i > 0 && (
              <div
                className={`h-px w-8 shrink-0 mx-1 ${
                  isDone ? 'bg-[#f77f00]' : 'bg-arc-border-2'
                }`}
              />
            )}
            <Link
              href={isLocked ? '#' : step.href}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                isActive
                  ? 'bg-[#f77f00] text-black'
                  : isDone
                  ? 'text-[#f77f00] hover:bg-[#f77f00]/10'
                  : isLocked
                  ? 'text-arc-text-3 cursor-default'
                  : 'text-arc-text-2 hover:text-arc-text-1'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                  isActive
                    ? 'bg-black/20'
                    : isDone
                    ? 'bg-[#f77f00]/20'
                    : 'bg-arc-bg-3'
                }`}
              >
                {isDone ? '✓' : i + 1}
              </span>
              {step.label}
            </Link>
          </div>
        );
      })}
    </div>
  );
}
