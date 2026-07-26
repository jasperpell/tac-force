import { Vector2 } from './Vector2';

export type LineSegment = {
  p1: Vector2;
  p2: Vector2;
  id?: string;
  // Metadata for map interaction
  gridX?: number;
  gridY?: number;
  isBreakable?: boolean;
  isDoor?: boolean;
  isBrokenDoor?: boolean;
  isWindow?: boolean;
  hasHandle?: boolean;
  isLargeCabinet?: boolean;
  isCabinet?: boolean;
  cabinetRef?: any;
};

export type Intersection = {
  x: number;
  y: number;
  param: number; // distance param along the ray
  angle: number;
};

export class Raycaster {
  // Find intersection of ray (origin, direction) with a line segment (segment)
  static getIntersection(
    origin: Vector2,
    direction: Vector2,
    segment: LineSegment
  ): Intersection | null {
    const r_px = origin.x;
    const r_py = origin.y;
    const r_dx = direction.x;
    const r_dy = direction.y;

    const s_px = segment.p1.x;
    const s_py = segment.p1.y;
    const s_dx = segment.p2.x - segment.p1.x;
    const s_dy = segment.p2.y - segment.p1.y;

    // Are they parallel?
    const r_mag = Math.sqrt(r_dx * r_dx + r_dy * r_dy);
    if (r_dx / r_mag === s_dx / Math.sqrt(s_dx * s_dx + s_dy * s_dy) && r_dy / r_mag === s_dy / Math.sqrt(s_dx * s_dx + s_dy * s_dy)) {
      return null;
    }

    const T2 = r_dx * s_dy - r_dy * s_dx;
    if (T2 === 0) return null;

    const T1 = (s_px - r_px) * s_dy - (s_py - r_py) * s_dx;
    const U1 = (s_px - r_px) * r_dy - (s_py - r_py) * r_dx;

    const t = T1 / T2;
    const u = U1 / T2;

    // t is param along ray, u is param along segment
    if (t > 0 && u >= 0 && u <= 1) {
      return {
        x: r_px + r_dx * t,
        y: r_py + r_dy * t,
        param: t,
        angle: 0 // Will be set later
      };
    }

    return null;
  }

  // Get visibility polygon vertices
  static getVisibilityPolygon(origin: Vector2, segments: LineSegment[]): Vector2[] {
    const points: Vector2[] = [];
    
    // Collect all unique points from segments
    for (const seg of segments) {
      points.push(seg.p1, seg.p2);
    }

    const uniquePoints: Vector2[] = [];
    points.forEach(p => {
      if (!uniquePoints.some(up => Math.abs(up.x - p.x) < 0.1 && Math.abs(up.y - p.y) < 0.1)) {
        uniquePoints.push(p);
      }
    });

    const intersections: Intersection[] = [];

    // Cast rays to all unique points
    for (const p of uniquePoints) {
      const angle = Math.atan2(p.y - origin.y, p.x - origin.x);

      // Cast 3 rays: slightly offset left, exact, slightly offset right
      const offsets = [-0.0001, 0, 0.0001];

      for (const offset of offsets) {
        const rayAngle = angle + offset;
        const dir = new Vector2(Math.cos(rayAngle), Math.sin(rayAngle));

        let closestIntersect: Intersection | null = null;
        let minT = Infinity;

        for (const seg of segments) {
          const intersect = Raycaster.getIntersection(origin, dir, seg);
          if (intersect && intersect.param < minT) {
            minT = intersect.param;
            closestIntersect = intersect;
          }
        }

        if (closestIntersect) {
          closestIntersect.angle = rayAngle;
          intersections.push(closestIntersect);
        }
      }
    }

    // Sort intersections by angle
    intersections.sort((a, b) => a.angle - b.angle);

    return intersections.map(i => new Vector2(i.x, i.y));
  }
}
