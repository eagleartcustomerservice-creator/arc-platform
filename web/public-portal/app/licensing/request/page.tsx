'use client';

import { useState, type FormEvent } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const REQUEST_TYPES = [
  { value: 'licensing_inquiry', label: 'General Licensing Inquiry' },
  { value: 'catalog_access', label: 'Catalog Access Request' },
  { value: 'custom_rights', label: 'Custom Rights Package' },
  { value: 'bulk_licensing', label: 'Bulk Licensing' },
  { value: 'institution_onboard', label: 'Institution Onboarding' },
  { value: 'partnership', label: 'Partnership Inquiry' },
];

const ORG_TYPES = [
  { value: 'museum', label: 'Museum / Gallery' },
  { value: 'university', label: 'University / Education' },
  { value: 'publisher', label: 'Publisher' },
  { value: 'brand', label: 'Brand / Agency' },
  { value: 'production_studio', label: 'Production Studio' },
  { value: 'corporate_art_program', label: 'Corporate Art Program' },
  { value: 'other', label: 'Other' },
];

export default function LicensingRequestPage() {
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    organization: '',
    org_type: '',
    website: '',
    request_type: 'licensing_inquiry',
    description: '',
    budget_range: '',
    timeline: '',
  });

  function update(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.contact_name || !form.contact_email) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_URL}/portal/licensing/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data.ok) {
        setSubmitted(true);
      } else {
        setError(data.error || 'Failed to submit request');
      }
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 lg:px-8 text-center">
        <div className="w-16 h-16 rounded-full bg-arc-success-dim border border-arc-success/30 flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8 text-[#2D8A5E]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold font-display text-arc-text-1 mb-3">Request Submitted</h1>
        <p className="text-base text-arc-text-2 mb-8">
          Thank you for your interest in ARC licensing. Our team will review your request
          and respond within 48 hours with next steps and catalog access.
        </p>
        <a href="/" className="inline-flex items-center px-6 py-2.5 text-sm font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">
          Return Home
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="text-center mb-12">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">Licensing Request</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">
          Request Licensing Access
        </h1>
        <p className="mt-4 text-base text-arc-text-2 max-w-lg mx-auto">
          Tell us about your organization and licensing needs. We'll get back to you
          within 48 hours with catalog access and a custom proposal.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 space-y-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Contact Information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Full Name *</label>
              <input type="text" required value={form.contact_name} onChange={(e) => update('contact_name', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Jane Smith" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Email Address *</label>
              <input type="email" required value={form.contact_email} onChange={(e) => update('contact_email', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="jane@museum.org" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Phone</label>
              <input type="tel" value={form.contact_phone} onChange={(e) => update('contact_phone', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="+1 (555) 123-4567" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Website</label>
              <input type="url" value={form.website} onChange={(e) => update('website', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="https://museum.org" />
            </div>
          </div>
        </div>

        <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 space-y-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Organization</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Organization Name</label>
              <input type="text" value={form.organization} onChange={(e) => update('organization', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Metropolitan Museum" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Organization Type</label>
              <select value={form.org_type} onChange={(e) => update('org_type', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
                <option value="">Select type...</option>
                {ORG_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 space-y-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Licensing Details</h2>
          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Request Type *</label>
            <select value={form.request_type} onChange={(e) => update('request_type', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
              {REQUEST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Description</label>
            <textarea rows={4} value={form.description} onChange={(e) => update('description', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors resize-none" placeholder="Tell us about your licensing needs, specific artists or works you're interested in, and your intended use..." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Budget Range</label>
              <select value={form.budget_range} onChange={(e) => update('budget_range', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
                <option value="">Select range...</option>
                <option value="under_5k">Under $5,000</option>
                <option value="5k_25k">$5,000 — $25,000</option>
                <option value="25k_100k">$25,000 — $100,000</option>
                <option value="100k_plus">$100,000+</option>
                <option value="enterprise">Enterprise (custom)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Timeline</label>
              <select value={form.timeline} onChange={(e) => update('timeline', e.target.value)} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
                <option value="">Select timeline...</option>
                <option value="immediate">Immediate (this week)</option>
                <option value="1_month">Within 1 month</option>
                <option value="3_months">Within 3 months</option>
                <option value="6_months">Within 6 months</option>
                <option value="exploring">Just exploring</option>
              </select>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-[var(--arc-shadow-gold-glow)]"
        >
          {loading ? 'Submitting...' : 'Submit Request'}
        </button>
      </form>
    </div>
  );
}
