import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { EagleButton } from '../../components/EagleButton';

export default function ShippingPolicyPage() {
  return (
    <section>
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20 lg:px-8">
        <SectionHeading
          accent="Legal"
          title="Shipping Policy"
          subtitle="Last updated: February 2026"
        />

        <div className="mt-10 space-y-6">
          {[
            {
              heading: 'Standard Shipping',
              body: 'Standard orders ship within 48 hours of proof approval via tracked courier. Delivery times vary by destination but are typically 3–7 business days within the continental United States.',
            },
            {
              heading: 'Rush Shipping',
              body: 'Rush orders ship within 24 hours of proof approval for a 50% surcharge on the print price. Expedited courier options are available at checkout.',
            },
            {
              heading: 'Packaging',
              body: 'All prints are packaged with archival tissue, corner protectors, and shipped in rigid mailers or custom crates (for oversize pieces). Canvas and rigid substrates are double-boxed for added protection.',
            },
            {
              heading: 'Free Shipping',
              body: 'Free standard shipping is available on orders totalling $500 or more (before tax). This applies to domestic shipments only.',
            },
            {
              heading: 'International Shipping',
              body: 'International shipping is available on request. Contact us for a quote that includes customs documentation and duties estimation.',
            },
            {
              heading: 'Drop Shipping',
              body: 'Commercial accounts can ship directly to their customers with custom packaging and packing slips. Contact us to set up drop-ship capabilities on your account.',
            },
          ].map(({ heading, body }) => (
            <Card key={heading}>
              <h2 className="text-sm font-semibold text-arc-text-1">{heading}</h2>
              <p className="mt-2 text-xs leading-relaxed text-arc-text-2">{body}</p>
            </Card>
          ))}
        </div>

        <div className="mt-10 text-center">
          <EagleButton href="/contact" variant="secondary">
            Questions? Contact Us
          </EagleButton>
        </div>
      </div>
    </section>
  );
}
