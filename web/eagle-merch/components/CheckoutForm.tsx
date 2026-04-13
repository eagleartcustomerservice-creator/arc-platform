'use client';

import { useState, useEffect, forwardRef, type FormEvent } from 'react';

export interface CheckoutFormData {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  country: string;
}

interface Props {
  onSubmit: (data: CheckoutFormData) => void;
  isSubmitting: boolean;
  initialValues?: Partial<CheckoutFormData>;
}

const COUNTRIES = [
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'AU', label: 'Australia' },
  { code: 'DE', label: 'Germany' },
  { code: 'FR', label: 'France' },
  { code: 'JP', label: 'Japan' },
  { code: 'MX', label: 'Mexico' },
];

const INPUT_CLS =
  'rounded-lg border border-arc-border-1 bg-arc-bg-3 text-arc-text-1 px-3 py-2.5 text-sm focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none w-full';
const LABEL_CLS = 'text-sm font-medium text-arc-text-2 mb-1.5';

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export const CheckoutForm = forwardRef<HTMLFormElement, Props>(function CheckoutForm({ onSubmit, isSubmitting, initialValues }, ref) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [zip, setZip] = useState('');
  const [country, setCountry] = useState('US');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Pre-fill from profile when initialValues arrive
  useEffect(() => {
    if (!initialValues) return;
    if (initialValues.name) setName(initialValues.name);
    if (initialValues.email) setEmail(initialValues.email);
    if (initialValues.phone) setPhone(initialValues.phone);
    if (initialValues.address) setAddress(initialValues.address);
    if (initialValues.city) setCity(initialValues.city);
    if (initialValues.state) setState(initialValues.state);
    if (initialValues.zip) setZip(initialValues.zip);
    if (initialValues.country) setCountry(initialValues.country);
  }, [initialValues]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (!name.trim()) errs.name = 'Full name is required';
    if (!email.trim()) errs.email = 'Email is required';
    else if (!validateEmail(email.trim())) errs.email = 'Invalid email format';
    if (!address.trim()) errs.address = 'Street address is required';
    if (!city.trim()) errs.city = 'City is required';
    if (!state.trim()) errs.state = 'State/Province is required';
    if (!zip.trim()) errs.zip = 'ZIP/Postal code is required';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setErrors({});
    onSubmit({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      city: city.trim(),
      state: state.trim(),
      zip: zip.trim(),
      country,
    });
  }

  return (
    <form ref={ref} onSubmit={handleSubmit} className="space-y-4" noValidate>
      {/* Full Name */}
      <div className="flex flex-col">
        <label className={LABEL_CLS}>Full Name *</label>
        <input
          type="text"
          className={INPUT_CLS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jane Doe"
          disabled={isSubmitting}
        />
        {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
      </div>

      {/* Email */}
      <div className="flex flex-col">
        <label className={LABEL_CLS}>Email *</label>
        <input
          type="email"
          className={INPUT_CLS}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@example.com"
          disabled={isSubmitting}
        />
        {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
      </div>

      {/* Phone */}
      <div className="flex flex-col">
        <label className={LABEL_CLS}>Phone (optional)</label>
        <input
          type="tel"
          className={INPUT_CLS}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+1 (555) 000-0000"
          disabled={isSubmitting}
        />
      </div>

      {/* Street Address */}
      <div className="flex flex-col">
        <label className={LABEL_CLS}>Street Address *</label>
        <input
          type="text"
          className={INPUT_CLS}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="123 Main Street"
          disabled={isSubmitting}
        />
        {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
      </div>

      {/* City + State (two-column) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col">
          <label className={LABEL_CLS}>City *</label>
          <input
            type="text"
            className={INPUT_CLS}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="New York"
            disabled={isSubmitting}
          />
          {errors.city && <p className="text-red-500 text-xs mt-1">{errors.city}</p>}
        </div>
        <div className="flex flex-col">
          <label className={LABEL_CLS}>State / Province *</label>
          <input
            type="text"
            className={INPUT_CLS}
            value={state}
            onChange={(e) => setState(e.target.value)}
            placeholder="NY"
            disabled={isSubmitting}
          />
          {errors.state && <p className="text-red-500 text-xs mt-1">{errors.state}</p>}
        </div>
      </div>

      {/* ZIP + Country (two-column) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col">
          <label className={LABEL_CLS}>ZIP / Postal Code *</label>
          <input
            type="text"
            className={INPUT_CLS}
            value={zip}
            onChange={(e) => setZip(e.target.value)}
            placeholder="10001"
            disabled={isSubmitting}
          />
          {errors.zip && <p className="text-red-500 text-xs mt-1">{errors.zip}</p>}
        </div>
        <div className="flex flex-col">
          <label className={LABEL_CLS}>Country</label>
          <select
            className={INPUT_CLS}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            disabled={isSubmitting}
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </form>
  );
});
