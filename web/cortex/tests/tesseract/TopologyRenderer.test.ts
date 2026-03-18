import { describe, it, expect } from 'vitest';
import {
  computeNeuronPosition,
  hitTestNeurons,
  type NeuronScreenPos,
} from '../../lib/tesseract/TopologyRenderer';
import { VERTICES } from '../../lib/tesseract/DodecahedronGeometry';
import type { RotationAngles } from '../../lib/tesseract/types';

const zeroAngles: RotationAngles = { xw: 0, yz: 0, xz: 0, yw: 0 };

describe('computeNeuronPosition', () => {
  describe('3D projection', () => {
    it('returns a position for vertex index 0', () => {
      const pos = computeNeuronPosition(0, 200, 200, zeroAngles);
      expect(typeof pos.x).toBe('number');
      expect(typeof pos.y).toBe('number');
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
    });

    it('positions are centered around cx, cy', () => {
      const cx = 300, cy = 400;
      const positions = Array.from({ length: Math.min(10, VERTICES.length) }, (_, i) =>
        computeNeuronPosition(i, cx, cy, zeroAngles),
      );
      const avgX = positions.reduce((s, p) => s + p.x, 0) / positions.length;
      const avgY = positions.reduce((s, p) => s + p.y, 0) / positions.length;
      // Average should be near center (within scale radius)
      expect(Math.abs(avgX - cx)).toBeLessThan(150);
      expect(Math.abs(avgY - cy)).toBeLessThan(150);
    });

    it('scale parameter affects spread', () => {
      // Use vertex 5 which is not at origin
      const small = computeNeuronPosition(5, 200, 200, zeroAngles, 60);
      const large = computeNeuronPosition(5, 200, 200, zeroAngles, 240);
      const distSmall = Math.sqrt((small.x - 200) ** 2 + (small.y - 200) ** 2);
      const distLarge = Math.sqrt((large.x - 200) ** 2 + (large.y - 200) ** 2);
      expect(distLarge).toBeGreaterThan(distSmall);
    });

    it('rotation angles change the position', () => {
      const a = computeNeuronPosition(0, 200, 200, zeroAngles);
      const b = computeNeuronPosition(0, 200, 200, { xw: 1.0, yz: 0.5, xz: 0.3, yw: 0 });
      // At least one coordinate should differ
      const moved = Math.abs(a.x - b.x) > 0.1 || Math.abs(a.y - b.y) > 0.1;
      expect(moved).toBe(true);
    });

    it('falls back to circular layout for out-of-range vertex index', () => {
      const pos = computeNeuronPosition(999, 200, 200, zeroAngles, 120);
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
    });
  });
});

describe('hitTestNeurons', () => {
  const positions: NeuronScreenPos[] = [
    { id: 'alpha',  screenX: 100, screenY: 100 },
    { id: 'beta',   screenX: 200, screenY: 200 },
    { id: 'gamma',  screenX: 300, screenY: 300 },
  ];

  describe('direct hit', () => {
    it('returns the id of the neuron exactly at the mouse position', () => {
      expect(hitTestNeurons(100, 100, positions)).toBe('alpha');
    });

    it('returns the id when mouse is within the default hit radius', () => {
      expect(hitTestNeurons(108, 104, positions)).toBe('alpha');
    });

    it('returns a custom hit radius hit', () => {
      expect(hitTestNeurons(115, 100, positions, 20)).toBe('alpha');
    });
  });

  describe('miss', () => {
    it('returns null when no neuron is within the hit radius', () => {
      expect(hitTestNeurons(500, 500, positions)).toBeNull();
    });

    it('returns null when mouse is just outside the hit radius', () => {
      expect(hitTestNeurons(111, 100, positions)).toBeNull();
    });

    it('returns null for an empty positions array', () => {
      expect(hitTestNeurons(100, 100, [])).toBeNull();
    });
  });

  describe('closest neuron wins', () => {
    it('returns the closer of two neurons both within hit radius', () => {
      const close: NeuronScreenPos[] = [
        { id: 'near', screenX: 100, screenY: 100 },
        { id: 'far',  screenX: 107, screenY: 100 },
      ];
      expect(hitTestNeurons(103, 100, close)).toBe('near');
    });

    it('returns the farther neuron when mouse is closer to it', () => {
      const close: NeuronScreenPos[] = [
        { id: 'near', screenX: 100, screenY: 100 },
        { id: 'far',  screenX: 107, screenY: 100 },
      ];
      expect(hitTestNeurons(106, 100, close)).toBe('far');
    });

    it('handles single neuron in positions array', () => {
      const single: NeuronScreenPos[] = [{ id: 'only', screenX: 50, screenY: 50 }];
      expect(hitTestNeurons(52, 50, single)).toBe('only');
      expect(hitTestNeurons(62, 50, single)).toBeNull();
    });
  });
});
