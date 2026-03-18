/** State manager for rulers, guides, and grid overlay */

export interface Guide {
  id: number;
  orientation: 'horizontal' | 'vertical';
  position: number; // pixels from origin
}

export interface GridConfig {
  enabled: boolean;
  spacing: number;       // pixels
  subdivisions: number;  // grid subdivisions
  preset: 'custom' | 'thirds' | 'golden' | 'center';
}

export class GuideManager {
  private guides: Guide[] = [];
  private nextGuideId = 1;
  rulersVisible = true;
  guidesVisible = true;
  grid: GridConfig = { enabled: false, spacing: 50, subdivisions: 1, preset: 'custom' };
  snapEnabled = true;
  snapThreshold = 5; // pixels

  addGuide(orientation: 'horizontal' | 'vertical', position: number): Guide {
    const guide: Guide = { id: this.nextGuideId++, orientation, position };
    this.guides.push(guide);
    return guide;
  }

  removeGuide(id: number): void {
    this.guides = this.guides.filter((g) => g.id !== id);
  }

  moveGuide(id: number, position: number): void {
    const guide = this.guides.find((g) => g.id === id);
    if (guide) guide.position = position;
  }

  clearGuides(): void {
    this.guides = [];
  }

  getGuides(): Guide[] {
    return this.guides;
  }

  toggleRulers(): void {
    this.rulersVisible = !this.rulersVisible;
  }

  toggleGuides(): void {
    this.guidesVisible = !this.guidesVisible;
  }

  toggleGrid(): void {
    this.grid.enabled = !this.grid.enabled;
  }

  setGridPreset(preset: GridConfig['preset']): void {
    this.grid.preset = preset;
  }

  /** Find the nearest snap point (for tools) */
  findSnapPoint(x: number, y: number, imageWidth: number, imageHeight: number): { x: number; y: number; snappedX: boolean; snappedY: boolean } {
    let snapX = x;
    let snapY = y;
    let snappedX = false;
    let snappedY = false;

    if (!this.snapEnabled) return { x, y, snappedX: false, snappedY: false };

    // Snap to guides
    for (const guide of this.guides) {
      if (guide.orientation === 'vertical' && Math.abs(x - guide.position) < this.snapThreshold) {
        snapX = guide.position;
        snappedX = true;
      }
      if (guide.orientation === 'horizontal' && Math.abs(y - guide.position) < this.snapThreshold) {
        snapY = guide.position;
        snappedY = true;
      }
    }

    // Snap to grid
    if (this.grid.enabled) {
      const gridX = Math.round(x / this.grid.spacing) * this.grid.spacing;
      const gridY = Math.round(y / this.grid.spacing) * this.grid.spacing;
      if (!snappedX && Math.abs(x - gridX) < this.snapThreshold) {
        snapX = gridX;
        snappedX = true;
      }
      if (!snappedY && Math.abs(y - gridY) < this.snapThreshold) {
        snapY = gridY;
        snappedY = true;
      }
    }

    // Snap to image edges and center
    const edges = [0, imageWidth / 2, imageWidth];
    const vEdges = [0, imageHeight / 2, imageHeight];
    for (const ex of edges) {
      if (!snappedX && Math.abs(x - ex) < this.snapThreshold) {
        snapX = ex;
        snappedX = true;
      }
    }
    for (const ey of vEdges) {
      if (!snappedY && Math.abs(y - ey) < this.snapThreshold) {
        snapY = ey;
        snappedY = true;
      }
    }

    return { x: snapX, y: snapY, snappedX, snappedY };
  }

  /** Get guide line positions for the current grid preset */
  getGridLines(imageWidth: number, imageHeight: number): { horizontal: number[]; vertical: number[] } {
    const h: number[] = [];
    const v: number[] = [];

    switch (this.grid.preset) {
      case 'thirds':
        h.push(imageHeight / 3, imageHeight * 2 / 3);
        v.push(imageWidth / 3, imageWidth * 2 / 3);
        break;
      case 'golden': {
        const phi = 1.618033988749;
        h.push(imageHeight / phi, imageHeight - imageHeight / phi);
        v.push(imageWidth / phi, imageWidth - imageWidth / phi);
        break;
      }
      case 'center':
        h.push(imageHeight / 2);
        v.push(imageWidth / 2);
        break;
      default:
        for (let x = this.grid.spacing; x < imageWidth; x += this.grid.spacing) v.push(x);
        for (let y = this.grid.spacing; y < imageHeight; y += this.grid.spacing) h.push(y);
    }

    return { horizontal: h, vertical: v };
  }
}
