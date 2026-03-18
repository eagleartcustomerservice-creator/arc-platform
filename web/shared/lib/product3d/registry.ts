// web/shared/lib/product3d/registry.ts
import type { ProductModelConfig, ProductType } from './types'

export const MODEL_REGISTRY: Record<ProductType, ProductModelConfig> = {
  tshirt: {
    modelUrl: '/models/tshirt.glb',
    textureSize: 2048,
    zones: {
      front:       { uv: [0, 0, 0.5, 0.5] },
      back:        { uv: [0.5, 0, 1.0, 0.5] },
      leftSleeve:  { uv: [0, 0.5, 0.25, 1.0] },
      rightSleeve: { uv: [0.75, 0.5, 1.0, 1.0] },
    },
    cameraPresets: {
      front: { position: [0, 0, 3],  target: [0, 0, 0] },
      back:  { position: [0, 0, -3], target: [0, 0, 0] },
      left:  { position: [-3, 0, 0], target: [0, 0, 0] },
      right: { position: [3, 0, 0],  target: [0, 0, 0] },
    },
  },
  hoodie: {
    modelUrl: '/models/hoodie.glb',
    textureSize: 2048,
    zones: {
      front:       { uv: [0, 0, 0.5, 0.5] },
      back:        { uv: [0.5, 0, 1.0, 0.5] },
      leftSleeve:  { uv: [0, 0.5, 0.25, 1.0] },
      rightSleeve: { uv: [0.75, 0.5, 1.0, 1.0] },
    },
    cameraPresets: {
      front: { position: [0, 0, 3],  target: [0, 0, 0] },
      back:  { position: [0, 0, -3], target: [0, 0, 0] },
      left:  { position: [-3, 0, 0], target: [0, 0, 0] },
      right: { position: [3, 0, 0],  target: [0, 0, 0] },
    },
  },
}
