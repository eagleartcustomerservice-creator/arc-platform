import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DatePicker } from '../DatePicker';

describe('DatePicker', () => {
  // ── Rendering ───────────────────────────────────────────────────────

  it('renders trigger button with placeholder', () => {
    render(<DatePicker />);
    expect(screen.getByText('Select date')).toBeInTheDocument();
  });

  it('renders custom placeholder', () => {
    render(<DatePicker placeholder="Choose a date" />);
    expect(screen.getByText('Choose a date')).toBeInTheDocument();
  });

  it('displays formatted date when value is set', () => {
    render(<DatePicker value="2025-06-15" />);
    expect(screen.getByText(/Jun 15, 2025/)).toBeInTheDocument();
  });

  it('renders label when provided', () => {
    render(<DatePicker label="Start date" name="start" />);
    expect(screen.getByText('Start date')).toBeInTheDocument();
  });

  // ── Calendar Toggle ─────────────────────────────────────────────────

  it('opens calendar on click', async () => {
    const user = userEvent.setup();
    render(<DatePicker />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('dialog', { name: 'Date picker' })).toBeInTheDocument();
  });

  it('closes calendar on second click', async () => {
    const user = userEvent.setup();
    render(<DatePicker />);
    const trigger = screen.getByRole('button');
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(trigger);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sets aria-expanded on trigger', async () => {
    const user = userEvent.setup();
    render(<DatePicker />);
    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  // ── Date Selection ──────────────────────────────────────────────────

  it('calls onChange with ISO date string on selection', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" onChange={onChange} />);
    await user.click(screen.getByRole('button'));
    // Click day 15
    const day15 = screen.getByRole('button', { name: /June 15/ });
    await user.click(day15);
    expect(onChange).toHaveBeenCalledWith('2025-06-15');
  });

  it('closes calendar after selection', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" onChange={() => {}} />);
    await user.click(screen.getByRole('button'));
    const day15 = screen.getByRole('button', { name: /June 15/ });
    await user.click(day15);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // ── Month Navigation ────────────────────────────────────────────────

  it('shows current month and year', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByText('June 2025')).toBeInTheDocument();
  });

  it('navigates to next month', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('July 2025')).toBeInTheDocument();
  });

  it('navigates to previous month', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('May 2025')).toBeInTheDocument();
  });

  it('navigates to next year', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Next year' }));
    expect(screen.getByText('June 2026')).toBeInTheDocument();
  });

  // ── Date Constraints ────────────────────────────────────────────────

  it('disables dates before min', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-15" min="2025-06-10" onChange={() => {}} />);
    await user.click(screen.getByRole('button'));
    const day5 = screen.getByRole('button', { name: /June 5/ });
    expect(day5).toBeDisabled();
  });

  it('disables dates after max', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-15" max="2025-06-20" onChange={() => {}} />);
    await user.click(screen.getByRole('button'));
    const day25 = screen.getByRole('button', { name: /June 25/ });
    expect(day25).toBeDisabled();
  });

  // ── Disabled State ──────────────────────────────────────────────────

  it('is disabled when disabled prop is set', () => {
    render(<DatePicker disabled />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  // ── Error State ─────────────────────────────────────────────────────

  it('shows error message', () => {
    render(<DatePicker error errorMessage="Date is required" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Date is required');
  });

  // ── Clear ───────────────────────────────────────────────────────────

  it('shows Clear button when date is selected', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-15" onChange={() => {}} />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByText('Clear')).toBeInTheDocument();
  });

  it('calls onChange with null on Clear', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-15" onChange={onChange} />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByText('Clear'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  // ── Today Button ────────────────────────────────────────────────────

  it('shows Today button', async () => {
    const user = userEvent.setup();
    render(<DatePicker onChange={() => {}} />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByText('Today')).toBeInTheDocument();
  });

  // ── Display Formats ─────────────────────────────────────────────────

  it('renders ISO format', () => {
    render(<DatePicker value="2025-06-15" displayFormat="iso" />);
    expect(screen.getByText('2025-06-15')).toBeInTheDocument();
  });

  // ── Day-of-Week Headers ─────────────────────────────────────────────

  it('renders day-of-week headers', async () => {
    const user = userEvent.setup();
    render(<DatePicker value="2025-06-01" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByText('Sun')).toBeInTheDocument();
    expect(screen.getByText('Mon')).toBeInTheDocument();
    expect(screen.getByText('Sat')).toBeInTheDocument();
  });
});
