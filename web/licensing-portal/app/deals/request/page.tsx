/**
 * Request — submit a licensing inquiry
 */

'use client';

import { LicensingInquiryForm } from '../../../components/LicensingInquiryForm';

export default function RequestPage() {
  return (
    <div className="p-10 max-w-4xl">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Request</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Submit a Licensing Request</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Tell us about your licensing needs. Our team will review your request and
          create a tailored deal within 2 business days.
        </p>
      </div>

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6 mb-8">
        <LicensingInquiryForm />
      </div>

      <h3 className="text-lg font-semibold text-arc-text-1 mb-4">Available License Types</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { label: 'Print', desc: 'Physical reproduction rights for fine art prints, posters, and limited editions.' },
          { label: 'Display', desc: 'Exhibition and gallery display rights for museums and institutions.' },
          { label: 'Commercial', desc: 'Commercial use licensing for merchandise, advertising, and branding.' },
          { label: 'Editorial', desc: 'Editorial publication rights for books, magazines, and catalogues.' },
          { label: 'Digital', desc: 'Digital distribution and display rights for web, apps, and streaming.' },
        ].map((lt) => (
          <div key={lt.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
            <div className="text-sm font-semibold text-arc-text-1 mb-1">{lt.label}</div>
            <div className="text-xs text-arc-text-2">{lt.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
