'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useContacts } from '@/lib/personalAI/useContacts';
import { Contact } from '@/lib/personalAI/contactsClient';
import { ContactsSyncModal } from './ContactsSyncModal';

const AVATAR_COLORS = [
  'bg-cyan-500/20 text-cyan-400',
  'bg-amber-500/20 text-amber-400',
  'bg-purple-500/20 text-purple-400',
  'bg-green-500/20 text-green-400',
  'bg-rose-500/20 text-rose-400',
];

function avatarColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) & 0xffffffff;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function initials(name: string): string {
  return (
    name.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'
  );
}

const SOURCE_BADGE: Record<string, string> = {
  google: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  merged: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  local: 'bg-white/5 text-white/30 border-white/10',
};

const BLANK_CONTACT = {
  name: '',
  emails: [] as Contact['emails'],
  phones: [] as Contact['phones'],
  company: '',
  address: '',
  birthday: null as string | null,
  tags: [] as string[],
  notes: '',
};

export function ContactsContent() {
  const {
    contacts,
    loading,
    error,
    authStatus,
    createContact,
    updateContact,
    deleteContact,
    getAuthUrl,
    getSyncPreview,
    applySync,
    refreshAuthStatus,
    search,
    filterByTag,
  } = useContacts();

  const [selectedId, setSelectedId] = useState<string | '__new__' | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editData, setEditData] = useState<typeof BLANK_CONTACT>(BLANK_CONTACT);
  const [showSync, setShowSync] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [activeTag, setActiveTagLocal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  // Derive all unique tags for the tag chips
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    contacts.forEach(c => c.tags.forEach(t => tagSet.add(t)));
    return Array.from(tagSet).sort();
  }, [contacts]);

  const selectedContact = selectedId && selectedId !== '__new__'
    ? contacts.find(c => c.id === selectedId) ?? null
    : null;

  // Keep editData in sync when switching contacts
  useEffect(() => {
    if (selectedId === '__new__') {
      setEditData(BLANK_CONTACT);
    } else if (selectedContact) {
      setEditData({
        name: selectedContact.name,
        emails: selectedContact.emails,
        phones: selectedContact.phones,
        company: selectedContact.company,
        address: selectedContact.address,
        birthday: selectedContact.birthday,
        tags: selectedContact.tags,
        notes: selectedContact.notes,
      });
    }
  }, [selectedId, selectedContact]);

  const handleSearchChange = (val: string) => {
    setSearchValue(val);
    search(val);
  };

  const handleTagClick = (tag: string) => {
    const next = activeTag === tag ? null : tag;
    setActiveTagLocal(next);
    filterByTag(next);
  };

  const handleSyncClick = async () => {
    if (authStatus?.authenticated) {
      setShowSync(true);
    } else {
      try {
        const url = await getAuthUrl();
        window.open(url, '_blank');
        // Poll every 2s for auth completion via hook's refreshAuthStatus
        setPolling(true);
        pollRef.current = setInterval(async () => {
          try {
            await refreshAuthStatus();
          } catch { /* ignore poll errors */ }
        }, 2000);
      } catch (e) {
        console.error('Failed to get auth URL:', e);
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Stop polling and open sync modal when auth completes
  useEffect(() => {
    if (polling && authStatus?.authenticated) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      setPolling(false);
      setShowSync(true);
    }
  }, [polling, authStatus]);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (selectedId === '__new__') {
        await createContact(editData);
        setSelectedId(null);
        setEditMode(false);
      } else if (selectedId) {
        const patch = { ...editData };
        // Saving a google contact marks it as merged
        if (selectedContact?.source === 'google') {
          await updateContact(selectedId, { ...patch, source: 'merged' });
        } else {
          await updateContact(selectedId, patch);
        }
        setEditMode(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setConfirmDeleteId(id);
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDeleteId) return;
    await deleteContact(confirmDeleteId);
    setConfirmDeleteId(null);
    setSelectedId(null);
  };

  const isNew = selectedId === '__new__';
  const showDetail = selectedId !== null;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/8 shrink-0 flex-wrap">
        <input
          value={searchValue}
          onChange={e => handleSearchChange(e.target.value)}
          placeholder="Search contacts…"
          className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white/70 placeholder-white/25 outline-none focus:border-white/20"
        />
        {allTags.map(tag => (
          <button
            key={tag}
            onClick={() => handleTagClick(tag)}
            className={`text-xs px-2.5 py-1 rounded-full border shrink-0 transition-colors ${
              activeTag === tag
                ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400'
                : 'bg-white/5 border-white/10 text-white/40 hover:text-white/60'
            }`}
          >
            {tag}
          </button>
        ))}
        <button
          onClick={() => { setSelectedId('__new__'); setEditMode(true); }}
          className="text-xs px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 rounded-lg hover:bg-cyan-500/20 shrink-0 transition-colors"
        >
          + Add
        </button>
        <button
          onClick={handleSyncClick}
          className="text-xs px-3 py-1.5 bg-white/5 border border-white/10 text-white/50 rounded-lg hover:text-white/70 shrink-0 transition-colors"
        >
          ↻ Sync
        </button>
      </div>

      {/* Split panel */}
      <div className="flex flex-1 min-h-0">
        {/* Contact list — 240px */}
        <div className="w-60 shrink-0 border-r border-white/8 overflow-y-auto">
          {loading && (
            <p className="text-white/30 text-xs text-center py-6">Loading…</p>
          )}
          {error && (
            <p className="text-red-400 text-xs px-4 py-3">{error}</p>
          )}
          {!loading && contacts.length === 0 && (
            <p className="text-white/25 text-xs text-center py-8">No contacts yet</p>
          )}
          {contacts.map(c => (
            <button
              key={c.id}
              onClick={() => { setSelectedId(c.id); setEditMode(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 hover:bg-white/4 transition-colors text-left border-b border-white/5 ${
                selectedId === c.id ? 'bg-white/6' : ''
              }`}
            >
              <div className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold ${avatarColor(c.name)}`}>
                {initials(c.name)}
              </div>
              <div className="min-w-0">
                <p className="text-sm text-white/80 truncate">{c.name || '—'}</p>
                <p className="text-xs text-white/35 truncate">{c.company || c.emails[0]?.value || ''}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto">
          {!showDetail && (
            <div className="flex items-center justify-center h-full">
              <p className="text-white/25 text-sm">Select a contact</p>
            </div>
          )}

          {showDetail && (
            <div className="p-5 space-y-4">
              {/* Avatar + name row */}
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center text-base font-semibold ${avatarColor(editMode ? editData.name : selectedContact?.name ?? '')}`}>
                  {initials(editMode ? editData.name : selectedContact?.name ?? '')}
                </div>
                <div className="flex-1 min-w-0">
                  {editMode ? (
                    <input
                      value={editData.name}
                      onChange={e => setEditData(d => ({ ...d, name: e.target.value }))}
                      placeholder="Full name"
                      className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/90 outline-none focus:border-white/30"
                    />
                  ) : (
                    <p className="text-base font-semibold text-white/90">{selectedContact?.name || '—'}</p>
                  )}
                  {!isNew && selectedContact && (
                    <span className={`inline-block mt-1 text-[10px] px-2 py-0.5 rounded border ${SOURCE_BADGE[selectedContact.source]}`}>
                      {selectedContact.source}
                    </span>
                  )}
                </div>
                {!editMode && !isNew && (
                  <div className="flex gap-2 shrink-0">
                    {confirmDeleteId === selectedContact?.id ? (
                      <>
                        <span className="text-xs text-white/50 self-center">Delete?</span>
                        <button
                          onClick={handleDeleteConfirm}
                          className="text-xs px-3 py-1.5 bg-rose-500/15 border border-rose-500/30 text-rose-400 rounded-lg hover:bg-rose-500/25 transition-colors"
                        >
                          Yes
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs px-3 py-1.5 bg-white/5 border border-white/10 text-white/50 rounded-lg hover:text-white/70 transition-colors"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => setEditMode(true)}
                          className="text-xs px-3 py-1.5 bg-white/5 border border-white/10 text-white/50 rounded-lg hover:text-white/70 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(selectedContact!.id)}
                          className="text-xs px-3 py-1.5 bg-rose-500/8 border border-rose-500/20 text-rose-400 rounded-lg hover:bg-rose-500/15 transition-colors"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Fields */}
              {editMode ? (
                <div className="space-y-3">
                  <input
                    value={editData.emails[0]?.value ?? ''}
                    onChange={e => setEditData(d => ({ ...d, emails: e.target.value ? [{ value: e.target.value, type: 'work' }] : [] }))}
                    placeholder="Email"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <input
                    value={editData.phones[0]?.value ?? ''}
                    onChange={e => setEditData(d => ({ ...d, phones: e.target.value ? [{ value: e.target.value, type: 'mobile' }] : [] }))}
                    placeholder="Phone"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <input
                    value={editData.company}
                    onChange={e => setEditData(d => ({ ...d, company: e.target.value }))}
                    placeholder="Company"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <input
                    value={editData.address}
                    onChange={e => setEditData(d => ({ ...d, address: e.target.value }))}
                    placeholder="Address"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <input
                    value={editData.birthday ?? ''}
                    onChange={e => setEditData(d => ({ ...d, birthday: e.target.value || null }))}
                    placeholder="Birthday (YYYY-MM-DD)"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <input
                    value={editData.tags.join(', ')}
                    onChange={e => setEditData(d => ({ ...d, tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean) }))}
                    placeholder="Tags (comma-separated)"
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30"
                  />
                  <textarea
                    value={editData.notes}
                    onChange={e => setEditData(d => ({ ...d, notes: e.target.value }))}
                    placeholder="Notes"
                    rows={3}
                    className="w-full bg-white/5 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/80 outline-none focus:border-white/30 resize-none"
                  />
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="text-sm px-4 py-2 bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 rounded-lg hover:bg-cyan-500/25 disabled:opacity-40 transition-colors"
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      onClick={() => { setEditMode(false); if (isNew) setSelectedId(null); }}
                      className="text-sm px-4 py-2 bg-white/5 border border-white/10 text-white/50 rounded-lg hover:text-white/70 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : selectedContact && (
                <div className="space-y-2 text-sm text-white/60">
                  {selectedContact.emails.map((e) => (
                    <p key={e.value}>✉ {e.value} <span className="text-white/30">({e.type})</span></p>
                  ))}
                  {selectedContact.phones.map((p) => (
                    <p key={p.value}>📱 {p.value} <span className="text-white/30">({p.type})</span></p>
                  ))}
                  {selectedContact.company && <p>🏢 {selectedContact.company}</p>}
                  {selectedContact.address && <p>📍 {selectedContact.address}</p>}
                  {selectedContact.birthday && <p>🎂 {selectedContact.birthday}</p>}
                  {selectedContact.tags.length > 0 && (
                    <p className="text-white/40">🏷 {selectedContact.tags.join(' · ')}</p>
                  )}
                  {selectedContact.notes && (
                    <p className="text-white/40 text-xs mt-2">📝 {selectedContact.notes}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showSync && (
        <ContactsSyncModal
          getSyncPreview={getSyncPreview}
          applySync={applySync}
          onClose={() => setShowSync(false)}
        />
      )}
    </div>
  );
}
