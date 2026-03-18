// web/shared/lib/product3d/TextureCompositor.ts
import { ZONE_ID_MAP, type ZoneUV } from './types'

/**
 * Composites per-zone design images into a single UV-mapped texture atlas.
 * Uses a persistent offscreen canvas — only redraws the changed zone on each update.
 */
export class TextureCompositor {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null

  constructor(size: number) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = size
    this.canvas.height = size
    this.ctx = this.canvas.getContext('2d')
  }

  /** Get the underlying canvas element (used as Three.js CanvasTexture source) */
  getCanvas(): HTMLCanvasElement {
    return this.canvas
  }

  /**
   * Draw a single zone's image into the correct UV region of the atlas.
   * Clears the target region first, then draws the image scaled to fit.
   */
  drawZone(
    zoneId: string,
    image: HTMLImageElement | HTMLCanvasElement,
    zones: Record<string, ZoneUV>,
  ): void {
    if (!this.ctx) return

    // Normalize zone ID (e.g. 'left-sleeve' → 'leftSleeve')
    const normalizedId = ZONE_ID_MAP[zoneId] ?? zoneId
    const zone = zones[normalizedId]
    if (!zone) return

    const [x0, y0, x1, y1] = zone.uv
    const w = this.canvas.width
    const h = this.canvas.height
    const px = Math.round(x0 * w)
    const py = Math.round(y0 * h)
    const pw = Math.round((x1 - x0) * w)
    const ph = Math.round((y1 - y0) * h)

    // Clear only this zone's region
    this.ctx.clearRect(px, py, pw, ph)

    // Draw the zone image scaled to fill the UV region
    this.ctx.drawImage(image, px, py, pw, ph)
  }

  /**
   * Composite all zone images at once.
   * Used for initial load (customer shop) or full refresh.
   */
  async drawAllZones(
    zoneImages: Record<string, string>,
    zones: Record<string, ZoneUV>,
  ): Promise<void> {
    for (const [zoneId, src] of Object.entries(zoneImages)) {
      const img = await this.loadImage(src)
      this.drawZone(zoneId, img, zones)
    }
  }

  /** Load an image from a data URL or regular URL */
  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.crossOrigin = 'anonymous'
      img.src = src
    })
  }

  /** Clean up resources */
  dispose(): void {
    this.ctx = null
  }
}
