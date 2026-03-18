import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useForm, v } from '../useForm';
import type { FormSchema } from '../useForm';

interface TestForm {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

const initial: TestForm = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
};

const schema: FormSchema<TestForm> = {
  name: [v.required(), v.minLength(2)],
  email: [v.required(), v.email()],
  password: [v.required(), v.minLength(8)],
  confirmPassword: [v.required(), v.matches('password')],
};

// ─── Validator DSL (v) ────────────────────────────────────────────────────────

describe('v validators', () => {
  it('v.required rejects empty string', () => {
    const rule = v.required('Name is required');
    expect(rule.validate('', {})).toBe('Name is required');
    expect(rule.validate('  ', {})).toBe('Name is required');
  });

  it('v.required accepts non-empty string', () => {
    const rule = v.required();
    expect(rule.validate('hello', {})).toBeNull();
  });

  it('v.email rejects invalid email', () => {
    const rule = v.email();
    expect(rule.validate('not-an-email', {})).toBe('Invalid email');
    expect(rule.validate('missing@', {})).toBe('Invalid email');
  });

  it('v.email accepts valid email', () => {
    const rule = v.email();
    expect(rule.validate('user@example.com', {})).toBeNull();
  });

  it('v.email allows empty string (not required)', () => {
    const rule = v.email();
    expect(rule.validate('', {})).toBeNull();
  });

  it('v.minLength rejects short string', () => {
    const rule = v.minLength(3);
    expect(rule.validate('ab', {})).toBe('Must be at least 3 characters');
  });

  it('v.minLength accepts long enough string', () => {
    const rule = v.minLength(3);
    expect(rule.validate('abc', {})).toBeNull();
  });

  it('v.maxLength rejects long string', () => {
    const rule = v.maxLength(5);
    expect(rule.validate('toolong', {})).toBe('Must be at most 5 characters');
  });

  it('v.maxLength accepts short enough string', () => {
    const rule = v.maxLength(5);
    expect(rule.validate('ok', {})).toBeNull();
  });

  it('v.pattern rejects non-matching string', () => {
    const rule = v.pattern(/^\d+$/, 'Numbers only');
    expect(rule.validate('abc', {})).toBe('Numbers only');
  });

  it('v.pattern accepts matching string', () => {
    const rule = v.pattern(/^\d+$/, 'Numbers only');
    expect(rule.validate('123', {})).toBeNull();
  });

  it('v.url rejects invalid URL', () => {
    const rule = v.url();
    expect(rule.validate('not-a-url', {})).toBe('Invalid URL');
  });

  it('v.url accepts valid URL', () => {
    const rule = v.url();
    expect(rule.validate('https://example.com', {})).toBeNull();
  });

  it('v.uuid rejects invalid UUID', () => {
    const rule = v.uuid();
    expect(rule.validate('not-a-uuid', {})).toBe('Invalid ID format');
  });

  it('v.uuid accepts valid UUID', () => {
    const rule = v.uuid();
    expect(rule.validate('550e8400-e29b-41d4-a716-446655440000', {})).toBeNull();
  });

  it('v.numberRange rejects out-of-range', () => {
    const rule = v.numberRange(1, 100);
    expect(rule.validate('0', {})).toBe('Must be between 1 and 100');
    expect(rule.validate('101', {})).toBe('Must be between 1 and 100');
  });

  it('v.numberRange rejects non-numeric', () => {
    const rule = v.numberRange(1, 100);
    expect(rule.validate('abc', {})).toBe('Must be a number');
  });

  it('v.numberRange accepts in-range', () => {
    const rule = v.numberRange(1, 100);
    expect(rule.validate('50', {})).toBeNull();
  });

  it('v.matches rejects mismatched fields', () => {
    const rule = v.matches('password');
    expect(rule.validate('abc', { password: 'xyz' })).toBe('Fields must match');
  });

  it('v.matches accepts matched fields', () => {
    const rule = v.matches('password');
    expect(rule.validate('abc', { password: 'abc' })).toBeNull();
  });

  it('v.custom runs arbitrary validation', () => {
    const rule = v.custom<string>((val) => (val === 'bad' ? 'Cannot be bad' : null));
    expect(rule.validate('bad', {})).toBe('Cannot be bad');
    expect(rule.validate('good', {})).toBeNull();
  });
});

// ─── useForm hook ─────────────────────────────────────────────────────────────

