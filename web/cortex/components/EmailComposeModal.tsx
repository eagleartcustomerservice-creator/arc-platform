// web/cortex/components/EmailComposeModal.tsx
'use client';

import { useState, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import type { Signature, SendRequest } from '@/lib/personalAI/emailClient';

interface Props {
  signatures: Signature[];
  onSend: (req: SendRequest) => Promise<void>;
  onClose: () => void;
}

export function EmailComposeModal({ signatures, onSend, onClose }: Props) {
  const defaultSig = signatures.find(s => s.is_default) ?? signatures[0] ?? null;
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [subject, setSubject] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [selectedSigId, setSelectedSigId] = useState(defaultSig?.id ?? '');
  const [sending, setSending] = useState(false);

  const editor = useEditor({
    extensions: [StarterKit, Link.configure({ openOnClick: false })],
    content: defaultSig ? `<p></p>${defaultSig.html}` : '<p></p>',
  });

  // Swap signature when selection changes
  useEffect(() => {
    if (!editor) return;
    const sig = signatures.find(s => s.id === selectedSigId);
    const currentHtml = editor.getHTML();
    // Replace everything after <hr> or append
    const hrIndex = currentHtml.indexOf('<hr');
    const bodyPart = hrIndex >= 0 ? currentHtml.slice(0, hrIndex) : currentHtml;
    editor.commands.setContent(
      sig ? `${bodyPart}<hr>${sig.html}` : bodyPart
    );
  // Only run when selectedSigId changes, not on every editor update
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSigId]);

  const handleSend = async () => {
    if (!to.trim() || !subject.trim() || !editor) return;
    setSending(true);
    try {
      await onSend({
        to: to.split(',').map(s => s.trim()).filter(Boolean),
        cc: cc ? cc.split(',').map(s => s.trim()).filter(Boolean) : undefined,
        bcc: bcc ? bcc.split(',').map(s => s.trim()).filter(Boolean) : undefined,
        subject,
        body_html: editor.getHTML(),
      });
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-[600px] max-w-[90vw] bg-[#0e0f14] border border-white/10 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
          <span className="text-sm font-medium text-white/80">New Message</span>
          <button onClick={onClose} className="text-white/30 hover:text-white/60 text-lg leading-none">✕</button>
        </div>

        {/* Fields */}
        <div className="flex flex-col border-b border-white/8">
          <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
            <span className="text-xs text-white/30 w-8 shrink-0">To</span>
            <input
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
            />
            <button onClick={() => setShowCc(v => !v)} className="text-xs text-white/25 hover:text-white/50">CC</button>
            <button onClick={() => setShowBcc(v => !v)} className="text-xs text-white/25 hover:text-white/50">BCC</button>
          </div>
          {showCc && (
            <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
              <span className="text-xs text-white/30 w-8 shrink-0">Cc</span>
              <input value={cc} onChange={e => setCc(e.target.value)} placeholder="cc@example.com" className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none" />
            </div>
          )}
          {showBcc && (
            <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
              <span className="text-xs text-white/30 w-8 shrink-0">Bcc</span>
              <input value={bcc} onChange={e => setBcc(e.target.value)} placeholder="bcc@example.com" className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none" />
            </div>
          )}
          <div className="flex items-center gap-2 px-4 py-2">
            <span className="text-xs text-white/30 w-8 shrink-0">Sub</span>
            <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none" />
          </div>
        </div>

        {/* Editor */}
        <div className="flex-1 min-h-[200px] px-4 py-3 overflow-y-auto">
          <EditorContent editor={editor} className="prose prose-invert prose-sm max-w-none text-white/70 focus:outline-none [&_.ProseMirror]:outline-none" />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-white/8">
          {signatures.length > 0 ? (
            <select
              value={selectedSigId}
              onChange={e => setSelectedSigId(e.target.value)}
              className="bg-transparent text-xs text-white/30 outline-none border border-white/10 rounded px-2 py-1"
            >
              <option value="">No signature</option>
              {signatures.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : <span />}
          <div className="flex gap-2">
            <button onClick={onClose} className="text-xs text-white/40 hover:text-white/60 px-3 py-1.5 rounded border border-white/10">
              Cancel
            </button>
            <button
              onClick={handleSend}
              disabled={sending || !to.trim() || !subject.trim()}
              className="text-xs text-cyan-400 px-3 py-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
