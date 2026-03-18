'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface DealDetail {
  id: string;
  title: string;
  stage: string;
  total_value: number;
  currency: string;
  description: string;
  created_at: string;
  updated_at: string;
  licensee_org_id: string;
  licensor_org_id: string;
}

interface DealMessage {
  id: string;
  sender_id: string;
  sender_name?: string;
  content: string;
  created_at: string;
}

interface DealAsset {
  id: string;
  asset_id: string;
  title: string;
  right_type: string;
  proposed_fee: number;
}

const STAGE_ORDER = ['inquiry', 'qualified', 'proposal', 'negotiation', 'legal_review', 'pending_approval', 'approved', 'signing', 'active'];

export default function DealDetailPage() {
  const params = useParams();
  const dealId = params?.id as string;

  const [deal, setDeal] = useState<DealDetail | null>(null);
  const [messages, setMessages] = useState<DealMessage[]>([]);
  const [assets, setAssets] = useState<DealAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  useEffect(() => {
    if (!dealId) return;
    (async () => {
      setLoading(true);
      try {
        const [dealRes, msgRes, assetRes] = await Promise.all([
          fetch(`${API_URL}/portal/licensing/deals/${dealId}`, { headers }),
          fetch(`${API_URL}/portal/licensing/deals/${dealId}/messages`, { headers }),
          fetch(`${API_URL}/portal/licensing/deals/${dealId}/assets`, { headers }),
        ]);
        const [dealData, msgData, assetData] = await Promise.all([dealRes.json(), msgRes.json(), assetRes.json()]);
        if (dealData.ok) setDeal(dealData.data);
        if (msgData.ok) setMessages(msgData.data || []);
        if (assetData.ok) setAssets(assetData.data || []);
      } catch { /* */ }
      finally { setLoading(false); }
    })();
  }, [dealId]);

  async function sendMessage() {
    if (!newMessage.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/deals/${dealId}/messages`, {
        method: 'POST', headers,
        body: JSON.stringify({ content: newMessage }),
      });
      const data = await res.json();
      if (data.ok) {
        setMessages((prev) => [...prev, data.data]);
        setNewMessage('');
      }
    } catch { /* */ }
    finally { setSendingMsg(false); }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16 lg:px-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 w-48 bg-arc-bg-2 rounded" />
          <div className="h-4 w-96 bg-arc-bg-2 rounded" />
          <div className="h-64 bg-arc-bg-2 rounded-[var(--arc-radius-panel)]" />
        </div>
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16 lg:px-8 text-center">
        <p className="text-sm text-arc-text-2">Deal not found</p>
        <a href="/licensing/deals" className="text-xs text-arc-gold-1 mt-2 inline-block">← Back to deals</a>
      </div>
    );
  }

  const stageIdx = STAGE_ORDER.indexOf(deal.stage);

  return (
    <div className="mx-auto max-w-5xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-arc-text-3 mb-6">
        <a href="/licensing/deals" className="hover:text-arc-gold-1 transition-colors">Deals</a>
        <span>/</span>
        <span className="text-arc-text-2">{deal.title}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold font-display text-arc-text-1">{deal.title}</h1>
          <p className="text-sm text-arc-text-2 mt-1">{deal.description || 'No description'}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-2xl font-bold text-arc-gold-1 font-mono">${(deal.total_value || 0).toLocaleString()}</p>
          <p className="text-xs text-arc-text-3 mt-0.5">{deal.currency || 'USD'}</p>
        </div>
      </div>

      {/* Stage progress */}
      <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 mb-8">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Deal Progress</h2>
        <div className="flex items-center gap-1 overflow-x-auto">
          {STAGE_ORDER.map((s, i) => {
            const isActive = i === stageIdx;
            const isDone = i < stageIdx;
            return (
              <div key={s} className="flex items-center gap-1 shrink-0">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold border transition-all ${isActive ? 'border-arc-gold-1 bg-arc-gold-1 text-arc-black' : isDone ? 'border-[#2D8A5E] bg-[#2D8A5E]/20 text-[#2D8A5E]' : 'border-arc-border-1 bg-arc-bg-3 text-arc-text-3'}`}>
                  {isDone ? '✓' : i + 1}
                </div>
                {i < STAGE_ORDER.length - 1 && (
                  <div className={`w-6 h-0.5 ${isDone ? 'bg-[#2D8A5E]' : 'bg-arc-border-1'}`} />
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-arc-text-3 mt-3 capitalize">{deal.stage.replace(/_/g, ' ')}</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Assets */}
        <div className="lg:col-span-1">
          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Assets in Deal</h2>
            {assets.length === 0 ? (
              <p className="text-xs text-arc-text-3">No assets attached</p>
            ) : (
              <div className="space-y-3">
                {assets.map((a) => (
                  <div key={a.id} className="p-3 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1">
                    <p className="text-xs font-semibold text-arc-text-1 truncate">{a.title}</p>
                    <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mt-1">{a.right_type}</p>
                    {a.proposed_fee > 0 && (
                      <p className="text-xs font-semibold text-arc-gold-1 mt-1">${a.proposed_fee.toLocaleString()}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Messages / Deal Room */}
        <div className="lg:col-span-2">
          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-5 flex flex-col h-[500px]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Deal Room</h2>

            <div className="flex-1 overflow-y-auto space-y-3 mb-4 pr-2">
              {messages.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-xs text-arc-text-3">No messages yet. Start the conversation.</p>
                </div>
              ) : messages.map((msg) => (
                <div key={msg.id} className="p-3 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-arc-text-1">{msg.sender_name || 'User'}</span>
                    <span className="text-[10px] text-arc-text-3">{new Date(msg.created_at).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-arc-text-2 leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                </div>
              ))}
            </div>

            <div className="flex gap-2 border-t border-arc-border-1 pt-4">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                placeholder="Type a message..."
                className="flex-1 px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
              />
              <button
                onClick={sendMessage}
                disabled={sendingMsg || !newMessage.trim()}
                className="px-4 py-2 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
