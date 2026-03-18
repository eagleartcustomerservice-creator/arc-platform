'use client';

import { useState, useCallback } from 'react';

/* ────────────────────────────────────────────────────────────
   SDK data
   ──────────────────────────────────────────────────────────── */

interface SDK {
  language: string;
  badge: string;
  badgeColor: string;
  installCmd: string;
  requirement: string;
  quickstart: string;
  features: string[];
}

const SDKS: SDK[] = [
  {
    language: 'TypeScript',
    badge: 'TS',
    badgeColor: 'bg-blue-600',
    installCmd: 'npm install @arc/sdk',
    requirement: 'Node 18+',
    quickstart: `import { ArcClient } from '@arc/sdk';

const arc = new ArcClient({ apiKey: 'arc_live_sk_...' });

const asset = await arc.masters.get('mst_abc123');
console.log(asset.title, asset.state);`,
    features: [
      'Typed responses with full IntelliSense',
      'Auto-retry with exponential backoff',
      'Token refresh & session management',
      'Request signing (HMAC-SHA256)',
    ],
  },
  {
    language: 'Python',
    badge: 'PY',
    badgeColor: 'bg-yellow-600',
    installCmd: 'pip install arc-sdk',
    requirement: 'Python 3.9+',
    quickstart: `from arc_sdk import ArcClient

arc = ArcClient(api_key="arc_live_sk_...")

asset = arc.masters.get("mst_abc123")
print(asset.title, asset.state)`,
    features: [
      'Typed responses with dataclass models',
      'Auto-retry with exponential backoff',
      'Token refresh & session management',
      'Request signing (HMAC-SHA256)',
    ],
  },
];

/* ────────────────────────────────────────────────────────────
   Copy button
   ──────────────────────────────────────────────────────────── */

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: do nothing silently
    }
  }, [text]);

  return (
    <button
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2.5 py-1 text-xs font-medium text-arc-text-3 hover:border-arc-gold-border hover:text-arc-text-1 transition-colors"
      aria-label={copied ? 'Copied' : 'Copy to clipboard'}
    >
      {copied ? (
        <>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          Copied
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

/* ────────────────────────────────────────────────────────────
   Page
   ──────────────────────────────────────────────────────────── */

export default function SdksPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Header */}
      <h1 className="text-4xl font-bold tracking-tight text-arc-text-1">Official SDKs</h1>
      <p className="mt-3 max-w-2xl text-lg text-arc-text-2">
        First-party SDK support for TypeScript and Python. Production-ready clients with typed
        responses, automatic retries, and built-in authentication.
      </p>

      {/* SDK cards */}
      <div className="mt-12 grid gap-8 lg:grid-cols-2">
        {SDKS.map((sdk) => (
          <div
            key={sdk.language}
            className="flex flex-col rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden"
          >
            {/* Card header */}
            <div className="flex items-center justify-between border-b border-arc-border-1 px-6 py-4">
              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-[var(--arc-radius-small)] text-xs font-bold text-white ${sdk.badgeColor}`}
                >
                  {sdk.badge}
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-arc-text-1">{sdk.language} SDK</h2>
                  <p className="text-xs text-arc-text-3">Requires {sdk.requirement}</p>
                </div>
              </div>
            </div>

            {/* Install command */}
            <div className="border-b border-arc-border-1 px-6 py-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
                  Install
                </p>
                <CopyButton text={sdk.installCmd} />
              </div>
              <pre className="mt-2 overflow-x-auto rounded-[var(--arc-radius-button)] bg-arc-bg-1 border border-arc-border-1 px-4 py-3 font-mono text-sm text-arc-gold-1">
                <code>$ {sdk.installCmd}</code>
              </pre>
            </div>

            {/* Quickstart */}
            <div className="border-b border-arc-border-1 px-6 py-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
                  Quickstart
                </p>
                <CopyButton text={sdk.quickstart} />
              </div>
              <pre className="mt-2 overflow-x-auto rounded-[var(--arc-radius-button)] bg-arc-bg-1 border border-arc-border-1 px-4 py-3 font-mono text-sm leading-relaxed text-arc-text-2">
                <code>{sdk.quickstart}</code>
              </pre>
            </div>

            {/* Features */}
            <div className="flex-1 px-6 py-4">
              <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
                Features
              </p>
              <ul className="mt-3 space-y-2.5">
                {sdk.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-sm text-arc-text-2">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="mt-0.5 shrink-0 text-arc-success"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      {/* Additional info */}
      <div className="mt-16 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
        <h2 className="text-lg font-semibold text-arc-text-1">SDK Versioning & Compatibility</h2>
        <p className="mt-2 text-sm leading-relaxed text-arc-text-2">
          SDKs follow semantic versioning. Major versions correspond to API versions. When a new API
          version is released, a matching SDK major version is published. Minor and patch versions
          contain backward-compatible improvements and bug fixes.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { label: 'Current API Version', value: 'v1' },
            { label: 'TS SDK Version', value: '1.x' },
            { label: 'Python SDK Version', value: '1.x' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-4 py-3"
            >
              <p className="text-xs text-arc-text-3">{item.label}</p>
              <p className="mt-1 font-mono text-sm font-semibold text-arc-text-1">{item.value}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
