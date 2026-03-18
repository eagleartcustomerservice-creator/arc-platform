import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KpiCard } from '../KpiCard';

describe('KpiCard', () => {
  it('renders label and value', () => {
    render(<KpiCard label="Revenue" value="$12,345" />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('$12,345')).toBeInTheDocument();
  });

  it('renders label in uppercase text', () => {
    render(<KpiCard label="Total Sales" value={100} />);
    const label = screen.getByText('Total Sales');
    expect(label).toHaveClass('uppercase');
  });

  it('renders string value correctly', () => {
    render(<KpiCard label="Status" value="Active" />);
    const value = screen.getByText('Active');
    expect(value).toHaveClass('text-2xl', 'font-bold');
  });

  it('renders number value correctly', () => {
    render(<KpiCard label="Count" value={42} />);
    const value = screen.getByText('42');
    expect(value).toHaveClass('text-2xl', 'font-bold');
  });

  it('shows up arrow and success color for positive trend', () => {
    render(<KpiCard label="Revenue" value="$10k" trend={12.5} />);
    const trendEl = screen.getByText(/↑/);
    expect(trendEl).toHaveClass('text-arc-success');
    expect(trendEl).toHaveTextContent('↑ 12.5%');
  });

  it('shows down arrow and danger color for negative trend', () => {
    render(<KpiCard label="Churn" value="3%" trend={-8.2} />);
    const trendEl = screen.getByText(/↓/);
    expect(trendEl).toHaveClass('text-arc-danger');
    expect(trendEl).toHaveTextContent('↓ 8.2%');
  });

  it('shows absolute value for negative trend', () => {
    render(<KpiCard label="Loss" value="$500" trend={-15} />);
    const trendEl = screen.getByText(/↓/);
    expect(trendEl).toHaveTextContent('↓ 15%');
    expect(trendEl.textContent).not.toContain('-15');
  });

  it('shows right arrow and muted color for zero trend', () => {
    render(<KpiCard label="Flat" value="0" trend={0} />);
    const trendEl = screen.getByText(/→/);
    expect(trendEl).toHaveClass('text-arc-text-3');
    expect(trendEl).toHaveTextContent('→ 0%');
  });

  it('does not render trend indicator when trend is undefined', () => {
    const { container } = render(<KpiCard label="Simple" value="100" />);
    expect(container.querySelector('.text-arc-success')).not.toBeInTheDocument();
    expect(container.querySelector('.text-arc-danger')).not.toBeInTheDocument();
    expect(screen.queryByText(/[↑↓→]/)).not.toBeInTheDocument();
  });

  it('renders icon when provided', () => {
    render(<KpiCard label="Users" value={250} icon={<svg data-testid="icon" />} />);
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  it('does not render icon container when icon is not provided', () => {
    const { container } = render(<KpiCard label="Users" value={250} />);
    expect(container.querySelector('.w-5.h-5')).not.toBeInTheDocument();
  });

  it('applies custom className', () => {
    const { container } = render(
      <KpiCard label="Custom" value="test" className="my-custom-class" />,
    );
    expect(container.firstChild).toHaveClass('my-custom-class');
  });
});
