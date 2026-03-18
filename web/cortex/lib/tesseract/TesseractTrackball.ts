export type TrackballState = 'auto' | 'dragging' | 'inertia';

const SENSITIVITY = 0.004;
const FRICTION = 0.95;
const STOP_THRESHOLD = 0.001;
const MAX_VELOCITY = 0.15;
const CLICK_THRESHOLD = 4;
const VELOCITY_SAMPLES = 5;

/* Isoclinic rotation: XW and YZ rotate at the same speed.
   These two planes share no axes (X,W vs Y,Z), so the rotation
   produces the classic smooth "inner cube ↔ outer cube" morph
   where vertices never cross each other's projected paths. */
const AUTO_XW_SPEED = 0.07;
const AUTO_YZ_SPEED = 0.07;

export class TesseractTrackball {
  state: TrackballState = 'auto';

  /** Persistent user offset — never resets, accumulates across drags */
  private userXY = 0;
  private userXZ = 0;
  private vx = 0;
  private vy = 0;
  private autoTime = 0;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private maxDist = 0;
  private samples: { dx: number; dy: number }[] = [];

  pointerDown(x: number, y: number): void {
    this.state = 'dragging';
    this.downX = x;
    this.downY = y;
    this.lastX = x;
    this.lastY = y;
    this.maxDist = 0;
    this.vx = 0;
    this.vy = 0;
    this.samples = [];
  }

  pointerMove(x: number, y: number): void {
    if (this.state !== 'dragging') return;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.userXY += dx * SENSITIVITY;
    this.userXZ += dy * SENSITIVITY;
    this.lastX = x;
    this.lastY = y;
    const distFromDown = Math.sqrt((x - this.downX) ** 2 + (y - this.downY) ** 2);
    if (distFromDown > this.maxDist) this.maxDist = distFromDown;
    this.samples.push({ dx, dy });
    if (this.samples.length > VELOCITY_SAMPLES) this.samples.shift();
  }

  /** Returns true if the gesture was a click (not a drag) */
  pointerUp(): boolean {
    const wasClick = this.maxDist < CLICK_THRESHOLD;
    if (wasClick) {
      this.state = 'auto';
      return true;
    }
    if (this.samples.length > 0) {
      let sx = 0, sy = 0;
      for (const s of this.samples) { sx += s.dx; sy += s.dy; }
      this.vx = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, (sx / this.samples.length) * SENSITIVITY));
      this.vy = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, (sy / this.samples.length) * SENSITIVITY));
    }
    this.state = 'inertia';
    return false;
  }

  update(dt: number): void {
    this.autoTime += dt;

    if (this.state === 'inertia') {
      this.userXY += this.vx;
      this.userXZ += this.vy;
      const frictionPerFrame = Math.pow(FRICTION, dt * 60);
      this.vx *= frictionPerFrame;
      this.vy *= frictionPerFrame;
      if (Math.abs(this.vx) < STOP_THRESHOLD && Math.abs(this.vy) < STOP_THRESHOLD) {
        // Inertia exhausted — keep current orientation, resume auto-rotation
        this.state = 'auto';
      }
    }
  }

  getUserAngles(): { xy: number; xz: number } {
    return { xy: this.userXY, xz: this.userXZ };
  }

  getVelocity(): { vx: number; vy: number } {
    return { vx: this.vx, vy: this.vy };
  }

  getCombinedAngles(): { xw: number; yz: number; xz: number; yw: number } {
    const user = this.getUserAngles();
    return {
      xw: this.autoTime * AUTO_XW_SPEED,
      yz: this.autoTime * AUTO_YZ_SPEED,
      xz: user.xz,
      yw: user.xy,
    };
  }
}
