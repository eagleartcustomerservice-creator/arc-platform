import Link from 'next/link';

export default function AboutPage() {
  return (
    <div className="max-w-3xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-12">
      {/* ── Header ── */}
      <h1 className="text-3xl font-bold text-arc-text-1 font-display mb-3">How ARC Exchange Works</h1>
      <p className="text-sm text-arc-text-2 leading-relaxed mb-12">
        ARC Exchange is a regulated marketplace where investors buy, sell, and trade fractional shares in
        museum-grade fine art. This page explains the mechanics of fractional ownership, the trading process,
        fees, security, governance, and the risks involved.
      </p>

      <div className="space-y-14">
        {/* ── 1. What Is Fractional Art Ownership ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">What Is Fractional Art Ownership?</h2>
          <div className="space-y-3 text-sm text-arc-text-2 leading-relaxed">
            <p>
              Fractional ownership divides a single high-value artwork into a defined number of shares.
              Each share represents a proportional ownership stake in the underlying physical asset.
              Shareholders receive pro-rata rights to dividends, governance votes, and appreciation.
            </p>
            <p>
              Traditional art investing requires significant capital — a single museum-grade painting can cost
              $100,000 to $50 million. Fractional ownership removes this barrier, allowing investors to build
              diversified art portfolios starting from the price of a single share.
            </p>

            {/* Example */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 my-4">
              <p className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-2">Example</p>
              <p className="text-sm text-arc-text-2">
                A painting appraised at <strong className="text-arc-text-1">$500,000</strong> is fractionalized into{' '}
                <strong className="text-arc-text-1">5,000 shares</strong> at{' '}
                <strong className="text-arc-text-1">$100 per share</strong>. An investor purchasing 50 shares
                acquires a 1% ownership stake for $5,000. If the artwork appreciates to $600,000, each share is
                now worth $120 — a 20% return.
              </p>
            </div>

            {/* Mini-glossary */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
              <p className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-3">Key Terms</p>
              <dl className="space-y-2 text-sm">
                <div className="flex gap-2">
                  <dt className="text-arc-text-1 font-medium min-w-[120px]">Share</dt>
                  <dd className="text-arc-text-2">A unit of fractional ownership in an artwork.</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-arc-text-1 font-medium min-w-[120px]">Art IPO</dt>
                  <dd className="text-arc-text-2">The initial public offering where shares are first sold to investors.</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-arc-text-1 font-medium min-w-[120px]">Market Cap</dt>
                  <dd className="text-arc-text-2">Share price multiplied by total shares — the market valuation of the artwork.</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-arc-text-1 font-medium min-w-[120px]">Dividend</dt>
                  <dd className="text-arc-text-2">Revenue distributed to shareholders from loans, licensing, and sales.</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-arc-text-1 font-medium min-w-[120px]">Quorum</dt>
                  <dd className="text-arc-text-2">The minimum voting participation required for a governance proposal to be valid.</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* ── 2. How the Exchange Works ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">How the Exchange Works</h2>
          <div className="space-y-8">
            {[
              {
                step: '1',
                title: 'Authentication & Certification',
                content: 'Every artwork undergoes optical fingerprinting and quality scoring through Chroma Master Studio. The resulting fingerprint hash is stored on-chain, creating an immutable provenance record. Only artworks that meet museum-grade quality thresholds are accepted for listing.',
              },
              {
                step: '2',
                title: 'Initial Public Offering (Art IPO)',
                content: 'The artwork is divided into a fixed number of shares at a set price per share. During the funding round, investors purchase shares directly. Once the funding goal is met (or the round closes), shares become tradeable on the secondary market. If the minimum funding threshold is not reached, all investments are returned.',
              },
              {
                step: '3',
                title: 'Secondary Market Trading',
                content: 'After the IPO closes, shares trade on the ARC Exchange order book. Investors place limit orders (specify price) or market orders (execute at best available price). The matching engine pairs buyers and sellers in real-time. Prices are determined by supply and demand, with full order book transparency.',
              },
              {
                step: '4',
                title: 'Governance & Dividends',
                content: 'Shareholders vote on proposals affecting the artwork: exhibition loans, licensing deals, derivative creation, and governance changes. Voting power is proportional to share ownership (one share = one vote). Revenue from approved activities is distributed as dividends, paid pro-rata to all shareholders.',
              },
            ].map((s) => (
              <div key={s.step} className="flex gap-4">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)] text-sm font-bold border border-[var(--exchange-accent-border)]">
                  {s.step}
                </span>
                <div>
                  <h3 className="text-base font-semibold text-arc-text-1 mb-1">{s.title}</h3>
                  <p className="text-sm text-arc-text-2 leading-relaxed">{s.content}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── 3. Fee Structure ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">Fee Structure</h2>
          <p className="text-sm text-arc-text-2 mb-4">
            ARC Exchange operates a transparent, flat-fee model. There are no hidden charges, platform fees, or custody costs.
          </p>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1">
                  <th className="text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2">Activity</th>
                  <th className="text-right text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2">Fee</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {[
                  ['Secondary market trade', '2.5% per transaction'],
                  ['IPO share purchase', 'No fee'],
                  ['Account creation', 'Free'],
                  ['Custody & storage', 'Free (covered by platform)'],
                  ['Governance voting', 'Free'],
                  ['Dividend distribution', 'No fee'],
                  ['Withdrawal', 'No fee'],
                ].map(([activity, fee]) => (
                  <tr key={activity} className="border-b border-arc-border-1 last:border-0">
                    <td className="px-4 py-2 text-arc-text-2">{activity}</td>
                    <td className="px-4 py-2 text-right text-arc-text-1 font-medium">{fee}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── 4. Security & Custody ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">Security & Custody</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                title: 'Physical Custody',
                desc: 'Artworks are stored in climate-controlled, insured, museum-grade storage facilities. Temperature, humidity, and light exposure are monitored continuously. All facilities carry comprehensive fine art insurance.',
              },
              {
                title: 'Digital Security',
                desc: 'The platform uses JWT-based authentication with MFA, IP blocklisting, token revocation, and encrypted data at rest. All API endpoints are rate-limited and monitored by automated anomaly detection.',
              },
              {
                title: 'Optical Certification',
                desc: 'Each artwork is fingerprinted using Chroma Master Studio, producing a unique optical hash. This fingerprint verifies authenticity and condition at any point, preventing forgery and substitution.',
              },
              {
                title: 'Ownership Records',
                desc: 'All share ownership, transfers, and governance votes are recorded on an immutable ledger. Shareholders can audit the full transaction history of any artwork at any time.',
              },
            ].map((item) => (
              <div key={item.title} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-1.5">{item.title}</h3>
                <p className="text-xs text-arc-text-2 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── 5. Governance Model ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">Governance Model</h2>
          <div className="space-y-3 text-sm text-arc-text-2 leading-relaxed">
            <p>
              ARC Exchange gives shareholders real decision-making power over the artworks they own.
              Governance is transparent, on-chain, and proportional to ownership.
            </p>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 space-y-2">
              <div className="flex gap-2">
                <span className="text-arc-text-1 font-medium min-w-[120px] text-sm">Voting Power</span>
                <span className="text-sm text-arc-text-2">1 share = 1 vote. Voting power is proportional to holdings.</span>
              </div>
              <div className="flex gap-2">
                <span className="text-arc-text-1 font-medium min-w-[120px] text-sm">Proposal Types</span>
                <span className="text-sm text-arc-text-2">Exhibition loans, licensing deals, derivative creation, forced buyout, governance changes.</span>
              </div>
              <div className="flex gap-2">
                <span className="text-arc-text-1 font-medium min-w-[120px] text-sm">Quorum</span>
                <span className="text-sm text-arc-text-2">A minimum percentage of total voting power must participate for the vote to be valid.</span>
              </div>
              <div className="flex gap-2">
                <span className="text-arc-text-1 font-medium min-w-[120px] text-sm">Execution</span>
                <span className="text-sm text-arc-text-2">Passed proposals are executed automatically. Results and revenue are distributed to shareholders.</span>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. Risk Disclosures ── */}
        <section>
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-4">Risk Disclosures</h2>
          <p className="text-sm text-arc-text-2 mb-4">
            Investing in fractional art shares involves risk. You should carefully consider the following
            before making any investment decisions.
          </p>
          <div className="space-y-3">
            {[
              { title: 'Market Risk', desc: 'Share prices fluctuate based on supply and demand and may decline below your purchase price. The art market can be volatile and illiquid during downturns.' },
              { title: 'Liquidity Risk', desc: 'While the exchange provides a secondary market, there is no guarantee of buyer availability. You may not be able to sell shares at your desired price or timeframe.' },
              { title: 'Appraisal Risk', desc: 'Art valuations are subjective and may vary between appraisers. The appraised value may not reflect the market price of shares.' },
              { title: 'Custody Risk', desc: 'Physical artworks are subject to damage, theft, or loss, despite comprehensive insurance and security measures.' },
              { title: 'Regulatory Risk', desc: 'Changes in securities regulations, tax law, or international trade policies may affect the operation of the exchange or the value of your holdings.' },
              { title: 'Concentration Risk', desc: 'Investing heavily in a single artwork or artist concentrates risk. Diversification across multiple artworks and asset classes is recommended.' },
            ].map((risk) => (
              <div key={risk.title} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{risk.title}</h3>
                <p className="text-xs text-arc-text-2 leading-relaxed">{risk.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── 7. FAQ ── */}
        <section className="border-t border-arc-border-1 pt-10">
          <h2 className="text-xl font-bold text-arc-text-1 font-display mb-6">Frequently Asked Questions</h2>

          <div className="space-y-6">
            {[
              ['What is fractional art ownership?', 'Fractional ownership allows multiple investors to own shares in a single artwork. Each share represents a proportional ownership stake, giving you exposure to the art market without purchasing an entire piece.'],
              ['How are artworks authenticated?', 'Every artwork on ARC Exchange undergoes optical certification through Chroma Master Studio, producing a verifiable fingerprint hash and quality score. Only museum-grade works meeting strict quality thresholds are accepted for listing.'],
              ['What fees are charged?', 'A 2.5% transaction fee is applied to each secondary market trade. There are no account fees, custody fees, IPO purchase fees, or hidden charges.'],
              ['Can I earn dividends?', 'Yes. Revenue from exhibition loans, licensing deals, and print sales is distributed proportionally to shareholders as dividends. The frequency and amount depend on approved governance proposals.'],
              ['How do I buy shares?', 'During an Art IPO, purchase shares directly at the offering price. On the secondary market, place a limit order (specify your price) or a market order (execute at the best available price) through the trading interface.'],
              ['What is an Art IPO?', 'An Art IPO (Initial Public Offering) is the first time an artwork\'s shares are offered to investors. The artwork is divided into a set number of shares at a fixed price. Once the funding goal is reached, shares begin trading on the secondary market.'],
              ['How is share price determined?', 'During the IPO, the price is set based on the appraised value divided by total shares. On the secondary market, prices are determined by supply and demand through the order book.'],
              ['Can I sell my shares at any time?', 'You can place a sell order at any time the market is open. However, execution depends on buyer availability. Limit orders execute only when a matching buyer is found at your specified price.'],
              ['What happens if an artwork is damaged?', 'All artworks are insured while in custody. In the event of damage or loss, insurance proceeds are distributed proportionally to shareholders based on their ownership stake.'],
              ['How does governance voting work?', 'Shareholders vote on proposals affecting the artwork they own. Each share equals one vote. Proposals require a minimum quorum to be valid. Types include exhibition loans, licensing deals, derivative works, and governance changes.'],
              ['What types of proposals can be submitted?', 'Exhibition loans (lending to galleries/museums), licensing deals (reproduction rights), derivative creation (prints/merchandise), forced buyout (selling the entire artwork), and governance changes (modifying rules).'],
              ['Is my investment insured?', 'The physical artwork is insured against damage, theft, and loss. However, share price fluctuations are not insured — investment returns are subject to market risk.'],
              ['What is the minimum investment?', 'The minimum investment is one share. Share prices vary by artwork but typically range from $10 to $1,000, making art investing accessible to a broad range of investors.'],
              ['How are dividends paid?', 'Dividends are credited to your ARC Exchange account after a revenue-generating event (exhibition loan payment, licensing fee, etc.) is finalized. You can withdraw funds or reinvest in additional shares.'],
              ['Do I need to be an accredited investor?', 'ARC Exchange requires KYC verification for all investors but does not require accredited investor status for standard share purchases. Certain high-value offerings may have additional requirements.'],
            ].map(([q, a]) => (
              <div key={q}>
                <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{q}</h3>
                <p className="text-sm text-arc-text-2">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── CTA ── */}
        <div className="text-center pt-4">
          <Link
            href="/discover"
            className="inline-flex px-8 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
          >
            Start Exploring
          </Link>
        </div>
      </div>
    </div>
  );
}
