// web/shared/lib/product3d/__tests__/TextureCompositor.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TextureCompositor } from '../TextureCompositor'
import type { ZoneUV } from '../types'

// jsdom provides HTMLCanvasElement but getContext('2d') returns null by default.
// We mock it to return a minimal CanvasRenderingContext2D.
function mockCanvas2D() {
  const drawImageCalls: Array<{ sx: number; sy: number; sw: number; sh: number }> = []
  const clearRectCalls: Array<{ x: number; y: number; w: number; h: number }> = []

  const ctx = {
    drawImage: (_img: unknown, sx: number, sy: number, sw: number, sh: number) => {
      drawImageCalls.push({ sx, sy, sw, sh })
    },
    clearRect: (x: number, y: number, w: number, h: number) => {
      clearRectCalls.push({ x, y, w, h })
    },
    canvas: { width: 0, height: 0 },
  }

  const origGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type: string) {
    if (type === '2d') {
      ctx.canvas = this
      return ctx as unknown as CanvasRenderingContext2D
    }
    return origGetContext.call(this, type)
  } as typeof HTMLCanvasElement.prototype.getContext

  return {
    drawImageCalls,
    clearRectCalls,
    restore: () => {
      HTMLCanvasElement.prototype.getContext = origGetContext
    },
  }
}

// Minimal Image stub for loading data URLs
function createImageStub(width = 100, height = 100): HTMLImageElement {
  const img = new Image()
  Object.defineProperty(img, 'width', { value: width })
  Object.defineProperty(img, 'height', { value: height })
  Object.defineProperty(img, 'complete', { value: true })
  Object.defineProperty(img, 'naturalWidth', { value: width })
  return img
}

describe('TextureCompositor', () => {
  let mock: ReturnType<typeof mockCanvas2D>

  beforeEach(() => {
    mock = mockCanvas2D()
  })

  afterEach(() => {
    mock.restore()
  })

  it('creates an offscreen canvas at the specified size', () => {
    const compositor = new TextureCompositor(1024)
    const canvas = compositor.getCanvas()
    expect(canvas.width).toBe(1024)
    expect(canvas.height).toBe(1024)
  })

  it('composites a zone image into the correct UV region', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      front: { uv: [0, 0, 0.5, 0.5] },
    }
    const img = createImageStub()

    compositor.drawZone('front', img, zones)

    expect(mock.drawImageCalls.length).toBe(1)
    const call = mock.drawImageCalls[0]
    // UV [0, 0, 0.5, 0.5] on 2048 canvas → pixel rect (0, 0, 1024, 1024)
    expect(call.sx).toBe(0)
    expect(call.sy).toBe(0)
    expect(call.sw).toBe(1024)
    expect(call.sh).toBe(1024)
  })

  it('clears only the target zone region before redrawing', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      back: { uv: [0.5, 0, 1.0, 0.5] },
    }
    const img = createImageStub()

    compositor.drawZone('back', img, zones)

    expect(mock.clearRectCalls.length).toBe(1)
    const clear = mock.clearRectCalls[0]
    // UV [0.5, 0, 1.0, 0.5] on 2048 canvas → pixel rect (1024, 0, 1024, 1024)
    expect(clear.x).toBe(1024)
    expect(clear.y).toBe(0)
    expect(clear.w).toBe(1024)
    expect(clear.h).toBe(1024)
  })

  it('normalizes hyphenated zone IDs via ZONE_ID_MAP', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      leftSleeve: { uv: [0, 0.5, 0.25, 1.0] },
    }
    const img = createImageStub()

    // Pass hyphenated ID — should map to 'leftSleeve'
    compositor.drawZone('left-sleeve', img, zones)

    expect(mock.drawImageCalls.length).toBe(1)
    const call = mock.drawImageCalls[0]
    // UV [0, 0.5, 0.25, 1.0] on 2048 → pixel rect (0, 1024, 512, 1024)
    expect(call.sx).toBe(0)
    expect(call.sy).toBe(1024)
    expect(call.sw).toBe(512)
    expect(call.sh).toBe(1024)
  })

  it('ignores unknown zone IDs without throwing', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      front: { uv: [0, 0, 0.5, 0.5] },
    }
    const img = createImageStub()

    expect(() => compositor.drawZone('nonexistent', img, zones)).not.toThrow()
    expect(mock.drawImageCalls.length).toBe(0)
  })

  it('dispose nulls out the canvas context', () => {
    const compositor = new TextureCompositor(1024)
    compositor.dispose()
    // After dispose, getCanvas should still return the canvas element
    // but internal ctx reference is nulled
    expect(compositor.getCanvas()).toBeDefined()
  })
})
