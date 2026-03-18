/**
 * Services Page
 *
 * Detailed breakdown of capture types, equipment, process descriptions,
 * and output specifications.
 */

import { SectionHeading } from '../../components/SectionHeading';
import { ChromaButton } from '../../components/ChromaButton';

const CAPTURE_SERVICES = [
  {
    name: 'Standard Capture',
    badge: 'text-[#00b4d8] bg-[#00b4d8]/10 border-[#00b4d8]/30',
    description:
      'Our Standard Capture delivers high-resolution digitization perfect for building your digital catalog, creating print-ready reproductions, and maintaining insurance documentation.',
    specs: [
      { label: 'Resolution', value: 'Up to 100 megapixels' },
      { label: 'Color Accuracy', value: 'Delta E < 2 (calibrated)' },
      { label: 'Output Formats', value: 'TIFF, JPEG, PNG' },
      { label: 'Color Profile', value: 'Adobe RGB (1998)' },
      { label: 'Turnaround', value: '3-5 business days' },
    ],
    includes: [
      'High-resolution TIFF master file',
      'Color-calibrated to X-Rite standard',
      'Print-ready files (300 DPI)',
      'Web-optimized files (sRGB)',
      'Digital provenance certificate',
      'Blockchain authenticity record',
    ],
    bestFor: 'Artists building their catalog, galleries needing print reproductions, insurance documentation.',
  },
  {
    name: 'Pro Capture',
    badge: 'text-arc-gold-1 bg-arc-gold-1/10 border-arc-gold-1/30',
    description:
      'Pro Capture is our museum-grade offering with multi-spectral imaging, texture mapping, and 3D surface data. Ideal for archival institutions, serious collectors, and high-end reproduction.',
    specs: [
      { label: 'Resolution', value: '150+ megapixels' },
      { label: 'Color Accuracy', value: 'Delta E < 1 (museum-grade)' },
      { label: 'Output Formats', value: 'TIFF, RAW, DNG, JPEG, PNG' },
      { label: 'Color Profile', value: 'ProPhoto RGB, Adobe RGB' },
      { label: 'Turnaround', value: '5-7 business days' },
    ],
    includes: [
      'Everything in Standard, plus:',
      'Multi-spectral capture data',
      'Surface texture mapping',
      '3D depth/relief data',
      'RAW source files',
      'Unlimited resolution exports',
      'Extended archival metadata',
      'Multi-angle lighting documentation',
    ],
    bestFor: 'Museums, archival institutions, high-end reproduction, collectors requiring maximum detail.',
  },
  {
    name: 'Quick Scan',
    badge: 'text-arc-success bg-arc-success/10 border-arc-success/30',
    description:
      'Efficient, high-quality digitization for cataloging and documentation. Perfect for estate inventories, insurance records, and building a quick digital reference library.',
    specs: [
      { label: 'Resolution', value: 'Up to 50 megapixels' },
      { label: 'Color Accuracy', value: 'Delta E < 3' },
      { label: 'Output Formats', value: 'JPEG, PNG' },
      { label: 'Color Profile', value: 'sRGB' },
      { label: 'Turnaround', value: '1-2 business days' },
    ],
    includes: [
      'Digital capture file',
      'Basic color calibration',
      'Web-ready output',
      'Batch processing available',
      'Basic metadata record',
    ],
    bestFor: 'Estate inventories, insurance documentation, quick cataloging, web listings.',
  },
];

const PROCESS_STEPS = [
  {
    step: '1',
    title: 'Intake & Assessment',
    description: 'Your artwork is carefully received, condition-documented, and assessed for any special handling requirements. Fragile works are placed in climate-controlled holding.',
  },
  {
    step: '2',
    title: 'Preparation',
    description: 'The capture station is configured for your specific artwork: lighting angles, camera position, color targets, and environmental controls are all optimized.',
  },
  {
    step: '3',
    title: 'Capture',
    description: 'Multiple exposures are taken under precisely controlled lighting. For Pro sessions, additional multi-spectral and texture passes are performed.',
  },
  {
    step: '4',
    title: 'Processing',
    description: 'RAW files are processed with color correction, stitching (for large works), and quality verification against reference standards.',
  },
  {
    step: '5',
    title: 'Quality Control',
    description: 'Every master file passes through our QC pipeline: resolution checks, color accuracy verification, artifact inspection, and metadata validation.',
  },
  {
    step: '6',
    title: 'Delivery',
    description: 'Final files are packaged with provenance certificates and blockchain records. Delivered via secure download with permanent archive backup.',
  },
];

export default function ServicesPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      {/* Header */}
      <SectionHeading
        title="Capture Services"
        subtitle="Three tiers of professional digitization, each backed by the same commitment to quality and care."
      />

      {/* Service Cards */}
      <div className="mt-14 space-y-8">
        {CAPTURE_SERVICES.map((service) => (
          <div
            key={service.name}
            className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className={`inline-flex items-center rounded-[var(--arc-radius-pill)] border px-2.5 py-0.5 text-xs font-semibold ${service.badge}`}>
                  {service.name}
                </span>
                <p className="mt-3 text-sm leading-relaxed text-arc-text-2 max-w-2xl">
                  {service.description}
                </p>
              </div>
              <ChromaButton href="/book" size="sm">
                Book Now
              </ChromaButton>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {/* Specifications */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Specifications</h4>
                <dl className="space-y-2">
                  {service.specs.map((spec) => (
                    <div key={spec.label} className="flex justify-between text-sm">
                      <dt className="text-arc-text-3">{spec.label}</dt>
                      <dd className="font-medium text-arc-text-1">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* What's Included */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Included</h4>
                <ul className="space-y-1.5">
                  {service.includes.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-arc-text-2">
                      <svg className="w-3.5 h-3.5 mt-0.5 shrink-0 text-arc-success" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                      </svg>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Best For */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Best For</h4>
                <p className="text-sm text-arc-text-2 leading-relaxed">{service.bestFor}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Process Overview */}
      <div className="mt-20">
        <SectionHeading
          title="Our Process"
          subtitle="From intake to delivery, every step follows museum-grade protocols."
        />
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PROCESS_STEPS.map((step) => (
            <div
              key={step.step}
              className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#00b4d8]/10 text-xs font-bold text-[#00b4d8]">
                {step.step}
              </span>
              <h3 className="mt-3 text-sm font-semibold text-arc-text-1">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-arc-text-2">{step.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="mt-16 text-center">
        <ChromaButton href="/pricing" variant="secondary" size="lg">
          View Pricing
        </ChromaButton>
      </div>
    </div>
  );
}
