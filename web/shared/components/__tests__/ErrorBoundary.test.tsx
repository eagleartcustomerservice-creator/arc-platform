import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorBoundary, PageError, PageNotFound } from '../ErrorBoundary';

// A helper component that throws on demand, used to trigger the ErrorBoundary.
function ThrowingComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('Test error');
  return <div>No error</div>;
}

describe('ErrorBoundary', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Suppress console.error noise from React's error boundary logging
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it('renders children when no error occurs', () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('No error')).toBeInTheDocument();
  });

  it('catches error and shows default fallback with "Something went wrong"', () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('shows the error message in the default fallback', () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Test error')).toBeInTheDocument();
  });

  it('default fallback has a "Try Again" button that resets the error', async () => {
    const user = userEvent.setup();
    let shouldThrow = true;

    function ConditionalThrower() {
      if (shouldThrow) throw new Error('Test error');
      return <div>Recovered</div>;
    }

    const { rerender } = render(
      <ErrorBoundary>
        <ConditionalThrower />
      </ErrorBoundary>,
    );

    // Error state is showing
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    // Stop throwing before clicking reset
    shouldThrow = false;

    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    // After reset, the children re-render without error
    expect(screen.getByText('Recovered')).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
  });

  it('renders a custom fallback that receives error and reset', async () => {
    const user = userEvent.setup();
    let shouldThrow = true;

    function ConditionalThrower() {
      if (shouldThrow) throw new Error('Custom fallback error');
      return <div>Recovered via custom</div>;
    }

    const customFallback = vi.fn(({ error, reset }: { error: Error; reset: () => void }) => (
      <div>
        <p>Custom: {error.message}</p>
        <button onClick={reset}>Retry</button>
      </div>
    ));

    render(
      <ErrorBoundary fallback={customFallback}>
        <ConditionalThrower />
      </ErrorBoundary>,
    );

    // Custom fallback is rendered
    expect(screen.getByText('Custom: Custom fallback error')).toBeInTheDocument();
    expect(customFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.any(Error),
        reset: expect.any(Function),
      }),
    );

    // Reset via the custom fallback
    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(screen.getByText('Recovered via custom')).toBeInTheDocument();
  });
});

describe('PageError', () => {
  it('renders the error message', () => {
    const error = Object.assign(new Error('Page broke'), { digest: 'abc123' });
    const reset = vi.fn();

    render(<PageError error={error} reset={reset} />);

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Page broke')).toBeInTheDocument();
  });

  it('renders a "Try Again" button that calls reset', async () => {
    const user = userEvent.setup();
    const error = Object.assign(new Error('Oops'), { digest: undefined });
    const reset = vi.fn();

    render(<PageError error={error} reset={reset} />);

    const button = screen.getByRole('button', { name: 'Try Again' });
    expect(button).toBeInTheDocument();

    await user.click(button);
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe('PageNotFound', () => {
  it('renders "404" and "Page not found"', () => {
    render(<PageNotFound />);

    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('Page not found')).toBeInTheDocument();
  });

  it('has a link back to the dashboard', () => {
    render(<PageNotFound />);

    const link = screen.getByRole('link', { name: 'Back to Dashboard' });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/');
  });
});
