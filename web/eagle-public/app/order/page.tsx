'use client';

/**
 * OrderPage — 3-step Print-on-Demand flow
 *
 * Step 1: Upload file
 * Step 2: Configure (size, paper, product, qty)
 * Step 3: Review + submit
 */

import { useState, useEffect, useCallback } from 'react';
import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { EagleButton } from '../../components/EagleButton';
import { UploadZone, type UploadedFile } from '../../components/pod/UploadZone';
import { ConfigurePanel, type ConfigState } from '../../components/pod/ConfigurePanel';
import { PricingResult } from '../../components/pod/PricingResult';
import {
  fetchPrintSizes,
  fetchPrintPapers,
  calculatePrice,
  type PrintSize,
  type PrintPaper,
  type PriceResult,
} from '../../lib/printApi';

const STEPS = [
  { number: 1, label: 'Upload' },
  { number: 2, label: 'Configure' },
  { number: 3, label: 'Review' },
];

/* ── Static fallbacks when API is unreachable ── */
const FALLBACK_SIZES: PrintSize[] = [
  { size_id: '8x8', label: '8 × 8″', width_in: 8, height_in: 8 },
  { size_id: '8x10', label: '8 × 10″', width_in: 8, height_in: 10 },
  { size_id: '10x10', label: '10 × 10″', width_in: 10, height_in: 10 },
  { size_id: '11x14', label: '11 × 14″', width_in: 11, height_in: 14 },
  { size_id: '12x12', label: '12 × 12″', width_in: 12, height_in: 12 },
  { size_id: '16x16', label: '16 × 16″', width_in: 16, height_in: 16 },
  { size_id: '16x20', label: '16 × 20″', width_in: 16, height_in: 20 },
  { size_id: '20x20', label: '20 × 20″', width_in: 20, height_in: 20 },
  { size_id: '20x24', label: '20 × 24″', width_in: 20, height_in: 24 },
  { size_id: '24x24', label: '24 × 24″', width_in: 24, height_in: 24 },
  { size_id: '24x36', label: '24 × 36″', width_in: 24, height_in: 36 },
  { size_id: '30x30', label: '30 × 30″', width_in: 30, height_in: 30 },
  { size_id: '30x40', label: '30 × 40″', width_in: 30, height_in: 40 },
  { size_id: '40x40', label: '40 × 40″', width_in: 40, height_in: 40 },
  { size_id: '40x60', label: '40 × 60″', width_in: 40, height_in: 60 },
];

const FALLBACK_PAPERS: PrintPaper[] = [
  { paper_id: 'hahnemuhle-photo-rag', label: 'Hahnemühle Photo Rag 308gsm', category: 'Cotton Rag', weight_gsm: 308 },
  { paper_id: 'hahnemuhle-german-etching', label: 'Hahnemühle German Etching 310gsm', category: 'Cotton Rag', weight_gsm: 310 },
  { paper_id: 'canson-platine', label: 'Canson Platine Fibre Rag 310gsm', category: 'Baryta', weight_gsm: 310 },
  { paper_id: 'epson-hot-press', label: 'Epson Hot Press Bright 330gsm', category: 'Cotton Rag', weight_gsm: 330 },
  { paper_id: 'canson-baryta', label: 'Canson Baryta Photographique II 310gsm', category: 'Baryta', weight_gsm: 310 },
  { paper_id: 'standard-photo', label: 'Standard Photo Paper 240gsm', category: 'Photo Paper', weight_gsm: 240 },
];

