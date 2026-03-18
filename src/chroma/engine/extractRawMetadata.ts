import { decodeRawToLinear16 } from './rawDecode.js';
import type { AsShotWbMultipliers } from './types.js';

function asFiniteNumberOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function asAsShotWbOrNull(value: unknown): AsShotWbMultipliers | null {
  if (!value || typeof value !== 'object') return null;
  const rec = value as Record<string, unknown>;
  const mR = Number(rec.mR);
  const mG = Number(rec.mG);
  const mB = Number(rec.mB);
  if (!Number.isFinite(mR) || !Number.isFinite(mG) || !Number.isFinite(mB)) return null;
  if (mR <= 0 || mG <= 0 || mB <= 0) return null;
  return { mR, mG, mB };
}

export type ExtractedRawMetadata = {
  make: string | null;
  model: string | null;
  iso_speed: number | null;
  shutter: number | null;
  aperture: number | null;
  as_shot_wb: AsShotWbMultipliers | null;
};

export async function extractRawMetadata(rawBytes: Buffer): Promise<ExtractedRawMetadata> {
  const decoded = await decodeRawToLinear16(rawBytes);
  const metadata: Record<string, unknown> = decoded.metadata ?? {};

  return {
    make: asStringOrNull(metadata.make),
    model: asStringOrNull(metadata.model),
    iso_speed: asFiniteNumberOrNull(metadata.iso_speed),
    shutter: asFiniteNumberOrNull(metadata.shutter),
    aperture: asFiniteNumberOrNull(metadata.aperture),
    as_shot_wb: asAsShotWbOrNull(metadata.as_shot_wb),
  };
}
