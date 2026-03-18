/**
 * Contacts Panel Component
 *
 * Contacts list for a client with add form.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { LicenseContact } from '@arc/shared/lib/types';

interface ContactsPanelProps {
  clientId: string | null;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ContactsPanel({ clientId, autoRefresh = false, refreshInterval = 60000 }: ContactsPanelProps) {
  const [contacts, setContacts] = useState<LicenseContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchContacts = async () => {
    if (!clientId) return;
    try {
      const res = await request<{ ok: boolean; data: { contacts: LicenseContact[] } }>(
        `/arc/licensing/contacts?client_id=${encodeURIComponent(clientId)}`,
      );
      if (res.ok && res.data) {
        setContacts(res.data.contacts || []);
      }
    } catch {
      // Non-critical
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (clientId) {
      setLoading(true);
      fetchContacts();
      if (autoRefresh) {
        const interval = setInterval(fetchContacts, refreshInterval);
        return () => clearInterval(interval);
      }
    } else {
      setContacts([]);
    }
  }, [clientId, autoRefresh, refreshInterval]);

  const handleAdd = async () => {
    if (!clientId || !formName.trim()) return;
    setSaving(true);
    try {
      await request<{ ok: boolean }>('/arc/licensing/contacts', {
        method: 'POST',
        body: { client_id: clientId, name: formName, email: formEmail || undefined, role: formRole || undefined },
      });
      setFormName('');
      setFormEmail('');
      setFormRole('');
      setShowForm(false);
      fetchContacts();
    } catch {
      // Handle silently
    } finally {
      setSaving(false);
    }
  };

  if (!clientId) {
    return (
      <div className="text-sm text-arc-text-3 text-center py-8">Select a deal to view contacts</div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-5 py-3 border-b border-arc-border-1 flex justify-between items-center">
        <h3 className="font-semibold text-arc-text-1">Contacts</h3>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-3 py-1 bg-arc-gold-1 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] transition-colors duration-[var(--arc-transition-fast)]"
        >
          {showForm ? 'Cancel' : '+ Add'}
        </button>
      </div>

      {showForm && (
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-3">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="Name *"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="px-3 py-2 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-purple-border focus:outline-none"
            />
            <input
              type="email"
              placeholder="Email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              className="px-3 py-2 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-purple-border focus:outline-none"
            />
            <input
              type="text"
              placeholder="Role"
              value={formRole}
              onChange={(e) => setFormRole(e.target.value)}
              className="px-3 py-2 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-purple-border focus:outline-none"
            />
          </div>
          <button
            onClick={handleAdd}
            disabled={saving || !formName.trim()}
            className="mt-2 px-4 py-1.5 bg-arc-gold-1 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50 transition-colors duration-[var(--arc-transition-fast)]"
          >
            {saving ? 'Saving...' : 'Save Contact'}
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-4 animate-pulse">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-10 bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-2" />
          ))}
        </div>
      ) : contacts.length === 0 ? (
        <div className="text-center py-8 text-sm text-arc-text-3">No contacts yet</div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {contacts.map((c) => (
            <div key={c.contact_id} className="px-5 py-3 flex justify-between items-center">
              <div>
                <div className="font-medium text-sm text-arc-text-1">{c.name}</div>
                <div className="text-xs text-arc-text-3">
                  {c.role && <span className="mr-2">{c.role}</span>}
                  {c.email}
                </div>
              </div>
              {c.is_primary === 1 && (
                <span className="px-2 py-0.5 bg-arc-purple-dim text-arc-purple-1 text-xs font-semibold rounded-[var(--arc-radius-pill)]">Primary</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
