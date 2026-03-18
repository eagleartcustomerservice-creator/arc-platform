import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, ConfirmDialog } from '../Dialog';

// ── Dialog ───────────────────────────────────────────────────────────────────

describe('Dialog', () => {
  const defaultProps = {
    open: true,
    onClose: vi.fn(),
    title: 'Test Dialog',
  };

  // ── Rendering ──────────────────────────────────────────────────────

  it('renders title when open', () => {
    render(<Dialog {...defaultProps} />);
    expect(screen.getByText('Test Dialog')).toBeInTheDocument();
  });

  it('does NOT render when open is false', () => {
    render(<Dialog {...defaultProps} open={false} />);
    expect(screen.queryByText('Test Dialog')).not.toBeInTheDocument();
  });

  it('renders description when provided', () => {
    render(<Dialog {...defaultProps} description="Some helpful description" />);
    expect(screen.getByText('Some helpful description')).toBeInTheDocument();
  });

  it('renders children', () => {
    render(
      <Dialog {...defaultProps}>
        <p>Child content</p>
      </Dialog>,
    );
    expect(screen.getByText('Child content')).toBeInTheDocument();
  });

  // ── Accessibility ─────────────────────────────────────────────────

  it('has role="dialog" and aria-modal="true"', () => {
    render(<Dialog {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('has aria-label set to title', () => {
    render(<Dialog {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-label', 'Test Dialog');
  });

  it('has a close button with aria-label "Close dialog"', () => {
    render(<Dialog {...defaultProps} />);
    expect(screen.getByLabelText('Close dialog')).toBeInTheDocument();
  });

  // ── Close interactions ────────────────────────────────────────────

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Dialog {...defaultProps} onClose={onClose} />);

    await user.click(screen.getByLabelText('Close dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the backdrop is clicked', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<Dialog {...defaultProps} onClose={onClose} />);

    // The backdrop is the element with aria-hidden="true"
    const backdrop = container.querySelector('[aria-hidden="true"]') as HTMLElement;
    await user.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when Escape key is pressed', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Dialog {...defaultProps} onClose={onClose} />);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ── ConfirmDialog ────────────────────────────────────────────────────────────

describe('ConfirmDialog', () => {
  const defaultProps = {
    open: true,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    title: 'Confirm Action',
  };

  // ── Rendering ──────────────────────────────────────────────────────

  it('renders confirm and cancel buttons with default labels', () => {
    render(<ConfirmDialog {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('renders custom confirm and cancel labels', () => {
    render(
      <ConfirmDialog {...defaultProps} confirmLabel="Delete" cancelLabel="Keep" />,
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep' })).toBeInTheDocument();
  });

  // ── Interactions ──────────────────────────────────────────────────

  it('calls onConfirm then onClose when confirm button is clicked', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('calls onClose when cancel button is clicked', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmDialog {...defaultProps} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Loading state ─────────────────────────────────────────────────

  it('shows spinner instead of confirm label when loading is true', () => {
    render(<ConfirmDialog {...defaultProps} loading={true} />);

    // When loading, the confirm label is replaced by a spinning SVG
    expect(screen.queryByText('Confirm')).not.toBeInTheDocument();

    const spinner = document.querySelector('svg.animate-spin');
    expect(spinner).toBeInTheDocument();
  });

  it('disables both buttons when loading is true', () => {
    render(<ConfirmDialog {...defaultProps} loading={true} />);

    const buttons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('aria-label') !== 'Close dialog',
    );

    buttons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
  });
});
