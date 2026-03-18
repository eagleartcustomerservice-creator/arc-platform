import Link from 'next/link';

export function Footer() {
  return (
    <footer className="border-t border-arc-border-1 bg-arc-bg-1">
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {/* Platform */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Platform</h3>
            <ul className="space-y-3">
              <li><Link href="/" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Home</Link></li>
              <li><Link href="/use-cases" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Use Cases</Link></li>
              <li><Link href="/pricing" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Pricing</Link></li>
              <li><Link href="/join" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Join</Link></li>
            </ul>
          </div>
          {/* License Types */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">License Types</h3>
            <ul className="space-y-3">
              <li><Link href="/use-cases#print" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Print</Link></li>
              <li><Link href="/use-cases#display" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Display</Link></li>
              <li><Link href="/use-cases#commercial" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Commercial</Link></li>
              <li><Link href="/use-cases#editorial" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Editorial</Link></li>
              <li><Link href="/use-cases#digital" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Digital</Link></li>
            </ul>
          </div>
          {/* Resources */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Resources</h3>
            <ul className="space-y-3">
              <li><Link href="/terms" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Terms</Link></li>
              <li><Link href="/pricing#faq" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">FAQ</Link></li>
            </ul>
          </div>
          {/* ARC Trust */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">ARC Trust</h3>
            <ul className="space-y-3">
              <li><span className="text-sm text-arc-text-3">Verification</span></li>
              <li><span className="text-sm text-arc-text-3">Provenance Chain</span></li>
              <li><span className="text-sm text-arc-text-3">Attestation Layer</span></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex items-center justify-between border-t border-arc-border-1 pt-8">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold text-arc-gold-1 font-display">ARC</span>
            <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-1/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-purple-1">
              Licensing
            </span>
          </div>
          <p className="text-xs text-arc-text-3">&copy; {new Date().getFullYear()} ARC Trust System. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
