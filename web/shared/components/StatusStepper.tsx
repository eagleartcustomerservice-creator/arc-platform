'use client';

/**
 * ARC StatusStepper — Big status progression bar for job detail views
 *
 * Lab console uses this for print queue job lifecycle.
 * Gold = current/active step. Completed = success. Remaining = muted.
 */

export interface StepperStep {
  key: string;
  label: string;
}

export interface StatusStepperProps {
  steps: StepperStep[];
  /** Current active step key */
  currentStep: string;
  /** Failed step key (if any) */
  failedStep?: string;
  className?: string;
}

export function StatusStepper({ steps, currentStep, failedStep, className = '' }: StatusStepperProps) {
  const currentIndex = steps.findIndex(s => s.key === currentStep);
  const failedIndex = failedStep ? steps.findIndex(s => s.key === failedStep) : -1;

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      {steps.map((step, index) => {
        const isFailed = index === failedIndex;
        const isActive = index === currentIndex;
        const isCompleted = index < currentIndex && !isFailed;
        const isPending = index > currentIndex;

        let dotClass: string;
        let labelClass: string;
        let barClass: string;

        if (isFailed) {
          dotClass = 'bg-arc-danger border-arc-danger';
          labelClass = 'text-arc-danger';
          barClass = 'bg-arc-danger/30';
        } else if (isActive) {
          dotClass = 'bg-arc-gold-1 border-arc-gold-1 shadow-[0_0_8px_rgba(214,177,94,0.4)]';
          labelClass = 'text-arc-gold-1 font-semibold';
          barClass = 'bg-arc-gold-1';
        } else if (isCompleted) {
          dotClass = 'bg-arc-success border-arc-success';
          labelClass = 'text-arc-text-2';
          barClass = 'bg-arc-success/40';
        } else {
          dotClass = 'bg-arc-bg-3 border-arc-border-2';
          labelClass = 'text-arc-text-3';
          barClass = 'bg-arc-border-1';
        }

        return (
          <div
            key={step.key}
            className={`flex items-center ${index < steps.length - 1 ? 'flex-1' : ''}`}
          >
            {/* Step dot + label */}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <div
                className={`arc-stepper-dot w-3 h-3 rounded-full border-2 ${dotClass} transition-all duration-[var(--arc-transition-base)]`}
              />
              <span className={`text-[0.625rem] ${labelClass} whitespace-nowrap transition-colors`}>
                {step.label}
              </span>
            </div>

            {/* Connector bar */}
            {index < steps.length - 1 && (
              <div className={`arc-stepper-connector flex-1 h-0.5 mx-1.5 mt-[-1rem] rounded-full ${barClass} transition-colors`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default StatusStepper;
