// web/shared/lib/product3d/types.ts
import type { Vector3Tuple } from 'three'

/** Supported product types for 3D rendering */
export type ProductType = 'tshirt' | 'hoodie'

/** Viewer rendering mode */
export type ViewerMode = 'studio' | 'showroom'

/** Named camera preset positions */
export type PresetView = 'front' | 'back' | 'left' | 'right'

/** UV region as [x0, y0, x1, y1] in normalized 0-1 coordinates */
export type UVRect = [number, number, number, number]

/** Camera position + look-at target */
export interface CameraPreset {
  position: Vector3Tuple
  target: Vector3Tuple
}

/** Single print zone UV mapping */
export interface ZoneUV {
  uv: UVRect
}

/** Full configuration for a product type's 3D model */
export interface ProductModelConfig {
  modelUrl: string
  textureSize: number
  zones: Record<string, ZoneUV>
  cameraPresets: Record<PresetView, CameraPreset>
}

/** Zone images keyed by zone ID (data URLs or image URLs) */
export type ZoneImages = Record<string, string>

/** Props for the main ProductViewer component */
export interface ProductViewerProps {
  mode: ViewerMode
  productType: ProductType
  zones: ZoneImages
  fallbackImage?: string
  className?: string
}

/**
 * Maps Fabric.js hyphenated zone IDs to registry camelCase zone IDs.
 * e.g. 'left-sleeve' → 'leftSleeve'
 */
export const ZONE_ID_MAP: Record<string, string> = {
  'front': 'front',
  'back': 'back',
  'left-sleeve': 'leftSleeve',
  'right-sleeve': 'rightSleeve',
}
