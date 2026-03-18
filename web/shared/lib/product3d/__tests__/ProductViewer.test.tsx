// web/shared/lib/product3d/__tests__/ProductViewer.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// Mock R3F Canvas — it cannot render in jsdom
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, ...props }: any) => <div data-testid="r3f-canvas" {...props}>{children}</div>,
  useFrame: () => {},
  useThree: () => ({ camera: {}, invalidate: () => {} }),
}))

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  Environment: () => null,
  ContactShadows: () => null,
  useGLTF: () => ({ scene: { traverse: () => {} } }),
}))

// Mock child R3F components that would trigger Three.js/canvas APIs
vi.mock('../ProductModel', () => ({
  ProductModel: () => null,
}))

vi.mock('../PresetCamera', () => ({
  PresetCamera: () => null,
  PresetButtons: ({ presets, activePreset, onSelect }: any) => (
    <div data-testid="preset-buttons">
      {presets.map((view: string) => (
        <button key={view} onClick={() => onSelect(view)} aria-label={`View ${view}`}>
          {view}
        </button>
      ))}
    </div>
  ),
}))

vi.mock('../StudioLighting', () => ({ StudioLighting: () => null }))
vi.mock('../ShowroomLighting', () => ({ ShowroomLighting: () => null }))

// Stub window.matchMedia for jsdom
function stubMatchMedia(matches = false) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

describe('ProductViewer', () => {
  let origGetContext: typeof HTMLCanvasElement.prototype.getContext

  beforeEach(() => {
    origGetContext = HTMLCanvasElement.prototype.getContext
    stubMatchMedia(false)
  })

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext
    vi.resetModules()
  })

  it('renders fallback image when WebGL2 is not supported', async () => {
    // Mock getContext to return null for webgl2
    HTMLCanvasElement.prototype.getContext = function (type: string) {
      if (type === 'webgl2') return null
      return origGetContext.call(this, type)
    } as typeof HTMLCanvasElement.prototype.getContext

    const { ProductViewer } = await import('../ProductViewer')

    render(
      <ProductViewer
        mode="showroom"
        productType="tshirt"
        zones={{}}
        fallbackImage="/test-fallback.jpg"
      />
    )

    const img = screen.getByAltText('Product preview')
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('src', '/test-fallback.jpg')
  })

  it('renders nothing when WebGL2 unsupported and no fallback image', async () => {
    HTMLCanvasElement.prototype.getContext = function (type: string) {
      if (type === 'webgl2') return null
      return origGetContext.call(this, type)
    } as typeof HTMLCanvasElement.prototype.getContext

    const { ProductViewer } = await import('../ProductViewer')

    const { container } = render(
      <ProductViewer
        mode="showroom"
        productType="tshirt"
        zones={{}}
      />
    )

    expect(container.innerHTML).toBe('')
  })

  it('exports ProductViewer and PresetButtons from index', async () => {
    const mod = await import('../index')
    expect(mod.ProductViewer).toBeDefined()
    expect(mod.PresetButtons).toBeDefined()
  })
})
