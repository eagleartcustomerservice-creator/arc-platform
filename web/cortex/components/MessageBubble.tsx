'use client';

import type { ChatMessage } from '../hooks/useCortexChat';
import { ToolCard } from './cards/ToolCard';
import { ActionConfirmBubble } from './ActionConfirmBubble';
import type { PendingAction } from './ActionConfirmBubble';

interface MessageBubbleProps {
  message: ChatMessage;
  onConfirmAction?: (pendingAction: PendingAction) => void;
  onCancelAction?: () => void;
}

/** Lightweight markdown renderer — handles code blocks, bold, italic, lists */
function renderContent(text: string) {
  const parts: React.ReactNode[] = [];
  const lines = text.split('\n');
  let inCodeBlock = false;
  let codeBuffer: string[] = [];
  let codeLang = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        parts.push(
          <pre key={`code-${i}`} className="my-2 overflow-x-auto rounded-lg bg-arc-black/50 p-3 text-xs">
            <code className="text-cyan-300">{codeBuffer.join('\n')}</code>
          </pre>
        );
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeLang = line.slice(3).trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    // Inline formatting
    const formatted = line
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code class="rounded bg-arc-bg-3 px-1.5 py-0.5 text-xs text-cyan-300">$1</code>');

    // List items
    if (/^[-*]\s/.test(line)) {
      parts.push(
        <li key={i} className="ml-4 list-disc text-sm" dangerouslySetInnerHTML={{ __html: formatted.replace(/^[-*]\s/, '') }} />
      );
    } else if (/^\d+\.\s/.test(line)) {
      parts.push(
        <li key={i} className="ml-4 list-decimal text-sm" dangerouslySetInnerHTML={{ __html: formatted.replace(/^\d+\.\s/, '') }} />
      );
    } else if (line.trim() === '') {
      parts.push(<br key={i} />);
    } else {
      parts.push(
        <p key={i} className="text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: formatted }} />
      );
    }
  }

  // Unclosed code block
  if (inCodeBlock && codeBuffer.length > 0) {
    parts.push(
      <pre key="code-end" className="my-2 overflow-x-auto rounded-lg bg-arc-black/50 p-3 text-xs">
        <code className="text-cyan-300">{codeBuffer.join('\n')}</code>
      </pre>
    );
  }

  return parts;
}

export function MessageBubble({ message, onConfirmAction, onCancelAction }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={[
          'max-w-[80%] rounded-2xl px-4 py-3',
          isUser
            ? 'bg-[#1a1610] border border-[#3d3424]/50 text-arc-gold-1'
            : 'bg-[#0d0f14] border border-[#1a2030]/50 text-arc-text-1',
        ].join(' ')}
      >
        {/* Agent badge */}
        {!isUser && message.agent && (
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-400">
              {message.agent}
            </span>
          </div>
        )}

        {/* Message content */}
        <div className="space-y-1">
          {renderContent(message.content)}
        </div>

        {/* Tool card */}
        {message.data && Object.keys(message.data).length > 0 && (
          <div className="mt-3">
            <ToolCard data={message.data} />
          </div>
        )}

        {/* Action confirm bubble */}
        {message.data?.pendingAction && onConfirmAction && onCancelAction && (
          <ActionConfirmBubble
            pendingAction={message.data.pendingAction as PendingAction}
            onConfirm={onConfirmAction}
            onCancel={onCancelAction}
          />
        )}

        {/* Actions */}
        {message.actions && message.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.actions.map((action, i) => (
              <span
                key={i}
                className="inline-flex items-center rounded-full border border-arc-border-2 bg-arc-bg-3 px-2.5 py-1 text-[11px] text-arc-text-2"
              >
                {action}
              </span>
            ))}
          </div>
        )}

        {/* Timestamp */}
        <time className={`mt-1.5 block text-[10px] ${isUser ? 'text-arc-gold-1/50' : 'text-arc-text-3'}`}>
          {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
      </div>
    </div>
  );
}