describe('useForm', () => {
  it('initial values match provided state', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    expect(result.current.values).toEqual(initial);
    expect(result.current.errors).toEqual({});
    expect(result.current.touched).toEqual({});
    expect(result.current.isValid).toBe(true); // no errors yet
    expect(result.current.isDirty).toBe(false);
    expect(result.current.isSubmitting).toBe(false);
  });

  it('setValue updates a single field', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setValue('name', 'Alice');
    });

    expect(result.current.values.name).toBe('Alice');
  });

  it('setValues updates multiple fields at once', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setValues({ name: 'Bob', email: 'bob@example.com' });
    });

    expect(result.current.values.name).toBe('Bob');
    expect(result.current.values.email).toBe('bob@example.com');
  });

  it('isDirty becomes true after change', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    expect(result.current.isDirty).toBe(false);

    act(() => {
      result.current.setValue('name', 'Changed');
    });

    expect(result.current.isDirty).toBe(true);
  });

  it('setTouched marks a field as touched and validates on blur', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setTouched('email');
    });

    expect(result.current.touched.email).toBe(true);
    // email is empty → required error
    expect(result.current.errors.email).toBe('Required');
  });

  it('validateAll touches all schema fields and returns false when invalid', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    let valid: boolean;
    act(() => {
      valid = result.current.validateAll();
    });

    expect(valid!).toBe(false);
    expect(result.current.touched.name).toBe(true);
    expect(result.current.touched.email).toBe(true);
    expect(result.current.touched.password).toBe(true);
    expect(result.current.touched.confirmPassword).toBe(true);
    expect(result.current.errors.name).toBe('Required');
    expect(result.current.errors.email).toBe('Required');
  });

  it('validateAll returns true when form is valid', () => {
    const { result } = renderHook(() =>
      useForm(
        { name: 'Alice', email: 'alice@example.com', password: 'Str0ngP@ss', confirmPassword: 'Str0ngP@ss' },
        schema
      )
    );

    let valid: boolean;
    act(() => {
      valid = result.current.validateAll();
    });

    expect(valid!).toBe(true);
    expect(result.current.isValid).toBe(true);
  });

  it('handleSubmit blocks when invalid', async () => {
    const onValid = vi.fn();
    const { result } = renderHook(() => useForm(initial, schema));

    await act(async () => {
      const submit = result.current.handleSubmit(onValid);
      await submit();
    });

    expect(onValid).not.toHaveBeenCalled();
  });

  it('handleSubmit calls onValid when form is valid', async () => {
    const validValues = {
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Str0ngP@ss',
      confirmPassword: 'Str0ngP@ss',
    };
    const onValid = vi.fn();
    const { result } = renderHook(() => useForm(validValues, schema));

    await act(async () => {
      const submit = result.current.handleSubmit(onValid);
      await submit();
    });

    expect(onValid).toHaveBeenCalledWith(validValues);
  });

  it('handleSubmit prevents default on form event', async () => {
    const validValues = { name: 'Alice', email: 'alice@example.com', password: 'Str0ngP@ss', confirmPassword: 'Str0ngP@ss' };
    const { result } = renderHook(() => useForm(validValues, schema));
    const preventDefault = vi.fn();

    await act(async () => {
      const submit = result.current.handleSubmit(vi.fn());
      await submit({ preventDefault } as any);
    });

    expect(preventDefault).toHaveBeenCalled();
  });

  it('register returns name/value/onChange/onBlur', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    const registered = result.current.register('name');

    expect(registered.name).toBe('name');
    expect(registered.value).toBe('');
    expect(typeof registered.onChange).toBe('function');
    expect(typeof registered.onBlur).toBe('function');
  });

  it('register onChange updates value', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      const reg = result.current.register('name');
      reg.onChange({ target: { value: 'Bob' } } as any);
    });

    expect(result.current.values.name).toBe('Bob');
  });

  it('reset restores initial values and clears errors/touched', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setValue('name', 'Changed');
      result.current.setTouched('email');
    });

    expect(result.current.isDirty).toBe(true);
    expect(result.current.touched.email).toBe(true);

    act(() => {
      result.current.reset();
    });

    expect(result.current.values).toEqual(initial);
    expect(result.current.errors).toEqual({});
    expect(result.current.touched).toEqual({});
    expect(result.current.isDirty).toBe(false);
  });

  it('reset with partial values merges with initial', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.reset({ name: 'Preset' });
    });

    expect(result.current.values.name).toBe('Preset');
    expect(result.current.values.email).toBe(''); // from initial
  });

  it('setError sets a specific field error', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setError('name', 'Server rejected');
    });

    expect(result.current.errors.name).toBe('Server rejected');
    expect(result.current.isValid).toBe(false);
  });

  it('clearErrors removes all errors', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    act(() => {
      result.current.setError('name', 'Bad');
      result.current.setError('email', 'Bad');
    });

    expect(Object.keys(result.current.errors).length).toBe(2);

    act(() => {
      result.current.clearErrors();
    });

    expect(result.current.errors).toEqual({});
    expect(result.current.isValid).toBe(true);
  });

  it('validates on change when field is already touched', () => {
    const { result } = renderHook(() => useForm(initial, schema));

    // Touch name (triggers validation, sets error for empty)
    act(() => {
      result.current.setTouched('name');
    });
    expect(result.current.errors.name).toBe('Required');

    // Now set a valid value → error should clear
    act(() => {
      result.current.setValue('name', 'Alice');
    });
    expect(result.current.errors.name).toBeUndefined();
  });

  it('works without schema (no validation)', () => {
    const { result } = renderHook(() => useForm({ name: '' }));

    act(() => {
      result.current.setValue('name', 'Test');
    });

    expect(result.current.values.name).toBe('Test');
    expect(result.current.isValid).toBe(true);

    let valid: boolean;
    act(() => {
      valid = result.current.validateAll();
    });
    expect(valid!).toBe(true);
  });
});
