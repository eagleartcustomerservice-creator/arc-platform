// web/shared/lib/product3d/__tests__/registry.test.ts
import { describe, it, expect } from 'vitest'
import { MODEL_REGISTRY } from '../registry'
import type { ProductType, PresetView } from '../types'

describe('MODEL_REGISTRY', () => {
  const productTypes: ProductType[] = ['tshirt', 'hoodie']

  it('has an entry for every ProductType', () => {
    for (const type of productTypes) {
      expect(MODEL_REGISTRY[type]).toBeDefined()
    }
  })

  it('every entry has a modelUrl string', () => {
    for (const type of productTypes) {
      const config = MODEL_REGISTRY[type]
      expect(typeof config.modelUrl).toBe('string')
      expect(config.modelUrl.endsWith('.glb')).toBe(true)
    }
  })

  it('every entry has a textureSize that is a power of 2', () => {
    for (const type of productTypes) {
      const size = MODEL_REGISTRY[type].textureSize
      expect(size).toBeGreaterThanOrEqual(512)
      expect(Math.log2(size) % 1).toBe(0)
    }
  })

  it('every entry has at least one zone', () => {
    for (const type of productTypes) {
      const zones = Object.keys(MODEL_REGISTRY[type].zones)
      expect(zones.length).toBeGreaterThan(0)
    }
  })

  it('zone UV rects are within 0-1 range and non-overlapping', () => {
    for (const type of productTypes) {
      const { zones } = MODEL_REGISTRY[type]
      const rects: Array<[string, number, number, number, number]> = []

      for (const [name, zone] of Object.entries(zones)) {
        const [x0, y0, x1, y1] = zone.uv
        expect(x0).toBeGreaterThanOrEqual(0)
        expect(y0).toBeGreaterThanOrEqual(0)
        expect(x1).toBeLessThanOrEqual(1)
        expect(y1).toBeLessThanOrEqual(1)
        expect(x1).toBeGreaterThan(x0)
        expect(y1).toBeGreaterThan(y0)
        rects.push([name, x0, y0, x1, y1])
      }

      // Check no overlaps
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const [nameA, ax0, ay0, ax1, ay1] = rects[i]
          const [nameB, bx0, by0, bx1, by1] = rects[j]
          const overlaps =
            ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0
          expect(overlaps, `${nameA} and ${nameB} overlap`).toBe(false)
        }
      }
    }
  })

  it('every entry has camera presets for standard views', () => {
    const requiredViews: PresetView[] = ['front', 'back', 'left', 'right']
    for (const type of productTypes) {
      const { cameraPresets } = MODEL_REGISTRY[type]
      for (const view of requiredViews) {
        expect(cameraPresets[view]).toBeDefined()
        expect(cameraPresets[view].position).toHaveLength(3)
        expect(cameraPresets[view].target).toHaveLength(3)
      }
    }
  })
})