export default function OrderPage() {
  const [step, setStep] = useState(1);
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);

  // API data
  const [sizes, setSizes] = useState<PrintSize[]>([]);
  const [papers, setPapers] = useState<PrintPaper[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Config
  const [config, setConfig] = useState<ConfigState>({
    sizeId: '',
    sizeLabel: '',
    sizeW: 0,
    sizeH: 0,
    paperId: '',
    productType: 'flat_print',
    quantity: 1,
  });

  // Pricing
  const [price, setPrice] = useState<PriceResult | null>(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState('');

  // Submission
  const [submitted, setSubmitted] = useState(false);

  // Load sizes + papers — fall back to static data if API is unreachable
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [s, p] = await Promise.all([fetchPrintSizes(), fetchPrintPapers()]);
        if (!cancelled) {
          setSizes(s);
          setPapers(p);
        }
      } catch {
        if (!cancelled) {
          setSizes(FALLBACK_SIZES);
          setPapers(FALLBACK_PAPERS);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Calculate price when config changes
  const recalculate = useCallback(async () => {
    if (!config.sizeId || !config.paperId) {
      setPrice(null);
      return;
    }
    setPricingLoading(true);
    setPricingError('');
    try {
      const result = await calculatePrice({
        size_id: config.sizeId,
        paper_id: config.paperId,
        product_type: config.productType,
        quantity: config.quantity,
      });
      setPrice(result);
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Pricing unavailable');
      setPrice(null);
    } finally {
      setPricingLoading(false);
    }
  }, [config.sizeId, config.paperId, config.productType, config.quantity]);

  useEffect(() => {
    if (step >= 2) {
      const t = setTimeout(recalculate, 300);
      return () => clearTimeout(t);
    }
  }, [step, recalculate]);

  const canAdvance = () => {
    if (step === 1) return !!uploaded;
    if (step === 2) return !!config.sizeId && !!config.paperId;
    return true;
  };

  return (
    <>
      {/* Header */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Order"
            title="Place a Print Order"
            subtitle="Upload your file, configure your print options, and get an instant price. Our team reviews every order before production."
          />

          {/* Step indicator */}
          <div className="mt-8 flex items-center justify-center gap-2">
            {STEPS.map(({ number, label }, i) => (
              <div key={number} className="flex items-center gap-2">
                <button
                  onClick={() => number <= step && setStep(number)}
                  disabled={number > step}
                  className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                    number === step
                      ? 'bg-[#f77f00] text-black'
                      : number < step
                        ? 'bg-[#f77f00]/10 text-[#f77f00] cursor-pointer hover:bg-[#f77f00]/20'
                        : 'bg-arc-bg-3 text-arc-text-3 cursor-not-allowed'
                  }`}
                >
                  <span className="font-mono">{number}</span>
                  <span>{label}</span>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`h-px w-8 ${number < step ? 'bg-[#f77f00]/40' : 'bg-arc-border-1'}`} />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Content */}
      <section>
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          {submitted ? (
            <Card highlight className="max-w-lg mx-auto text-center py-12 px-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10">
                <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-arc-text-1 font-display">
                Order Submitted
              </h3>
              <p className="mt-2 text-sm text-arc-text-2">
                Your order has been received. Our prepress team will review your file and send a
                proof within 24 hours. You&apos;ll receive a confirmation email shortly.
              </p>
              <div className="mt-6">
                <EagleButton onClick={() => {
                  setSubmitted(false);
                  setStep(1);
                  setUploaded(null);
                  setConfig({ sizeId: '', sizeLabel: '', sizeW: 0, sizeH: 0, paperId: '', productType: 'flat_print', quantity: 1 });
                  setPrice(null);
                }}>
                  Place Another Order
                </EagleButton>
              </div>
            </Card>
          ) : (
            <div className="grid gap-8 lg:grid-cols-5">
              {/* Main content */}
              <div className="lg:col-span-3">
                {step === 1 && (
                  <UploadZone
                    onFile={(f) => setUploaded(f)}
                    current={uploaded}
                  />
                )}

                {step === 2 && (
                  loadingData ? (
                    <Card>
                      <div className="flex items-center justify-center py-12">
                        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent" />
                        <span className="ml-3 text-sm text-arc-text-2">Loading print options…</span>
                      </div>
                    </Card>
                  ) : (
                    <ConfigurePanel
                      config={config}
                      onChange={setConfig}
                      sizes={sizes}
                      papers={papers}
                      imageWidth={uploaded?.width}
                      imageHeight={uploaded?.height}
                      imagePreview={uploaded?.preview}
                    />
                  )
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Review Your Order
                    </h3>

                    {/* File summary */}
                    <Card>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                        File
                      </h4>
                      {uploaded && (
                        <div className="flex items-center gap-4">
                          {uploaded.file.type.startsWith('image/') ? (

                            <img
                              src={uploaded.preview}
                              alt="Preview"
                              className="h-16 w-16 rounded-lg object-cover border border-arc-border-1"
                            />
                          ) : (
                            <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-arc-bg-3 border border-arc-border-1">
                              <span className="text-xs font-mono text-arc-text-3">PDF</span>
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-medium text-arc-text-1">{uploaded.file.name}</p>
                            <p className="text-xs text-arc-text-3">
                              {(uploaded.file.size / 1024 / 1024).toFixed(1)} MB
                              {uploaded.width > 0 && ` · ${uploaded.width} × ${uploaded.height} px`}
                            </p>
                          </div>
                        </div>
                      )}
                    </Card>

                    {/* Config summary */}
                    <Card>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                        Configuration
                      </h4>
                      <dl className="space-y-2">
                        {[
                          ['Size', config.sizeLabel || config.sizeId],
                          ['Paper', papers.find((p) => p.paper_id === config.paperId)?.label ?? config.paperId],
                          ['Product', config.productType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())],
                          ['Quantity', String(config.quantity)],
                        ].map(([label, value]) => (
                          <div key={label} className="flex justify-between text-sm">
                            <dt className="text-arc-text-2">{label}</dt>
                            <dd className="font-medium text-arc-text-1">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </Card>

                    <p className="text-[10px] text-arc-text-3 leading-relaxed">
                      By submitting this order, you confirm that your file is print-ready and meets our file
                      specifications. Our prepress team will review your file and send a proof before production.
                    </p>
                  </div>
                )}

                {/* Navigation */}
                <div className="mt-8 flex items-center justify-between">
                  {step > 1 ? (
                    <EagleButton variant="ghost" onClick={() => setStep(step - 1)}>
                      ← Back
                    </EagleButton>
                  ) : (
                    <div />
                  )}

                  {step < 3 ? (
                    <EagleButton
                      disabled={!canAdvance()}
                      onClick={() => setStep(step + 1)}
                    >
                      Continue →
                    </EagleButton>
                  ) : (
                    <EagleButton
                      onClick={() => setSubmitted(true)}
                    >
                      Submit Order
                    </EagleButton>
                  )}
                </div>
              </div>

              {/* Sidebar: pricing */}
              <div className="lg:col-span-2">
                {step >= 2 ? (
                  <PricingResult
                    price={price}
                    loading={pricingLoading}
                    error={pricingError}
                  />
                ) : (
                  <div className="space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      How It Works
                    </h3>
                    <Card>
                      <ul className="space-y-3">
                        {[
                          { step: '1', text: 'Upload your print-ready file' },
                          { step: '2', text: 'Choose size, paper, and finish' },
                          { step: '3', text: 'Review and submit your order' },
                        ].map(({ step: s, text }) => (
                          <li key={s} className="flex items-start gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f77f00]/10 text-[10px] font-bold text-[#f77f00]">
                              {s}
                            </span>
                            <span className="text-sm text-arc-text-2">{text}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>

                    <Card>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                        File Requirements
                      </h4>
                      <ul className="space-y-1.5">
                        {[
                          '300 DPI minimum at print size',
                          'Adobe RGB or sRGB colour space',
                          'TIFF, PSD, PDF, JPEG, or PNG',
                          'Flattened layers (PSD/TIFF)',
                          'Maximum file size: 500 MB',
                        ].map((req) => (
                          <li key={req} className="flex items-center gap-2 text-xs text-arc-text-2">
                            <span className="h-1 w-1 rounded-full bg-[#f77f00]" />
                            {req}
                          </li>
                        ))}
                      </ul>
                    </Card>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
