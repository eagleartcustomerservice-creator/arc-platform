/** Animated marching ants renderer for selection boundaries */

export class MarchingAnts {
  private ctx: CanvasRenderingContext2D | null = null;
  private animationId: number | null = null;
  private dashOffset = 0;
  private contourPath: Path2D | null = null;

  attach(canvas: HTMLCanvasElement): void {
    this.ctx = canvas.getContext('2d');
  }

  /** Update the contour from a selection mask */
  updateFromMask(maskData: Float32Array, width: number, height: number, zoom: number, panX: number, panY: number): void {
    this.contourPath = new Path2D();

    // Find contour edges (where mask transitions from 0 to >0.5)
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const val = maskData[y * width + x] > 0.5 ? 1 : 0;

        // Check right neighbor
        const right = maskData[y * width + x + 1] > 0.5 ? 1 : 0;
        if (val !== right) {
          const sx = (x + 1) * zoom + panX;
          const sy = y * zoom + panY;
          this.contourPath.moveTo(sx, sy);
          this.contourPath.lineTo(sx, (y + 1) * zoom + panY);
        }

        // Check bottom neighbor
        const bottom = maskData[(y + 1) * width + x] > 0.5 ? 1 : 0;
        if (val !== bottom) {
          const sx = x * zoom + panX;
          const sy = (y + 1) * zoom + panY;
          this.contourPath.moveTo(sx, sy);
          this.contourPath.lineTo((x + 1) * zoom + panX, sy);
        }
      }
    }
  }

  /** Start the marching ants animation loop */
  startAnimation(): void {
    if (this.animationId !== null) return;
    const animate = () => {
      this.dashOffset += 0.5;
      if (this.dashOffset > 16) this.dashOffset = 0;
      this.draw();
      this.animationId = requestAnimationFrame(animate);
    };
    this.animationId = requestAnimationFrame(animate);
  }

  stopAnimation(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  clear(): void {
    this.contourPath = null;
    if (this.ctx) {
      const canvas = this.ctx.canvas;
      this.ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  private draw(): void {
    if (!this.ctx || !this.contourPath) return;
    const canvas = this.ctx.canvas;
    this.ctx.clearRect(0, 0, canvas.width, canvas.height);

    // White dashes
    this.ctx.strokeStyle = '#fff';
    this.ctx.lineWidth = 1;
    this.ctx.setLineDash([4, 4]);
    this.ctx.lineDashOffset = this.dashOffset;
    this.ctx.stroke(this.contourPath);

    // Black dashes offset by half
    this.ctx.strokeStyle = '#000';
    this.ctx.lineDashOffset = this.dashOffset + 4;
    this.ctx.stroke(this.contourPath);
  }

  destroy(): void {
    this.stopAnimation();
    this.contourPath = null;
    this.ctx = null;
  }
}
