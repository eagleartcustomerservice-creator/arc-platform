'use client';

/**
 * Print Configurator Component
 *
 * Interactive product builder for physical prints with real-time pricing.
 * Showcases the 8-layer pricing formula with full transparency.
 */

import { useState, useEffect } from 'react';
import api from '@arc/shared/lib/api-client';

interface PrintConfig {
  size_code: string;
  paper_code: string;
  product_type: 'paper_print' | 'canvas_print' | 'metal_print' | 'framed_print' | 'acrylic_print';
  edition_code: 'OE' | 'LE' | 'ME';
  edition_size?: number | null;
  mounting?: boolean;
  framing?: boolean;
}

interface PrintConfiguratorProps {
  masterId?: string;
  artistTier?: 'emerging' | 'established' | 'renowned' | 'master';
  timeState?: 'T0' | 'T1' | 'T2' | 'T3';
  demandIndex?: number;
  onAddToCart?: (config: PrintConfig, pricing: any) => void;
}

export default function PrintConfigurator({
  masterId,
  artistTier = 'emerging',
  timeState = 'T0',
  demandIndex = 0,
  onAddToCart,
}: PrintConfiguratorProps) {
  // Configuration state
  const [productType, setProductType] = useState<PrintConfig['product_type']>('paper_print');
  const [sizeCode, setSizeCode] = useState('16x20');
  const [paperCode, setPaperCode] = useState('FAM-SMOOTH');
  const [editionCode, setEditionCode] = useState<'OE' | 'LE' | 'ME'>('OE');
  const [editionSize, setEditionSize] = useState<number | null>(null);
  const [mounting, setMounting] = useState(false);
  const [framing, setFraming] = useState(false);
  const [quantity, setQuantity] = useState(1);

  // Data state
  const [sizes, setSizes] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [pricing, setPricing] = useState<any>(null);
  const [bulkPricing, setBulkPricing] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load available sizes and papers on mount
  useEffect(() => {
    const loadOptions = async () => {
      try {
        const [sizesData, papersData] = await Promise.all([
          api.printPricing.getSizes(),
          api.printPricing.getPapers(),
        ]);
        setSizes(sizesData);
        setPapers(papersData);
      } catch (err: any) {
        console.error('Failed to load print options:', err);
        setError('Failed to load print options');
      }
    };
    loadOptions();
  }, []);

  // Calculate pricing when configuration changes
  useEffect(() => {
    const calculatePricing = async () => {
      setLoading(true);
      setError(null);

      try {
        const config = {
          size_code: sizeCode,
          paper_code: paperCode,
          product_type: productType,
          edition_code: editionCode,
          edition_size: editionCode === 'OE' ? null : editionSize,
          artist_tier: artistTier,
          time_state: timeState,
          demand_index: demandIndex,
          mounting,
          framing: productType === 'framed_print' || framing,
        };

        if (quantity === 1) {
          const result = await api.printPricing.calculate(config);
          setPricing(result);
          setBulkPricing(null);
        } else {
          const result = await api.printPricing.calculateBulk({ ...config, quantity });
          setBulkPricing(result);
          setPricing(result.unit_price);
        }
      } catch (err: any) {
        console.error('Pricing calculation failed:', err);
        setError(err.message || 'Failed to calculate pricing');
        setPricing(null);
        setBulkPricing(null);
      } finally {
        setLoading(false);
      }
    };

    calculatePricing();
  }, [
    sizeCode,
    paperCode,
    productType,
    editionCode,
    editionSize,
    mounting,
    framing,
    quantity,
    artistTier,
    timeState,
    demandIndex,
  ]);

  // Get grouped sizes by category
  const sizesByCategory = sizes.reduce((acc, size) => {
    if (!acc[size.category]) acc[size.category] = [];
    acc[size.category].push(size);
    return acc;
  }, {} as Record<string, any[]>);

  // Get papers by archival rating
  const papersByRating = papers.reduce((acc, paper) => {
    if (!acc[paper.archival_rating]) acc[paper.archival_rating] = [];
    acc[paper.archival_rating].push(paper);
    return acc;
  }, {} as Record<string, any[]>);

  const handleAddToCart = () => {
    if (!pricing || !onAddToCart) return;

    const config: PrintConfig = {
      size_code: sizeCode,
      paper_code: paperCode,
      product_type: productType,
      edition_code: editionCode,
      edition_size: editionCode === 'OE' ? null : editionSize,
      mounting,
      framing: productType === 'framed_print' || framing,
    };

    onAddToCart(config, pricing);
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      {/* Product Type Selector */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Product Type</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { value: 'paper_print', label: 'Paper Print', desc: 'Classic museum-quality' },
            { value: 'canvas_print', label: 'Canvas', desc: 'Gallery-wrapped' },
            { value: 'metal_print', label: 'Metal', desc: 'Ultra-vibrant' },
            { value: 'framed_print', label: 'Framed', desc: 'Ready to hang' },
            { value: 'acrylic_print', label: 'Acrylic', desc: 'Contemporary float' },
          ].map((type) => (
            <button
              key={type.value}
              onClick={() => setProductType(type.value as any)}
              className={`p-4 rounded-[var(--arc-radius-button)] border-2 transition-all ${
                productType === type.value
                  ? 'border-arc-info bg-arc-info-dim shadow-[var(--arc-shadow-card)]'
                  : 'border-arc-border-1 hover:border-arc-border-2'
              }`}
            >
              <div className="font-semibold">{type.label}</div>
              <div className="text-sm text-arc-text-2">{type.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Size Selector */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Print Size</h2>
        <div className="space-y-4">
          {Object.entries(sizesByCategory).map(([category, categorySizes]) => (
            <div key={category}>
              <h3 className="text-sm font-semibold text-arc-text-2 uppercase mb-2">{category}</h3>
              <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                {(categorySizes as any[]).map((size) => (
                  <button
                    key={size.size_code}
                    onClick={() => setSizeCode(size.size_code)}
                    className={`p-3 rounded-[var(--arc-radius-button)] border-2 text-center transition-all ${
                      sizeCode === size.size_code
                        ? 'border-arc-info bg-arc-info-dim font-semibold'
                        : 'border-arc-border-1 hover:border-arc-border-2'
                    }`}
                  >
                    <div className="text-sm">{size.size_display}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Paper Type Selector */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Paper Type</h2>
        <div className="space-y-4">
          {Object.entries(papersByRating).reverse().map(([rating, ratingPapers]) => (
            <div key={rating}>
              <h3 className="text-sm font-semibold text-arc-text-2 uppercase mb-2">
                {rating.replace('_', ' ')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(ratingPapers as any[]).map((paper) => (
                  <button
                    key={paper.paper_code}
                    onClick={() => setPaperCode(paper.paper_code)}
                    className={`p-4 rounded-[var(--arc-radius-button)] border-2 text-left transition-all ${
                      paperCode === paper.paper_code
                        ? 'border-arc-info bg-arc-info-dim'
                        : 'border-arc-border-1 hover:border-arc-border-2'
                    }`}
                  >
                    <div className="font-semibold">{paper.paper_name}</div>
                    <div className="text-sm text-arc-text-2">
                      {paper.finish} • {rating.replace('_', ' ')}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Edition Selector */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Edition Type</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { value: 'OE', label: 'Open Edition', desc: 'Unlimited availability', utility: 'Viewer access' },
            { value: 'LE', label: 'Limited Edition', desc: 'Numbered series', utility: 'Member access + licensing' },
            { value: 'ME', label: 'Master Edition', desc: 'Exclusive (1-10)', utility: 'Steward access + commercial rights' },
          ].map((edition) => (
            <button
              key={edition.value}
              onClick={() => {
                setEditionCode(edition.value as any);
                if (edition.value === 'LE') setEditionSize(100);
                else if (edition.value === 'ME') setEditionSize(5);
                else setEditionSize(null);
              }}
              className={`p-6 rounded-[var(--arc-radius-button)] border-2 text-left transition-all ${
                editionCode === edition.value
                  ? 'border-arc-info bg-arc-info-dim shadow-[var(--arc-shadow-card)]'
                  : 'border-arc-border-1 hover:border-arc-border-2'
              }`}
            >
              <div className="font-bold text-lg">{edition.label}</div>
              <div className="text-sm text-arc-text-2 mt-1">{edition.desc}</div>
              <div className="text-xs text-arc-info mt-2">{edition.utility}</div>
            </button>
          ))}
        </div>

        {editionCode === 'LE' && (
          <div className="mt-4">
            <label className="block text-sm font-medium text-arc-text-2 mb-2">
              Edition Size (affects scarcity multiplier)
            </label>
            <select
              value={editionSize || 100}
              onChange={(e) => setEditionSize(parseInt(e.target.value))}
              className="w-full md:w-64 px-4 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)]"
            >
              <option value="10">10 prints (Ultra-rare: 2.5×)</option>
              <option value="25">25 prints (Very rare: 2.0×)</option>
              <option value="50">50 prints (Rare: 1.75×)</option>
              <option value="100">100 prints (Limited: 1.5×)</option>
              <option value="250">250 prints (Semi-limited: 1.3×)</option>
            </select>
          </div>
        )}
      </section>

      {/* Options */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Additional Options</h2>
        <div className="space-y-3">
          {productType !== 'framed_print' && (
            <label className="flex items-center space-x-3 cursor-pointer">
              <input
                type="checkbox"
                checked={mounting}
                onChange={(e) => setMounting(e.target.checked)}
                className="w-5 h-5 rounded border-arc-border-2"
              />
              <span>Add mounting (+cost varies by size)</span>
            </label>
          )}

          {productType === 'paper_print' && (
            <label className="flex items-center space-x-3 cursor-pointer">
              <input
                type="checkbox"
                checked={framing}
                onChange={(e) => setFraming(e.target.checked)}
                className="w-5 h-5 rounded border-arc-border-2"
              />
              <span>Add professional framing (+cost varies by size)</span>
            </label>
          )}
        </div>
      </section>

      {/* Quantity Selector */}
      <section>
        <h2 className="text-2xl font-bold mb-4">Quantity</h2>
        <div className="flex items-center space-x-4">
          <input
            type="number"
            min="1"
            max="1000"
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
            className="w-24 px-4 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)]"
          />
          {quantity >= 5 && bulkPricing && (
            <div className="text-arc-success font-semibold">
              {bulkPricing.bulk_discount_percentage}% bulk discount applied!
              Save ${bulkPricing.savings_usd.toFixed(2)}
            </div>
          )}
        </div>
      </section>

      {/* Pricing Display */}
      {loading && (
        <div className="p-8 bg-arc-bg-1 rounded-[var(--arc-radius-button)] text-center">
          <div className="text-arc-text-2">Calculating pricing...</div>
        </div>
      )}

      {error && (
        <div className="p-8 bg-arc-danger-dim rounded-[var(--arc-radius-button)] text-center">
          <div className="text-arc-danger">{error}</div>
        </div>
      )}

      {pricing && !loading && (
        <section className="bg-gradient-to-br from-arc-info-dim to-arc-info-dim rounded-[var(--arc-radius-card)] p-8 border border-arc-info">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h2 className="text-3xl font-bold text-arc-text-1">
                ${quantity === 1
                  ? pricing.final_price_usd.toFixed(2)
                  : bulkPricing?.subtotal_usd.toFixed(2)}
              </h2>
              {quantity > 1 && (
                <div className="text-arc-text-2 mt-1">
                  ${pricing.final_price_usd.toFixed(2)} per print × {quantity}
                </div>
              )}
            </div>

            {onAddToCart && (
              <button
                onClick={handleAddToCart}
                className="px-6 py-3 bg-arc-info text-white font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-info transition-colors"
              >
                Add to Cart
              </button>
            )}
          </div>

          {/* Pricing Breakdown */}
          <details className="mt-6">
            <summary className="cursor-pointer text-arc-info font-semibold hover:text-arc-info">
              View Pricing Breakdown (8 layers)
            </summary>
            <div className="mt-4 space-y-2 bg-arc-bg-2 rounded-[var(--arc-radius-button)] p-4">
              <div className="flex justify-between text-sm">
                <span>Production Cost (COGS)</span>
                <span className="font-mono">${pricing.total_cogs_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Network Price (2.5×)</span>
                <span className="font-mono">${pricing.network_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Gallery Base ({pricing.multipliers.gallery}×)</span>
                <span className="font-mono">${pricing.gallery_base_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Scarcity Adjusted ({pricing.multipliers.scarcity}×)</span>
                <span className="font-mono">${pricing.scarcity_adjusted_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Utility Premium ({pricing.multipliers.utility}×)</span>
                <span className="font-mono">${pricing.utility_adjusted_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Time Multiplier ({pricing.multipliers.time}×)</span>
                <span className="font-mono">${pricing.time_adjusted_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Demand Adjusted ({pricing.multipliers.demand}×)</span>
                <span className="font-mono">${pricing.demand_adjusted_price_usd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold pt-2 border-t">
                <span>Final Price (Artist tier: {pricing.multipliers.artist_tier}×)</span>
                <span className="font-mono">${pricing.final_price_usd.toFixed(2)}</span>
              </div>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
