import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

// World-space limits for canvas commands. Keep the fringe for door handles,
// shadows, outlines, small pickups and subpixel antialiasing.
const FRINGE = 12;

interface Viewport {
  left: number;
  top: number;
  width: number;
  height: number;
}

export class DrawBounds {
  readonly viewport: Viewport;
  private readonly left: number;
  private readonly right: number;
  private readonly top: number;
  private readonly bottom: number;

  constructor(viewport: Viewport) {
    this.viewport = viewport;
    const { left, top, width, height } = viewport;
    this.left = left - FRINGE;
    this.right = left + width + FRINGE;
    this.top = top - FRINGE;
    this.bottom = top + height + FRINGE;
  }

  around({ x, y }: Vector2, halfWidth = 0, halfHeight = halfWidth): boolean {
    return x + halfWidth >= this.left && x - halfWidth <= this.right &&
      y + halfHeight >= this.top && y - halfHeight <= this.bottom;
  }

  room({ x, y, w, h }: { x: number; y: number; w: number; h: number }): boolean {
    return x + w >= this.left && x <= this.right && y + h >= this.top && y <= this.bottom;
  }

  // Either endpoint can be far outside while the segment crosses the frame.
  wall({ p1, p2 }: LineSegment): boolean {
    return !(p1.x < this.left && p2.x < this.left || p1.x > this.right && p2.x > this.right ||
      p1.y < this.top && p2.y < this.top || p1.y > this.bottom && p2.y > this.bottom);
  }
}
