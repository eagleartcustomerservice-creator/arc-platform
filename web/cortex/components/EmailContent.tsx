// web/cortex/components/EmailContent.tsx
'use client';

import { useState, useRef, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { useEmail } from '@/lib/personalAI/useEmail';
import { EmailComposeModal } from './EmailComposeModal';
import type { EmailMessage, Signature } from '@/lib/personalAI/emailClient';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

function ReplyEditor({
  defaultSig,
  signatures,
  onSend,
  onForward,
}: {
  defaultSig: Signature | null;
  signatures: Signature[];
  onSend: (html: string, sigId: string) => Promise<void>;
  onForward: () => void;
}) {
  const [selectedSigId, setSelectedSigId] = useState(defaultSig?.id ?? '');
  const [sending, setSending] = useState(false);

  const editor = useEditor({
    extensions: [StarterKit, Link.configure({ openOnClick: false })],
    content: defaultSig ? `<p></p>${defaultSig.html}` : '<p></p>',
  });

  const handleSend = async () => {
    if (!editor) return;
    setSending(true);
    try {
      await onSend(editor.getHTML(), selectedSigId);
      editor.commands.clearContent();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border border-white/10 rounded-lg overflow-hidden mt-3">
      <div className="min-h-[100px] px-3 py-2">
        <EditorContent editor={editor} className="prose prose-invert prose-sm max-w-none text-white/70 [&_.ProseMirror]:outline-none" />
      </div>
      <div className="flex items-center gap-2 px-3 py-2 border-t border-white/8">
        <button
          onClick={handleSend}
          disabled={sending}
          className="text-xs text-cyan-400 px-3 py-1 rounded border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-40"
        >
          {sending ? 'Sending…' : '↩ Reply'}
        </button>
        <button
          onClick={onForward}
          className="text-xs text-white/40 hover:text-white/60 px-3 py-1 rounded border border-white/10"
        >
          → Forward
        </button>
        {signatures.length > 0 && (
          <select
            value={selectedSigId}
            onChange={e => setSelectedSigId(e.target.value)}
            className="ml-auto bg-transparent text-xs text-white/30 border border-white/10 rounded px-2 py-0.5 outline-none"
          >
            <option value="">No sig</option>
            {signatures.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function MessageRow({ msg, expanded, onToggle }: {
  msg: EmailMessage;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="border border-white/8 rounded-lg overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-white/3 transition-colors"
      >
        <span className="text-sm font-medium text-white/70 truncate flex-1">
          {msg.from.name || msg.from.email}
        </span>
        <span className="text-xs text-white/25 shrink-0">{formatDate(msg.date)}</span>
        {!expanded && (
          <span className="text-xs text-white/30 truncate max-w-[200px]">
            {msg.body_plain.slice(0, 80)}
          </span>
        )}
        <span className="text-white/20 text-xs ml-1">{expanded ? '▲' : '▼'}</span>
      </button>
      {expanded && (
        <div className="px-3 pb-3 border-t border-white/6">
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 py-2 text-xs text-white/30 border-b border-white/5 mb-3">
            <span>From: {msg.from.email}</span>
            <span>To: {msg.to.map(a => a.email).join(', ')}</span>
            {msg.cc.length > 0 && <span>Cc: {msg.cc.map(a => a.email).join(', ')}</span>}
          </div>
          {msg.body_html ? (
            <div
              className="text-sm text-white/60 leading-relaxed [&_a]:text-cyan-400 [&_a]:underline max-w-none"
              dangerouslySetInnerHTML={{ __html: msg.body_html }}
            />
          ) : (
            <pre className="text-sm text-white/60 whitespace-pre-wrap">{msg.body_plain}</pre>
          )}
        </div>
      )}
    </div>
  );
}

// ── SettingsPanel ─────────────────────────────────────────────────────────────

function SettingsPanel({
  signatures,
  onCreate,
  onDelete,
}: {
  signatures: Signature[];
  onCreate: (name: string, html: string, isDefault: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [html, setHtml] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) return;
    await onCreate(name.trim(), html, isDefault);
    setName(''); setHtml(''); setIsDefault(false);
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="text-xs text-white/40 uppercase tracking-wider">Signatures</div>
      {signatures.map(sig => (
        <div key={sig.id} className="flex items-start gap-2 border border-white/8 rounded-lg p-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm text-white/70 font-medium truncate">{sig.name}</div>
            <div className="text-xs text-white/30 truncate mt-0.5" dangerouslySetInnerHTML={{ __html: sig.html.replace(/<[^>]+>/g, ' ').trim().slice(0, 80) }} />
            {sig.is_default && <span className="text-xs text-cyan-400/60 mt-1 block">Default</span>}
          </div>
          <button
            onClick={() => onDelete(sig.id)}
            className="text-xs text-white/20 hover:text-red-400/70 shrink-0"
          >
            Delete
          </button>
        </div>
      ))}
      <div className="border border-white/10 rounded-lg p-3 flex flex-col gap-2">
        <div className="text-xs text-white/30">New signature</div>
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Name (e.g. Work)"
          className="bg-white/5 border border-white/10 rounded px-2 py-1.5 text-sm text-white/70 placeholder:text-white/20 outline-none"
        />
        <textarea
          value={html}
          onChange={e => setHtml(e.target.value)}
          placeholder="<p>Your Name<br>Company</p>"
          rows={3}
          className="bg-white/5 border border-white/10 rounded px-2 py-1.5 text-xs text-white/60 placeholder:text-white/20 outline-none resize-none font-mono"
        />
        <label className="flex items-center gap-2 text-xs text-white/40 cursor-pointer">
          <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} className="accent-cyan-400" />
          Set as default
        </label>
        <button
          onClick={handleCreate}
          disabled={!name.trim()}
          className="text-xs text-cyan-400 px-3 py-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-40 self-end"
        >
          Save
        </button>
      </div>
    </div>
  );
}

// ── ForwardForm ───────────────────────────────────────────────────────────────

function ForwardForm({
  messageId,
  threadId,
  signatures,
  defaultSig,
  onForward,
  onClose,
}: {
  messageId: string;
  threadId: string;
  signatures: Signature[];
  defaultSig: Signature | null;
  onForward: (threadId: string, req: import('@/lib/personalAI/emailClient').ForwardRequest) => Promise<void>;
  onClose: () => void;
}) {
  const [to, setTo] = useState('');
  const [sending, setSending] = useState(false);
  const editor = useEditor({
    extensions: [StarterKit, Link.configure({ openOnClick: false })],
    content: defaultSig ? `<p></p>${defaultSig.html}` : '<p></p>',
  });

  const handleSend = async () => {
    if (!to.trim() || !editor) return;
    setSending(true);
    try {
      await onForward(threadId, {
        to: to.split(',').map(s => s.trim()).filter(Boolean),
        body_html: editor.getHTML(),
        original_message_id: messageId,
      });
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border border-white/10 rounded-lg p-3 mt-2 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-white/30 w-6 shrink-0">To</span>
        <input
          value={to}
          onChange={e => setTo(e.target.value)}
          placeholder="recipient@example.com"
          className="flex-1 bg-transparent text-sm text-white/70 placeholder:text-white/20 outline-none border-b border-white/10 pb-1"
        />
      </div>
      <div className="min-h-[60px]">
        <EditorContent editor={editor} className="prose prose-invert prose-sm max-w-none text-white/60 [&_.ProseMirror]:outline-none" />
      </div>
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="text-xs text-white/30 px-3 py-1 rounded border border-white/10">Cancel</button>
        <button
          onClick={handleSend}
          disabled={sending || !to.trim()}
          className="text-xs text-cyan-400 px-3 py-1 rounded border border-cyan-500/30 bg-cyan-500/10 disabled:opacity-40"
        >
          {sending ? 'Sending…' : '→ Forward'}
        </button>
      </div>
    </div>
  );
}

// ── EmailContent ──────────────────────────────────────────────────────────────

export function EmailContent() {
  const {
    threads, selectedThread, labels, selectedLabelId, loading, threadLoading,
    error, authStatus, signatures, nextPageToken,
    selectLabel, search, loadMore, selectThread,
    sendEmail, replyToThread, forwardThread, modifyThread, trashThread,
    createSignature, deleteSignature,
    refreshAuthStatus, getAuthUrl,
  } = useEmail();

  const [showCompose, setShowCompose] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [expandedMsgIds, setExpandedMsgIds] = useState<Set<string>>(new Set());
  const [showForwardFor, setShowForwardFor] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [polling, setPolling] = useState(false);
  const mountedRef = useRef(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Auto-expand last message when thread changes
  useEffect(() => {
    if (!selectedThread) return;
    const lastMsg = selectedThread.messages[selectedThread.messages.length - 1];
    if (lastMsg) {
      setExpandedMsgIds(new Set([lastMsg.id]));
    }
  }, [selectedThread?.id]);

  const handleSyncClick = async () => {
    if (authStatus?.authenticated) return;
    const url = await getAuthUrl();
    window.open(url, '_blank');
    setPolling(true);
    pollRef.current = setInterval(async () => {
      const status = await refreshAuthStatus();
      if (status.authenticated && mountedRef.current) {
        setPolling(false);
        if (pollRef.current) clearInterval(pollRef.current);
      }
    }, 2000);
  };

  const defaultSig = signatures.find(s => s.is_default) ?? signatures[0] ?? null;

  if (!authStatus?.authenticated) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <p className="text-white/30 text-sm">Connect your Gmail account to get started</p>
        <button
          onClick={handleSyncClick}
          disabled={polling}
          className="text-sm text-cyan-400 px-4 py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-40"
        >
          {polling ? 'Waiting for authorization…' : 'Connect Gmail'}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-2.5 border-b border-white/8 shrink-0">
        <span className="text-xs text-white/40 truncate flex-1">{authStatus.email}</span>
        <button
          onClick={() => setShowSettings(v => !v)}
          className="text-xs text-white/30 hover:text-white/60 px-2 py-1 rounded border border-white/10"
        >
          ⚙
        </button>
        <button
          onClick={() => setShowCompose(true)}
          className="text-xs text-cyan-400 px-3 py-1 rounded border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20"
        >
          ✏ Compose
        </button>
      </div>

      {/* Three-pane body */}
      <div className="flex flex-1 min-h-0">

        {/* Labels sidebar — 160px */}
        <div className="w-40 shrink-0 flex flex-col border-r border-white/8 overflow-y-auto py-2">
          {labels.length === 0 && (
            <div className="text-xs text-white/20 px-3 py-2">Loading…</div>
          )}
          {labels.filter(l => l.type === 'system').map(label => (
            <button
              key={label.id}
              onClick={() => selectLabel(label.id)}
              className={`text-left px-3 py-1.5 text-xs rounded-md mx-1 transition-colors ${
                selectedLabelId === label.id
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                  : 'text-white/40 hover:text-white/60 hover:bg-white/4'
              }`}
            >
              {label.name}
            </button>
          ))}
          {labels.some(l => l.type === 'user') && (
            <div className="text-[10px] text-white/20 uppercase tracking-wider px-3 mt-3 mb-1">Labels</div>
          )}
          {labels.filter(l => l.type === 'user').map(label => (
            <button
              key={label.id}
              onClick={() => selectLabel(label.id)}
              className={`text-left px-3 py-1.5 text-xs rounded-md mx-1 transition-colors ${
                selectedLabelId === label.id
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                  : 'text-white/40 hover:text-white/60 hover:bg-white/4'
              }`}
            >
              {label.name}
            </button>
          ))}
        </div>

        {/* Thread list — 260px */}
        <div className="w-[260px] shrink-0 flex flex-col border-r border-white/8 min-h-0">
          <div className="px-2 py-2 border-b border-white/6 shrink-0">
            <input
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); search(e.target.value); }}
              placeholder="Search email…"
              className="w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white/60 placeholder:text-white/20 outline-none"
            />
          </div>
          <div className="flex-1 overflow-y-auto py-1 px-1 flex flex-col gap-0.5">
            {loading && threads.length === 0 && (
              <div className="text-xs text-white/20 text-center py-8">Loading…</div>
            )}
            {!loading && threads.length === 0 && (
              <div className="text-xs text-white/20 text-center py-8">No messages</div>
            )}
            {threads.map(thread => (
              <button
                key={thread.id}
                onClick={() => selectThread(thread.id)}
                className={`w-full text-left rounded-md px-2.5 py-2 transition-colors ${
                  selectedThread?.id === thread.id
                    ? 'bg-cyan-500/8 border border-cyan-500/15'
                    : 'hover:bg-white/4 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-0.5">
                  {thread.unread && (
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                  )}
                  <span className={`text-xs truncate flex-1 ${thread.unread ? 'text-white/85 font-medium' : 'text-white/50'}`}>
                    {thread.from.name || thread.from.email}
                  </span>
                  <span className="text-[10px] text-white/20 shrink-0">{formatDate(thread.date)}</span>
                </div>
                <div className={`text-xs truncate ${thread.unread ? 'text-white/60' : 'text-white/35'}`}>
                  {thread.subject}
                </div>
                <div className="text-[10px] text-white/25 truncate mt-0.5">{thread.snippet}</div>
              </button>
            ))}
            {nextPageToken && (
              <button
                onClick={loadMore}
                disabled={loading}
                className="text-xs text-white/30 hover:text-white/50 py-2 text-center w-full disabled:opacity-40"
              >
                {loading ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        </div>

        {/* Detail pane — flex-1 */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Settings overlay */}
          {showSettings && (
            <div className="flex-1 overflow-y-auto">
              <div className="flex items-center justify-between px-4 pt-4 pb-2">
                <span className="text-sm font-medium text-white/70">Settings</span>
                <button onClick={() => setShowSettings(false)} className="text-xs text-white/30 hover:text-white/60">← Back</button>
              </div>
              <SettingsPanel
                signatures={signatures}
                onCreate={createSignature}
                onDelete={deleteSignature}
              />
            </div>
          )}

          {/* Empty state */}
          {!showSettings && !selectedThread && !threadLoading && (
            <div className="flex items-center justify-center h-full">
              <p className="text-white/20 text-sm">Select a message</p>
            </div>
          )}

          {/* Loading */}
          {!showSettings && threadLoading && (
            <div className="flex items-center justify-center h-full">
              <p className="text-white/20 text-sm">Loading…</p>
            </div>
          )}

          {/* Thread detail */}
          {!showSettings && selectedThread && !threadLoading && (
            <div className="flex flex-col h-full overflow-y-auto px-4 py-3 gap-2">
              {/* Subject + actions */}
              <div className="flex items-start gap-2 shrink-0">
                <h3 className="text-sm font-semibold text-white/85 flex-1 leading-snug">
                  {selectedThread.subject}
                </h3>
                <button
                  onClick={() => modifyThread(selectedThread.id, { remove_labels: ['INBOX'] })}
                  className="text-xs text-white/25 hover:text-white/50 px-2 py-1 rounded border border-white/8"
                >
                  Archive
                </button>
                <button
                  onClick={() => trashThread(selectedThread.id)}
                  className="text-xs text-white/25 hover:text-red-400/50 px-2 py-1 rounded border border-white/8"
                >
                  Trash
                </button>
              </div>

              {/* Messages */}
              <div className="flex flex-col gap-2">
                {selectedThread.messages.map(msg => (
                  <MessageRow
                    key={msg.id}
                    msg={msg}
                    expanded={expandedMsgIds.has(msg.id)}
                    onToggle={() => setExpandedMsgIds(prev => {
                      const next = new Set(prev);
                      if (next.has(msg.id)) next.delete(msg.id); else next.add(msg.id);
                      return next;
                    })}
                  />
                ))}
              </div>

              {/* Forward form */}
              {showForwardFor && (
                <ForwardForm
                  messageId={showForwardFor}
                  threadId={selectedThread.id}
                  signatures={signatures}
                  defaultSig={defaultSig}
                  onForward={forwardThread}
                  onClose={() => setShowForwardFor(null)}
                />
              )}

              {/* Reply editor */}
              {!showForwardFor && (
                <ReplyEditor
                  defaultSig={defaultSig}
                  signatures={signatures}
                  onSend={async (html) => {
                    const lastMsg = selectedThread.messages[selectedThread.messages.length - 1];
                    await replyToThread(selectedThread.id, {
                      body_html: html,
                      reply_to_message_id: lastMsg.id,
                    });
                  }}
                  onForward={() => {
                    const lastMsg = selectedThread.messages[selectedThread.messages.length - 1];
                    setShowForwardFor(lastMsg.id);
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compose modal */}
      {showCompose && (
        <EmailComposeModal
          signatures={signatures}
          onSend={sendEmail}
          onClose={() => setShowCompose(false)}
        />
      )}

      {error && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-red-500/10 border border-red-500/20 text-red-400 text-xs px-4 py-2 rounded-lg">
          {error}
        </div>
      )}
    </div>
  );
}
