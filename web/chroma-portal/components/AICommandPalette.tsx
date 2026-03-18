'use client';

/**
 * AI Command Palette
 *
 * Revolutionary AI-powered command interface for natural language admin operations
 * The killer feature that sets this platform apart from everything else
 */

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import api from '../../shared/lib/api-client';

interface Command {
  id: string;
  query: string;
  intent: 'query' | 'action' | 'navigation' | 'export' | 'analysis';
  description: string;
  action: () => void;
  confidence?: number;
}

interface AIResponse {
  understanding: string;
  commands: Command[];
  suggestions?: string[];
}

export function AICommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState<AIResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  // Keyboard shortcut: Cmd+Shift+K or Ctrl+Shift+K (different from regular search)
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
        setResponse(null);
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

  const processAIQuery = async (userQuery: string) => {
    setIsProcessing(true);
    setResponse(null);

    try {
      const result = await api.cortex.chat(userQuery);

      // Map Cortex response to AIResponse interface
      const commands: Command[] = [];
      if (result.actions?.length) {
        for (const action of result.actions) {
          commands.push({
            id: String(commands.length + 1),
            query: typeof action === 'string' ? action : action.label ?? 'Action',
            intent: 'action' as const,
            description: typeof action === 'string' ? action : action.description ?? '',
            action: () => {},
          });
        }
      }

      const aiResponse: AIResponse = {
        understanding: result.response ?? result.summary ?? 'Request processed.',
        commands,
        suggestions: ['Check system status', 'Show active goals', 'Run quality scan'],
      };

      setResponse(aiResponse);
      setHistory(prev => [userQuery, ...prev.slice(0, 9)]);
    } catch (error) {
      console.error('AI processing failed:', error);
      setResponse({
        understanding: "I couldn't process that request. Please try rephrasing.",
        commands: [],
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      processAIQuery(query.trim());
    }
  };

  const executeCommand = (command: Command) => {
    command.action();
    setIsOpen(false);
    setQuery('');
    setResponse(null);
  };

  const getIntentIcon = (intent: Command['intent']) => {
    const icons = {
      query: '🔍',
      action: '⚡',
      navigation: '🧭',
      export: '📥',
      analysis: '📊',
    };
    return icons[intent];
  };

  const getIntentColor = (intent: Command['intent']) => {
    const colors = {
      query: 'bg-arc-info-dim text-arc-info',
      action: 'bg-arc-gold-dim text-arc-gold-3',
      navigation: 'bg-arc-success-dim text-arc-success',
      export: 'bg-arc-warning-dim text-arc-warning',
      analysis: 'bg-arc-danger-dim text-arc-danger',
    };
    return colors[intent];
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black bg-opacity-60 z-50 backdrop-blur-sm"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen(false);
        }}
      />

      {/* AI Command Palette */}
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-32 px-4">
        <div
          className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] shadow-2xl w-full max-w-3xl border-2 border-arc-gold-1"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header with AI Branding */}
          <div className="bg-gradient-to-r from-arc-gold-3 to-arc-info p-4 rounded-t-xl">
            <div className="flex items-center gap-3">
              <div className="text-3xl">🤖</div>
              <div>
                <h2 className="text-white font-bold text-lg">AI Command Assistant</h2>
                <p className="text-arc-gold-2 text-xs">Natural language admin operations powered by AI</p>
              </div>
            </div>
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-4 border-b border-arc-border-1">
            <div className="flex items-center gap-3">
              <span className="text-2xl">💬</span>
              <input
                ref={inputRef}
                type="text"
                placeholder="Try: 'Show me transactions over $5000' or 'Export failed minting jobs'..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 text-lg outline-none placeholder-arc-text-3"
              />
              {isProcessing && (
                <div className="animate-spin h-6 w-6 border-2 border-arc-gold-1 border-t-transparent rounded-full"></div>
              )}
            </div>
          </form>

          {/* AI Response */}
          {response && (
            <div className="p-4 max-h-96 overflow-y-auto">
              {/* Understanding */}
              <div className="mb-4 p-3 bg-arc-gold-dim rounded-[var(--arc-radius-button)] border border-arc-gold-border">
                <p className="text-sm text-arc-gold-3">
                  <span className="font-semibold">AI Understanding:</span> {response.understanding}
                </p>
              </div>

              {/* Commands */}
              {response.commands.length > 0 ? (
                <div className="space-y-2">
                  {response.commands.map((command) => (
                    <button
                      key={command.id}
                      onClick={() => executeCommand(command)}
                      className="w-full text-left p-4 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-1 hover:bg-arc-gold-dim transition-all group"
                    >
                      <div className="flex items-start gap-3">
                        <span className="text-2xl group-hover:scale-110 transition-transform">
                          {getIntentIcon(command.intent)}
                        </span>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-semibold text-arc-text-1">{command.query}</p>
                            <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${getIntentColor(command.intent)}`}>
                              {command.intent}
                            </span>
                            {command.confidence && (
                              <span className="text-xs text-arc-text-3">
                                {Math.round(command.confidence * 100)}% match
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-arc-text-2">{command.description}</p>
                        </div>
                        <span className="text-arc-text-3 group-hover:text-arc-gold-1 transition-colors">→</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-arc-text-3">
                  <p className="text-4xl mb-2">🤔</p>
                  <p>No actions found for that query</p>
                </div>
              )}

              {/* Suggestions */}
              {response.suggestions && (
                <div className="mt-6 pt-4 border-t border-arc-border-1">
                  <p className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-2">
                    Try these examples:
                  </p>
                  <div className="space-y-1">
                    {response.suggestions.slice(0, 3).map((suggestion, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          setQuery(suggestion);
                          processAIQuery(suggestion);
                        }}
                        className="block w-full text-left text-sm text-arc-gold-1 hover:text-arc-gold-3 hover:underline"
                      >
                        💡 {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Start (when no response) */}
          {!response && !isProcessing && (
            <div className="p-6">
              <p className="text-sm text-arc-text-2 mb-4">💡 <span className="font-semibold">Quick Start:</span> Try natural language queries like:</p>
              <div className="space-y-2">
                {[
                  'Show me users who signed up in the last 7 days',
                  'Export all transactions over $1000',
                  'What\'s our revenue trend this month?',
                  'Find failed blockchain transactions',
                  'Suspend inactive users from the last 90 days',
                ].map((example, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setQuery(example);
                      inputRef.current?.focus();
                    }}
                    className="block w-full text-left text-sm text-arc-text-2 hover:text-arc-gold-1 p-2 rounded hover:bg-arc-gold-dim transition-colors"
                  >
                    → {example}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="px-4 py-3 border-t border-arc-border-1 bg-arc-bg-1 rounded-b-xl flex items-center justify-between text-xs text-arc-text-3">
            <div className="flex items-center gap-4">
              <span>⏎ Execute</span>
              <span>ESC Close</span>
            </div>
            <span>⌘⇧K to open</span>
          </div>
        </div>
      </div>
    </>
  );
}
