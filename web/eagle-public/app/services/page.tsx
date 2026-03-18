import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { Badge } from '../../components/Badge';
import { EagleButton } from '../../components/EagleButton';

const SERVICE_SECTIONS = [
  {
    id: 'giclee',
    badge: 'Fine Art',
    badgeColor: 'orange' as const,
    title: 'Giclée & Fine Art Printing',
    description:
      'Museum-quality pigment printing on the finest cotton rag and baryta photo papers. Every print is produced with archival UltraChrome Pro inks, rated for 100+ years of display life under glass. We colour-manage every file with custom ICC profiles and offer soft-proofing before production.',
    specs: [
      { label: 'Max Width', value: '64 inches' },
      { label: 'Resolution', value: '2400 × 1200 dpi' },
      { label: 'Ink System', value: 'Epson UltraChrome Pro12' },
      { label: 'Colour Channels', value: '12 (incl. Violet & Orange)' },
      { label: 'Archival Rating', value: '100+ years (OBA-free)' },
      { label: 'Proofing', value: 'Soft proof + hard proof available' },
    ],
    materials: [
      'Hahnemühle Photo Rag 308gsm',
      'Hahnemühle German Etching 310gsm',
      'Canson Platine Fibre Rag 310gsm',
      'Epson Hot Press Bright 330gsm',
      'Canson Baryta Photographique II 310gsm',
    ],
  },
  {
    id: 'commercial',
    badge: 'Commercial',
    badgeColor: 'purple' as const,
    title: 'Commercial Fulfillment',
    description:
      'Scalable print production for galleries, publishers, e-commerce brands, and artist editions. We handle everything from file prep to packaging and drop-shipping. Volume pricing starts at 5 units, with dedicated account management for orders over 100 units.',
    specs: [
      { label: 'Minimum Order', value: '1 unit (volume from 5+)' },
      { label: 'Turnaround', value: '48 hrs standard / 24 hrs rush' },
      { label: 'Packaging', value: 'Archival tissue + rigid mailer' },
      { label: 'Shipping', value: 'Tracked courier nationwide' },
      { label: 'Drop Ship', value: 'Direct to your customers' },
      { label: 'API', value: 'REST API for automated ordering' },
    ],
    materials: [
      'All fine art papers',
      'Standard photo papers',
      'Canvas (stretched & rolled)',
      'Rigid substrates on request',
    ],
  },
  {
    id: 'large-format',
    badge: 'Large Format',
    badgeColor: 'blue' as const,
    title: 'Large-Format & Exhibition Printing',
    description:
      'Prints up to 120 inches wide on our fleet of Epson SC-P20000 and Canon imagePROGRAF Pro-6100 presses. Ideal for gallery exhibitions, museum installations, trade shows, and architectural interiors. G7 Master certified colour ensures consistency across multi-panel or multi-location runs.',
    specs: [
      { label: 'Max Width', value: '120 inches (roll-fed)' },
      { label: 'Max Sheet', value: '60 × 120 inches' },
      { label: 'Resolution', value: '2400 × 1200 dpi' },
      { label: 'Presses', value: 'Epson SC-P20000, Canon Pro-6100' },
      { label: 'Certification', value: 'G7 Master Qualified' },
      { label: 'Multi-Panel', value: 'Seamless colour matching' },
    ],
    materials: [
      'Satin & Gloss Photo Papers',
      'Matte Coated Papers',
      'Backlit Film',
      'Self-Adhesive Vinyl',
      'Canvas (poly-cotton blend)',
    ],
  },
  {
    id: 'rigid',
    badge: 'Rigid',
    badgeColor: 'green' as const,
    title: 'Rigid Substrates & Mounting',
    description:
      'Direct-print and laminated mounting on ChromaLuxe aluminium, Dibond, acrylic, and Gatorboard. Every rigid piece is ready to hang with a French cleat or standoff mount included. Perfect for galleries, corporate interiors, and high-end residential installations.',
    specs: [
      { label: 'ChromaLuxe', value: 'Dye-sub on aluminium panel' },
      { label: 'Dibond', value: 'Face-mount or direct print' },
      { label: 'Acrylic', value: '3mm, 5mm, or 8mm with polished edges' },
      { label: 'Canvas', value: 'Gallery-wrap on 1.5″ bars' },
      { label: 'Mounting', value: 'French cleat or standoffs' },
      { label: 'Max Size', value: '48 × 96 inches' },
    ],
    materials: [
      'ChromaLuxe Gloss & Matte',
      'Dibond 3mm Brushed',
      'Acrylic (Plexiglas Museum)',
      'Gatorboard 3/16″ & 1/2″',
      'Sintra PVC Foam',
    ],
  },
  {
    id: 'specialty',
    badge: 'Specialty',
    badgeColor: 'orange' as const,
    title: 'Specialty & Custom Projects',
    description:
      'Bespoke production for projects that go beyond standard specifications. Wallcoverings, fabric printing, dimensional installations, multi-layer composites, and custom finishing. Contact our production team to discuss your project requirements.',
    specs: [
      { label: 'Wallcoverings', value: 'Paste-the-wall & pre-pasted' },
      { label: 'Fabric', value: 'Polyester, cotton, silk blend' },
      { label: 'Dimensional', value: 'Multi-layer composites' },
      { label: 'Finishing', value: 'Laminates, UV coatings, grommets' },
      { label: 'Consultation', value: 'Free project scoping call' },
      { label: 'Prototyping', value: 'Sample runs available' },
    ],
    materials: [
      'Custom substrates on request',
      'Wallcovering (Type II rated)',
      'Polyester fabric (aqueous)',
      'Silk blend (dye-sub)',
    ],
  },
];

export default function ServicesPage() {
  return (
    <>
      {/* Header */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Services"
            title="What We Print"
            subtitle="From single fine art editions to commercial fulfillment runs — every substrate, every size, every colour space. Explore our capabilities below."
          />
        </div>
      </section>

      {/* Service sections */}
      {SERVICE_SECTIONS.map((section, i) => (
        <section
          key={section.id}
          id={section.id}
          className={`${i > 0 ? 'border-t border-arc-border-1' : ''}`}
        >
          <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
            <div className="flex items-center gap-3 mb-2">
              <Badge color={section.badgeColor}>{section.badge}</Badge>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
              {section.title}
            </h2>
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-arc-text-2">
              {section.description}
            </p>

            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              {/* Specs */}
              <Card>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                  Specifications
                </h3>
                <dl className="space-y-3">
                  {section.specs.map(({ label, value }) => (
                    <div key={label} className="flex justify-between text-sm">
                      <dt className="text-arc-text-2">{label}</dt>
                      <dd className="font-medium text-arc-text-1">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              {/* Materials */}
              <Card>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                  Available Materials
                </h3>
                <ul className="space-y-2">
                  {section.materials.map((mat) => (
                    <li key={mat} className="flex items-center gap-2 text-sm text-arc-text-2">
                      <span className="h-1 w-1 rounded-full bg-[#f77f00]" />
                      {mat}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        </section>
      ))}

      {/* Bottom CTA */}
      <section className="border-t border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Card highlight className="text-center py-12 px-8">
            <SectionHeading
              accent="Let's Talk"
              title="Need Something Custom?"
              subtitle="Our production team is ready to scope your project. Contact us for a free consultation and sample prints."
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
