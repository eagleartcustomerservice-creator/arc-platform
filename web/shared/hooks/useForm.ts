'use client';

import { useCallback, useRef, useState } from 'react';

// ── Schema DSL ─────────────────────────────────────────────────────────────

export type ValidationRule<T = any> = {
  validate: (value: T, allValues: Record<string, any>) => string | null;
};

/** String validator builder */
export const v = {
  required: (msg = 'Required'): ValidationRule<string> => ({
    validate: (val) => (!val || !val.trim()) ? msg : null,
  }),

  minLength: (min: number, msg?: string): ValidationRule<string> => ({
    validate: (val) => (val && val.length < min) ? (msg || `Must be at least ${min} characters`) : null,
  }),

  maxLength: (max: number, msg?: string): ValidationRule<string> => ({
    validate: (val) => (val && val.length > max) ? (msg || `Must be at most ${max} characters`) : null,
  }),

  email: (msg = 'Invalid email'): ValidationRule<string> => ({
    validate: (val) => (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) ? msg : null,
  }),

  pattern: (regex: RegExp, msg = 'Invalid format'): ValidationRule<string> => ({
    validate: (val) => (val && !regex.test(val)) ? msg : null,
  }),

  url: (msg = 'Invalid URL'): ValidationRule<string> => ({
    validate: (val) => {
      if (!val) return null;
      try { new URL(val); return null; } catch { return msg; }
    },
  }),

  uuid: (msg = 'Invalid ID format'): ValidationRule<string> => ({
    validate: (val) => (val && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)) ? msg : null,
  }),

  /** Number range (works on string input by parsing) */
  numberRange: (min: number, max: number, msg?: string): ValidationRule<string> => ({
    validate: (val) => {
      if (!val) return null;
      const n = parseFloat(val);
      if (isNaN(n)) return 'Must be a number';
      if (n < min || n > max) return msg || `Must be between ${min} and ${max}`;
      return null;
    },
  }),

  /** Custom validation */
  custom: <T = any>(fn: (value: T, allValues: Record<string, any>) => string | null): ValidationRule<T> => ({
    validate: fn,
  }),

  /** Matches another field */
  matches: (otherField: string, msg = 'Fields must match'): ValidationRule<string> => ({
    validate: (val, all) => (val !== all[otherField]) ? msg : null,
  }),
};

// ── Schema Type ────────────────────────────────────────────────────────────

export type FormSchema<T extends Record<string, any>> = {
  [K in keyof T]?: ValidationRule<T[K]>[];
};

// ── Hook ───────────────────────────────────────────────────────────────────

export interface UseFormReturn<T extends Record<string, any>> {
  values: T;
  errors: Partial<Record<keyof T, string>>;
  touched: Partial<Record<keyof T, boolean>>;
  isValid: boolean;
  isDirty: boolean;
  isSubmitting: boolean;

  /** Set a single field value */
  setValue: (field: keyof T, value: T[keyof T]) => void;
  /** Set multiple values at once */
  setValues: (values: Partial<T>) => void;
  /** Mark field as touched (blur) */
  setTouched: (field: keyof T) => void;
  /** Get onChange handler for input */
  register: (field: keyof T) => {
    name: string;
    value: string;
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
    onBlur: () => void;
  };
  /** Reset form to initial values */
  reset: (newValues?: Partial<T>) => void;
  /** Validate all fields and return true if valid */
  validateAll: () => boolean;
  /** Submit handler wrapper */
  handleSubmit: (onValid: (values: T) => Promise<void> | void) => (e?: React.FormEvent) => Promise<void>;
  /** Set a specific error */
  setError: (field: keyof T, message: string) => void;
  /** Clear errors */
  clearErrors: () => void;
}

