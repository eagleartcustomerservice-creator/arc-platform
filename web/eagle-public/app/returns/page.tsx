import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { EagleButton } from '../../components/EagleButton';

export default function ReturnsPage() {
  return (
    <section>
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20 lg:px-8">
        <SectionHeading
          accent="Legal"
          title="Returns & Quality Guarantee"
          subtitle="Last updated: February 2026"
        />

        <div className="mt-10 space-y-6">
          {[
            {
              heading: 'Quality Guarantee',
              body: 'Every print is inspected before packaging. If you receive a print with a production defect — colour shift, banding, handling damage, or incorrect substrate — we will reprint your order at no cost.',
            },
            {
              heading: 'Reporting Issues',
              body: 'Contact us within 14 days of receiving your order with photos of the issue. Email studio@eagleprint.com with your order number and we will respond within 4 business hours.',
            },
            {
              heading: 'Reprints',
              body: 'Reprints for production defects are processed at no charge with priority turnaround. We cover return shipping for the defective item.',
            },
            {
              heading: 'Customer-Supplied Files',
              body: 'We do not accept returns for issues arising from customer-supplied files (low resolution, incorrect colour profiles, etc.) that were approved at the proofing stage. We strongly recommend reviewing your soft proof carefully before approving production.',
            },
            {
              heading: 'Cancellations',
              body: 'Orders may be cancelled before proof approval at no charge. Once production has begun, cancellation is subject to a production fee equal to 50% of the order total.',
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
            Report an Issue
          </EagleButton>
        </div>
      </div>
    </section>
  );
}
