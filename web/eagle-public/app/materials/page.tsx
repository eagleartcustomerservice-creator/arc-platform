import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { Badge } from '../../components/Badge';
import { EagleButton } from '../../components/EagleButton';

/* ── Jump links ── */
const SECTIONS = [
  { id: 'papers', label: 'Fine Art Papers' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'rigid', label: 'Rigid Substrates' },
  { id: 'equipment', label: 'Equipment' },
];

/* ── Papers ── */
const PAPERS = [
  {
    name: 'Hahnemühle Photo Rag',
    weight: '308 gsm',
    texture: '100% Cotton, Matte',
    white: 'Natural White',
    archival: '100+ years',
    oba: 'OBA-Free',
    use: 'Fine art photography, illustration, limited editions',
  },
  {
    name: 'Hahnemühle German Etching',
    weight: '310 gsm',
    texture: '100% Cotton, Textured Matte',
    white: 'Natural White',
    archival: '100+ years',
    oba: 'OBA-Free',
    use: 'Fine art reproduction, watercolour, lithograph-style prints',
  },
  {
    name: 'Canson Platine Fibre Rag',
    weight: '310 gsm',
    texture: '100% Cotton, Satin',
    white: 'Bright White',
    archival: '100+ years',
    oba: 'OBA-Free',
    use: 'Photography, high-contrast black & white, portfolio prints',
  },
  {
    name: 'Epson Hot Press Bright',
    weight: '330 gsm',
    texture: '100% Cotton, Smooth Matte',
    white: 'Bright White',
    archival: '100+ years',
    oba: 'Minimal',
    use: 'Photography, graphic art, bright colour reproduction',
  },
  {
    name: 'Canson Baryta Photographique II',
    weight: '310 gsm',
    texture: 'Alpha-Cellulose, Baryta Lustre',
    white: 'High White',
    archival: '100+ years',
    oba: 'Yes',
    use: 'Classic photography, silver halide look, exhibition prints',
  },
  {
    name: 'Standard Photo Paper',
    weight: '240 gsm',
    texture: 'Resin-Coated, Glossy/Matte/Satin',
    white: 'Bright White',
    archival: '60+ years',
    oba: 'Yes',
    use: 'Proofs, portfolios, commercial prints, high-volume runs',
  },
];

/* ── Canvas ── */
const CANVAS_OPTIONS = [
  {
    name: 'Poly-Cotton Blend Canvas',
    weight: '380 gsm',
    texture: 'Medium texture, matte',
    coating: 'Aqueous-compatible microporous',
    stretch: 'Gallery-wrap on 1.5″ pine bars',
    use: 'Photography, reproductions, décor prints',
  },
  {
    name: '100% Cotton Artist Canvas',
    weight: '400 gsm',
    texture: 'Fine texture, natural',
    coating: 'Triple-primed gesso',
    stretch: 'Gallery-wrap on 1.5″ kiln-dried bars',
    use: 'Fine art giclée, oil painting reproductions, museum exhibitions',
  },
];

/* ── Rigid ── */
const RIGID_OPTIONS = [
  {
    name: 'ChromaLuxe Aluminium',
    thickness: '1.14 mm',
    finish: 'Gloss, Matte, or Satin',
    process: 'Dye-sublimation into polymer coating',
    mounting: 'Float mount included',
    use: 'Galleries, corporate interiors, high-durability installations',
  },
  {
    name: 'Aluminium Dibond',
    thickness: '3 mm (PE core)',
    finish: 'Brushed or painted face',
    process: 'Direct UV print or lambda face-mount',
    mounting: 'French cleat or standoffs',
    use: 'Signage, large-format display, outdoor (with lamination)',
  },
  {
    name: 'Acrylic Face-Mount',
    thickness: '3 mm, 5 mm, or 8 mm',
    finish: 'Polished edges, Dibond backing',
    process: 'Lambda print mounted behind Plexiglas Museum',
    mounting: 'Aluminum subframe with standoffs',
    use: 'High-end photography, galleries, luxury residential',
  },
  {
    name: 'Gatorboard',
    thickness: '3/16″ or 1/2″',
    finish: 'Matte laminate',
    process: 'Laminated face-mount',
    mounting: 'Easel, pin, or Velcro',
    use: 'Trade shows, point-of-sale, temporary displays',
  },
];

