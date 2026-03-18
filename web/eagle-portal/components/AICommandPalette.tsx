'use client';

/**
 * AI Command Palette
 *
 * LLM-backed AI assistant with real-time streaming chat, tool calling,
 * and rich result rendering. Replaces the mock pattern-matching approach
 * with actual OpenAI function calling via the backend.
 *
 * Opens with Cmd+Shift+K. Purple gradient branding.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';

// ── Types ─────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: ToolCallResult[];
  timestamp: Date;
  isStreaming?: boolean;
}

interface ToolCallResult {
  name: string;
  args: Record<string, any>;
  result: any;
}

// ── API ───────────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

// ── Component ─────────────────────────────────────────────────────

export function AICommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Keyboard shortcut: Cmd+Shift+K or Ctrl+Shift+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setIsOpen(true);
      }
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Reset conversation when closed
  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  const handleNewChat = useCallback(() => {
    setMessages([]);
    setConversationId(null);
    setBudgetError(null);
    setQuery('');
    inputRef.current?.focus();
  }, []);

  // ── Send message via SSE stream ─────────────────────────────────

  const sendMessage = useCallback(
    async (userMessage: string) => {
      if (!userMessage.trim() || isProcessing) return;

      setIsProcessing(true);
      setBudgetError(null);

      // Add user message
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: userMessage.trim(),
        timestamp: new Date(),
      };

      // Add placeholder assistant message for streaming
      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: '',
        toolCalls: [],
        timestamp: new Date(),
        isStreaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setQuery('');

      try {
        const res = await fetch(`${API_BASE}/v1/ai/chat/stream`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            message: userMessage.trim(),
            conversation_id: conversationId,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || `HTTP ${res.status}`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('No readable stream');

        const decoder = new TextDecoder();
        let buffer = '';
        let fullContent = '';
        let allToolCalls: ToolCallResult[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const data = line.slice(6).trim();
            if (data === '[DONE]') continue;

            try {
              const parsed = JSON.parse(data);

              switch (parsed.type) {
                case 'conversation_id':
                  setConversationId(parsed.content);
                  break;

                case 'token':
                  fullContent += parsed.content;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsg.id
                        ? { ...m, content: fullContent }
                        : m,
                    ),
                  );
                  break;

                case 'tool_call':
                  allToolCalls.push({
                    name: parsed.name,
                    args: parsed.args,
                    result: parsed.result,
                  });
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsg.id
                        ? { ...m, toolCalls: [...allToolCalls] }
                        : m,
                    ),
                  );
                  break;

                case 'error':
                  if (parsed.content?.includes('budget')) {
                    setBudgetError(parsed.content);
                  }
                  fullContent += parsed.content || 'An error occurred.';
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsg.id
                        ? { ...m, content: fullContent, isStreaming: false }
                        : m,
                    ),
                  );
                  break;

                case 'done':
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsg.id
                        ? { ...m, isStreaming: false }
                        : m,
                    ),
                  );
                  break;
              }
            } catch {
              // Ignore malformed JSON
            }
          }
        }

        // Mark streaming complete
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id
              ? { ...m, content: fullContent || m.content, isStreaming: false, toolCalls: allToolCalls.length > 0 ? allToolCalls : m.toolCalls }
              : m,
          ),
        );
      } catch (err: any) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id
              ? {
                  ...m,
                  content: `I couldn't process that request. ${err.message || 'Please try again.'}`,
                  isStreaming: false,
                }
              : m,
          ),
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [conversationId, isProcessing],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) sendMessage(query);
  };

  // Handle navigation tool calls
  const handleNavigate = useCallback(
    (url: string) => {
      router.push(url);
      setIsOpen(false);
    },
    [router],
  );

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 z-50 backdrop-blur-sm"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleClose();
        }}
      />

      {/* Palette */}
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4">
        <div
          className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] shadow-2xl w-full max-w-3xl border-2 border-[#7C3AED] flex flex-col max-h-[80vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#7C3AED] to-[#5B21B6] px-4 py-3 rounded-t-[var(--arc-radius-card)] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z" />
              </svg>
              <div>
                <h2 className="text-white font-bold text-sm">AI Assistant</h2>
                <p className="text-[#C4B5FD] text-[10px]">Powered by AI &middot; Real-time data</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleNewChat}
                className="px-2 py-1 text-[10px] text-white/70 hover:text-white border border-white/20 rounded hover:bg-white/10 transition-colors"
              >
                New Chat
              </button>
              <button
                onClick={handleClose}
                className="text-white/50 hover:text-white transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-[200px]">
            {messages.length === 0 ? (
              <QuickStartPanel onSelect={(q) => sendMessage(q)} />
            ) : (
              messages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  onNavigate={handleNavigate}
                />
              ))
            )}

            {/* Budget error */}
            {budgetError && (
              <div className="px-3 py-2 rounded-lg bg-arc-warning-dim border border-arc-warning/30 text-xs text-arc-warning">
                {budgetError}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-3 border-t border-arc-border-1 shrink-0">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                placeholder={isProcessing ? 'Processing...' : 'Ask me anything about the platform...'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={isProcessing}
                className="flex-1 text-sm outline-none bg-transparent placeholder-arc-text-3 text-arc-text-1 disabled:opacity-50"
              />
              {isProcessing ? (
                <div className="animate-spin h-5 w-5 border-2 border-[#7C3AED] border-t-transparent rounded-full shrink-0" />
              ) : (
                <button
                  type="submit"
                  disabled={!query.trim()}
                  className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  Send
                </button>
              )}
            </div>
          </form>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-arc-border-1 bg-arc-bg-1 rounded-b-[var(--arc-radius-card)] flex items-center justify-between text-[10px] text-arc-text-3 shrink-0">
            <div className="flex items-center gap-3">
              <span>⏎ Send</span>
              <span>ESC Close</span>
            </div>
            <span>⌘⇧K to open</span>
          </div>
        </div>
      </div>
    </>
  );
}

