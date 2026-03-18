import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { Badge } from '../../components/Badge';
import { EagleButton } from '../../components/EagleButton';

const STATS = [
  { number: '12', label: 'Colour Channels', suffix: '' },
  { number: '100', label: 'Year Archival Rating', suffix: '+' },
  { number: '120', label: 'Inch Maximum Width', suffix: '″' },
  { number: '48', label: 'Hour Standard Turn', suffix: 'hr' },
];

const CERTIFICATIONS = [
  {
    title: 'G7 Master Qualified',
    description:
      'Our facility is certified under the G7 Master specification by Idealliance, ensuring consistent and predictable colour reproduction across all substrates and production runs.',
    badge: 'Colour',
    badgeColor: 'orange' as const,
  },
  {
    title: 'ICC Profile Management',
    description:
      'Custom ICC profiles are generated and maintained for every paper–press combination. We use X-Rite i1Pro 3 spectrophotometers for profiling and verification.',
    badge: 'Profiling',
    badgeColor: 'purple' as const,
  },
  {
    title: 'Archival Compliance',
    description:
      'All fine art substrates meet ANSI/NISO Z39.48 and ISO 9706 permanence standards. Pigment inks are rated for 100+ years of display life under glass.',
    badge: 'Archival',
    badgeColor: 'green' as const,
  },
  {
    title: 'Hahnemühle Certified Studio',
    description:
      'Authorised Hahnemühle Certified Studio — verified to meet Hahnemühle\'s standards for fine art printing, paper handling, and colour management.',
    badge: 'Partner',
    badgeColor: 'blue' as const,
  },
  {
    title: 'Canon Professional Partner',
    description:
      'Part of Canon\'s Professional Print Partner network with priority access to technical support, firmware updates, and new media certification programmes.',
    badge: 'Partner',
    badgeColor: 'blue' as const,
  },
  {
    title: 'Epson Digigraphie',
    description:
      'Certified under Epson\'s Digigraphie programme for fine art reproduction — ensuring print quality meets museum and gallery exhibition standards.',
    badge: 'Quality',
    badgeColor: 'orange' as const,
  },
];

