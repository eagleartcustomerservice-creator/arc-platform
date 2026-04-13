'use client';

import { useState, useCallback } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const INPUT_CLS =
  'rounded-lg border border-arc-border-1 bg-arc-bg-3 text-arc-text-1 px-3 py-2.5 text-sm focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none w-full';
const LABEL_CLS = 'text-xs text-arc-text-3 uppercase tracking-wider mb-1.5';

interface QuoteRequestFormProps {
  productName: string;
  templateId: string;
  quantity: number;
  designDataUrl?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function QuoteRequestForm({
  productName,
  templateId,
  quantity: initialQuantity,
  designDataUrl,
  onClose,
  onSuccess,
}: QuoteRequestFormProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [orgName, setOrgName] = useState('');
  const [quantity, setQuantity] = useState(initialQuantity);
  const [notes, setNotes] = useState('');
  const [includeDesign, setIncludeDesign] = useState(!!designDataUrl);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;

    setSubmitting(true);
    setError(null);

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${API}/eagle/merch/quotes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          product_name: productName,
          template_id: templateId,
          quantity,
          contact_name: name.trim(),
          contact_email: email.trim(),
          contact_phone: phone.trim() || undefined,
          org_name: orgName.trim() || undefined,
          notes: notes.trim() || undefined,
          design_data_url: includeDesign && designDataUrl ? designDataUrl : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.reason || 'Failed to submit quote request');
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }, [name, email, phone, orgName, quantity, notes, includeDesign, designDataUrl, productName, templateId, onSuccess]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-arc-bg-1 rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 border border-arc-border-1 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl font-bold text-arc-text-1">Request a Quote</h2>
            <p className="text-sm text-arc-text-3 mt-0.5">{productName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors p-1"
            aria-label="Close"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name + Email */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Name *</label>
              <input
                type="text"
                required
                className={INPUT_CLS}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
              />
            </div>
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Email *</label>
              <input
                type="email"
                required
                className={INPUT_CLS}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@company.com"
              />
            </div>
          </div>

          {/* Phone + Org */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Phone</label>
              <input
                type="tel"
                className={INPUT_CLS}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
              />
            </div>
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Organization</label>
              <input
                type="text"
                className={INPUT_CLS}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Company name"
              />
            </div>
          </div>

          {/* Quantity */}
          <div className="flex flex-col">
            <label className={LABEL_CLS}>Quantity</label>
            <input
              type="number"
              min={1}
              className={INPUT_CLS}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
            />
          </div>

          {/* Notes */}
          <div className="flex flex-col">
            <label className={LABEL_CLS}>Notes</label>
            <textarea
              className={`${INPUT_CLS} resize-none`}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional requirements, timeline, special requests..."
            />
          </div>

          {/* Include design */}
          {designDataUrl && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDesign}
                onChange={(e) => setIncludeDesign(e.target.checked)}
                className="w-4 h-4 rounded border-arc-border-1 text-[#f77f00] focus:ring-[#f77f00]"
              />
              <span className="text-sm text-arc-text-2">Include my design with this request</span>
            </label>
          )}

          {/* Error */}
          {error && (
            <p className="text-red-500 text-sm">{error}</p>
          )}

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting || !name.trim() || !email.trim()}
              className="flex-1 px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(247,127,0,0.2)]"
            >
              {submitting && (
                <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {submitting ? 'Submitting...' : 'Submit Quote Request'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-arc-border-2 text-sm font-medium text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