// ── Quick Start Panel ─────────────────────────────────────────────

function QuickStartPanel({ onSelect }: { onSelect: (q: string) => void }) {
  const examples = [
    { icon: '📊', label: 'How many users do we have?' },
    { icon: '💰', label: "What's our revenue this month?" },
    { icon: '📅', label: 'Show me recent bookings' },
    { icon: '🔍', label: 'Find users with artist role' },
    { icon: '🖼️', label: 'How many master assets exist?' },
    { icon: '🧭', label: 'Take me to financials' },
  ];

  return (
    <div className="py-4">
      <p className="text-xs text-arc-text-3 mb-3 font-semibold uppercase tracking-wider">
        Ask me anything
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {examples.map((ex, idx) => (
          <button
            key={idx}
            onClick={() => onSelect(ex.label)}
            className="flex items-center gap-2 text-left text-sm text-arc-text-2 hover:text-[#A78BFA] p-2.5 rounded-lg hover:bg-[rgba(124,58,237,0.08)] border border-transparent hover:border-[rgba(124,58,237,0.2)] transition-all"
          >
            <span className="text-base">{ex.icon}</span>
            <span>{ex.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Message Bubble ────────────────────────────────────────────────

function MessageBubble({
  message,
  onNavigate,
}: {
  message: ChatMessage;
  onNavigate: (url: string) => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] px-3 py-2 rounded-2xl rounded-br-md bg-[#7C3AED] text-white text-sm">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Tool calls (shown as compact cards before the response) */}
      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="space-y-2">
          {message.toolCalls.map((tc, idx) => (
            <ToolCallCard key={idx} toolCall={tc} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {/* Assistant text */}
      {message.content && (
        <div className="max-w-[90%]">
          <div className="px-3 py-2 rounded-2xl rounded-bl-md bg-arc-bg-3 text-arc-text-1 text-sm whitespace-pre-wrap">
            {message.content}
            {message.isStreaming && (
              <span className="inline-block w-1.5 h-4 bg-[#7C3AED] rounded-sm ml-0.5 animate-pulse" />
            )}
          </div>
        </div>
      )}

      {/* Empty streaming state */}
      {!message.content && message.isStreaming && !message.toolCalls?.length && (
        <div className="flex items-center gap-2 text-xs text-arc-text-3">
          <div className="animate-spin h-3.5 w-3.5 border-2 border-[#7C3AED] border-t-transparent rounded-full" />
          <span>Thinking...</span>
        </div>
      )}
    </div>
  );
}

// ── Tool Call Card ─────────────────────────────────────────────────

function ToolCallCard({
  toolCall,
  onNavigate,
}: {
  toolCall: ToolCallResult;
  onNavigate: (url: string) => void;
}) {
  const { name, result } = toolCall;

  // Navigation tool
  if (name === 'navigate' && result?.url) {
    return (
      <button
        onClick={() => onNavigate(result.url)}
        className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-[rgba(124,58,237,0.08)] border border-[rgba(124,58,237,0.2)] hover:bg-[rgba(124,58,237,0.15)] transition-colors text-left w-fit"
      >
        <span className="text-[#A78BFA]">🧭</span>
        <span className="text-arc-text-2">Go to {result.url}</span>
        <span className="text-arc-text-3">→</span>
      </button>
    );
  }

  // Platform stats
  if (name === 'get_platform_stats' && result && !result.error) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatCard label="Users" value={result.total_users} subtext={`${result.active_users} active`} />
        <StatCard label="Masters" value={result.total_masters} />
        <StatCard label="Tokens" value={result.total_tokens} />
        <StatCard label="Revenue (30d)" value={`$${Number(result.revenue_last_30_days_usd || 0).toLocaleString()}`} />
      </div>
    );
  }

  // Search results (users, masters, bookings, transactions, print orders)
  if (name === 'search_users' && result?.users) {
    return <SearchResultTable title="Users" total={result.total} columns={['Name', 'Email', 'Role', 'Status']} rows={result.users.map((u: any) => [u.display_name || '—', u.email || '—', u.role || '—', u.status || '—'])} />;
  }

  if (name === 'search_masters' && result?.masters) {
    return <SearchResultTable title="Master Assets" total={result.total} columns={['Title', 'Creator', 'Status']} rows={result.masters.map((m: any) => [m.title || '—', m.creator_name || '—', m.status || '—'])} />;
  }

  if (name === 'search_bookings' && result?.bookings) {
    return <SearchResultTable title="Bookings" total={result.total} columns={['Service', 'Customer', 'Status', 'Date']} rows={result.bookings.map((b: any) => [b.service_name || '—', b.customer_name || '—', b.status || '—', b.slot_start?.slice(0, 10) || '—'])} />;
  }

  if (name === 'search_transactions' && result?.transactions) {
    return (
      <div className="space-y-2">
        <SearchResultTable title="Transactions" total={result.total} columns={['Type', 'Amount', 'Status', 'Date']} rows={result.transactions.map((t: any) => [t.transaction_type || '—', `$${Number(t.amount_usd || 0).toLocaleString()}`, t.status || '—', t.created_at?.slice(0, 10) || '—'])} />
        {result.total_amount_usd > 0 && (
          <p className="text-xs text-arc-text-3 px-1">
            Total: ${Number(result.total_amount_usd).toLocaleString()} across {result.total} transactions
          </p>
        )}
      </div>
    );
  }

  if (name === 'search_print_orders' && result?.orders) {
    return <SearchResultTable title="Print Orders" total={result.total} columns={['Customer', 'Status', 'Qty', 'Date']} rows={result.orders.map((o: any) => [o.customer_name || '—', o.status || '—', String(o.quantity || 0), o.created_at?.slice(0, 10) || '—'])} />;
  }

  // Revenue analytics
  if (name === 'get_revenue_analytics' && result?.periods) {
    return (
      <div className="space-y-1">
        <p className="text-[10px] font-semibold text-arc-text-3 uppercase tracking-wider px-1">
          Revenue Analytics ({result.period_type}, {result.lookback_days}d)
        </p>
        <div className="bg-arc-bg-3 rounded-lg overflow-hidden text-xs">
          <table className="w-full">
            <thead>
              <tr className="text-arc-text-3 border-b border-arc-border-1">
                <th className="text-left px-2 py-1.5 font-medium">Period</th>
                <th className="text-right px-2 py-1.5 font-medium">Revenue</th>
                <th className="text-right px-2 py-1.5 font-medium">Txns</th>
                <th className="text-right px-2 py-1.5 font-medium">Avg</th>
              </tr>
            </thead>
            <tbody>
              {result.periods.slice(0, 6).map((p: any, i: number) => (
                <tr key={i} className="border-b border-arc-border-1/50 last:border-0">
                  <td className="px-2 py-1.5 text-arc-text-2">{p.period}</td>
                  <td className="px-2 py-1.5 text-right text-arc-text-1 font-mono">
                    ${Number(p.total_usd || 0).toLocaleString()}
                  </td>
                  <td className="px-2 py-1.5 text-right text-arc-text-2">{p.transaction_count}</td>
                  <td className="px-2 py-1.5 text-right text-arc-text-2 font-mono">
                    ${Number(p.avg_usd || 0).toFixed(0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Generic fallback for unknown tools / errors
  if (result?.error) {
    return (
      <div className="px-3 py-2 rounded-lg bg-arc-danger-dim border border-arc-danger/20 text-xs text-arc-danger">
        Tool error: {result.error}
      </div>
    );
  }

  // Default: show tool name as badge
  return (
    <div className="flex items-center gap-1.5 text-[10px] text-arc-text-3">
      <span className="px-1.5 py-0.5 rounded bg-arc-bg-3 border border-arc-border-1 font-mono">
        {name}
      </span>
      <span>executed</span>
    </div>
  );
}

// ── Stat Card ─────────────────────────────────────────────────────

function StatCard({ label, value, subtext }: { label: string; value: string | number; subtext?: string }) {
  return (
    <div className="bg-arc-bg-3 rounded-lg p-2.5 border border-arc-border-1">
      <p className="text-[10px] text-arc-text-3 uppercase tracking-wider font-medium">{label}</p>
      <p className="text-lg font-mono font-semibold text-arc-text-1 mt-0.5">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      {subtext && <p className="text-[10px] text-arc-text-3 mt-0.5">{subtext}</p>}
    </div>
  );
}

// ── Search Result Table ───────────────────────────────────────────

function SearchResultTable({
  title,
  total,
  columns,
  rows,
}: {
  title: string;
  total: number;
  columns: string[];
  rows: string[][];
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-1">
        <p className="text-[10px] font-semibold text-arc-text-3 uppercase tracking-wider">
          {title}
        </p>
        <p className="text-[10px] text-arc-text-3">{total} total</p>
      </div>
      <div className="bg-arc-bg-3 rounded-lg overflow-hidden text-xs">
        <table className="w-full">
          <thead>
            <tr className="text-arc-text-3 border-b border-arc-border-1">
              {columns.map((col) => (
                <th key={col} className="text-left px-2 py-1.5 font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 8).map((row, i) => (
              <tr key={i} className="border-b border-arc-border-1/50 last:border-0">
                {row.map((cell, j) => (
                  <td key={j} className="px-2 py-1.5 text-arc-text-2 truncate max-w-[150px]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 8 && (
          <p className="text-center text-[10px] text-arc-text-3 py-1.5 border-t border-arc-border-1">
            + {rows.length - 8} more
          </p>
        )}
      </div>
    </div>
  );
}
