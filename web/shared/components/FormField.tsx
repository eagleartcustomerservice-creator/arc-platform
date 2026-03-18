'use client';

import type { ReactNode } from 'react';

// ── Form Field Wrapper ─────────────────────────────────────────────────────

export interface FormFieldProps {
  label: string;
  name: string;
  error?: string;
  touched?: boolean;
  required?: boolean;
  helpText?: string;
  children: ReactNode;
}

export function FormField({ label, name, error, touched, required, helpText, children }: FormFieldProps) {
  const showError = touched && error;
  const errorId = showError ? `${name}-error` : undefined;
  const helpId = helpText && !showError ? `${name}-help` : undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-medium" style={{ color: 'var(--arc-text-2)' }}>
        {label}
        {required && <span className="text-[var(--arc-danger)] ml-0.5" aria-hidden="true">*</span>}
        {required && <span className="sr-only"> (required)</span>}
      </label>
      {children}
      {showError && (
        <p id={errorId} className="text-xs text-[var(--arc-danger)] mt-1" role="alert">{error}</p>
      )}
      {helpText && !showError && (
        <p id={helpId} className="text-xs mt-1" style={{ color: 'var(--arc-text-3)' }}>{helpText}</p>
      )}
    </div>
  );
}

// ── Text Input ──────────────────────────────────────────────────────────────

export interface TextInputProps {
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  type?: 'text' | 'email' | 'password' | 'number' | 'url' | 'tel' | 'search';
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  autoComplete?: string;
  className?: string;
}

export function TextInput({
  name, value, onChange, onBlur, type = 'text',
  placeholder, disabled, error, autoComplete, className = '',
}: TextInputProps) {
  return (
    <input
      id={name}
      name={name}
      type={type}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      placeholder={placeholder}
      disabled={disabled}
      autoComplete={autoComplete}
      aria-invalid={error || undefined}
      aria-describedby={error ? `${name}-error` : undefined}
      className={`
        w-full px-3 py-2 text-sm rounded-[var(--arc-radius-small)]
        border transition-colors
        bg-[var(--arc-bg-3)]
        ${error
          ? 'border-[var(--arc-danger)] focus:ring-[var(--arc-danger)]/20'
          : 'border-[var(--arc-border-1)] focus:border-[var(--arc-gold-1)] focus:ring-[var(--arc-gold-1)]/20'
        }
        focus:outline-none focus:ring-2
        disabled:opacity-50 disabled:cursor-not-allowed
        placeholder:text-[var(--arc-text-3)]
        ${className}
      `}
      style={{ color: 'var(--arc-text-1)' }}
    />
  );
}

// ── Textarea ────────────────────────────────────────────────────────────────

export interface TextareaProps {
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onBlur: () => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  rows?: number;
}

export function Textarea({
  name, value, onChange, onBlur,
  placeholder, disabled, error, rows = 4,
}: TextareaProps) {
  return (
    <textarea
      id={name}
      name={name}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      placeholder={placeholder}
      disabled={disabled}
      rows={rows}
      aria-invalid={error || undefined}
      aria-describedby={error ? `${name}-error` : undefined}
      className={`
        w-full px-3 py-2 text-sm rounded-[var(--arc-radius-small)]
        border transition-colors resize-none
        bg-[var(--arc-bg-3)]
        ${error
          ? 'border-[var(--arc-danger)] focus:ring-[var(--arc-danger)]/20'
          : 'border-[var(--arc-border-1)] focus:border-[var(--arc-gold-1)] focus:ring-[var(--arc-gold-1)]/20'
        }
        focus:outline-none focus:ring-2
        disabled:opacity-50 disabled:cursor-not-allowed
        placeholder:text-[var(--arc-text-3)]
      `}
      style={{ color: 'var(--arc-text-1)' }}
    />
  );
}

// ── Select ──────────────────────────────────────────────────────────────────

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onBlur: () => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
}

export function Select({
  name, value, onChange, onBlur, options,
  placeholder, disabled, error,
}: SelectProps) {
  return (
    <select
      id={name}
      name={name}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      disabled={disabled}
      aria-invalid={error || undefined}
      aria-describedby={error ? `${name}-error` : undefined}
      className={`
        w-full px-3 py-2 text-sm rounded-[var(--arc-radius-small)]
        border transition-colors appearance-none
        bg-[var(--arc-bg-3)]
        ${error
          ? 'border-[var(--arc-danger)] focus:ring-[var(--arc-danger)]/20'
          : 'border-[var(--arc-border-1)] focus:border-[var(--arc-gold-1)] focus:ring-[var(--arc-gold-1)]/20'
        }
        focus:outline-none focus:ring-2
        disabled:opacity-50 disabled:cursor-not-allowed
      `}
      style={{ color: value ? 'var(--arc-text-1)' : 'var(--arc-text-3)' }}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(opt => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}
