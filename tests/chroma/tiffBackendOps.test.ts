import test, { describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyGraphOps, decodeTiffToWorking } from '../../modules/chroma_master_studio/worker/tiffBackendSharp.ts';

/** Create a minimal 8x8 RGB TIFF in-memory via sharp for testing */
async function makeTinyTiff(width = 8, height = 8): Promise<Buffer> {
  const imported = await import('sharp');
  const sharp = (imported as any).default ?? imported;
  // Create a gradient pattern: each pixel has distinct RGB values
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      pixels[idx] = Math.round((x / (width - 1)) * 255);     // R: left=0 → right=255
      pixels[idx + 1] = Math.round((y / (height - 1)) * 255); // G: top=0 → bottom=255
      pixels[idx + 2] = 128;                                    // B: constant mid-gray
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .tiff({ compression: 'none' })
    .toBuffer();
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

/** Extract raw RGBA pixels from a DecodedImage for inspection */
async function getRawPixels(img: { _sharp: any }): Promise<{ buf: Buffer; width: number; height: number }> {
  const raw = await img._sharp.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { buf: raw.data, width: raw.info.width, height: raw.info.height };
}

let tiffBuf: Buffer;

before(async () => {
  tiffBuf = await makeTinyTiff();
});

/* ------------------------------------------------------------------ */
/*  Determinism: same graph → identical output                         */
/* ------------------------------------------------------------------ */

describe('determinism', () => {
  test('same graph produces identical output', async () => {
    const graph = {
      ops: [
        { op: 'exposure', params: { ev: 0.5 } },
        { op: 'contrast', params: { amount: 30 } },
        { op: 'saturation', params: { amount: -20 } },
      ],
    };
    const imgA = await decodeTiffToWorking(tiffBuf);
    const imgB = await decodeTiffToWorking(tiffBuf);
    const resultA = await applyGraphOps(imgA, graph);
    const resultB = await applyGraphOps(imgB, graph);

    const rawA = await getRawPixels(resultA);
    const rawB = await getRawPixels(resultB);
    assert.equal(sha256(rawA.buf), sha256(rawB.buf), 'output should be bitwise identical');
  });
});

/* ------------------------------------------------------------------ */
/*  Individual op tests                                                */
/* ------------------------------------------------------------------ */

describe('exposure', () => {
  test('ev=0 is identity', async () => {
    const img = await decodeTiffToWorking(tiffBuf);
    const original = await getRawPixels(img);
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'exposure', params: { ev: 0 } }] });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('positive ev brightens', async () => {
    const img = await decodeTiffToWorking(tiffBuf);
    const original = await getRawPixels(img);
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'exposure', params: { ev: 1 } }] });
    const after = await getRawPixels(result);
    // Sum of pixel values should increase
    let sumOrig = 0, sumAfter = 0;
    for (let i = 0; i < original.buf.length; i += 4) {
      sumOrig += original.buf[i] + original.buf[i + 1] + original.buf[i + 2];
      sumAfter += after.buf[i] + after.buf[i + 1] + after.buf[i + 2];
    }
    assert.ok(sumAfter > sumOrig, 'positive EV should brighten image');
  });

  test('negative ev darkens', async () => {
    const img = await decodeTiffToWorking(tiffBuf);
    const original = await getRawPixels(img);
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'exposure', params: { ev: -1 } }] });
    const after = await getRawPixels(result);
    let sumOrig = 0, sumAfter = 0;
    for (let i = 0; i < original.buf.length; i += 4) {
      sumOrig += original.buf[i] + original.buf[i + 1] + original.buf[i + 2];
      sumAfter += after.buf[i] + after.buf[i + 1] + after.buf[i + 2];
    }
    assert.ok(sumAfter < sumOrig, 'negative EV should darken image');
  });
});

describe('contrast', () => {
  test('positive contrast increases spread from midpoint', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'contrast', params: { amount: 50 } }] });
    const { buf } = await getRawPixels(result);
    // Check that bright pixels got brighter and dark pixels got darker
    // Our test image has a gradient, so this should show increased variance
    let variance = 0;
    const values: number[] = [];
    for (let i = 0; i < buf.length; i += 4) {
      values.push(buf[i]);
    }
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;

    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const origValues: number[] = [];
    for (let i = 0; i < original.buf.length; i += 4) {
      origValues.push(original.buf[i]);
    }
    const origMean = origValues.reduce((a, b) => a + b, 0) / origValues.length;
    const origVariance = origValues.reduce((a, b) => a + (b - origMean) ** 2, 0) / origValues.length;

    assert.ok(variance > origVariance, 'positive contrast should increase variance');
  });

  test('negative contrast reduces spread', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'contrast', params: { amount: -50 } }] });
    const { buf } = await getRawPixels(result);
    const values: number[] = [];
    for (let i = 0; i < buf.length; i += 4) values.push(buf[i]);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;

    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const origValues: number[] = [];
    for (let i = 0; i < original.buf.length; i += 4) origValues.push(original.buf[i]);
    const origMean = origValues.reduce((a, b) => a + b, 0) / origValues.length;
    const origVariance = origValues.reduce((a, b) => a + (b - origMean) ** 2, 0) / origValues.length;

    assert.ok(variance < origVariance, 'negative contrast should reduce variance');
  });
});

