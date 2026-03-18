// web/shared/lib/product3d/ShowroomLighting.tsx
import { Environment, ContactShadows } from '@react-three/drei'

export function ShowroomLighting() {
  return (
    <>
      <Environment files="/environments/studio.hdr" />
      <ContactShadows
        position={[0, -1.2, 0]}
        opacity={0.4}
        blur={2.5}
        far={4}
      />
    </>
  )
}
