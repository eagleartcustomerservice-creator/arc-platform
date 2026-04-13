import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ActionConfirmBubble } from '../ActionConfirmBubble';

const mockPending = {
  tool: 'create_event',
  args: { title: 'Meeting', date: '2026-04-14', time: '14:00', duration_min: 60 },
  summary: 'Create event: Meeting — Tuesday Apr 14 at 2:00pm (1hr)',
  tier: 'confirm' as const,
};

describe('ActionConfirmBubble', () => {
  it('renders the action summary', () => {
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText(mockPending.summary)).toBeTruthy();
  });

  it('calls onConfirm with pendingAction when Confirm clicked', () => {
    const onConfirm = vi.fn();
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onConfirm).toHaveBeenCalledWith(mockPending);
  });

  it('calls onCancel when Cancel clicked', () => {
    const onCancel = vi.fn();
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('shows body preview for always_confirm tier', () => {
    const emailPending = {
      tool: 'send_email',
      args: { to: 'alice@example.com', subject: 'Hello', body: 'Hi Alice!' },
      summary: 'Send email to alice@example.com — Subject: "Hello"',
      tier: 'always_confirm' as const,
    };
    const { container } = render(
      <ActionConfirmBubble
        pendingAction={emailPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toBe('Hi Alice!');
  });

  it('does not show body preview for confirm tier', () => {
    const { container } = render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    // No <pre> preview block for non-always_confirm tier
    expect(container.querySelector('pre')).toBeNull();
  });
});