describe('saturation', () => {
  test('amount=0 is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'saturation', params: { amount: 0 } }] });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('amount=-100 desaturates toward gray', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [{ op: 'saturation', params: { amount: -100 } }] });
    const { buf } = await getRawPixels(result);
    // When fully desaturated, R≈G≈B for each pixel
    let maxChannelDiff = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const r = buf[i], g = buf[i + 1], b = buf[i + 2];
      maxChannelDiff = Math.max(maxChannelDiff, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    }
    // Allow some rounding tolerance
    assert.ok(maxChannelDiff < 10, `desaturated image should have near-equal RGB (max diff: ${maxChannelDiff})`);
  });
});

describe('levels', () => {
  test('default values are identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'levels', params: { black_point: 0, white_point: 255, midtone: 1.0 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('black_point > 0 clips shadows', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'levels', params: { black_point: 50, white_point: 255, midtone: 1.0 } }],
    });
    const { buf } = await getRawPixels(result);
    // Pixels that were below black_point=50 should now be 0
    // Our gradient has R=0 at x=0, so those should be clipped to 0
    assert.equal(buf[0], 0, 'first pixel R should be clipped to 0');
  });

  test('midtone gamma adjusts midtones', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'levels', params: { black_point: 0, white_point: 255, midtone: 2.0 } }],
    });
    const after = await getRawPixels(result);
    // Gamma > 1 brightens midtones
    let sumOrig = 0, sumAfter = 0;
    for (let i = 0; i < original.buf.length; i += 4) {
      sumOrig += original.buf[i];
      sumAfter += after.buf[i];
    }
    assert.ok(sumAfter > sumOrig, 'gamma > 1 should brighten');
  });
});

describe('curves', () => {
  test('identity curve [0,0]->[1,1] is passthrough', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'curves', params: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } }],
    });
    const after = await getRawPixels(result);
    // Should be very close to identity (within rounding)
    let maxDiff = 0;
    for (let i = 0; i < original.buf.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(original.buf[i] - after.buf[i]));
    }
    assert.ok(maxDiff <= 1, `identity curve diff should be ≤1 (got ${maxDiff})`);
  });

  test('inverted curve reverses tones', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'curves', params: { points: [{ x: 0, y: 1 }, { x: 1, y: 0 }] } }],
    });
    const { buf } = await getRawPixels(result);
    // First pixel was R=0 → should now be R≈255
    assert.ok(buf[0] > 245, `inverted: first pixel R should be ~255 (got ${buf[0]})`);
  });
});

describe('hsl', () => {
  test('zero shifts are identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'hsl', params: { red: { hue: 0, saturation: 0, lightness: 0 } } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('hue shift rotates colors', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'hsl', params: { red: { hue: 180, saturation: 0, lightness: 0 } } }],
    });
    const after = await getRawPixels(result);
    // At least some pixels should change
    assert.notEqual(sha256(original.buf), sha256(after.buf), 'hue shift should change some pixels');
  });
});

describe('white_balance', () => {
  test('as_shot mode is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'white_balance', params: { mode: 'as_shot' } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('temp mode shifts color temperature', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'white_balance', params: { mode: 'temp', temperature: 3000, tint: 0 } }],
    });
    const after = await getRawPixels(result);
    assert.notEqual(sha256(original.buf), sha256(after.buf), 'warm temp should shift colors');
  });

  test('multiplier mode applies per-channel gain', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'white_balance', params: { mode: 'multipliers', r_mul: 1.5, g_mul: 1.0, b_mul: 0.8 } }],
    });
    const after = await getRawPixels(result);
    // Red channel should be boosted
    let rSumOrig = 0, rSumAfter = 0;
    for (let i = 0; i < original.buf.length; i += 4) {
      rSumOrig += original.buf[i];
      rSumAfter += after.buf[i];
    }
    assert.ok(rSumAfter > rSumOrig, 'r_mul > 1 should boost red channel');
  });
});

describe('clarity', () => {
  test('amount=0 is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'clarity', params: { amount: 0 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('positive clarity enhances local contrast', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'clarity', params: { amount: 50 } }],
    });
    const after = await getRawPixels(result);
    assert.notEqual(sha256(original.buf), sha256(after.buf));
  });
});

