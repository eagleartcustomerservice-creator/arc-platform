/**
 * Print Products Page
 *
 * Showcases the print configurator with live pricing.
 */

import PrintsConfigurator from './PrintsConfigurator';

export const metadata = {
  title: 'Custom Prints | Eagle Fine Arts',
  description: 'Configure museum-quality prints with transparent, real-time pricing',
};

export default function PrintsPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Museum-Quality Prints
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Configure your perfect print with our interactive builder. Every price is calculated
            in real-time using our transparent 8-layer pricing formula, ensuring fair value for
            artists and collectors.
          </p>
        </div>
      </div>

      {/* Configurator (client component handles interactivity) */}
      <div className="max-w-6xl mx-auto py-12">
        <PrintsConfigurator />
      </div>

      {/* Features Section */}
      <div className="max-w-6xl mx-auto px-6 py-16 border-t border-arc-border-1">
        <h2 className="text-2xl font-bold text-arc-text-1 mb-8">Why Choose Eagle Fine Arts?</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <div className="text-arc-info text-3xl mb-3">🎨</div>
            <h3 className="font-semibold text-lg mb-2">Museum-Grade Quality</h3>
            <p className="text-arc-text-2 text-sm">
              11 archival paper options from Hahnemühle, Canson, and Epson. All prints guaranteed
              to last 100+ years without fading.
            </p>
          </div>

          <div>
            <div className="text-arc-gold-1 text-3xl mb-3">💎</div>
            <h3 className="font-semibold text-lg mb-2">Transparent Pricing</h3>
            <p className="text-arc-text-2 text-sm">
              See exactly how your price is calculated across 8 layers: production, network,
              gallery, scarcity, utility, time, demand, and artist tier.
            </p>
          </div>

          <div>
            <div className="text-arc-success text-3xl mb-3">🎁</div>
            <h3 className="font-semibold text-lg mb-2">Bulk Discounts</h3>
            <p className="text-arc-text-2 text-sm">
              Save 5-30% when ordering multiple prints. Perfect for galleries, collectors,
              and institutions.
            </p>
          </div>
        </div>
      </div>

      {/* Edition Types Explainer */}
      <div className="bg-gradient-to-br from-arc-info-dim to-arc-info-dim border-t border-arc-info">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <h2 className="text-2xl font-bold text-arc-text-1 mb-8">Understanding Editions</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] p-6 shadow-[var(--arc-shadow-card)]">
              <h3 className="font-bold text-lg mb-2">Open Edition (OE)</h3>
              <div className="text-sm text-arc-text-2 space-y-2">
                <p className="font-medium text-arc-info">Unlimited • 1.0× scarcity</p>
                <p>Perfect for accessibility and widespread ownership.</p>
                <p className="text-xs italic">Includes: Viewer access to digital platform</p>
              </div>
            </div>

            <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] p-6 shadow-[var(--arc-shadow-card)]">
              <h3 className="font-bold text-lg mb-2">Limited Edition (LE)</h3>
              <div className="text-sm text-arc-text-2 space-y-2">
                <p className="font-medium text-arc-gold-1">10-250 prints • 1.2-2.5× scarcity</p>
                <p>Numbered series with certificate of authenticity.</p>
                <p className="text-xs italic">Includes: Member access + limited licensing rights</p>
              </div>
            </div>

            <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] p-6 shadow-[var(--arc-shadow-card)]">
              <h3 className="font-bold text-lg mb-2">Master Edition (ME)</h3>
              <div className="text-sm text-arc-text-2 space-y-2">
                <p className="font-medium text-arc-warning">1-10 prints • 3.0× scarcity</p>
                <p>Exclusive ownership with maximum value.</p>
                <p className="text-xs italic">Includes: Steward access + commercial licensing</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
