import type { LineSegment } from './Raycaster';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Half-thickness used by cabinet collision resolution and initial placement. */
export const WALL_PADDING = 2;

/** A generated wall is horizontal or vertical, so one extent will be zero. */
export function segmentBounds({ p1, p2 }: LineSegment): Rect {
  return {
    x: Math.min(p1.x, p2.x),
    y: Math.min(p1.y, p2.y),
    w: Math.abs(p1.x - p2.x),
    h: Math.abs(p1.y - p2.y),
  };
}

export function overlaps(a: Rect, b: Rect, clearance = 0): boolean {
  return a.x < b.x + b.w + clearance && a.x + a.w > b.x - clearance &&
    a.y < b.y + b.h + clearance && a.y + a.h > b.y - clearance;
}
