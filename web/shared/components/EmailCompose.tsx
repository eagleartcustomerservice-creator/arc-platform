'use client';

import { useState } from 'react';
import { Dialog } from './Dialog';
import { RichTextEditor } from './RichTextEditor';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface EmailContact {
  email: string;
  name: string;
  role?: string;
}

export interface EmailComposeDialogProps {
  open: boolean;
  onClose: () => void;
  onSend: (data: { to: string; subject: string; body_html: string }) => Promise<void>;
  contacts?: EmailContact[];
  defaultTo?: string;
  defaultSubject?: string;
  defaultBody?: string;
  entityLabel?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function EmailComposeDialog({
  open,
  onClose,
  onSend,
  contacts = [],
  defaultTo = '',
  defaultSubject = '',
  defaultBody = '',
  entityLabel,
}: EmailComposeDialogProps) {
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [bodyHtml, setBodyHtml] = useState(defaultBody);
  const [showPreview, setShowPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Reset state when dialog opens
  const handleClose = () => {
    if (sending) return;
    setError('');
    setShowPreview(false);
    onClose();
  };

  const handleSend = async () => {
    setError('');
    if (!to.trim()) { setError('Recipient email is required'); return; }
    if (!subject.trim()) { setError('Subject is required'); return; }
    const stripped = bodyHtml.replace(/<[^>]*>/g, '').trim();
    if (!stripped) { setError('Email body cannot be empty'); return; }

    setSending(true);
    try {
      await onSend({ to: to.trim(), subject: subject.trim(), body_html: bodyHtml });
      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  const inputClass =
    'w-full rounded-[var(--arc-radius-small)] border border-[var(--arc-border-1)] bg-[var(--arc-bg-3)] px-3 py-2 text-sm text-[var(--arc-text-1)] placeholder:text-[var(--arc-text-3)] focus:border-[var(--arc-gold-1)] focus:outline-none transition-colors';

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Compose Email"
      description={entityLabel}
      size="lg"
    >
      <div className="space-y-4">
        {/* Error */}
        {error && (
          <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-[var(--arc-danger)]/10 border border-[var(--arc-danger)]/30 text-sm text-[var(--arc-danger)]">
            {error}
          </div>
        )}

        {/* To */}
        <div>
          <label className="block text-xs font-medium text-[var(--arc-text-3)] uppercase tracking-wider mb-1.5">
            To
          </label>
          {contacts.length > 0 ? (
            <select
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className={inputClass}
            >
              <option value="">Select recipient...</option>
              {contacts.map((c) => (
                <option key={c.email} value={c.email}>
                  {c.name} ({c.email}){c.role ? ` — ${c.role}` : ''}
                </option>
              ))}
              <option value="__custom">Custom email...</option>
            </select>
          ) : (
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className={inputClass}
            />
          )}
          {to === '__custom' && (
            <input
              type="email"
              value=""
              onChange={(e) => setTo(e.target.value)}
              placeholder="Enter custom email..."
              className={`${inputClass} mt-2`}
              autoFocus
            />
          )}
        </div>

        {/* Subject */}
        <div>
          <label className="block text-xs font-medium text-[var(--arc-text-3)] uppercase tracking-wider mb-1.5">
            Subject
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Email subject..."
            className={inputClass}
          />
        </div>

        {/* Body */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-[var(--arc-text-3)] uppercase tracking-wider">
              Body
            </label>
            <button
              type="button"
              onClick={() => setShowPreview(!showPreview)}
              className="text-xs text-[var(--arc-gold-1)] hover:text-[var(--arc-gold-2)] transition-colors"
            >
              {showPreview ? 'Edit' : 'Preview'}
            </button>
          </div>

          {showPreview ? (
            <div
              className="prose-arc min-h-[160px] max-h-[320px] overflow-y-auto rounded-[var(--arc-radius-small)] border border-[var(--arc-border-1)] bg-[var(--arc-bg-3)] px-3 py-2"
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />
          ) : (
            <RichTextEditor
              value={bodyHtml}
              onChange={setBodyHtml}
              placeholder="Write your email..."
              minHeight="160px"
              maxHeight="320px"
              toolbar={['bold', 'italic', 'underline', 'heading', 'bulletList', 'orderedList', 'link', 'blockquote']}
            />
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--arc-border-1)]">
          <button
            onClick={handleClose}
            disabled={sending}
            className="px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] border border-[var(--arc-border-1)] text-[var(--arc-text-2)] transition-colors hover:bg-[var(--arc-bg-3)]"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={sending}
            className="px-4 py-2 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--arc-gold-1)] hover:bg-[var(--arc-gold-2)] text-[var(--arc-black)] transition-colors disabled:opacity-50"
          >
            {sending ? (
              <span className="flex items-center gap-2">
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                Sending...
              </span>
            ) : 'Send Email'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
