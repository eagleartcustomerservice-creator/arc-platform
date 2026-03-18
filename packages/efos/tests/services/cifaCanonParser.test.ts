import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const CANON_CIFA_MODELS = new Set([
  'ipfpro2600', 'ipfpro4600', 'ipfpro6600',
  'pro2600', 'pro4600', 'pro6600',
]);

function deriveProfileName(fileName: string): string {
  if (fileName.toLowerCase().startsWith('cifa_')) {
    const parts = fileName.split('_');
    const printer = (parts[1] ?? '').toUpperCase();
    const hasMatteBk = fileName.endsWith('_m_bk') || fileName.includes('_m_bk.');
    const hasPhotoBk = fileName.endsWith('_p_bk') || fileName.includes('_p_bk.');
    const inkSuffix = hasMatteBk ? '(Matte BK)' : hasPhotoBk ? '(Photo BK)' : '';
    let paperParts = parts.slice(2);
    if (hasMatteBk) paperParts = paperParts.slice(0, -2);
    else if (hasPhotoBk) paperParts = paperParts.slice(0, -2);
    const paperName = paperParts
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/(\d+)/g, ' $1 ')
      .replace(/\s+/g, ' ')
      .trim();
    return `CIFA ${printer} ${paperName} ${inkSuffix}`.trim();
  }
  return fileName;
}

function deriveCifaBrand(fileName: string): 'canon' | 'epson' | null {
  if (!fileName.toLowerCase().startsWith('cifa_')) return null;
  const parts = fileName.split('_');
  const model = (parts[1] ?? '').toLowerCase();
  if (CANON_CIFA_MODELS.has(model)) return 'canon';
  if (model.startsWith('p') && /^p\d+$/.test(model)) return 'epson';
  return null;
}

describe('CIFA parser — Canon model recognition', () => {
  // ── Canson CIFA convention: cifa_iPfpro2600_<paper>_<gsm>.icc ──────

  it('parses Canson iPfpro2600 profile (real filename)', () => {
    const name = deriveProfileName('cifa_iPfpro2600_ragphoto310');
    assert.equal(name, 'CIFA IPFPRO2600 ragphoto 310');
  });

  it('parses Canson iPfpro4600 profile (real filename)', () => {
    const name = deriveProfileName('cifa_iPfpro4600_baryta2_310');
    assert.equal(name, 'CIFA IPFPRO4600 baryta 2 310');
  });

  it('parses Canson iPfpro6600 somerset profile (real filename)', () => {
    const name = deriveProfileName('cifa_iPfpro6600_somerset_velvet_white_255');
    assert.equal(name, 'CIFA IPFPRO6600 somerset velvet white 255');
  });

  // ── Short form (pro2600) for manual/custom profiles ────────────────

  it('parses Canon PRO-4600 with photo black (short form)', () => {
    const name = deriveProfileName('cifa_pro4600_platpro_p_bk');
    assert.equal(name, 'CIFA PRO4600 platpro (Photo BK)');
  });

  it('parses Canon PRO-6600 with matte black (short form)', () => {
    const name = deriveProfileName('cifa_pro6600_fasmooth_m_bk');
    assert.equal(name, 'CIFA PRO6600 fasmooth (Matte BK)');
  });

  // ── Epson baseline ─────────────────────────────────────────────────

  it('still parses Epson P9500', () => {
    const name = deriveProfileName('cifa_p9500_ragphot310_m_bk');
    assert.equal(name, 'CIFA P9500 ragphot 310 (Matte BK)');
  });

  // ── Brand derivation ──────────────────────────────────────────────

  it('derives brand=canon for iPfpro models (Canson convention)', () => {
    assert.equal(deriveCifaBrand('cifa_iPfpro2600_ragphoto310'), 'canon');
    assert.equal(deriveCifaBrand('cifa_iPfpro4600_baryta2_310'), 'canon');
    assert.equal(deriveCifaBrand('cifa_iPfpro6600_somerset_velvet_white_255'), 'canon');
  });

  it('derives brand=canon for short-form models', () => {
    assert.equal(deriveCifaBrand('cifa_pro4600_platpro_p_bk'), 'canon');
    assert.equal(deriveCifaBrand('cifa_pro2600_baryta'), 'canon');
    assert.equal(deriveCifaBrand('cifa_pro6600_fasmooth_m_bk'), 'canon');
  });

  it('derives brand=epson for Epson models', () => {
    assert.equal(deriveCifaBrand('cifa_p9500_ragphot310_m_bk'), 'epson');
    assert.equal(deriveCifaBrand('cifa_p7570_hotpress_p_bk'), 'epson');
  });

  it('returns null brand for non-CIFA filenames', () => {
    assert.equal(deriveCifaBrand('AdobeRGB1998'), null);
    assert.equal(deriveCifaBrand('HFA_Canon-PRO2600_MK_PhotoRag'), null);
    assert.equal(deriveCifaBrand('CN_IJPrinter_Profile2015'), null);
  });
});
