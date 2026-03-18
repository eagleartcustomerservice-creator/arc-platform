import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge } from '../StatusBadge';

describe('StatusBadge', () => {
  it('renders status text', () => {
    render(<StatusBadge status="active" />);
    expect(screen.getByText('active')).toBeInTheDocument();
  });

  it('replaces underscores with spaces', () => {
    render(<StatusBadge status="in_progress" />);
    expect(screen.getByText('in progress')).toBeInTheDocument();
  });

  // Gold tier statuses
  it.each(['certified', 'minted', 'active', 'shipped'])('renders %s with gold styling', (status) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(container.querySelector('.bg-arc-gold-dim')).toBeInTheDocument();
    expect(container.querySelector('.text-arc-gold-1')).toBeInTheDocument();
  });

  // Gold tier should show dot indicator
  it('shows dot indicator for gold-tier statuses', () => {
    const { container } = render(<StatusBadge status="certified" />);
    expect(container.querySelector('.rounded-full.bg-arc-gold-1')).toBeInTheDocument();
  });

  // Success statuses
  it.each(['completed', 'approved', 'paid'])('renders %s with success styling', (status) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(container.querySelector('.bg-arc-success-dim')).toBeInTheDocument();
  });

  // Warning statuses
  it.each(['pending', 'processing', 'minting'])('renders %s with warning styling', (status) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(container.querySelector('.bg-arc-warning-dim')).toBeInTheDocument();
  });

  // Danger statuses
  it.each(['failed', 'rejected', 'cancelled'])('renders %s with danger styling', (status) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(container.querySelector('.bg-arc-danger-dim')).toBeInTheDocument();
  });

  // Unknown status fallback
  it('renders unknown status with neutral styling', () => {
    const { container } = render(<StatusBadge status="custom_status" />);
    expect(container.querySelector('.bg-arc-bg-3')).toBeInTheDocument();
  });

  // Sizes
  it('renders small size', () => {
    const { container } = render(<StatusBadge status="active" size="sm" />);
    expect(container.querySelector('span')?.className).toContain('px-2');
  });

  it('renders medium size', () => {
    const { container } = render(<StatusBadge status="active" size="md" />);
    expect(container.querySelector('span')?.className).toContain('px-2.5');
  });

  it('applies custom className', () => {
    const { container } = render(<StatusBadge status="active" className="ml-2" />);
    expect(container.querySelector('span')?.className).toContain('ml-2');
  });
});
