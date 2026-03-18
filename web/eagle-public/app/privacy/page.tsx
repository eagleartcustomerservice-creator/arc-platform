import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';

export default function PrivacyPage() {
  return (
    <section>
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20 lg:px-8">
        <SectionHeading
          accent="Legal"
          title="Privacy Policy"
          subtitle="Last updated: February 2026"
        />

        <div className="mt-10 space-y-6">
          {[
            {
              heading: '1. Information We Collect',
              body: 'We collect information you provide when placing orders (name, email, shipping address) and technical data (browser type, IP address) for analytics and security purposes.',
            },
            {
              heading: '2. How We Use Information',
              body: 'Your information is used to process orders, communicate about your projects, improve our services, and comply with legal obligations. We do not sell your personal information to third parties.',
            },
            {
              heading: '3. File Handling',
              body: 'Customer files are stored securely during production and retained for 30 days after order completion for reprint requests. Files are permanently deleted after this period unless you request otherwise.',
            },
            {
              heading: '4. Cookies',
              body: 'We use essential cookies for site functionality and analytics cookies to understand usage patterns. You can disable non-essential cookies through your browser settings.',
            },
            {
              heading: '5. Data Security',
              body: 'We implement industry-standard security measures to protect your data, including encrypted connections (TLS), secure file storage, and access controls.',
            },
            {
              heading: '6. Your Rights',
              body: 'You may request access to, correction of, or deletion of your personal data at any time by contacting us at studio@eagleprint.com.',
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
