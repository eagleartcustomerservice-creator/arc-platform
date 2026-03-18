'use client';

import Link from 'next/link';

const STEPS = [
  { href: '/print/submit', label: 'AQ / SOL Print Job', shortLabel: 'AQ/SOL' },
  { href: '/print', label: 'Production Monitor', shortLabel: 'Monitor' },
  { href: '/', label: 'QC & Closeout', shortLabel: 'Review & Ship' },
] as const;

interface WorkflowStepIndicatorProps {
  /** 1-indexed current step (1 = AQ/SOL Print Job, 2 = Production Monitor, 3 = QC & Closeout) */
  currentStep: 1 | 2 | 3;
}

export function WorkflowStepIndicator({ currentStep }: WorkflowStepIndicatorProps) {
  return (
    <nav
      aria-label="Aqueous / Solvent print workflow steps"
      className="flex items-center gap-1 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 px-2 py-1.5"
    >
      {STEPS.map((step, i) => {
        const stepNumber = i + 1;
        const isActive = stepNumber === currentStep;
        const pill = (
          <span
            className={[
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--arc-radius-pill)] text-xs font-medium transition-colors',
              isActive
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-2',
            ].join(' ')}
            aria-current={isActive ? 'step' : undefined}
          >
            <span className="font-mono text-[10px] opacity-60">{stepNumber}</span>
            {step.label}
          </span>
        );

        return (
          <div key={step.href} className="flex items-center gap-1">
            {i > 0 && (
              <span className="text-arc-text-3 text-[10px] select-none" aria-hidden="true">→</span>
            )}
            {isActive ? pill : <Link href={step.href}>{pill}</Link>}
          </div>
        );
      })}
    </nav>
  );
}

export default WorkflowStepIndicator;