export default function AboutPage() {
  return (
    <>
      {/* Stats bar */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="About Eagle"
            title="Professional Print Production"
            subtitle="Eagle Print Studio is a professional-grade print production facility operated by the ARC Platform. We deliver museum-quality output for artists, galleries, publishers, and brands."
          />

          <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {STATS.map(({ number, label, suffix }) => (
              <Card key={label}>
                <div className="text-center">
                  <p className="text-3xl font-semibold text-[#f77f00] font-display">
                    {number}<span className="text-lg">{suffix}</span>
                  </p>
                  <p className="mt-1 text-xs text-arc-text-3">{label}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <Badge color="orange">Mission</Badge>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
                Colour Accuracy Without Compromise
              </h2>
              <div className="mt-5 space-y-4 text-sm leading-relaxed text-arc-text-2">
                <p>
                  Every file that passes through our studio is colour-managed from ingest to output. We
                  generate custom ICC profiles for each paper–press combination, soft-proof against target
                  gamuts, and verify final output with spectrophotometric measurements.
                </p>
                <p>
                  Our 12-colour inksets (including dedicated Violet and Orange channels) cover a wider
                  gamut than conventional CMYK, reproducing subtle tonal gradations and vibrant saturated
                  hues that standard print shops simply cannot match.
                </p>
                <p>
                  We treat print production as a craft, not a commodity. Every order is reviewed by our
                  prepress team before going to press, and every print is inspected before packaging.
                </p>
              </div>
            </div>

            <Card>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                Production Standards
              </h3>
              <dl className="space-y-3">
                {[
                  ['Colour Matching', 'ΔE ≤ 2 (CIE2000) across runs'],
                  ['Resolution', '2400 × 1200 dpi native'],
                  ['Profiling', 'Custom ICC per substrate'],
                  ['Verification', 'X-Rite i1Pro 3 spectrophotometer'],
                  ['Proofing', 'Soft proof + optional hard proof'],
                  ['Inspection', '100% visual QC before packaging'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between text-sm">
                    <dt className="text-arc-text-2">{label}</dt>
                    <dd className="font-medium text-arc-text-1 text-right max-w-[55%]">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>
      </section>

      {/* Facility */}
      <section id="facility" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Badge color="purple">Facility</Badge>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Our Production Facility
          </h2>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-arc-text-2">
            Our climate-controlled production space is purpose-built for consistent print output. Temperature and
            humidity are maintained within tight tolerances to ensure ink adhesion, paper flatness, and colour
            stability across long production runs.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                title: 'Climate Control',
                desc: 'Temperature 20–22°C, humidity 45–55% RH. Monitored 24/7 with automated alerts.',
              },
              {
                title: 'D50 Viewing',
                desc: 'Dedicated D50 (5000K) proofing station for accurate colour evaluation under standard illuminant.',
              },
              {
                title: 'Paper Storage',
                desc: 'Dedicated paper room with humidity control. All substrates are acclimated 24 hours before use.',
              },
              {
                title: 'Ink Management',
                desc: '12-colour UltraChrome Pro and LUCIA PRO ink systems. Replaced on schedule, never run dry.',
              },
              {
                title: 'Finishing Area',
                desc: 'Dedicated space for trimming, stretching, mounting, and packaging. Lint-free environment.',
              },
              {
                title: 'Shipping Station',
                desc: 'Custom crating for oversize pieces. Archival tissue, corner protectors, and rigid mailers for standard orders.',
              },
            ].map(({ title, desc }) => (
              <Card key={title}>
                <h3 className="text-sm font-semibold text-arc-text-1">{title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-arc-text-2">{desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Certifications */}
      <section id="certifications" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Quality"
            title="Certifications & Partnerships"
            subtitle="Industry-recognised certifications that ensure consistent, museum-quality output."
          />

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CERTIFICATIONS.map(({ title, description, badge, badgeColor }) => (
              <Card key={title}>
                <Badge color={badgeColor}>{badge}</Badge>
                <h3 className="mt-3 text-sm font-semibold text-arc-text-1">{title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-arc-text-2">{description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ARC Platform */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">EAGLE</span>
                <span className="text-xs text-arc-text-3">by</span>
                <span className="text-sm font-semibold text-[#8B5CF6] font-display">ARC</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
                Powered by the ARC Platform
              </h2>
              <div className="mt-5 space-y-4 text-sm leading-relaxed text-arc-text-2">
                <p>
                  Eagle Print Studio is the production arm of the ARC Platform — a comprehensive digital
                  infrastructure for art, authentication, and commerce. ARC connects artists, galleries,
                  collectors, and institutions through a unified ecosystem.
                </p>
                <p>
                  Through ARC, every print produced by Eagle can be linked to its digital provenance
                  record, creating an unbroken chain from digital master to physical output. This enables
                  certificate-of-authenticity programmes, edition management, and collector verification.
                </p>
              </div>
            </div>

            <Card highlight>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                ARC Integration
              </h3>
              <ul className="space-y-3">
                {[
                  'Digital provenance for every print',
                  'Edition management & numbering',
                  'Certificate of Authenticity (COA)',
                  'Collector verification portal',
                  'Artist dashboard & analytics',
                  'API for automated workflows',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-sm text-arc-text-2">
                    <svg className="w-4 h-4 text-[#f77f00] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section>
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Card highlight className="text-center py-12 px-8">
            <SectionHeading
              accent="Get Started"
              title="Ready to Work With Us?"
              subtitle="Whether you need a single fine art print or a thousand-unit commercial run — we're ready to help."
            />
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <EagleButton href="/order" size="lg">
                Start an Order
              </EagleButton>
              <EagleButton href="/contact" variant="secondary" size="lg">
                Contact Us
              </EagleButton>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
