import type { PulseCommand } from './types';

interface CortexEvent {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

interface EventMapping {
  from: number;
  to: number;
  color: [number, number, number];
}

const EVENT_MAP: Record<string, EventMapping> = {
  'agent:dispatched':    { from: 8,  to: 2,  color: [214, 177, 94] },
  'task:completed':      { from: 3,  to: 1,  color: [74, 191, 122] },
  'task:failed':         { from: 3,  to: 11, color: [239, 68, 68] },
  'goal:progress':       { from: 5,  to: 1,  color: [0, 180, 216] },
  'goal:completed':      { from: 1,  to: 12, color: [74, 191, 122] },
  'learning:experience': { from: 6,  to: 0,  color: [168, 85, 247] },
};

const INTENSITY_BOOST = 0.6;
const INTENSITY_DECAY = 0.3;

export class TesseractEventBridge {
  onPulse: ((cmd: PulseCommand) => void) | null = null;

  private intensities = new Float32Array(16);

  handleEvent(event: CortexEvent): void {
    const mapping = EVENT_MAP[event.type];
    if (!mapping) return;

    if (this.onPulse) {
      this.onPulse({
        fromVertex: mapping.from,
        toVertex: mapping.to,
        color: mapping.color,
        speed: 0.4,
      });
    }

    this.intensities[mapping.from] = Math.min(1, this.intensities[mapping.from] + INTENSITY_BOOST);
    this.intensities[mapping.to] = Math.min(1, this.intensities[mapping.to] + INTENSITY_BOOST * 0.5);
  }

  tick(dt: number): void {
    for (let i = 0; i < 16; i++) {
      if (this.intensities[i] > 0) {
        this.intensities[i] = Math.max(0, this.intensities[i] - INTENSITY_DECAY * dt);
      }
    }
  }

  getIntensities(): Float32Array {
    return this.intensities;
  }
}
