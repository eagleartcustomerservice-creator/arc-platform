import { describe, it, expect, vi } from 'vitest';
import { BrainEventBridge } from '../../lib/tesseract/BrainEventBridge';
import { MODULE_NEURONS } from '../../lib/tesseract/topologyConfig';

// Build expected index map from the actual MODULE_NEURONS array
const idx = (id: string): number => MODULE_NEURONS.findIndex(m => m.id === id);

function makeEvent(type: string): { type: string; timestamp: string; data: Record<string, unknown> } {
  return { type, timestamp: new Date().toISOString(), data: {} };
}

describe('BrainEventBridge', () => {
  it('triggers onPulse for known event types with vertex indices in 0-19', () => {
    const bridge = new BrainEventBridge();
    const pulses: unknown[] = [];
    bridge.onPulse = (cmd) => pulses.push(cmd);

    bridge.handleEvent(makeEvent('agent:dispatched'));

    expect(pulses).toHaveLength(1);
    const pulse = pulses[0] as { fromVertex: number; toVertex: number };
    expect(pulse.fromVertex).toBeGreaterThanOrEqual(0);
    expect(pulse.fromVertex).toBeLessThanOrEqual(19);
    expect(pulse.toVertex).toBeGreaterThanOrEqual(0);
    expect(pulse.toVertex).toBeLessThanOrEqual(19);
  });

  it('ignores unknown event types', () => {
    const bridge = new BrainEventBridge();
    const pulses: unknown[] = [];
    bridge.onPulse = (cmd) => pulses.push(cmd);

    bridge.handleEvent(makeEvent('unknown:event'));
    bridge.handleEvent(makeEvent(''));
    bridge.handleEvent(makeEvent('task:started'));

    expect(pulses).toHaveLength(0);
  });

  it('does not call onPulse when handler is null', () => {
    const bridge = new BrainEventBridge();
    bridge.onPulse = null;
    // Should not throw
    expect(() => bridge.handleEvent(makeEvent('agent:dispatched'))).not.toThrow();
  });

  it('boosts intensities on event', () => {
    const bridge = new BrainEventBridge();
    const intensitiesBefore = [...bridge.getIntensities()];
    expect(intensitiesBefore.every(v => v === 0)).toBe(true);

    bridge.handleEvent(makeEvent('task:completed'));

    const intensitiesAfter = bridge.getIntensities();
    // from = print-state-machine, to = derivative-factory
    const fromIdx = idx('print-state-machine');
    const toIdx = idx('derivative-factory');
    expect(intensitiesAfter[fromIdx]).toBeGreaterThan(0);
    expect(intensitiesAfter[toIdx]).toBeGreaterThan(0);
    // from should have higher intensity than to
    expect(intensitiesAfter[fromIdx]).toBeGreaterThan(intensitiesAfter[toIdx]);
  });

  it('returns Float32Array matching VERTEX_COUNT', () => {
    const bridge = new BrainEventBridge();
    const intensities = bridge.getIntensities();
    expect(intensities).toBeInstanceOf(Float32Array);
    expect(intensities).toHaveLength(30);
  });

  it('decays intensities over time', () => {
    const bridge = new BrainEventBridge();
    bridge.handleEvent(makeEvent('goal:progress'));

    const before = [...bridge.getIntensities()];
    const hadActivity = before.some(v => v > 0);
    expect(hadActivity).toBe(true);

    // Decay with dt=1
    bridge.tick(1);

    const after = bridge.getIntensities();
    // All intensities should be lower or the same (if already 0)
    for (let i = 0; i < 20; i++) {
      expect(after[i]).toBeLessThanOrEqual(before[i]);
    }
    // At least one should have decayed
    const decayed = before.some((v, i) => v > 0 && after[i] < v);
    expect(decayed).toBe(true);
  });

  it('decays to 0 and never goes negative', () => {
    const bridge = new BrainEventBridge();
    bridge.handleEvent(makeEvent('task:failed'));

    // Apply many decay ticks
    for (let i = 0; i < 100; i++) {
      bridge.tick(1);
    }

    const intensities = bridge.getIntensities();
    for (let i = 0; i < 20; i++) {
      expect(intensities[i]).toBeGreaterThanOrEqual(0);
    }
  });

  it('clamps intensity boost at 1.0', () => {
    const bridge = new BrainEventBridge();
    // Fire the same event many times
    for (let i = 0; i < 10; i++) {
      bridge.handleEvent(makeEvent('agent:dispatched'));
    }
    const intensities = bridge.getIntensities();
    for (let i = 0; i < 20; i++) {
      expect(intensities[i]).toBeLessThanOrEqual(1.0);
    }
  });

  describe('all 6 event types', () => {
    const eventTypes = [
      { type: 'agent:dispatched',    fromId: 'fraud-detection',    toId: 'cortex-ai-engine',      color: [214, 177, 94] },
      { type: 'task:completed',      fromId: 'print-state-machine',toId: 'derivative-factory',    color: [110, 231, 183] },
      { type: 'task:failed',         fromId: 'print-state-machine',toId: 'quality-scoring',       color: [239, 68, 68] },
      { type: 'goal:progress',       fromId: 'cortex-ai-engine',   toId: 'recommendation-engine', color: [103, 232, 249] },
      { type: 'goal:completed',      fromId: 'cortex-ai-engine',   toId: 'etl-orchestrator',      color: [110, 231, 183] },
      { type: 'learning:experience', fromId: 'hybrid-search',      toId: 'cortex-ai-engine',      color: [196, 181, 253] },
    ] as const;

    for (const { type, fromId, toId, color } of eventTypes) {
      it(`handles '${type}' → from ${fromId} to ${toId}`, () => {
        const bridge = new BrainEventBridge();
        const pulses: { fromVertex: number; toVertex: number; color: [number, number, number]; speed: number }[] = [];
        bridge.onPulse = (cmd) => pulses.push(cmd);

        bridge.handleEvent(makeEvent(type));

        expect(pulses).toHaveLength(1);
        expect(pulses[0].fromVertex).toBe(idx(fromId));
        expect(pulses[0].toVertex).toBe(idx(toId));
        expect(pulses[0].color).toEqual(color);
        expect(pulses[0].speed).toBe(0.4);
      });
    }
  });
});
