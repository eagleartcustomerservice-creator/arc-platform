'use client';

/**
 * Support Page
 *
 * FAQ accordion, contact information, and session preparation checklist.
 */

import { SectionHeading } from '../../components/SectionHeading';
import { FAQAccordion, type FAQItem } from '../../components/FAQAccordion';
import { ChromaButton } from '../../components/ChromaButton';

const FAQ_ITEMS: FAQItem[] = [
  {
    question: 'What types of artwork can you capture?',
    answer: 'We capture paintings (oil, acrylic, watercolor), drawings, prints, photographs, mixed media, textiles, and sculptures. Our systems are optimized for 2D works but we can also produce 3D documentation for sculptural pieces. Contact us for unusual formats or very large works.',
  },
  {
    question: 'How should I prepare my artwork for a session?',
    answer: 'Ensure your artwork is clean and free of loose debris. Remove any temporary frames or coverings. If the work is framed, we can capture it framed or unframed — let us know your preference when booking. For fragile or valuable pieces, please complete the intake form to note any special handling requirements.',
  },
  {
    question: 'What is the difference between Standard and Pro capture?',
    answer: 'Standard Capture delivers high-resolution files (up to 100MP) with professional color calibration, suitable for most reproduction and archival needs. Pro Capture adds multi-spectral imaging, texture mapping, and 3D surface data at 150MP+ resolution — ideal for museum-grade archives and the highest-quality reproductions.',
  },
  {
    question: 'How do the ownership models work?',
    answer: 'With Eagle-Retained, we capture your art at a lower cost but retain reproduction rights for the digital master. You receive print-ready files for personal use. With Artist IP Buyout, you pay more but own all rights to the digital master, including commercial reproduction and licensing. Visit our Pricing page for full details.',
  },
  {
    question: 'Is my artwork insured during the session?',
    answer: 'Yes. All artwork in our studio is fully insured from the moment it arrives until it leaves. Our facility has 24/7 security monitoring, climate control, and fire suppression. For high-value pieces, please note the insurance value on your intake form.',
  },
  {
    question: 'How long does the capture process take?',
    answer: 'A Standard Capture session typically takes 30-60 minutes per piece. Pro Capture sessions take 60-90 minutes due to the additional multi-spectral and texture passes. File processing and delivery takes 3-7 business days depending on your capture level.',
  },
  {
    question: 'Can I cancel or reschedule my booking?',
    answer: 'You can reschedule up to 24 hours before your session at no charge. Cancellations within 24 hours may be subject to a rebooking fee. Contact our support team to make changes to your booking.',
  },
  {
    question: 'What file formats will I receive?',
    answer: 'Standard Capture delivers TIFF and JPEG files in Adobe RGB. Pro Capture includes all Standard formats plus RAW/DNG source files, ProPhoto RGB profiles, and any additional texture or spectral data files.',
  },
  {
    question: 'What is the blockchain provenance certificate?',
    answer: 'Every digital master is registered on-chain with a unique hash, timestamp, and ownership record. This creates an immutable proof of authenticity that can be independently verified at any time — like a digital fingerprint for your artwork.',
  },
];

const PREP_CHECKLIST = [
  'Clean artwork surface gently (remove dust, no solvents)',
  'Note any existing damage or condition issues',
  'Decide if you want the work captured framed or unframed',
  'Complete your online intake form with artwork details',
  'Note any special handling requirements (fragile, oversized)',
  'Provide insurance valuation for high-value pieces',
  'Bring any authentication or provenance documents',
  'Choose your ownership model before your session',
];

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      {/* Header */}
      <SectionHeading
        title="Support & FAQ"
        subtitle="Everything you need to know about Chroma capture sessions."
      />

      {/* FAQ */}
      <div className="mt-14 max-w-3xl mx-auto">
        <FAQAccordion items={FAQ_ITEMS} />
      </div>

      {/* Preparation Checklist */}
      <div className="mt-20" id="preparation">
        <SectionHeading
          title="Session Preparation"
          subtitle="Follow this checklist to ensure your capture session goes smoothly."
        />
        <div className="mt-10 mx-auto max-w-2xl rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 sm:p-8">
          <ul className="space-y-3">
            {PREP_CHECKLIST.map((item, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-arc-border-2 bg-arc-bg-3 text-[10px] font-bold text-arc-text-3 mt-0.5">
                  {i + 1}
                </span>
                <span className="text-sm text-arc-text-2">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Contact */}
      <div className="mt-20" id="contact">
        <SectionHeading
          title="Get in Touch"
          subtitle="Have a question that isn't covered above? Our team is here to help."
        />
        <div className="mt-10 grid gap-6 md:grid-cols-3 max-w-3xl mx-auto">
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#00b4d8]/10 text-[#00b4d8]">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
              </svg>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-arc-text-1">Email</h3>
            <p className="mt-1 text-sm text-[#00b4d8]">studio@chroma.arc</p>
          </div>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#00b4d8]/10 text-[#00b4d8]">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
              </svg>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-arc-text-1">Phone</h3>
            <p className="mt-1 text-sm text-[#00b4d8]">(555) 123-4567</p>
          </div>
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#00b4d8]/10 text-[#00b4d8]">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
              </svg>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-arc-text-1">Studio</h3>
            <p className="mt-1 text-sm text-arc-text-2">Open Mon-Sat, 9am-6pm</p>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="mt-16 text-center">
        <ChromaButton href="/book" size="lg">
          Book a Session
        </ChromaButton>
      </div>
    </div>
  );
}