/* ── Equipment ── */
const EQUIPMENT = [
  {
    name: 'Epson SC-P20000',
    type: '64″ Large Format',
    features: ['UltraChrome Pro12 (12 colour)', '2400 × 1200 dpi', 'Roll & sheet feed', 'PrecisionCore TFP head'],
  },
  {
    name: 'Canon imagePROGRAF Pro-6100',
    type: '60″ Large Format',
    features: ['LUCIA PRO (12 colour)', '2400 × 1200 dpi', 'Roll & cut-sheet', 'L-COA PRO processor'],
  },
  {
    name: 'Epson SC-P9570',
    type: '44″ Fine Art',
    features: ['UltraChrome Pro12', '2400 × 1200 dpi', 'Violet ink channel', 'Advanced media handling'],
  },
  {
    name: 'Geo Knight DK25SP',
    type: 'Dye-Sub Heat Press',
    features: ['25 × 30″ platen', 'Digital temp control', 'ChromaLuxe certified', 'Even pressure distribution'],
  },
];

export default function MaterialsPage() {
  return (
    <>
      {/* Header + Jump Links */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Materials"
            title="Papers, Canvas & Substrates"
            subtitle="Every material we stock — specs, properties, and recommended use cases. All papers are tested with custom ICC profiles for each press."
          />

          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {SECTIONS.map(({ id, label }) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-full border border-arc-border-2 px-3 py-1.5 text-xs font-medium text-arc-text-2 hover:text-[#f77f00] hover:border-[#f77f00]/20 transition-all"
              >
                {label}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Fine Art Papers */}
      <section id="papers" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="orange">Papers</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Fine Art Papers
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Archival cotton rag and baryta papers for museum-quality printing.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PAPERS.map((paper) => (
              <Card key={paper.name}>
                <h3 className="text-sm font-semibold text-arc-text-1">{paper.name}</h3>
                <dl className="mt-3 space-y-2">
                  {[
                    ['Weight', paper.weight],
                    ['Texture', paper.texture],
                    ['White Point', paper.white],
                    ['Archival', paper.archival],
                    ['OBA', paper.oba],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between text-xs">
                      <dt className="text-arc-text-3">{label}</dt>
                      <dd className="text-arc-text-2">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[10px] leading-relaxed text-arc-text-3 border-t border-arc-border-1 pt-3">
                  {paper.use}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Canvas */}
      <section id="canvas" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="purple">Canvas</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Canvas
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Gallery-wrap canvas with hand-stretched frames. Matte coating applied after printing.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {CANVAS_OPTIONS.map((canvas) => (
              <Card key={canvas.name}>
                <h3 className="text-sm font-semibold text-arc-text-1">{canvas.name}</h3>
                <dl className="mt-3 space-y-2">
                  {[
                    ['Weight', canvas.weight],
                    ['Texture', canvas.texture],
                    ['Coating', canvas.coating],
                    ['Stretching', canvas.stretch],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between text-xs">
                      <dt className="text-arc-text-3">{label}</dt>
                      <dd className="text-arc-text-2">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[10px] leading-relaxed text-arc-text-3 border-t border-arc-border-1 pt-3">
                  {canvas.use}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Rigid Substrates */}
      <section id="rigid" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="green">Rigid</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Rigid Substrates
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Ready-to-hang panels and face-mount options. Mounting hardware included.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {RIGID_OPTIONS.map((rigid) => (
              <Card key={rigid.name}>
                <h3 className="text-sm font-semibold text-arc-text-1">{rigid.name}</h3>
                <dl className="mt-3 space-y-2">
                  {[
                    ['Thickness', rigid.thickness],
                    ['Finish', rigid.finish],
                    ['Process', rigid.process],
                    ['Mounting', rigid.mounting],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between text-xs">
                      <dt className="text-arc-text-3">{label}</dt>
                      <dd className="text-arc-text-2 text-right max-w-[60%]">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[10px] leading-relaxed text-arc-text-3 border-t border-arc-border-1 pt-3">
                  {rigid.use}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Equipment */}
      <section id="equipment" className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <Badge color="blue">Equipment</Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-arc-text-1 font-display">
            Production Equipment
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-arc-text-2">
            Professional-grade wide-format printers and finishing equipment.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {EQUIPMENT.map((equip) => (
              <Card key={equip.name}>
                <div className="flex items-center gap-3 mb-3">
                  <h3 className="text-sm font-semibold text-arc-text-1">{equip.name}</h3>
                  <Badge>{equip.type}</Badge>
                </div>
                <ul className="space-y-1.5">
                  {equip.features.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-xs text-arc-text-2">
                      <span className="h-1 w-1 rounded-full bg-[#f77f00]" />
                      {f}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section>
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <Card highlight className="text-center py-12 px-8">
            <SectionHeading
              accent="Samples"
              title="Want to See a Sample?"
              subtitle="We offer sample packs of our most popular papers and substrates. Contact us to request one."
            />
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <EagleButton href="/contact" size="lg">
                Request Samples
              </EagleButton>
              <EagleButton href="/pricing" variant="secondary" size="lg">
                View Pricing
              </EagleButton>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
