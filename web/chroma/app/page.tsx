/**
 * Chroma Public Storefront — Home Page
 *
 * Landing page with hero, trust signals, service highlights, and process overview.
 */

import { Hero } from '../components/Hero';
import { TrustStrip } from '../components/TrustStrip';
import { ServiceHighlights } from '../components/ServiceHighlights';
import { HowItWorks } from '../components/HowItWorks';
import { SectionHeading } from '../components/SectionHeading';
import { ChromaButton } from '../components/ChromaButton';

export default function HomePage() {
  return (
    <>
      <Hero />
      <TrustStrip />
      <ServiceHighlights />
      <HowItWorks />

      {/* CTA Section */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="rounded-[var(--arc-radius-card)] border border-[#00b4d8]/20 bg-gradient-to-br from-[#00b4d8]/5 to-transparent p-10 text-center sm:p-14">
          <SectionHeading
            title="Ready to Digitize Your Art?"
            subtitle="Book a capture session today. Choose your ownership model and get museum-grade digital masters of your artwork."
          />
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <ChromaButton href="/book" size="lg">
              Book a Session
            </ChromaButton>
            <ChromaButton href="/pricing" variant="secondary" size="lg">
              Compare Pricing
            </ChromaButton>
          </div>
        </div>
      </section>
    </>
  );
}
