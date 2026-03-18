import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormField, TextInput, Textarea, Select } from '../FormField';

// ── FormField ────────────────────────────────────────────────────────────────

describe('FormField', () => {
  it('renders label with htmlFor and children', () => {
    render(
      <FormField label="Email" name="email">
        <input id="email" />
      </FormField>,
    );

    const label = screen.getByText('Email');
    expect(label).toBeInTheDocument();
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveAttribute('for', 'email');
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('shows a red asterisk when required', () => {
    render(
      <FormField label="Name" name="name" required>
        <input id="name" />
      </FormField>,
    );

    expect(screen.getByText('*')).toBeInTheDocument();
  });

  it('does not show asterisk when not required', () => {
    render(
      <FormField label="Name" name="name">
        <input id="name" />
      </FormField>,
    );

    expect(screen.queryByText('*')).not.toBeInTheDocument();
  });

  it('shows error only when touched=true and error is provided', () => {
    render(
      <FormField label="Email" name="email" touched error="Required field">
        <input id="email" />
      </FormField>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Required field');
  });

  it('does not show error when touched=false', () => {
    render(
      <FormField label="Email" name="email" touched={false} error="Required field">
        <input id="email" />
      </FormField>,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Required field')).not.toBeInTheDocument();
  });

  it('does not show error when error is undefined even if touched', () => {
    render(
      <FormField label="Email" name="email" touched>
        <input id="email" />
      </FormField>,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows helpText when no error is visible', () => {
    render(
      <FormField label="Email" name="email" helpText="We will not share your email">
        <input id="email" />
      </FormField>,
    );

    expect(screen.getByText('We will not share your email')).toBeInTheDocument();
  });

  it('shows helpText when error exists but touched is false', () => {
    render(
      <FormField label="Email" name="email" touched={false} error="Required" helpText="Enter your email">
        <input id="email" />
      </FormField>,
    );

    expect(screen.getByText('Enter your email')).toBeInTheDocument();
    expect(screen.queryByText('Required')).not.toBeInTheDocument();
  });

  it('error takes priority over helpText when both present and touched', () => {
    render(
      <FormField label="Email" name="email" touched error="Invalid email" helpText="Enter your email">
        <input id="email" />
      </FormField>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email');
    expect(screen.queryByText('Enter your email')).not.toBeInTheDocument();
  });

  it('error element has role="alert"', () => {
    render(
      <FormField label="Email" name="email" touched error="Bad input">
        <input id="email" />
      </FormField>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Bad input');
  });
});

// ── TextInput ────────────────────────────────────────────────────────────────

describe('TextInput', () => {
  const defaultProps = {
    name: 'username',
    value: '',
    onChange: vi.fn(),
    onBlur: vi.fn(),
  };

  it('renders input with correct id and name', () => {
    render(<TextInput {...defaultProps} />);

    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('id', 'username');
    expect(input).toHaveAttribute('name', 'username');
  });

  it('renders with the provided value', () => {
    render(<TextInput {...defaultProps} value="alice" />);

    expect(screen.getByRole('textbox')).toHaveValue('alice');
  });

  it('calls onChange when user types', async () => {
    const onChange = vi.fn();
    render(<TextInput {...defaultProps} onChange={onChange} />);

    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), 'a');

    expect(onChange).toHaveBeenCalled();
  });

  it('calls onBlur when input loses focus', async () => {
    const onBlur = vi.fn();
    render(<TextInput {...defaultProps} onBlur={onBlur} />);

    const user = userEvent.setup();
    const input = screen.getByRole('textbox');
    await user.click(input);
    await user.tab();

    expect(onBlur).toHaveBeenCalled();
  });

  it('renders with the specified type', () => {
    render(<TextInput {...defaultProps} type="email" />);

    expect(screen.getByRole('textbox')).toHaveAttribute('type', 'email');
  });

  it('renders as disabled', () => {
    render(<TextInput {...defaultProps} disabled />);

    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('renders with placeholder', () => {
    render(<TextInput {...defaultProps} placeholder="Enter username" />);

    expect(screen.getByPlaceholderText('Enter username')).toBeInTheDocument();
  });
});

// ── Textarea ─────────────────────────────────────────────────────────────────

describe('Textarea', () => {
  const defaultProps = {
    name: 'bio',
    value: '',
    onChange: vi.fn(),
    onBlur: vi.fn(),
  };

  it('renders textarea with correct id and name', () => {
    render(<Textarea {...defaultProps} />);

    const textarea = screen.getByRole('textbox');
    expect(textarea).toHaveAttribute('id', 'bio');
    expect(textarea).toHaveAttribute('name', 'bio');
    expect(textarea.tagName).toBe('TEXTAREA');
  });

  it('renders with default rows=4', () => {
    render(<Textarea {...defaultProps} />);

    expect(screen.getByRole('textbox')).toHaveAttribute('rows', '4');
  });

  it('renders with custom rows', () => {
    render(<Textarea {...defaultProps} rows={8} />);

    expect(screen.getByRole('textbox')).toHaveAttribute('rows', '8');
  });

  it('renders as disabled', () => {
    render(<Textarea {...defaultProps} disabled />);

    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('calls onChange when user types', async () => {
    const onChange = vi.fn();
    render(<Textarea {...defaultProps} onChange={onChange} />);

    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), 'hello');

    expect(onChange).toHaveBeenCalled();
  });
});

// ── Select ───────────────────────────────────────────────────────────────────

describe('Select', () => {
  const options = [
    { value: 'us', label: 'United States' },
    { value: 'ca', label: 'Canada' },
    { value: 'uk', label: 'United Kingdom' },
  ];

  const defaultProps = {
    name: 'country',
    value: '',
    onChange: vi.fn(),
    onBlur: vi.fn(),
    options,
  };

  it('renders select with correct id and name', () => {
    render(<Select {...defaultProps} />);

    const select = screen.getByRole('combobox');
    expect(select).toHaveAttribute('id', 'country');
    expect(select).toHaveAttribute('name', 'country');
  });

  it('renders all provided options', () => {
    render(<Select {...defaultProps} />);

    expect(screen.getByText('United States')).toBeInTheDocument();
    expect(screen.getByText('Canada')).toBeInTheDocument();
    expect(screen.getByText('United Kingdom')).toBeInTheDocument();
  });

  it('renders placeholder as first empty option', () => {
    render(<Select {...defaultProps} placeholder="Select a country" />);

    const placeholderOption = screen.getByText('Select a country');
    expect(placeholderOption).toBeInTheDocument();
    expect(placeholderOption.tagName).toBe('OPTION');
    expect(placeholderOption).toHaveValue('');
  });

  it('does not render placeholder option when none provided', () => {
    render(<Select {...defaultProps} />);

    const allOptions = screen.getAllByRole('option');
    expect(allOptions).toHaveLength(3);
  });

  it('renders as disabled', () => {
    render(<Select {...defaultProps} disabled />);

    expect(screen.getByRole('combobox')).toBeDisabled();
  });

  it('calls onChange when selection changes', async () => {
    const onChange = vi.fn();
    render(<Select {...defaultProps} onChange={onChange} placeholder="Pick one" />);

    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole('combobox'), 'ca');

    expect(onChange).toHaveBeenCalled();
  });
});
