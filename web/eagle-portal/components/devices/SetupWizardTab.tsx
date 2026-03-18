'use client';

import type { EagleEfosSiteTopology, EagleEfosPresetBundle } from '@arc/shared/lib/types';
import { StatusBadge } from './shared';

type DeviceTab = 'fleet' | 'media' | 'transport' | 'presets' | 'profiles' | 'color_pipeline' | 'color_qa' | 'wizard';

interface SetupWizardTabProps {
  sites: Array<{ site_id: string }>;
  topology: EagleEfosSiteTopology | null;
  bundles: EagleEfosPresetBundle[];
  transportCount: number;
  iccProfileCount: number;
  channelSetCount: number;
  calibrationCount: number;
  policyCount: number;
  cpcCount: number;
  qaRunCount: number;
  onNavigate: (tab: DeviceTab) => void;
}

interface WizardStep {
  number: number;
  title: string;
  description: string;
  isComplete: boolean;
  targetTab: DeviceTab;
}

export default function SetupWizardTab({
  sites,
  topology,
  bundles,
  transportCount,
  iccProfileCount,
  channelSetCount,
  calibrationCount,
  policyCount,
  cpcCount,
  qaRunCount,
  onNavigate,
}: SetupWizardTabProps) {
  const printers = topology?.printers ?? [];

  const steps: WizardStep[] = [
    { number: 1, title: 'Register Site', description: 'Configure at least one production site with timezone and contact info.', isComplete: sites.length > 0, targetTab: 'fleet' },
    { number: 2, title: 'Register Printer', description: 'Add printers to the site fleet with lane assignment and adapter config.', isComplete: printers.length > 0, targetTab: 'fleet' },
    { number: 3, title: 'Register Media', description: 'Define physical media substrates (brand, surface, thickness).', isComplete: false, targetTab: 'media' },
    { number: 4, title: 'Upload ICC Profile', description: 'Register device ICC profiles for color-managed output.', isComplete: iccProfileCount > 0, targetTab: 'profiles' },
    { number: 5, title: 'Create Transport Profile', description: 'Configure printer driver, connection, DPI, and raster format.', isComplete: transportCount > 0, targetTab: 'transport' },
    { number: 6, title: 'Create ChannelSet', description: 'Define ink channel configuration for the printer family.', isComplete: channelSetCount > 0, targetTab: 'color_pipeline' },
    { number: 7, title: 'Create Calibration', description: 'Calibrate printer + media combination with measurement data.', isComplete: calibrationCount > 0, targetTab: 'color_pipeline' },
    { number: 8, title: 'Create Color Policy', description: 'Set drift thresholds and auto-block rules for color QA.', isComplete: policyCount > 0, targetTab: 'color_pipeline' },
    { number: 9, title: 'Create CPC', description: 'Build a Color Pipeline Configuration linking channelset + intent.', isComplete: cpcCount > 0, targetTab: 'color_pipeline' },
    { number: 10, title: 'Run Color QA', description: 'Execute a QA run to verify printer color accuracy.', isComplete: qaRunCount > 0, targetTab: 'color_qa' },
  ];

  const completedCount = steps.filter((s) => s.isComplete).length;

  return (
    <div className="space-y-4">
      {/* Progress */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-arc-text-1">Device Onboarding Progress</h2>
          <span className="text-sm text-arc-text-3">{completedCount}/{steps.length} steps complete</span>
        </div>
        <div className="w-full bg-arc-bg-1 rounded-full h-2">
          <div
            className="bg-arc-gold-1 h-2 rounded-full transition-all duration-500"
            style={{ width: `${(completedCount / steps.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {steps.map((step) => (
          <div
            key={step.number}
            className={`bg-arc-bg-2 border rounded-[var(--arc-radius-card)] p-4 flex items-center gap-4 ${step.isComplete ? 'border-arc-success/30' : 'border-arc-border-1'}`}
          >
            {/* Step number */}
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${step.isComplete ? 'bg-arc-success/15 text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'}`}>
              {step.isComplete ? '\u2713' : step.number}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-arc-text-1">{step.title}</h3>
                <StatusBadge status={step.isComplete ? 'active' : 'pending'} />
              </div>
              <p className="text-xs text-arc-text-3 mt-0.5">{step.description}</p>
            </div>

            {/* Action */}
            <button
              onClick={() => onNavigate(step.targetTab)}
              className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-bg-1 text-arc-text-2 border border-arc-border-2 hover:text-arc-text-1 hover:border-arc-gold-1/40 transition-colors shrink-0"
            >
              Go to {step.title.split(' ').slice(0, 2).join(' ')}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
