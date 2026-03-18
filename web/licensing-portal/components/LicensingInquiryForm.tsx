'use client';

import { useState } from 'react';
import { request } from '@arc/shared/lib/api-client';

/**
 * Lead capture form — sends inquiry via POST /portal/licensing/request.
 */
export function LicensingInquiryForm() {
  const [form, setForm] = useState({
    contact_name: '',
    contact_email: '',
    organization: '',
    request_type: 'PRINT',
    message: '',
  });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      await request('/portal/licensing/request', { method: 'POST', body: form });
      setStatus('sent');
      setForm({ contact_name: '', contact_email: '', organization: '', request_type: 'PRINT', message: '' });
    } catch {
      setStatus('error');
    }
  };

  const update = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  if (status === 'sent') {
    return (
      <div className="text-center py-12">
        <div className="w-14 h-14 rounded-full bg-arc-success/10 border border-arc-success/30 flex items-center justify-center mx-auto mb-4">
          <svg className="w-7 h-7 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="text-lg font-semibold text-arc-text-1 mb-2">Inquiry Submitted</h3>
        <p className="text-sm text-arc-text-2">
          Our licensing team will review your request and reach out within 2 business days.
        </p>
        <button
          onClick={() => setStatus('idle')}
          className="mt-4 text-sm text-arc-purple-1 hover:underline"
        >
          Submit another inquiry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1">Name</label>
          <input
            type="text"
            value={form.contact_name}
            onChange={(e) => update('contact_name', e.target.value)}
            required
            className="w-full px-3 py-2 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-purple-border"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1">Email</label>
          <input
            type="email"
            value={form.contact_email}
            onChange={(e) => update('contact_email', e.target.value)}
            required
            className="w-full px-3 py-2 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-purple-border"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1">Organization</label>
          <input
            type="text"
            value={form.organization}
            onChange={(e) => update('organization', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-purple-border"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1">License Type</label>
          <select
            value={form.request_type}
            onChange={(e) => update('request_type', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:outline-none focus:border-arc-purple-border"
          >
            <option value="PRINT">Print &mdash; Physical reproduction</option>
            <option value="DISPLAY">Display &mdash; Exhibition rights</option>
            <option value="COMMERCIAL">Commercial &mdash; Commercial use</option>
            <option value="EDITORIAL">Editorial &mdash; Publication rights</option>
            <option value="DIGITAL">Digital &mdash; Digital distribution</option>
          </select>
        </div>
      </div>
      <div>
        <label className="block text-xs font-medium text-arc-text-2 mb-1">Message</label>
        <textarea
          value={form.message}
          onChange={(e) => update('message', e.target.value)}
          rows={4}
          placeholder="Tell us about your licensing needs..."
          className="w-full px-3 py-2 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-purple-border resize-none"
        />
      </div>
      {status === 'error' && (
        <p className="text-xs text-arc-danger">Failed to submit. Please try again.</p>
      )}
      <button
        type="submit"
        disabled={status === 'sending'}
        className="w-full px-6 py-2.5 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
      >
        {status === 'sending' ? 'Submitting...' : 'Submit Licensing Inquiry'}
      </button>
    </form>
  );
}
