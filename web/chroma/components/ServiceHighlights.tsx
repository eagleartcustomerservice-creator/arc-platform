/**
 * ServiceHighlights — 3-card grid showcasing capture service tiers
 */

import { SectionHeading } from './SectionHeading';
import { ChromaButton } from './ChromaButton';

const SERVICES = [
  {
    name: 'Standard Capture',
    description:
      'High-resolution digitization perfect for prints, licensing, and digital archives. Ideal for artists building their catalog.',
    features: ['Up to 100MP resolution', 'Color-calibrated output', 'Print-ready files', 'Digital certificate'],
    accent: 'text-[#00b4d8] bg-[#00b4d8]/10 border-[#00b4d8]/30',
    iconBg: 'bg-[#00b4d8]/10',
    iconColor: 'text-[#00b4d8]',
  },
  {
    name: 'Pro Capture',
    description:
      'Museum-grade digitization with multi-angle lighting, texture mapping, and archival-quality masters for the most demanding applications.',
    features: ['150MP+ resolution', 'Multi-spectral imaging', 'Texture & depth mapping', '3D surface data'],
    accent: 'text-arc-gold-1 bg-arc-gold-1/10 border-arc-gold-1/30',
    iconBg: 'bg-arc-gold-1/10',
    iconColor: 'text-arc-gold-1',
  },
  {
    name: 'Quick Scan',
    description:
      'Efficient capture for documentation and cataloging. Perfect for estate inventories, insurance records, and quick digital records.',
    features: ['Fast turnaround', 'Batch processing', 'Basic color match', 'Web-ready output'],
    accent: 'text-arc-success bg-arc-success/10 border-arc-success/30',
    iconBg: 'bg-arc-success/10',
    iconColor: 'text-arc-success',
  },
];

export function ServiceHighlights() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <SectionHeading
        title="Capture Services"
        subtitle="Choose the level of digitization that matches your needs, from quick documentation to museum-grade archival masters."
      />

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {SERVICES.map((service) => (
          <div
            key={service.name}
            className="group rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 transition-all hover:border-arc-border-2 hover:shadow-[var(--arc-shadow-card)]"
          >
            {/* Badge */}
            <span className={`inline-flex items-center rounded-[var(--arc-radius-pill)] border px-2.5 py-0.5 text-xs font-semibold ${service.accent}`}>
              {service.name}
            </span>

            {/* Description */}
            <p className="mt-4 text-sm leading-relaxed text-arc-text-2">
              {service.description}
            </p>

            {/* Features */}
            <ul className="mt-5 space-y-2">
              {service.features.map((feature) => (
                <li key={feature} className="flex items-center gap-2 text-sm text-arc-text-2">
                  <svg className="w-4 h-4 shrink-0 text-arc-success" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                  </svg>
                  {feature}
                </li>
              ))}
            </ul>

            {/* CTA */}
            <div className="mt-6">
              <ChromaButton href="/book" variant="ghost" size="sm">
                Learn More &rarr;
              </ChromaButton>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
