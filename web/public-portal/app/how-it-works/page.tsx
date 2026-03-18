export default function HowItWorksPage() {
  const steps = [
    {
      number: '01',
      title: 'Capture',
      subtitle: 'Cryptographic Origin',
      description: 'Every artwork enters ARC through a tamper-proof ingestion pipeline. High-resolution scans, metadata, and provenance documents are captured and hashed at the point of origin.',
      details: [
        'SHA-256 fingerprint generated from raw image data',
        'EXIF metadata stripped and recorded separately',
        'GPS coordinates, device info, and capture timestamp sealed',
        'Chain-of-custody begins with first hash',
      ],
      accent: '#D6B15E',
    },
    {
      number: '02',
      title: 'Verify',
      subtitle: 'Multi-Layer Authentication',
      description: 'ARC runs the captured data through multiple verification layers. Each layer adds confidence and creates an immutable evidence trail.',
      details: [
        'Passport registration with unique ARC identifier',
        'Certificate of Authenticity generation',
        'AI-assisted condition and attribution analysis',
        'Cross-reference against known databases',
        'Blockchain anchoring for tamper detection',
      ],
      accent: '#2D8A5E',
    },
    {
      number: '03',
      title: 'License',
      subtitle: 'Rights Control Plane',
      description: 'Rights holders define exactly how their work can be used. Every license is a structured, enforceable agreement backed by cryptographic proof.',
      details: [
        'Granular rights definition: territory, duration, media type',
        'Deal room with tracked negotiations',
        'Multi-party approval workflows',
        'Contract hashing and digital signing',
        'Automated compliance monitoring',
      ],
      accent: '#b17ce3',
    },
    {
      number: '04',
      title: 'Fulfill',
      subtitle: 'Proof in Every Transaction',
      description: 'When a license is exercised, ARC generates proof artifacts at every step. Usage is tracked, reported, and reconciled automatically.',
      details: [
        'License activation with proof artifact',
        'Usage tracking with evidence hashes',
        'Automated royalty calculation',
        'Compliance event monitoring',
        'Full audit trail from creation to collection',
      ],
      accent: '#5BA4E6',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="text-center mb-20">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">The ARC Process</p>
        <h1 className="text-4xl font-bold font-display text-arc-text-1 tracking-tight">
          How ARC Works
        </h1>
        <p className="mt-4 text-lg text-arc-text-2 max-w-2xl mx-auto">
          Four stages. Every hash immutable. Every artifact verifiable.
          This is how trust gets built — not declared.
        </p>
      </div>

      {/* Process chain */}
      <div className="space-y-16">
        {steps.map((step, i) => (
          <div key={step.number} className="relative">
            {/* Connection line */}
            {i < steps.length - 1 && (
              <div className="absolute left-8 top-full h-16 w-px bg-gradient-to-b from-arc-border-1 to-transparent hidden lg:block" />
            )}
            <div className="flex flex-col lg:flex-row gap-8 items-start">
              {/* Number badge */}
              <div className="shrink-0">
                <div
                  className="w-16 h-16 rounded-xl border-2 flex items-center justify-center"
                  style={{ borderColor: step.accent, backgroundColor: `${step.accent}10` }}
                >
                  <span className="text-lg font-bold font-mono" style={{ color: step.accent }}>
                    {step.number}
                  </span>
                </div>
              </div>

              {/* Content */}
              <div className="flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: step.accent }}>
                  {step.subtitle}
                </p>
                <h2 className="text-2xl font-bold font-display text-arc-text-1 mb-3">{step.title}</h2>
                <p className="text-base text-arc-text-2 leading-relaxed mb-4">{step.description}</p>

                <div className="grid sm:grid-cols-2 gap-2">
                  {step.details.map((detail, j) => (
                    <div key={j} className="flex items-start gap-2">
                      <svg className="w-4 h-4 shrink-0 mt-0.5" style={{ color: step.accent }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="text-xs text-arc-text-2">{detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Proof artifact example */}
      <div className="mt-20 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-8">
        <h2 className="text-lg font-bold font-display text-arc-text-1 mb-2 text-center">The Proof Artifact</h2>
        <p className="text-sm text-arc-text-2 text-center mb-6">
          At every stage, ARC generates a cryptographic proof artifact — a machine-verifiable record of what happened, when, and with what evidence.
        </p>
        <pre className="bg-arc-bg-1 border border-arc-border-1 rounded-lg p-5 text-xs font-mono text-arc-text-2 overflow-x-auto">
{`{
  "artifact_type": "license_issued",
  "entity_id": "lic_9f4a2c8b",
  "timestamp": "2025-01-15T14:32:00Z",
  "evidence": {
    "asset_hash": "sha256:a7f3c9e2d1b0...",
    "contract_hash": "sha256:8d2f1a6b3c0e...",
    "rights_scope": ["reproduction", "display"],
    "territory": ["US", "EU"],
    "valid_until": "2026-01-15T14:32:00Z"
  },
  "chain_anchor": {
    "network": "ethereum",
    "tx_hash": "0x4a2f8c1d3b..."
  },
  "signature": "ed25519:kJ9vWx3pQm..."
}`}
        </pre>
      </div>

      {/* CTA */}
      <div className="mt-16 text-center">
        <h2 className="text-xl font-bold font-display text-arc-text-1 mb-3">Ready to verify?</h2>
        <p className="text-sm text-arc-text-2 mb-6">
          Enter any ARC identifier, passport number, or certificate hash.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <a href="/verify" className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]">
            Verify Now
          </a>
          <a href="/licensing/request" className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">
            Request Licensing Access
          </a>
        </div>
      </div>
    </div>
  );
}
