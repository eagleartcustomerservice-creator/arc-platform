import { describe, it, expect } from 'vitest';
import { TesseractEventBridge } from '../../lib/tesseract/TesseractEventBridge';
import type { PulseCommand } from '../../lib/tesseract/types';

describe('TesseractEventBridge', () => {
  it('maps agent:dispatched to Orchestration→Agents pulse', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(8);
    expect(pulses[0].toVertex).toBe(2);
    expect(pulses[0].color).toEqual([214, 177, 94]);
  });

  it('maps task:completed to Tasks→Goals pulse', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'task:completed', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(3);
    expect(pulses[0].toVertex).toBe(1);
    expect(pulses[0].color).toEqual([74, 191, 122]);
  });

  it('maps task:failed to Tasks→Governance pulse (red)', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'task:failed', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(3);
    expect(pulses[0].toVertex).toBe(11);
    expect(pulses[0].color).toEqual([239, 68, 68]);
  });

  it('ignores unknown event types without crashing', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'unknown:event', timestamp: '', data: {} });
    expect(pulses).toHaveLength(0);
  });

  it('boosts vertex intensity on relevant events', () => {
    const bridge = new TesseractEventBridge();
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    const intensities = bridge.getIntensities();
    expect(intensities[8]).toBeGreaterThan(0);
    expect(intensities[2]).toBeGreaterThan(0);
  });

  it('intensity decays over time', () => {
    const bridge = new TesseractEventBridge();
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    const before = bridge.getIntensities()[8];
    bridge.tick(2.0);
    const after = bridge.getIntensities()[8];
    expect(after).toBeLessThan(before);
  });
});