export function useForm<T extends Record<string, any>>(
  initialValues: T,
  schema?: FormSchema<T>,
): UseFormReturn<T> {
  const [values, setValuesState] = useState<T>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const [touched, setTouchedState] = useState<Partial<Record<keyof T, boolean>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const initialRef = useRef(initialValues);

  // ── Validate single field ──────────────────────────────────────────────
  const validateField = useCallback((field: keyof T, value: any, allValues: Record<string, any>): string | null => {
    if (!schema || !schema[field]) return null;
    for (const rule of schema[field]!) {
      const error = rule.validate(value, allValues);
      if (error) return error;
    }
    return null;
  }, [schema]);

  // ── Validate all fields ────────────────────────────────────────────────
  const validateAll = useCallback((): boolean => {
    if (!schema) return true;
    const newErrors: Partial<Record<keyof T, string>> = {};
    const allTouched: Partial<Record<keyof T, boolean>> = {};
    let valid = true;

    for (const field of Object.keys(schema) as (keyof T)[]) {
      allTouched[field] = true;
      const error = validateField(field, values[field], values);
      if (error) {
        newErrors[field] = error;
        valid = false;
      }
    }

    setErrors(newErrors);
    setTouchedState(prev => ({ ...prev, ...allTouched }));
    return valid;
  }, [schema, values, validateField]);

  // ── Set single value ───────────────────────────────────────────────────
  const setValue = useCallback((field: keyof T, value: T[keyof T]) => {
    setValuesState(prev => {
      const next = { ...prev, [field]: value };
      // Validate on change if field is already touched
      if (schema && schema[field]) {
        const error = validateField(field, value, next);
        setErrors(prevErr => {
          if (error) return { ...prevErr, [field]: error };
          const { [field]: _, ...rest } = prevErr as any;
          return rest;
        });
      }
      return next;
    });
  }, [schema, validateField]);

  // ── Set multiple values ────────────────────────────────────────────────
  const setValues = useCallback((partial: Partial<T>) => {
    setValuesState(prev => ({ ...prev, ...partial }));
  }, []);

  // ── Mark as touched (blur) ─────────────────────────────────────────────
  const setTouched = useCallback((field: keyof T) => {
    setTouchedState(prev => ({ ...prev, [field]: true }));
    // Validate on blur
    if (schema && schema[field]) {
      const error = validateField(field, values[field], values);
      setErrors(prev => {
        if (error) return { ...prev, [field]: error };
        const { [field]: _, ...rest } = prev as any;
        return rest;
      });
    }
  }, [schema, values, validateField]);

  // ── Register input ─────────────────────────────────────────────────────
  const register = useCallback((field: keyof T) => ({
    name: field as string,
    value: String(values[field] ?? ''),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setValue(field, e.target.value as any);
    },
    onBlur: () => setTouched(field),
  }), [values, setValue, setTouched]);

  // ── Reset ──────────────────────────────────────────────────────────────
  const reset = useCallback((newValues?: Partial<T>) => {
    setValuesState(newValues ? { ...initialRef.current, ...newValues } : initialRef.current);
    setErrors({});
    setTouchedState({});
  }, []);

  // ── Submit handler ─────────────────────────────────────────────────────
  const handleSubmit = useCallback((onValid: (values: T) => Promise<void> | void) => {
    return async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const valid = validateAll();
      if (!valid) return;

      setIsSubmitting(true);
      try {
        await onValid(values);
      } finally {
        setIsSubmitting(false);
      }
    };
  }, [values, validateAll]);

  // ── Set specific error ─────────────────────────────────────────────────
  const setError = useCallback((field: keyof T, message: string) => {
    setErrors(prev => ({ ...prev, [field]: message }));
  }, []);

  const clearErrors = useCallback(() => setErrors({}), []);

  // ── Computed ───────────────────────────────────────────────────────────
  const isValid = Object.keys(errors).length === 0;
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialRef.current);

  return {
    values, errors, touched, isValid, isDirty, isSubmitting,
    setValue, setValues, setTouched, register, reset,
    validateAll, handleSubmit, setError, clearErrors,
  };
}
