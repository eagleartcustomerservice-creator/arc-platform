const TOC = [
  { id: 'definitions', label: '1. Definitions' },
  { id: 'grant-of-rights', label: '2. Grant of Rights' },
  { id: 'license-scope', label: '3. License Scope' },
  { id: 'territory-duration', label: '4. Territory & Duration' },
  { id: 'fees-payment', label: '5. Fees & Payment' },
  { id: 'usage-reporting', label: '6. Usage Reporting' },
  { id: 'intellectual-property', label: '7. Intellectual Property' },
  { id: 'warranties', label: '8. Warranties' },
  { id: 'indemnification', label: '9. Indemnification' },
  { id: 'liability', label: '10. Limitation of Liability' },
  { id: 'termination', label: '11. Termination' },
  { id: 'dispute-resolution', label: '12. Dispute Resolution' },
  { id: 'miscellaneous', label: '13. Miscellaneous' },
];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 mb-12">
      <h2 className="text-lg font-bold text-arc-text-1 font-display mb-4 pb-2 border-b border-arc-border-1">{title}</h2>
      <div className="prose-sm text-sm text-arc-text-2 space-y-4">{children}</div>
    </section>
  );
}

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-arc-black">
      {/* ── Hero ──────────────────────────────────── */}
      <section className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:px-8 text-center">
          <div className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-dim px-3 py-1 mb-6">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-arc-purple-1">Legal</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-arc-text-1 font-display mb-4">Licensing Terms &amp; Conditions</h1>
          <p className="text-sm text-arc-text-2 max-w-xl mx-auto">
            These terms govern the licensing of fine art through the ARC platform. Last updated March 2026.
          </p>
        </div>
      </section>

      {/* ── Content with sticky TOC ───────────────── */}
      <div className="max-w-7xl mx-auto px-6 py-16 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-12">
          {/* Sticky TOC */}
          <aside className="hidden lg:block">
            <nav className="sticky top-24">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Contents</h3>
              <ul className="space-y-2">
                {TOC.map((item) => (
                  <li key={item.id}>
                    <a href={`#${item.id}`} className="text-xs text-arc-text-2 hover:text-arc-gold-1 transition-colors">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>

          {/* Content */}
          <div className="max-w-4xl">
            <Section id="definitions" title="1. Definitions">
              <p>&quot;Licensor&quot; refers to the artist, rights holder, or authorized representative who owns the intellectual property rights to the artwork listed on the ARC platform.</p>
              <p>&quot;Licensee&quot; refers to any individual or organization that obtains licensing rights through the ARC platform, whether for personal, commercial, editorial, or institutional use.</p>
              <p>&quot;Licensed Work&quot; refers to any artwork, image, reproduction, or derivative authorized under the terms of a specific license agreement executed through the ARC platform.</p>
              <p>&quot;License Fee&quot; refers to the monetary compensation paid by the Licensee to the Licensor in exchange for the granted rights, as specified in the license agreement.</p>
              <p>&quot;Platform&quot; refers to the ARC Trust Licensing Portal and all associated services, APIs, and infrastructure used to facilitate licensing transactions.</p>
            </Section>

            <Section id="grant-of-rights" title="2. Grant of Rights">
              <p><strong>For Individual Licensees:</strong> Upon payment of the applicable license fee, the Licensor grants the Licensee a non-exclusive, non-transferable right to use the Licensed Work as specified in the license agreement. Individual licenses are limited to the named licensee and may not be sublicensed, assigned, or transferred without written consent from the Licensor.</p>
              <p><strong>For Commercial Licensees:</strong> Commercial licenses grant broader usage rights as specified in the agreement, including the right to reproduce, distribute, and display the Licensed Work in connection with the Licensee&apos;s business operations. Commercial licenses may include sublicensing rights where explicitly stated in the license agreement.</p>
              <p>All rights not expressly granted in the license agreement are reserved by the Licensor. The Licensee acknowledges that the license does not constitute a transfer of ownership of the Licensed Work or any intellectual property rights therein.</p>
            </Section>

            <Section id="license-scope" title="3. License Scope">
              <p>Each license specifies the permitted use type (print, display, commercial, editorial, or digital), the approved media and formats, quantity limitations, and any restrictions on modification or derivative works.</p>
              <p><strong>Print Licenses</strong> specify the maximum number of reproductions, paper and print specifications, and whether the edition is limited or open.</p>
              <p><strong>Display Licenses</strong> define the exhibition context, duration, venue type, and whether digital or physical display is authorized.</p>
              <p><strong>Commercial Licenses</strong> detail the approved commercial applications, marketing channels, and any restrictions on competitive or controversial usage.</p>
              <p><strong>Editorial Licenses</strong> specify the publication context, circulation limits, and attribution requirements.</p>
              <p><strong>Digital Licenses</strong> define resolution limits, platform distribution rights, and whether the license extends to emerging digital contexts such as AR/VR environments.</p>
            </Section>

            <Section id="territory-duration" title="4. Territory & Duration">
              <p>Each license specifies a geographic territory (ranging from single-country to worldwide) and a duration (ranging from one-time use to perpetual). Territory and duration are independently scoped and clearly defined in every license agreement.</p>
              <p><strong>Individual Licensees:</strong> Standard licenses typically cover a single territory for a defined duration (commonly 1-3 years). Extensions and territory expansions are available at additional cost.</p>
              <p><strong>Commercial Licensees:</strong> Territory and duration scoping is fully customizable. Multi-territory licenses, rolling renewals, and perpetual licenses are available for qualifying use cases.</p>
            </Section>

            <Section id="fees-payment" title="5. Fees & Payment">
              <p>License fees are determined by the selected fee model (flat fee, subscription, revenue share, or per-location), the license scope, territory, and duration. All fees are quoted in USD unless otherwise specified.</p>
              <p>Payment is due upon execution of the license agreement. For subscription and revenue-share models, recurring payment terms are specified in the agreement. Late payments may incur interest at a rate of 1.5% per month on the outstanding balance.</p>
              <p>The Platform retains a service fee (disclosed at the time of transaction) to cover verification, certification, and platform services. Artist royalties and platform fees are transparently itemized in every transaction.</p>
            </Section>

            <Section id="usage-reporting" title="6. Usage Reporting">
              <p>Licensees operating under revenue-share or subscription models are required to submit usage reports at intervals specified in their license agreement (typically quarterly). Reports must include: units produced/distributed, revenue generated from the Licensed Work, territories where the work was used, and any sublicensing activity.</p>
              <p>The Platform reserves the right to audit usage reports and request supporting documentation. Failure to submit timely and accurate reports constitutes a material breach of the license agreement.</p>
            </Section>

            <Section id="intellectual-property" title="7. Intellectual Property">
              <p>All intellectual property rights in the Licensed Work remain with the Licensor. The license grants usage rights only and does not transfer copyright, moral rights, or any other intellectual property interests.</p>
              <p>The Licensee shall not remove, alter, or obscure any copyright notices, watermarks, or attribution markings on the Licensed Work. Proper attribution must be provided in all uses as specified in the license agreement.</p>
              <p>Any unauthorized use, reproduction, or distribution of the Licensed Work beyond the scope of the license constitutes infringement and may result in immediate termination of the license and legal action.</p>
            </Section>

            <Section id="warranties" title="8. Warranties">
              <p>The Licensor warrants that they have the legal authority to grant the license and that the Licensed Work does not infringe upon the intellectual property rights of any third party to the best of their knowledge.</p>
              <p>The Platform warrants that its verification and certification processes are conducted with reasonable care and in accordance with industry standards for provenance verification.</p>
              <p>The Licensed Work is provided &quot;as-is&quot; with respect to artistic merit, commercial viability, or fitness for a particular purpose. No warranty is made regarding the commercial success of any use of the Licensed Work.</p>
            </Section>

            <Section id="indemnification" title="9. Indemnification">
              <p>The Licensee agrees to indemnify and hold harmless the Licensor and the Platform from any claims, damages, or expenses arising from the Licensee&apos;s use of the Licensed Work beyond the scope of the license agreement.</p>
              <p>The Licensor agrees to indemnify and hold harmless the Licensee from any claims that the Licensed Work infringes upon the intellectual property rights of a third party, provided that the Licensee&apos;s use was within the scope of the license agreement.</p>
            </Section>

            <Section id="liability" title="10. Limitation of Liability">
              <p>To the maximum extent permitted by applicable law, neither party shall be liable for any indirect, incidental, special, consequential, or punitive damages arising from or related to this agreement, regardless of the theory of liability.</p>
              <p>The total cumulative liability of the Platform for any claims arising under or related to this agreement shall not exceed the total fees paid by the Licensee during the twelve (12) months preceding the claim.</p>
            </Section>

            <Section id="termination" title="11. Termination">
              <p>Either party may terminate a license agreement for material breach if the breaching party fails to cure such breach within thirty (30) days of written notice. Material breaches include non-payment, unauthorized use, and failure to submit required usage reports.</p>
              <p>Upon termination, the Licensee must immediately cease all use of the Licensed Work and destroy or return any copies or reproductions. Licenses for works already distributed in good faith prior to termination may continue under a limited wind-down period as specified in the termination notice.</p>
              <p>The Platform reserves the right to suspend or terminate access to the platform for violations of these terms, fraudulent activity, or actions that pose a risk to the integrity of the licensing system.</p>
            </Section>

            <Section id="dispute-resolution" title="12. Dispute Resolution">
              <p>The parties agree to first attempt to resolve any disputes arising under this agreement through good-faith negotiation. If negotiation fails, disputes shall be submitted to binding arbitration under the rules of the American Arbitration Association.</p>
              <p>Arbitration shall take place in the jurisdiction specified in the license agreement. The prevailing party in any arbitration or legal proceeding shall be entitled to recover reasonable attorneys&apos; fees and costs.</p>
              <p>Nothing in this section prevents either party from seeking injunctive relief in a court of competent jurisdiction to prevent irreparable harm pending the outcome of arbitration.</p>
            </Section>

            <Section id="miscellaneous" title="13. Miscellaneous">
              <p><strong>Entire Agreement:</strong> The license agreement, together with these Terms &amp; Conditions, constitutes the entire agreement between the parties and supersedes all prior or contemporaneous agreements, representations, or understandings.</p>
              <p><strong>Amendments:</strong> These terms may be updated from time to time. Continued use of the Platform after changes are posted constitutes acceptance of the updated terms. Material changes will be communicated via email to active licensees.</p>
              <p><strong>Severability:</strong> If any provision of this agreement is held to be invalid or unenforceable, the remaining provisions shall continue in full force and effect.</p>
              <p><strong>Waiver:</strong> Failure by either party to enforce any provision of this agreement shall not constitute a waiver of that provision or the right to enforce it at a later time.</p>
              <p><strong>Assignment:</strong> The Licensee may not assign or transfer the license without prior written consent from the Licensor. The Licensor may assign its rights and obligations under this agreement in connection with a merger, acquisition, or sale of assets.</p>
              <p><strong>Governing Law:</strong> This agreement shall be governed by and construed in accordance with the laws of the State of New York, without regard to its conflict of laws principles.</p>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}