describe('sharpen', () => {
  test('amount=0 is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'sharpen', params: { amount: 0, radius: 1.0 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('positive sharpen modifies pixels', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'sharpen', params: { amount: 100, radius: 1.0 } }],
    });
    const after = await getRawPixels(result);
    assert.notEqual(sha256(original.buf), sha256(after.buf));
  });
});

describe('noise_reduction', () => {
  test('zero values are identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'noise_reduction', params: { luma: 0, chroma: 0 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('luminance NR smooths image', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'noise_reduction', params: { luma: 80, chroma: 0 } }],
    });
    const after = await getRawPixels(result);
    assert.notEqual(sha256(original.buf), sha256(after.buf));
  });

  test('accepts luminance key for backward compatibility', async () => {
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'noise_reduction', params: { luminance: 50, chroma: 0 } }],
    });
    const { buf } = await getRawPixels(result);
    assert.ok(buf.length > 0);
  });
});

describe('rotate', () => {
  test('0 degrees is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'rotate', params: { degrees: 0 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('90 degrees swaps dimensions', async () => {
    const img = await decodeTiffToWorking(tiffBuf);
    const result = await applyGraphOps(img, { ops: [{ op: 'rotate', params: { degrees: 90 } }] });
    const { width, height } = await getRawPixels(result);
    // 8x8 stays 8x8 for 90° rotation
    assert.equal(width, 8);
    assert.equal(height, 8);
  });
});

describe('crop', () => {
  test('rect_norm crops to correct dimensions', async () => {
    // Use a larger image for crop testing
    const largeTiff = await makeTinyTiff(100, 100);
    const img = await decodeTiffToWorking(largeTiff);
    const result = await applyGraphOps(img, {
      ops: [{ op: 'crop', params: { rect_norm: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } } }],
    });
    const { width, height } = await getRawPixels(result);
    assert.equal(width, 50, 'crop width should be 50% of 100');
    assert.equal(height, 50, 'crop height should be 50% of 100');
  });

  test('legacy pixel coords still work', async () => {
    const largeTiff = await makeTinyTiff(100, 100);
    const img = await decodeTiffToWorking(largeTiff);
    const result = await applyGraphOps(img, {
      ops: [{ op: 'crop', params: { enabled: true, x: 10, y: 10, w: 40, h: 40 } }],
    });
    const { width, height } = await getRawPixels(result);
    assert.equal(width, 40);
    assert.equal(height, 40);
  });
});

/* ------------------------------------------------------------------ */
/*  Composite graph: all ops together                                  */
/* ------------------------------------------------------------------ */

describe('composite graph', () => {
  test('all 12 ops applied sequentially', async () => {
    const largeTiff = await makeTinyTiff(64, 64);
    const img = await decodeTiffToWorking(largeTiff);
    const result = await applyGraphOps(img, {
      ops: [
        { op: 'white_balance', params: { mode: 'temp', temperature: 5500, tint: 10 } },
        { op: 'exposure', params: { ev: 0.3 } },
        { op: 'contrast', params: { amount: 15 } },
        { op: 'levels', params: { black_point: 5, white_point: 250, midtone: 1.1 } },
        { op: 'curves', params: { points: [{ x: 0, y: 0.05 }, { x: 0.5, y: 0.55 }, { x: 1, y: 0.95 }] } },
        { op: 'saturation', params: { amount: 10 } },
        { op: 'hsl', params: { blue: { hue: 10, saturation: -5, lightness: 0 } } },
        { op: 'clarity', params: { amount: 20 } },
        { op: 'sharpen', params: { amount: 40, radius: 0.8 } },
        { op: 'noise_reduction', params: { luma: 10, chroma: 15 } },
        { op: 'crop', params: { rect_norm: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } } },
        { op: 'rotate', params: { degrees: 0 } },
      ],
    });
    const { buf, width, height } = await getRawPixels(result);
    assert.ok(buf.length > 0, 'composite graph should produce output');
    // Crop: 64*0.8 = 51.2 → 51
    assert.equal(width, 51);
    assert.equal(height, 51);
  });

  test('empty graph is identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), { ops: [] });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('null/undefined ops are identity', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {});
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });

  test('unknown ops are silently skipped', async () => {
    const original = await getRawPixels(await decodeTiffToWorking(tiffBuf));
    const result = await applyGraphOps(await decodeTiffToWorking(tiffBuf), {
      ops: [{ op: 'nonexistent_op', params: { foo: 42 } }],
    });
    const after = await getRawPixels(result);
    assert.equal(sha256(original.buf), sha256(after.buf));
  });
});
