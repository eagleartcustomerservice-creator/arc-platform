import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';

export default function TermsPage() {
  return (
    <section>
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20 lg:px-8">
        <SectionHeading
          accent="Legal"
          title="Terms of Service"
          subtitle="Last updated: February 2026"
        />

        <div className="mt-10 space-y-6">
          {[
            {
              heading: '1. Acceptance of Terms',
              body: 'By accessing or using Eagle Print Studio services, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use our services.',
            },
            {
              heading: '2. Services',
              body: 'Eagle Print Studio provides professional print production services including fine art giclée, large format, canvas, and rigid substrate printing. All services are subject to availability and our production capabilities.',
            },
            {
              heading: '3. Orders & Payment',
              body: 'All orders are subject to review by our prepress team. Payment is required before production begins. Prices are subject to change without notice, though confirmed orders will honour the quoted price.',
            },
            {
              heading: '4. File Requirements',
              body: 'Customers are responsible for providing print-ready files that meet our specifications. We offer proofing services but do not assume responsibility for errors in customer-supplied files.',
            },
            {
              heading: '5. Intellectual Property',
              body: 'You retain all rights to your artwork and files. By submitting files for printing, you represent that you have the right to reproduce the content. Eagle Print Studio does not claim ownership of customer files.',
            },
            {
              heading: '6. Limitation of Liability',
              body: 'Eagle Print Studio\'s liability is limited to the cost of the print order. We are not liable for consequential, incidental, or indirect damages arising from the use of our services.',
            },
            {
              heading: '7. Contact',
              body: 'For questions about these terms, contact us at studio@eagleprint.com.',
            },
          ].map(({ heading, body }) => (
            <Card key={heading}>
              <h2 className="text-sm font-semibold text-arc-text-1">{heading}</h2>
              <p className="mt-2 text-xs leading-relaxed text-arc-text-2">{body}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
