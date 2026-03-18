// web/shared/lib/product3d/PresetCamera.tsx
import { useRef, useEffect } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPreset, PresetView, ViewerMode } from './types'

interface PresetCameraProps {
  mode: ViewerMode
  presets: Record<PresetView, CameraPreset>
  activePreset: PresetView | null
  onPresetReached?: () => void
  autoRotate?: boolean
}

export function PresetCamera({
  mode,
  presets,
  activePreset,
  onPresetReached,
  autoRotate,
}: PresetCameraProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const targetPosition = useRef<Vector3 | null>(null)
  const targetLookAt = useRef<Vector3 | null>(null)
  const { camera, invalidate } = useThree()

  // When activePreset changes, set animation targets
  useEffect(() => {
    if (!activePreset || !presets[activePreset]) return
    const preset = presets[activePreset]
    targetPosition.current = new Vector3(...preset.position)
    targetLookAt.current = new Vector3(...preset.target)
    invalidate() // Kick-start animation in demand mode
  }, [activePreset, presets, invalidate])

  // Animate camera toward target each frame
  useFrame(() => {
    if (!targetPosition.current || !targetLookAt.current || !controlsRef.current) return

    const lerpFactor = 0.08 // ~400ms to settle
    camera.position.lerp(targetPosition.current, lerpFactor)
    controlsRef.current.target.lerp(targetLookAt.current, lerpFactor)
    controlsRef.current.update()

    // Check if arrived (within threshold)
    if (camera.position.distanceTo(targetPosition.current) < 0.01) {
      targetPosition.current = null
      targetLookAt.current = null
      onPresetReached?.()
    } else {
      invalidate() // Request next frame while still animating (needed for demand mode)
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableZoom={true}
      minDistance={1.5}
      maxDistance={5.0}
      minPolarAngle={Math.PI / 6}
      maxPolarAngle={Math.PI / 1.2}
      autoRotate={autoRotate ?? mode === 'showroom'}
      autoRotateSpeed={1.5}
      enableDamping={true}
    />
  )
}

/** Preset view button bar — rendered outside R3F Canvas as regular HTML */
interface PresetButtonsProps {
  presets: PresetView[]
  activePreset: PresetView | null
  onSelect: (view: PresetView) => void
}

export function PresetButtons({ presets, activePreset, onSelect }: PresetButtonsProps) {
  return (
    <div className="flex items-center justify-center gap-2 py-2">
      {presets.map((view) => (
        <button
          key={view}
          onClick={() => onSelect(view)}
          aria-label={`View ${view}`}
          className={`
            px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors
            ${activePreset === view
              ? 'bg-white/20 text-white'
              : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white/80'
            }
          `}
        >
          {view}
        </button>
      ))}
    </div>
  )
}
