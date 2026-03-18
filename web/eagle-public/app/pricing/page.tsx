import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { Badge } from '../../components/Badge';
import { EagleButton } from '../../components/EagleButton';
import { PrintCalculator } from '../../components/PrintCalculator';

/* ── Pricing tables ── */
const FINE_ART_PRICES = [
  { size: '8 × 10″', rag: '$2.88', baryta: '$2.56', canvas: '$3.52' },
  { size: '11 × 14″', rag: '$5.54', baryta: '$4.93', canvas: '$6.78' },
  { size: '16 × 20″', rag: '$11.52', baryta: '$10.24', canvas: '$14.08' },
  { size: '20 × 24″', rag: '$17.28', baryta: '$15.36', canvas: '$21.12' },
  { size: '24 × 36″', rag: '$31.10', baryta: '$27.65', canvas: '$38.02' },
  { size: '30 × 40″', rag: '$43.20', baryta: '$38.40', canvas: '$52.80' },
  { size: '40 × 60″', rag: '$86.40', baryta: '$76.80', canvas: '$105.60' },
];

const RIGID_PRICES = [
  { size: '8 × 10″', metal: '$6.08', dibond: '$5.12', acrylic: '$7.20' },
  { size: '11 × 14″', metal: '$11.70', dibond: '$9.86', acrylic: '$13.86' },
  { size: '16 × 20″', metal: '$24.32', dibond: '$20.48', acrylic: '$28.80' },
  { size: '20 × 24″', metal: '$36.48', dibond: '$30.72', acrylic: '$43.20' },
  { size: '24 × 36″', metal: '$65.66', dibond: '$55.30', acrylic: '$77.76' },
  { size: '30 × 40″', metal: '$91.20', dibond: '$76.80', acrylic: '$108.00' },
  { size: '40 × 60″', metal: '$182.40', dibond: '$153.60', acrylic: '$216.00' },
];

const VOLUME_TIERS = [
  { range: '1 – 4', discount: 'Standard pricing', badge: null },
  { range: '5 – 24', discount: '10% off', badge: 'green' as const },
  { range: '25 – 99', discount: '20% off', badge: 'green' as const },
  { range: '100 – 499', discount: '30% off', badge: 'orange' as const },
  { range: '500+', discount: '40% off', badge: 'orange' as const },
];

const FAQ_ITEMS = [
  {
    q: 'What file formats do you accept?',
    a: 'We accept TIFF, PSD, PDF, JPEG, and PNG files. For best results, submit files at 300 DPI in Adobe RGB or sRGB. We also accept ProPhoto RGB and will convert as needed.',
  },
  {
    q: 'Do you offer hard proofs?',
    a: 'Yes. Hard proofs are available for any substrate at the cost of a single print plus a £5 proofing fee. Turnaround is 24 hours for proofs.',
  },
  {
    q: 'What is your turnaround time?',
    a: 'Standard turnaround is 48 hours from proof approval. Rush orders (24 hours) are available for a 50% surcharge. Commercial orders over 100 units are quoted individually.',
  },
  {
    q: 'Do prices include shipping?',
    a: 'Shipping is calculated at checkout based on size, weight, and destination. We ship nationwide via tracked courier. Free shipping is available on orders over $500.',
  },
  {
    q: 'Can I get a custom quote?',
    a: 'Absolutely. For custom sizes, substrates, or volumes not listed here, contact us directly. We respond within 4 business hours with a detailed quote.',
  },
  {
    q: 'Do you offer colour management services?',
    a: 'Every file is reviewed for colour profile, resolution, and gamut. We generate custom ICC profiles for each substrate and offer soft-proofing via our portal before production.',
  },
];

export default function PricingPage() {
  return (
    <>
      {/* Header */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Pricing"
            title="Transparent Print Pricing"
            subtitle="All prices shown are per-unit base rates before volume discounts. Final pricing depends on file specifications and production requirements."
          />
        </div>
      </section>

      {/* Fine Art Pricing */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="orange">Papers</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Fine Art & Canvas
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Per-unit base prices for cotton rag, baryta, and gallery-wrap canvas.
          </p>

          <Card className="mt-8 overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1 bg-arc-bg-3/50">
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Size
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Cotton Rag
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Baryta
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Canvas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {FINE_ART_PRICES.map(({ size, rag, baryta, canvas }, i) => (
                    <tr
                      key={size}
                      className={`${i < FINE_ART_PRICES.length - 1 ? 'border-b border-arc-border-1' : ''}`}
                    >
                      <td className="px-5 py-3 font-medium text-arc-text-1">{size}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{rag}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{baryta}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{canvas}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </section>

      {/* Rigid Pricing */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="green">Rigid</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Rigid Substrates
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Per-unit base prices for ChromaLuxe metal, Dibond, and acrylic face-mount.
          </p>

          <Card className="mt-8 overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1 bg-arc-bg-3/50">
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Size
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      ChromaLuxe
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Dibond
                    </th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Acrylic
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RIGID_PRICES.map(({ size, metal, dibond, acrylic }, i) => (
                    <tr
                      key={size}
                      className={`${i < RIGID_PRICES.length - 1 ? 'border-b border-arc-border-1' : ''}`}
                    >
                      <td className="px-5 py-3 font-medium text-arc-text-1">{size}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{metal}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{dibond}</td>
                      <td className="px-5 py-3 text-right text-arc-text-2">{acrylic}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </section>

      {/* Volume Discounts */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Volume"
            title="Volume Discounts"
            subtitle="Automatic discounts applied at checkout. All substrates qualify."
          />

          <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {VOLUME_TIERS.map(({ range, discount, badge }) => (
              <Card key={range}>
                <div className="text-center">
                  <p className="text-lg font-semibold text-arc-text-1 font-display">{range}</p>
                  <p className="text-xs text-arc-text-3 mt-1">units</p>
                  <div className="mt-3">
                    {badge ? (
                      <Badge color={badge}>{discount}</Badge>
                    ) : (
                      <span className="text-xs text-arc-text-2">{discount}</span>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Standard Photo Paper note */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge>Standard</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Standard Photo Paper
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Budget-friendly option for proofs, portfolios, and commercial prints. Base rate: $0.008 per square inch.
            Available in matte, gloss, and satin finishes (+5% for coated finishes). Use the calculator below for an instant estimate.
          </p>
        </div>
      </section>

      {/* Calculator */}
      <PrintCalculator />

      {/* FAQ */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="FAQ"
            title="Common Questions"
            subtitle="Everything you need to know about pricing, turnaround, and ordering."
          />

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FAQ_ITEMS.map(({ q, a }) => (
              <Card key={q}>
                <h3 className="text-sm font-semibold text-arc-text-1">{q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-arc-text-2">{a}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Card highlight className="text-center py-12 px-8">
            <SectionHeading
              accent="Custom Quote"
              title="Need a Custom Price?"
              subtitle="For custom sizes, substrates, or volumes not listed here — get in touch. We respond within 4 business hours."
            />
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <EagleButton href="/contact" size="lg">
                Request a Quote
              </EagleButton>
              <EagleButton href="/order" variant="secondary" size="lg">
                Place an Order
              </EagleButton>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
