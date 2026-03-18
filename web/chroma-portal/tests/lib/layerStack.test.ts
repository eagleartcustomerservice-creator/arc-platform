// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { LayerStack } from '../../lib/layers/LayerStack';

describe('LayerStack', () => {
  describe('initBackground', () => {
    it('creates a single background layer', () => {
      const stack = new LayerStack();
      stack.initBackground('tex_source');
      expect(stack.getLayers()).toHaveLength(1);
      expect(stack.getLayers()[0].name).toBe('Background');
      expect(stack.getLayers()[0].textureId).toBe('tex_source');
      expect(stack.getLayers()[0].type).toBe('pixel');
    });
  });

  describe('addPixelLayer', () => {
    it('adds a new pixel layer and sets it active', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      const layer = stack.addPixelLayer('Paint');
      expect(stack.getLayers()).toHaveLength(2);
      expect(layer.name).toBe('Paint');
      expect(layer.type).toBe('pixel');
      expect(stack.getActiveLayerIndex()).toBe(1);
    });

    it('generates default name if none provided', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      const layer = stack.addPixelLayer();
      expect(layer.name).toBe('Layer 2');
    });
  });

  describe('addAdjustmentLayer', () => {
    it('adds an adjustment layer with ops', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      const layer = stack.addAdjustmentLayer('Curves', [{ op: 'curves', params: {} }]);
      expect(layer.type).toBe('adjustment');
      expect(layer.adjustmentOps).toHaveLength(1);
      expect(stack.getLayers()).toHaveLength(2);
    });
  });

  describe('removeLayer', () => {
    it('removes a layer by index', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.removeLayer(1);
      expect(stack.getLayers()).toHaveLength(2);
      expect(stack.getLayers()[1].name).toBe('B');
    });

    it('does not remove the last layer', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.removeLayer(0);
      expect(stack.getLayers()).toHaveLength(1);
    });

    it('adjusts active index when active layer is removed', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.setActiveLayer(2);
      stack.removeLayer(2);
      expect(stack.getActiveLayerIndex()).toBe(1);
    });
  });

  describe('moveLayer', () => {
    it('moves a layer from one position to another', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.moveLayer(2, 1);
      expect(stack.getLayers()[1].name).toBe('B');
      expect(stack.getLayers()[2].name).toBe('A');
    });

    it('ignores out-of-range indices', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.moveLayer(-1, 5);
      expect(stack.getLayers()).toHaveLength(1);
    });

    it('updates activeLayerIndex when active layer is moved', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.setActiveLayer(2); // B is active
      stack.moveLayer(2, 0);
      expect(stack.getActiveLayerIndex()).toBe(0);
    });
  });

  describe('setActiveLayer', () => {
    it('sets the active layer index', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.setActiveLayer(0);
      expect(stack.getActiveLayerIndex()).toBe(0);
    });

    it('ignores invalid indices', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.setActiveLayer(99);
      expect(stack.getActiveLayerIndex()).toBe(0);
    });
  });

  describe('getActiveLayer', () => {
    it('returns the active layer', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.setActiveLayer(1);
      expect(stack.getActiveLayer()?.name).toBe('A');
    });

    it('returns null when no layers', () => {
      const stack = new LayerStack();
      expect(stack.getActiveLayer()).toBeNull();
    });
  });

  describe('updateLayer', () => {
    it('updates layer properties', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.updateLayer(0, { opacity: 0.5, visible: false });
      expect(stack.getLayer(0)?.opacity).toBe(0.5);
      expect(stack.getLayer(0)?.visible).toBe(false);
    });

    it('ignores invalid indices', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.updateLayer(99, { opacity: 0.5 }); // no throw
      expect(stack.getLayer(0)?.opacity).toBe(1);
    });
  });

  describe('flatten', () => {
    it('replaces all layers with a single background', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.flatten();
      expect(stack.getLayers()).toHaveLength(1);
      expect(stack.getLayers()[0].name).toBe('Background');
      expect(stack.getActiveLayerIndex()).toBe(0);
    });
  });

  describe('mergeDown', () => {
    it('merges active layer into the one below', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.addPixelLayer('B');
      stack.setActiveLayer(2);
      stack.mergeDown();
      expect(stack.getLayers()).toHaveLength(2);
      expect(stack.getActiveLayerIndex()).toBe(1);
    });

    it('does nothing when active layer is at index 0', () => {
      const stack = new LayerStack();
      stack.initBackground('bg');
      stack.addPixelLayer('A');
      stack.setActiveLayer(0);
      stack.mergeDown();
      expect(stack.getLayers()).toHaveLength(2);
    });
  });

  describe('change handler', () => {
    it('fires on mutations', () => {
      const stack = new LayerStack();
      const handler = vi.fn();
      stack.setChangeHandler(handler);
      stack.initBackground('bg');
      expect(handler).toHaveBeenCalledTimes(1);
      stack.addPixelLayer('A');
      expect(handler).toHaveBeenCalledTimes(2);
      stack.removeLayer(1);
      expect(handler).toHaveBeenCalledTimes(3);
    });
  });
});
