import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Checkbox, CheckboxGroup } from '../Checkbox';

describe('Checkbox', () => {
  it('renders with label', () => {
    render(<Checkbox label="Accept terms" />);
    expect(screen.getByLabelText('Accept terms')).toBeInTheDocument();
  });

  it('renders as unchecked by default', () => {
    render(<Checkbox label="Opt in" />);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('renders as checked when defaultChecked', () => {
    render(<Checkbox label="Opt in" defaultChecked />);
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('calls onChange when clicked', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Checkbox label="Click me" onChange={onChange} />);
    await user.click(screen.getByLabelText('Click me'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('toggles checked state', async () => {
    const user = userEvent.setup();
    render(<Checkbox label="Toggle" />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    await user.click(screen.getByLabelText('Toggle'));
    expect(checkbox).toBeChecked();
    await user.click(screen.getByLabelText('Toggle'));
    expect(checkbox).not.toBeChecked();
  });

  it('renders description text', () => {
    render(<Checkbox label="Notify" description="Get email notifications" />);
    expect(screen.getByText('Get email notifications')).toBeInTheDocument();
  });

  it('renders error message', () => {
    render(<Checkbox label="Required" error="This field is required" />);
    expect(screen.getByRole('alert')).toHaveTextContent('This field is required');
  });

  it('is disabled when disabled prop is set', () => {
    render(<Checkbox label="Disabled" disabled />);
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  it('sets aria-invalid when error is present', () => {
    render(<Checkbox label="Invalid" error="Required" />);
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true');
  });

  it('links description via aria-describedby', () => {
    render(<Checkbox label="Notify" description="Daily emails" />);
    const checkbox = screen.getByRole('checkbox');
    const descId = checkbox.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)).toHaveTextContent('Daily emails');
  });

  it('renders small size variant', () => {
    render(<Checkbox label="Small" size="sm" />);
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });
});

describe('CheckboxGroup', () => {
  it('renders children', () => {
    render(
      <CheckboxGroup label="Notifications">
        <Checkbox label="Email" name="email" />
        <Checkbox label="SMS" name="sms" />
      </CheckboxGroup>
    );
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('SMS')).toBeInTheDocument();
  });

  it('renders group error', () => {
    render(
      <CheckboxGroup label="Required" error="Select at least one">
        <Checkbox label="Option A" name="a" />
      </CheckboxGroup>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Select at least one');
  });

  it('renders horizontal orientation', () => {
    const { container } = render(
      <CheckboxGroup orientation="horizontal">
        <Checkbox label="A" name="a" />
        <Checkbox label="B" name="b" />
      </CheckboxGroup>
    );
    const wrapper = container.querySelector('.flex.flex-wrap');
    expect(wrapper).toBeInTheDocument();
  });
});
