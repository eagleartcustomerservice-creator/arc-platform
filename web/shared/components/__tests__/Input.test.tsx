import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Input } from '../Input';

describe('Input', () => {
  it('renders an input element', () => {
    render(<Input />);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('renders label when provided', () => {
    render(<Input label="Email Address" />);
    expect(screen.getByText('Email Address')).toBeInTheDocument();
  });

  it('label htmlFor matches input id derived from label', () => {
    render(<Input label="First Name" />);
    const label = screen.getByText('First Name');
    const input = screen.getByRole('textbox');
    expect(label).toHaveAttribute('for', 'first-name');
    expect(input).toHaveAttribute('id', 'first-name');
  });

  it('shows error message when error prop is set', () => {
    render(<Input error="This field is required" />);
    expect(screen.getByText('This field is required')).toBeInTheDocument();
  });

  it('applies danger border class when error is present', () => {
    const { container } = render(<Input error="Invalid" />);
    const input = container.querySelector('input');
    expect(input?.className).toContain('border-arc-danger');
  });

  it('shows hint when hint prop is set and no error', () => {
    render(<Input hint="Enter your email" />);
    expect(screen.getByText('Enter your email')).toBeInTheDocument();
  });

  it('error takes priority over hint', () => {
    render(<Input error="Required" hint="Enter your email" />);
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.queryByText('Enter your email')).not.toBeInTheDocument();
  });

  it('disabled state applies', () => {
    render(<Input disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('forwards ref to input element', () => {
    const ref = { current: null as HTMLInputElement | null };
    render(<Input ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });

  it('applies custom className', () => {
    const { container } = render(<Input className="mt-4" />);
    const input = container.querySelector('input');
    expect(input?.className).toContain('mt-4');
  });

  it('placeholder works', () => {
    render(<Input placeholder="Type here..." />);
    expect(screen.getByPlaceholderText('Type here...')).toBeInTheDocument();
  });

  it('uses explicit id prop over label-derived id', () => {
    render(<Input label="Username" id="custom-id" />);
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('id', 'custom-id');
    expect(screen.getByText('Username')).toHaveAttribute('for', 'custom-id');
  });

  it('has displayName set to Input', () => {
    expect(Input.displayName).toBe('Input');
  });

  it('calls onChange when user types', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Input onChange={onChange} />);
    await user.type(screen.getByRole('textbox'), 'hello');
    expect(onChange).toHaveBeenCalled();
  });
});
