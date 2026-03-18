import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Radio, RadioGroup } from '../Radio';

describe('Radio', () => {
  it('renders with label', () => {
    render(<Radio label="Option A" name="group" value="a" />);
    expect(screen.getByLabelText('Option A')).toBeInTheDocument();
  });

  it('renders as radio input', () => {
    render(<Radio label="Option A" name="group" value="a" />);
    expect(screen.getByRole('radio')).toBeInTheDocument();
  });

  it('is unchecked by default', () => {
    render(<Radio label="Option A" name="group" value="a" />);
    expect(screen.getByRole('radio')).not.toBeChecked();
  });

  it('renders checked when defaultChecked', () => {
    render(<Radio label="Option A" name="group" value="a" defaultChecked />);
    expect(screen.getByRole('radio')).toBeChecked();
  });

  it('calls onChange when clicked', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Radio label="Click me" name="group" value="a" onChange={onChange} />);
    await user.click(screen.getByLabelText('Click me'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('renders description text', () => {
    render(<Radio label="Premium" description="Includes all features" name="plan" value="premium" />);
    expect(screen.getByText('Includes all features')).toBeInTheDocument();
  });

  it('renders error message', () => {
    render(<Radio label="Required" name="group" value="a" error="Select an option" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Select an option');
  });

  it('is disabled when disabled prop is set', () => {
    render(<Radio label="Disabled" name="group" value="a" disabled />);
    expect(screen.getByRole('radio')).toBeDisabled();
  });

  it('sets aria-invalid when error is present', () => {
    render(<Radio label="Invalid" name="group" value="a" error="Required" />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-invalid', 'true');
  });

  it('links description via aria-describedby', () => {
    render(<Radio label="Plan" description="Monthly billing" name="plan" value="monthly" />);
    const radio = screen.getByRole('radio');
    const descId = radio.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)).toHaveTextContent('Monthly billing');
  });
});

describe('RadioGroup', () => {
  it('renders children with radiogroup role', () => {
    render(
      <RadioGroup label="Plan" name="plan">
        <Radio label="Free" name="plan" value="free" />
        <Radio label="Pro" name="plan" value="pro" />
      </RadioGroup>
    );
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    expect(screen.getByLabelText('Free')).toBeInTheDocument();
    expect(screen.getByLabelText('Pro')).toBeInTheDocument();
  });

  it('renders group legend', () => {
    render(
      <RadioGroup label="Tier" name="tier">
        <Radio label="Basic" name="tier" value="basic" />
      </RadioGroup>
    );
    expect(screen.getByText('Tier')).toBeInTheDocument();
  });

  it('calls onChange with selected value', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <RadioGroup label="Plan" name="plan" onChange={onChange}>
        <Radio label="Free" name="plan" value="free" />
        <Radio label="Pro" name="plan" value="pro" />
      </RadioGroup>
    );
    await user.click(screen.getByLabelText('Pro'));
    expect(onChange).toHaveBeenCalledWith('pro');
  });

  it('renders group error', () => {
    render(
      <RadioGroup label="Plan" name="plan" error="Please select a plan">
        <Radio label="Free" name="plan" value="free" />
      </RadioGroup>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Please select a plan');
  });
});
