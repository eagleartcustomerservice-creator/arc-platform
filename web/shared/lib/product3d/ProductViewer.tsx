'use client'

// web/shared/lib/product3d/ProductViewer.tsx
import { Component, useState, useRef, Suspense, useCallback, useEffect } from 'react'
import type { ReactNode, ErrorInfo } from 'react'
import { Canvas } from '@react-three/fiber'
import { ProductModel } from './ProductModel'
import { PresetCamera, PresetButtons } from './PresetCamera'
import { StudioLighting } from './StudioLighting'
import { ShowroomLighting } from './ShowroomLighting'
import { MODEL_REGISTRY } from './registry'
import type { ProductViewerProps, PresetView } from './types'

/** Error boundary that catches GLB load failures and shows fallback */
interface ViewerErrorBoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

interface ViewerErrorBoundaryState {
  hasError: boolean
}

class ViewerErrorBoundary extends Component<ViewerErrorBoundaryProps, ViewerErrorBoundaryState> {
  constructor(props: ViewerErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): ViewerErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[ProductViewer] 3D render failed, showing fallback:', error.message)
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

export function hasWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!canvas.getContext('webgl2')
  } catch {
    return false
  }
}

export function ProductViewer({
  mode,
  productType,
  zones,
  fallbackImage,
  className,
}: ProductViewerProps) {
  const [webglSupported, setWebglSupported] = useState(true)
  const [activePreset, setActivePreset] = useState<PresetView | null>(null)
  const zonesRevisionRef = useRef(0)
  const prevZonesRef = useRef(zones)
  const config = MODEL_REGISTRY[productType]

  useEffect(() => {
    setWebglSupported(hasWebGL2())
  }, [])

  // Increment revision when zones object reference changes
  if (zones !== prevZonesRef.current) {
    prevZonesRef.current = zones
    zonesRevisionRef.current += 1
  }

  const handlePresetSelect = useCallback((view: PresetView) => {
    setActivePreset(view)
  }, [])

  const handlePresetReached = useCallback(() => {
    // Keep the active state for button highlighting
  }, [])

  // Respect reduced motion preference
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPrefersReducedMotion(mq.matches)
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  if (!webglSupported) {
    return fallbackImage ? (
      <div className={className}>
        <img src={fallbackImage} alt="Product preview" className="w-full h-full object-contain" />
      </div>
    ) : null
  }

  const presetViews = Object.keys(config.cameraPresets) as PresetView[]

  const fallbackContent = fallbackImage ? (
    <img src={fallbackImage} alt="Product preview" className="w-full h-full object-contain" />
  ) : (
    <div className="w-full aspect-square flex items-center justify-center bg-white/5 rounded-xl">
      <p className="text-white/40 text-sm">3D preview unavailable</p>
    </div>
  )

  return (
    <div className={className}>
      <ViewerErrorBoundary fallback={fallbackContent}>
        <div className="w-full aspect-square relative">
          <Canvas
            frameloop={mode === 'showroom' ? 'always' : 'demand'}
            gl={{ antialias: true, alpha: true }}
            camera={{ position: [0, 0, 3], fov: 45 }}
            aria-label="Interactive 3D product preview"
            role="img"
          >
            <Suspense fallback={null}>
              <ProductModel
                productType={productType}
                zones={zones}
                mode={mode}
                zonesRevision={zonesRevisionRef.current}
              />
            </Suspense>
            <PresetCamera
              mode={mode}
              presets={config.cameraPresets}
              activePreset={activePreset}
              onPresetReached={handlePresetReached}
              autoRotate={mode === 'showroom' && !prefersReducedMotion}
            />
            {mode === 'showroom' ? <ShowroomLighting /> : <StudioLighting />}
          </Canvas>
        </div>
      </ViewerErrorBoundary>

      <PresetButtons
        presets={presetViews}
        activePreset={activePreset}
        onSelect={handlePresetSelect}
      />
    </div>
  )
}
