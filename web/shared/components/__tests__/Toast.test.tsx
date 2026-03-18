import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider, useToast } from '../Toast';

// ── Helper component that exposes useToast via button clicks ────────────────

function TestComponent() {
  const { toast, success, error, warning, info, dismiss, dismissAll } = useToast();

  return (
    <div>
      <button onClick={() => toast({ title: 'Generic toast', variant: 'info' })}>
        Add toast
      </button>
      <button onClick={() => success('Success happened')}>Add success</button>
      <button onClick={() => error('Error happened')}>Add error</button>
      <button onClick={() => warning('Warning happened')}>Add warning</button>
      <button onClick={() => info('Info happened')}>Add info</button>
      <button onClick={() => dismissAll()}>Dismiss all</button>
    </div>
  );
}

// ── Silence React error boundary console noise for the "throws" test ────────

function ThrowingComponent() {
  useToast();
  return null;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Toast', () => {
  it('ToastProvider renders children', () => {
    render(
      <ToastProvider>
        <span data-testid="child">Hello</span>
      </ToastProvider>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('Hello');
  });

  it('useToast throws when used outside ToastProvider', () => {
    // Suppress React error boundary console.error noise
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<ThrowingComponent />)).toThrow(
      'useToast must be used within <ToastProvider>',
    );
    spy.mockRestore();
  });

  it('toast() adds a toast with the title visible', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add toast'));
    expect(screen.getByText('Generic toast')).toBeInTheDocument();
  });

  it('success shorthand renders a toast', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add success'));
    expect(screen.getByText('Success happened')).toBeInTheDocument();
  });

  it('error shorthand renders a toast', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add error'));
    expect(screen.getByText('Error happened')).toBeInTheDocument();
  });

  it('warning shorthand renders a toast', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add warning'));
    expect(screen.getByText('Warning happened')).toBeInTheDocument();
  });

  it('info shorthand renders a toast', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add info'));
    expect(screen.getByText('Info happened')).toBeInTheDocument();
  });

  it('toast item has role="alert"', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add toast'));
    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBeGreaterThanOrEqual(1);
  });

  it('dismiss button removes the toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add toast'));
    expect(screen.getByText('Generic toast')).toBeInTheDocument();

    const dismissBtn = screen.getByLabelText('Dismiss');
    await user.click(dismissBtn);

    // The component has a 200ms exit animation before removing
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.queryByText('Generic toast')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('toast container has aria-live="polite"', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    const container = document.querySelector('[aria-live="polite"]');
    expect(container).toBeInTheDocument();
  });

  it('dismissAll removes all toasts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>,
    );

    await user.click(screen.getByText('Add success'));
    await user.click(screen.getByText('Add error'));
    expect(screen.getAllByRole('alert')).toHaveLength(2);

    await user.click(screen.getByText('Dismiss all'));
    expect(screen.queryAllByRole('alert')).toHaveLength(0);

    vi.useRealTimers();
  });
});
