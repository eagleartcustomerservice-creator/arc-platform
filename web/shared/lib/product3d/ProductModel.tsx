// web/shared/lib/product3d/ProductModel.tsx
import { useRef, useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  CanvasTexture,
  SRGBColorSpace,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
} from 'three'
import type { Mesh } from 'three'
import { TextureCompositor } from './TextureCompositor'
import { MODEL_REGISTRY } from './registry'
import type { ProductType, ViewerMode, ZoneImages } from './types'

interface ProductModelProps {
  productType: ProductType
  zones: ZoneImages
  mode: ViewerMode
  /** Incremented by parent when zones change — avoids JSON.stringify per frame */
  zonesRevision: number
}

export function ProductModel({ productType, zones, mode, zonesRevision }: ProductModelProps) {
  const config = MODEL_REGISTRY[productType]
  const { scene } = useGLTF(config.modelUrl)
  const meshRef = useRef<Mesh>(null)
  const textureRef = useRef<CanvasTexture | null>(null)
  const compositorRef = useRef<TextureCompositor | null>(null)
  const pendingZonesRef = useRef<ZoneImages>(zones)
  const compositingRef = useRef(false)

  // Track latest zones without triggering re-renders
  pendingZonesRef.current = zones

  const textureSize = mode === 'studio' ? 1024 : config.textureSize

  // Initialize compositor and texture once
  useEffect(() => {
    const compositor = new TextureCompositor(textureSize)
    compositorRef.current = compositor

    const texture = new CanvasTexture(compositor.getCanvas())
    texture.colorSpace = SRGBColorSpace
    if (mode === 'studio') {
      texture.generateMipmaps = false
    }
    textureRef.current = texture

    // Initial composite of all zones
    compositor.drawAllZones(pendingZonesRef.current, config.zones).then(() => {
      texture.needsUpdate = true
    })

    return () => {
      compositor.dispose()
      texture.dispose()
      compositorRef.current = null
      textureRef.current = null
    }
  }, [productType, mode, textureSize, config.zones])

  // Apply material to all meshes in the loaded scene
  const material = useMemo(() => {
    if (mode === 'showroom') {
      return new MeshPhysicalMaterial({
        roughness: 0.85,
        metalness: 0,
        sheen: 1.0,
        sheenRoughness: 0.75,
        sheenColor: 0xffffff,
        clearcoat: 0,
      })
    }
    return new MeshStandardMaterial({
      roughness: 0.8,
      metalness: 0,
    })
  }, [mode])

  // Attach texture to material when both are ready
  useEffect(() => {
    if (textureRef.current && material) {
      material.map = textureRef.current
      material.needsUpdate = true
    }
  }, [material])

  // Apply material to all meshes in the scene
  useEffect(() => {
    scene.traverse((child) => {
      if ((child as Mesh).isMesh) {
        ;(child as Mesh).material = material
      }
    })
  }, [scene, material])

  // Watch for zone changes via revision counter (cheap — no serialization)
  // Gate on compositingRef to prevent overlapping async composites
  const lastRevisionRef = useRef(-1)
  useFrame(() => {
    if (zonesRevision === lastRevisionRef.current) return
    if (compositingRef.current) return // skip if previous composite still running
    lastRevisionRef.current = zonesRevision

    const compositor = compositorRef.current
    const texture = textureRef.current
    if (!compositor || !texture) return

    compositingRef.current = true
    compositor.drawAllZones(pendingZonesRef.current, config.zones).then(() => {
      texture.needsUpdate = true
      compositingRef.current = false
    })
  })

  return <primitive ref={meshRef} object={scene} />
}

// Preload all registered models
for (const config of Object.values(MODEL_REGISTRY)) {
  useGLTF.preload(config.modelUrl)
}
