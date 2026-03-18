'use client';

import { useState, useCallback } from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TabKey = 'curl' | 'node' | 'python';

interface CodeBlockProps {
  examples: { curl: string; node: string; python: string };
  title?: string;
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'curl', label: 'cURL' },
  { key: 'node', label: 'Node.js' },
  { key: 'python', label: 'Python' },
];

// ---------------------------------------------------------------------------
// Copy Button
// ---------------------------------------------------------------------------

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* silent */ }
  }, [text]);

  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1 px-2 py-1 text-[11px] text-arc-text-3 hover:text-arc-text-1 transition-colors rounded-[var(--arc-radius-small)] hover:bg-arc-bg-3/50"
      aria-label="Copy code to clipboard"
    >
      {copied ? (
        <>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-arc-success">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span className="text-arc-success">Copied</span>
        </>
      ) : (
        <>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          Copy
        </>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// CodeBlock
// ---------------------------------------------------------------------------

export function CodeBlock({ examples, title }: CodeBlockProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('curl');

  return (
    <div className="dev-terminal">
      {/* Terminal header with dots */}
      <div className="dev-terminal-header">
        <span className="dev-terminal-dot dev-terminal-dot--red" />
        <span className="dev-terminal-dot dev-terminal-dot--yellow" />
        <span className="dev-terminal-dot dev-terminal-dot--green" />
        {title && <span className="dev-terminal-title">{title}</span>}

        {/* Spacer + Copy */}
        <div className="ml-auto">
          <CopyButton text={examples[activeTab]} />
        </div>
      </div>

      {/* Language tabs */}
      <div className="flex items-center border-b border-arc-border-1 bg-arc-bg-1/30" role="tablist" aria-label="Code language tabs">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`relative px-4 py-2 text-[11px] font-medium transition-colors ${
              activeTab === key
                ? 'text-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {label}
            {activeTab === key && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-arc-gold-1 rounded-full" />
            )}
          </button>
        ))}
      </div>

      {/* Code area */}
      <div className="overflow-x-auto">
        <pre className="p-4 text-[12px] leading-[1.7] font-mono text-arc-text-2">
          <code>{examples[activeTab]}</code>
        </pre>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// JsonBlock (response examples)
// ---------------------------------------------------------------------------

interface JsonBlockProps {
  code: string;
  title?: string;
}

export function JsonBlock({ code, title }: JsonBlockProps) {
  return (
    <div className="dev-terminal">
      <div className="dev-terminal-header">
        <span className="dev-terminal-dot dev-terminal-dot--red" />
        <span className="dev-terminal-dot dev-terminal-dot--yellow" />
        <span className="dev-terminal-dot dev-terminal-dot--green" />
        <span className="dev-terminal-title">{title || 'Response'}</span>
        <div className="ml-auto">
          <CopyButton text={code} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <pre className="p-4 text-[12px] leading-[1.7] font-mono text-arc-text-2">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}

export default CodeBlock;
