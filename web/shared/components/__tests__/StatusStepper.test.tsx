import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusStepper } from '../StatusStepper';

const STEPS = [
  { key: 'queued', label: 'Queued' },
  { key: 'printing', label: 'Printing' },
  { key: 'qc', label: 'QC' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

describe('StatusStepper', () => {
  it('renders all step labels', () => {
    render(<StatusStepper steps={STEPS} currentStep="printing" />);
    for (const step of STEPS) {
      expect(screen.getByText(step.label)).toBeInTheDocument();
    }
  });

  it('current step label is visible', () => {
    render(<StatusStepper steps={STEPS} currentStep="qc" />);
    const current = screen.getByText('QC');
    expect(current).toBeVisible();
    expect(current.className).toContain('text-arc-gold-1');
  });

  it('all steps rendered in order', () => {
    const { container } = render(<StatusStepper steps={STEPS} currentStep="queued" />);
    const labels = Array.from(container.querySelectorAll('span')).map(el => el.textContent);
    expect(labels).toEqual(['Queued', 'Printing', 'QC', 'Shipped', 'Delivered']);
  });

  it('custom className applied', () => {
    const { container } = render(
      <StatusStepper steps={STEPS} currentStep="queued" className="mt-8 custom-class" />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('mt-8');
    expect(root.className).toContain('custom-class');
  });

  it('handles single step', () => {
    const single = [{ key: 'only', label: 'Only Step' }];
    render(<StatusStepper steps={single} currentStep="only" />);
    expect(screen.getByText('Only Step')).toBeInTheDocument();
    expect(screen.getByText('Only Step').className).toContain('text-arc-gold-1');
  });

  it('handles failedStep', () => {
    render(<StatusStepper steps={STEPS} currentStep="shipped" failedStep="qc" />);
    const failed = screen.getByText('QC');
    expect(failed.className).toContain('text-arc-danger');
  });

  it('marks completed steps with text-arc-text-2', () => {
    render(<StatusStepper steps={STEPS} currentStep="qc" />);
    const queued = screen.getByText('Queued');
    const printing = screen.getByText('Printing');
    expect(queued.className).toContain('text-arc-text-2');
    expect(printing.className).toContain('text-arc-text-2');
  });

  it('marks pending steps with text-arc-text-3', () => {
    render(<StatusStepper steps={STEPS} currentStep="qc" />);
    const shipped = screen.getByText('Shipped');
    const delivered = screen.getByText('Delivered');
    expect(shipped.className).toContain('text-arc-text-3');
    expect(delivered.className).toContain('text-arc-text-3');
  });

  it('renders a colored dot for each step', () => {
    const { container } = render(<StatusStepper steps={STEPS} currentStep="printing" />);
    const dots = container.querySelectorAll('.arc-stepper-dot');
    expect(dots).toHaveLength(STEPS.length);
  });

  it('active step dot has gold styling', () => {
    const { container } = render(<StatusStepper steps={STEPS} currentStep="printing" />);
    const dots = Array.from(container.querySelectorAll('.arc-stepper-dot'));
    // 'printing' is index 1
    expect(dots[1].className).toContain('bg-arc-gold-1');
  });
});
