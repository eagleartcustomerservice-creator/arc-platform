import type { RotationAngles3D } from './types';

type TrackballState = 'auto' | 'dragging' | 'inertia';

const AUTO_SPEED_Y = 0.05;
const AUTO_SPEED_X = 0.02;
const DRAG_SENSITIVITY = 0.004;
const FRICTION = 0.95;
const VELOCITY_THRESHOLD = 0.001;
const CLICK_THRESHOLD = 4;
const VELOCITY_SAMPLES = 5;

export class BrainTrackball {
  state: TrackballState = 'auto';
  private autoTime = 0;
  private userX = 0;
  private userY = 0;
  private lastX = 0;
  private lastY = 0;
  private downX = 0;
  private downY = 0;
  private velX = 0;
  private velY = 0;
  private velHistory: Array<{ vx: number; vy: number }> = [];

  update(dt: number): void {
    if (this.state === 'auto' || this.state === 'inertia') this.autoTime += dt;
    if (this.state === 'inertia') {
      this.userY += this.velY * dt;
      this.userX += this.velX * dt;
      this.velX *= FRICTION;
      this.velY *= FRICTION;
      if (Math.abs(this.velX) < VELOCITY_THRESHOLD && Math.abs(this.velY) < VELOCITY_THRESHOLD) {
        this.state = 'auto'; this.velX = 0; this.velY = 0;
      }
    }
  }

  pointerDown(x: number, y: number): void {
    this.state = 'dragging';
    this.lastX = x; this.lastY = y;
    this.downX = x; this.downY = y;
    this.velHistory = [];
  }

  pointerMove(x: number, y: number): void {
    if (this.state !== 'dragging') return;
    const dx = x - this.lastX, dy = y - this.lastY;
    this.userY += dx * DRAG_SENSITIVITY;
    this.userX += dy * DRAG_SENSITIVITY;
    this.velHistory.push({ vx: dy * DRAG_SENSITIVITY * 60, vy: dx * DRAG_SENSITIVITY * 60 });
    if (this.velHistory.length > VELOCITY_SAMPLES) this.velHistory.shift();
    this.lastX = x; this.lastY = y;
  }

  pointerUp(): boolean {
    const dist = Math.sqrt((this.lastX - this.downX) ** 2 + (this.lastY - this.downY) ** 2);
    if (dist < CLICK_THRESHOLD) { this.state = 'auto'; return true; }
    if (this.velHistory.length > 0) {
      this.velX = this.velHistory.reduce((s, v) => s + v.vx, 0) / this.velHistory.length;
      this.velY = this.velHistory.reduce((s, v) => s + v.vy, 0) / this.velHistory.length;
    }
    this.state = 'inertia';
    return false;
  }

  getCombinedAngles(): RotationAngles3D {
    return { x: this.autoTime * AUTO_SPEED_X + this.userX, y: this.autoTime * AUTO_SPEED_Y + this.userY, z: 0 };
  }
}
