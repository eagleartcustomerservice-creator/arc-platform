/**
 * Chroma Pricing Logic
 *
 * Tier boundaries, price matrix, and calculator for capture sessions.
 * Two ownership models × two capture levels × four artwork size tiers.
 */

// ── Types ──────────────────────────────────────────────────────────────────────

export type CaptureLevel = 'standard' | 'pro';
export type OwnershipModel = 'eagle_retained' | 'artist_buyout';

export interface ArtworkTier {
  name: string;
  label: string;
  maxInches: number; // Largest side in inches (Infinity for oversize)
  description: string;
}

export interface PriceResult {
  tier: ArtworkTier;
  captureLevel: CaptureLevel;
  ownershipModel: OwnershipModel;
  priceCents: number;
  priceFormatted: string;
}

// ── Tiers ──────────────────────────────────────────────────────────────────────

export const ARTWORK_TIERS: ArtworkTier[] = [
  { name: 'small',    label: 'Small',    maxInches: 24,       description: 'Up to 24" on longest side' },
  { name: 'medium',   label: 'Medium',   maxInches: 48,       description: '25" – 48" on longest side' },
  { name: 'large',    label: 'Large',    maxInches: 72,       description: '49" – 72" on longest side' },
  { name: 'oversize', label: 'Oversize', maxInches: Infinity, description: '73"+ on longest side' },
];

// ── Price Matrix (in cents) ────────────────────────────────────────────────────
// [tier][ownershipModel][captureLevel]

const PRICE_MATRIX: Record<string, Record<OwnershipModel, Record<CaptureLevel, number>>> = {
  small: {
    eagle_retained: { standard: 15000, pro: 30000 },
    artist_buyout:  { standard: 40000, pro: 65000 },
  },
  medium: {
    eagle_retained: { standard: 25000, pro: 45000 },
    artist_buyout:  { standard: 60000, pro: 90000 },
  },
  large: {
    eagle_retained: { standard: 40000, pro: 70000 },
    artist_buyout:  { standard: 85000, pro: 120000 },
  },
  oversize: {
    eagle_retained: { standard: 60000, pro: 100000 },
    artist_buyout:  { standard: 120000, pro: 180000 },
  },
};

// ── Ownership Model Descriptions ───────────────────────────────────────────────

export const OWNERSHIP_MODELS: Record<OwnershipModel, {
  label: string;
  shortLabel: string;
  description: string;
  includes: string[];
  excludes: string[];
}> = {
  eagle_retained: {
    label: 'Option 1: Eagle-Retained',
    shortLabel: 'Eagle-Retained',
    description: 'Lower cost capture — Eagle retains reproduction and licensing rights to the digital master. You receive print-ready files for personal use.',
    includes: [
      'High-res digital capture files',
      'Print-ready output (up to specified DPI)',
      'Digital provenance certificate',
      'Blockchain-verified authenticity record',
      'Personal use license',
    ],
    excludes: [
      'Commercial reproduction rights',
      'Licensing income from reproductions',
      'Exclusive IP ownership',
    ],
  },
  artist_buyout: {
    label: 'Option 2: Artist-Owned IP Buyout',
    shortLabel: 'Artist IP Buyout',
    description: 'Full ownership — you retain all reproduction rights and IP to the digital master. Complete control over licensing and commercialization.',
    includes: [
      'Everything in Eagle-Retained, plus:',
      'Full IP ownership of digital master',
      'Commercial reproduction rights',
      'Licensing and merchandising rights',
      'RAW / unprocessed source files',
      'Unlimited resolution exports',
    ],
    excludes: [],
  },
};

// ── Capture Level Descriptions ─────────────────────────────────────────────────

export const CAPTURE_LEVELS: Record<CaptureLevel, {
  label: string;
  description: string;
  features: string[];
}> = {
  standard: {
    label: 'Standard Capture',
    description: 'High-resolution digitization with color calibration.',
    features: ['Up to 100MP resolution', 'Color-calibrated output', 'Print-ready files', 'Digital certificate'],
  },
  pro: {
    label: 'Pro Capture',
    description: 'Museum-grade with multi-spectral imaging and texture mapping.',
    features: ['150MP+ resolution', 'Multi-spectral imaging', 'Texture & depth mapping', '3D surface data'],
  },
};

// ── Calculator ─────────────────────────────────────────────────────────────────

export function getTierFromDimensions(widthInches: number, heightInches: number): ArtworkTier {
  const longestSide = Math.max(widthInches, heightInches);
  return ARTWORK_TIERS.find(t => longestSide <= t.maxInches) ?? ARTWORK_TIERS[ARTWORK_TIERS.length - 1];
}

export function calculatePrice(
  widthInches: number,
  heightInches: number,
  captureLevel: CaptureLevel,
  ownershipModel: OwnershipModel,
): PriceResult {
  const tier = getTierFromDimensions(widthInches, heightInches);
  const priceCents = PRICE_MATRIX[tier.name][ownershipModel][captureLevel];

  return {
    tier,
    captureLevel,
    ownershipModel,
    priceCents,
    priceFormatted: `$${(priceCents / 100).toLocaleString('en-US')}`,
  };
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US')}`;
}
