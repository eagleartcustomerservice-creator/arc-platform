import { describe, it, expect } from 'vitest';
import {
  MODULE_NEURONS,
  MODULE_DOMAIN_COLORS,
  PORTAL_NODES,
  SUBSYSTEM_NEURONS,
} from '../../lib/tesseract/topologyConfig';

describe('topologyConfig', () => {
  describe('PORTAL_NODES', () => {
    it('has exactly 20 entries', () => {
      expect(PORTAL_NODES).toHaveLength(20);
    });

    it('all ports are unique', () => {
      const ports = PORTAL_NODES.map(p => p.port);
      expect(new Set(ports).size).toBe(20);
    });

    it('all angles are unique with minimum 0.2 rad separation', () => {
      const angles = [...PORTAL_NODES.map(p => p.angle)].sort((a, b) => a - b);
      for (let i = 1; i < angles.length; i++) {
        expect(angles[i] - angles[i - 1]).toBeGreaterThanOrEqual(0.2);
      }
    });

    it('all radii are in range [200, 230]', () => {
      for (const p of PORTAL_NODES) {
        expect(p.radius).toBeGreaterThanOrEqual(200);
        expect(p.radius).toBeLessThanOrEqual(230);
      }
    });

    it('all subsystem indices are in range [0, 15]', () => {
      for (const p of PORTAL_NODES) {
        for (const idx of p.subsystems) {
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThanOrEqual(15);
        }
      }
    });

    it('each portal has non-empty id, name, shortName, and description', () => {
      for (const p of PORTAL_NODES) {
        expect(p.id.length).toBeGreaterThan(0);
        expect(p.name.length).toBeGreaterThan(0);
        expect(p.shortName.length).toBeGreaterThan(0);
        expect(p.description.length).toBeGreaterThan(0);
      }
    });

    it('all ids are unique', () => {
      const ids = PORTAL_NODES.map(p => p.id);
      expect(new Set(ids).size).toBe(20);
    });
  });

  describe('MODULE_NEURONS', () => {
    it('has exactly 30 entries (icosidodecahedron)', () => {
      expect(MODULE_NEURONS).toHaveLength(30);
    });

    it('all ids are unique', () => {
      const ids = MODULE_NEURONS.map(m => m.id);
      expect(new Set(ids).size).toBe(30);
    });

    it('all vertexIndex values are in range [0, 29]', () => {
      for (const m of MODULE_NEURONS) {
        expect(m.vertexIndex).toBeGreaterThanOrEqual(0);
        expect(m.vertexIndex).toBeLessThanOrEqual(29);
      }
    });

    it('all vertexIndex values are unique', () => {
      const indices = MODULE_NEURONS.map(m => m.vertexIndex);
      expect(new Set(indices).size).toBe(30);
    });

    it('vertexIndex values are 0-29 in ascending order', () => {
      const indices = MODULE_NEURONS.map(m => m.vertexIndex);
      for (let i = 0; i < indices.length; i++) {
        expect(indices[i]).toBe(i);
      }
    });

    it('all subsystem indices are in range [0, 15]', () => {
      for (const m of MODULE_NEURONS) {
        for (const idx of m.subsystems) {
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThanOrEqual(15);
        }
      }
    });

    it('each module has at least one subsystem', () => {
      for (const m of MODULE_NEURONS) {
        expect(m.subsystems.length).toBeGreaterThanOrEqual(1);
      }
    });

    it('all domains are valid', () => {
      const validDomains = new Set(['recognition', 'production', 'commerce', 'intelligence', 'infrastructure', 'governance']);
      for (const m of MODULE_NEURONS) {
        expect(validDomains.has(m.domain)).toBe(true);
      }
    });

    it('each module has non-empty name, shortName, and description', () => {
      for (const m of MODULE_NEURONS) {
        expect(m.name.length).toBeGreaterThan(0);
        expect(m.shortName.length).toBeGreaterThan(0);
        expect(m.description.length).toBeGreaterThan(0);
      }
    });
  });

  describe('MODULE_DOMAIN_COLORS', () => {
    it('has an entry for all 5 domains', () => {
      const domains: Array<keyof typeof MODULE_DOMAIN_COLORS> = [
        'recognition',
        'production',
        'commerce',
        'intelligence',
        'infrastructure',
      ];
      for (const d of domains) {
        expect(MODULE_DOMAIN_COLORS[d]).toBeDefined();
      }
    });

    it('each color is an RGB tuple of three numbers in [0, 255]', () => {
      for (const [, rgb] of Object.entries(MODULE_DOMAIN_COLORS)) {
        expect(rgb).toHaveLength(3);
        for (const channel of rgb) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(255);
        }
      }
    });

    it('every domain used in MODULE_NEURONS has a color entry', () => {
      const usedDomains = new Set(MODULE_NEURONS.map(m => m.domain));
      for (const d of usedDomains) {
        expect(MODULE_DOMAIN_COLORS[d]).toBeDefined();
      }
    });
  });

  describe('SUBSYSTEM_NEURONS', () => {
    it('has exactly 16 entries', () => {
      expect(SUBSYSTEM_NEURONS).toHaveLength(16);
    });

    it('indices are 0-15 in order', () => {
      for (let i = 0; i < SUBSYSTEM_NEURONS.length; i++) {
        expect(SUBSYSTEM_NEURONS[i].index).toBe(i);
      }
    });

    it('all slugs are unique and non-empty', () => {
      const slugs = SUBSYSTEM_NEURONS.map(s => s.slug);
      expect(new Set(slugs).size).toBe(16);
      for (const slug of slugs) {
        expect(slug.length).toBeGreaterThan(0);
      }
    });

    it('all names are non-empty', () => {
      for (const s of SUBSYSTEM_NEURONS) {
        expect(s.name.length).toBeGreaterThan(0);
      }
    });

    it('all angles are in [0, 2π]', () => {
      for (const s of SUBSYSTEM_NEURONS) {
        expect(s.angle).toBeGreaterThanOrEqual(0);
        expect(s.angle).toBeLessThanOrEqual(Math.PI * 2);
      }
    });

    it('all radii are positive numbers', () => {
      for (const s of SUBSYSTEM_NEURONS) {
        expect(s.radius).toBeGreaterThan(0);
      }
    });
  });
});
