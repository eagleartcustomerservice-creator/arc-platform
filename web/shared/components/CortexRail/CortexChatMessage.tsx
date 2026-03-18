'use client';

import type { ChatMessage } from '@arc/shared/hooks/useStreamingChat';

export function CortexChatMessage({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      <div
        className={`
          max-w-[85%] px-3 py-2 rounded-xl text-sm leading-relaxed
          ${isUser
            ? 'bg-arc-bg-3 text-arc-text-1 rounded-br-sm'
            : 'bg-arc-gold-dim border border-arc-gold-border text-arc-text-1 rounded-bl-sm'
          }
        `}
      >
        {!isUser && message.agent && (
          <p className="text-[10px] font-semibold text-arc-gold-1 uppercase tracking-wider mb-1">
            {message.agent}
          </p>
        )}
        <p className="whitespace-pre-wrap">{message.content}</p>
        <time className="block mt-1 text-[10px] text-arc-text-3">
          {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
      </div>
    </div>
  );
}
