import { Vector2 } from './Vector2';

export type LineSegment = {
  p1: Vector2;
  p2: Vector2;
  id?: string;
  doorId?: string;
  doorHinge?: Vector2;
  // Metadata for map interaction
  gridX?: number;
  gridY?: number;
  isBreakable?: boolean;
  isDoor?: boolean;
  isBrokenDoor?: boolean;
  isWindow?: boolean;
  hasHandle?: boolean;
  isLargeCabinet?: boolean;
  cabinet?: any;
  localSeg?: LineSegment;
  sideTag?: 'top' | 'right' | 'bottom' | 'left';
};

export function clampVertexBySide(
  v: Vector2,
  sideTag: 'top' | 'right' | 'bottom' | 'left' | undefined,
  hw?: number,
  hh?: number,
  maxDepth?: number
): Vector2 {
  if (!sideTag || hw === undefined || hh === undefined || maxDepth === undefined) return v;
  let x = v.x;
  let y = v.y;

  if (sideTag === 'top') {
    y = Math.max(-hh, Math.min(-hh + maxDepth, y));
    x = Math.max(-hw, Math.min(hw, x));
  } else if (sideTag === 'bottom') {
    y = Math.min(hh, Math.max(hh - maxDepth, y));
    x = Math.max(-hw, Math.min(hw, x));
  } else if (sideTag === 'left') {
    x = Math.max(-hw, Math.min(-hw + maxDepth, x));
    y = Math.max(-hh, Math.min(hh, y));
  } else if (sideTag === 'right') {
    x = Math.min(hw, Math.max(hw - maxDepth, x));
    y = Math.max(-hh, Math.min(hh, y));
  }

  return new Vector2(x, y);
}

export function dentSegmentList(
  segments: LineSegment[],
  seg: LineSegment,
  hitPos: Vector2,
  bulletDir: Vector2,
  radius: number = 12,
  depth: number = 10,
  hw?: number,
  hh?: number,
  maxDepth?: number
): boolean {
  const idx = segments.findIndex(s => s === seg || (s.id && seg.id && s.id === seg.id));
  if (idx === -1) return false;

  const isAnchor = (v: Vector2) => {
    for (const s of segments) {
      if (s.p1.distSq(v) < 0.01 || s.p2.distSq(v) < 0.01) {
        if (s.doorId !== seg.doorId || s.p1.dist(s.p2) > 15) return true;
      }
    }
    return false;
  };

  const len = seg.p1.dist(seg.p2);
  
  if (len > 15) {
    const originalSeg = segments[idx];
    segments.splice(idx, 1);
    
    const dir = seg.p2.sub(seg.p1).normalize();
    const distHit = hitPos.dist(seg.p1);
    
    const split1EndDist = distHit - radius;
    const split2StartDist = distHit + radius;
    
    let p1End = seg.p1;
    let p2Start = seg.p2;
    
    const newSegs: LineSegment[] = [];

    if (split1EndDist > 1) {
      p1End = seg.p1.add(dir.mul(split1EndDist));
      newSegs.push({ ...originalSeg, p1: seg.p1, p2: p1End, id: originalSeg.id ? originalSeg.id + '_a' : undefined, hasHandle: false });
    }
    if (split2StartDist < len - 1) {
      p2Start = seg.p1.add(dir.mul(split2StartDist));
    }
    
    let dCenter = hitPos.add(bulletDir.mul(depth));
    dCenter = clampVertexBySide(dCenter, originalSeg.sideTag, hw, hh, maxDepth);

    newSegs.push({ ...originalSeg, p1: p1End, p2: dCenter, id: originalSeg.id ? originalSeg.id + '_c' : undefined, hasHandle: false });
    newSegs.push({ ...originalSeg, p1: dCenter, p2: p2Start, id: originalSeg.id ? originalSeg.id + '_d' : undefined, hasHandle: (split2StartDist >= len - 1) ? originalSeg.hasHandle : false });
    
    if (split2StartDist < len - 1) {
      newSegs.push({ ...originalSeg, p1: p2Start, p2: seg.p2, id: originalSeg.id ? originalSeg.id + '_b' : undefined, hasHandle: originalSeg.hasHandle });
    }
    
    segments.splice(idx, 0, ...newSegs);
    return true;
  }
  
  // Short segment (already part of a dent). Push closest non-anchor vertex.
  const dist1 = seg.p1.dist(hitPos);
  const dist2 = seg.p2.dist(hitPos);
  
  const candidates = [
    { v: seg.p1, d: dist1 },
    { v: seg.p2, d: dist2 }
  ].sort((a, b) => a.d - b.d);
  
  let moved = false;
  for (const cand of candidates) {
    if (cand.d < radius + 2 && !isAnchor(cand.v)) {
      const targetVertex = cand.v;
      let newPos = targetVertex.add(bulletDir.mul(depth));
      newPos = clampVertexBySide(newPos, seg.sideTag, hw, hh, maxDepth);
      
      for (const s of segments) {
        if (s.p1.distSq(targetVertex) < 0.01) s.p1 = newPos;
        if (s.p2.distSq(targetVertex) < 0.01) s.p2 = newPos;
      }
      moved = true;
      break;
    }
  }
  
  if (!moved && len >= 3) {
    // Both are anchors (or too far). Split it if length >= 3.
    const originalSeg = segments[idx];
    segments.splice(idx, 1);
    let newPos = hitPos.add(bulletDir.mul(depth));
    newPos = clampVertexBySide(newPos, originalSeg.sideTag, hw, hh, maxDepth);
    
    segments.splice(idx, 0,
      { ...originalSeg, p1: seg.p1, p2: newPos, id: originalSeg.id ? originalSeg.id + '_dent1' : undefined, hasHandle: false },
      { ...originalSeg, p1: newPos, p2: seg.p2, id: originalSeg.id ? originalSeg.id + '_dent2' : undefined, hasHandle: originalSeg.hasHandle }
    );
  }
  return true;
}

export type Intersection = {
  x: number;
  y: number;
  param: number; // distance param along the ray
  angle: number;
};

// Directions wrap across ±π. A power of two keeps the wrap cheap for the
// rays cast just past either side of the seam.
const SECTOR_COUNT = 64;
const SECTORS_PER_RADIAN = SECTOR_COUNT / (Math.PI * 2);
const SECTOR_MASK = SECTOR_COUNT - 1;

function sector(angle: number): number {
  return Math.floor((angle + Math.PI) * SECTORS_PER_RADIAN);
}

/** A segment can only intersect rays on the shorter arc between its endpoints. */
function indexSegment(sectors: LineSegment[][], segment: LineSegment, a: number, b: number) {
  let start = Math.min(a, b);
  let end = Math.max(a, b);
  // If the origin lies on the segment, rounding can put it on either side.
  // Let the intersection test decide for every direction in this rare case.
  if (Math.abs(end - start - Math.PI) < 1e-9) {
    for (const group of sectors) group.push(segment);
    return;
  }
  if (end - start > Math.PI) {
    const oldStart = start;
    start = end;
    end = oldStart + Math.PI * 2;
  }

  // Include both neighbors when an endpoint falls exactly on a sector boundary.
  const first = sector(start - 1e-10);
  const last = sector(end + 1e-10);
  for (let i = first; i <= last; i++) sectors[i & SECTOR_MASK].push(segment);
}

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

    // Guard degenerate zero-length ray or segment
    const r_magSq = r_dx * r_dx + r_dy * r_dy;
    const s_magSq = s_dx * s_dx + s_dy * s_dy;
    if (r_magSq === 0 || s_magSq === 0) return null;

    const T2 = r_dx * s_dy - r_dy * s_dx;
    if (Math.abs(T2) < 1e-9) return null;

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

  /** Keep segments whose AABB intersects [origin.x - radius, origin.x + radius] x [origin.y - radius, origin.y + radius]. */
  static cullSegmentsToRadius(
    segments: LineSegment[],
    origin: Vector2,
    radius: number
  ): LineSegment[] {
    if (radius < 0) return [];
    const minX = origin.x - radius;
    const maxX = origin.x + radius;
    const minY = origin.y - radius;
    const maxY = origin.y + radius;

    const result: LineSegment[] = [];
    for (const seg of segments) {
      const segMinX = seg.p1.x < seg.p2.x ? seg.p1.x : seg.p2.x;
      const segMaxX = seg.p1.x > seg.p2.x ? seg.p1.x : seg.p2.x;
      if (segMaxX < minX || segMinX > maxX) continue;

      const segMinY = seg.p1.y < seg.p2.y ? seg.p1.y : seg.p2.y;
      const segMaxY = seg.p1.y > seg.p2.y ? seg.p1.y : seg.p2.y;
      if (segMaxY < minY || segMinY > maxY) continue;

      result.push(seg);
    }
    return result;
  }

  /** Return the 4 edge segments forming an axis-aligned rectangle. */
  static getBoundingBoxSegments(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): LineSegment[] {
    return [
      { p1: new Vector2(minX, minY), p2: new Vector2(maxX, minY) },
      { p1: new Vector2(maxX, minY), p2: new Vector2(maxX, maxY) },
      { p1: new Vector2(maxX, maxY), p2: new Vector2(minX, maxY) },
      { p1: new Vector2(minX, maxY), p2: new Vector2(minX, minY) }
    ];
  }

  // Get visibility polygon vertices
  static getVisibilityPolygon(
    origin: Vector2,
    segments: LineSegment[],
    options?: {
      maxRadius?: number;
      bounds?: { minX: number; minY: number; maxX: number; maxY: number };
    }
  ): Vector2[] {
    let activeSegments = options?.maxRadius !== undefined
      ? Raycaster.cullSegmentsToRadius(segments, origin, options.maxRadius)
      : segments;

    if (options?.bounds) {
      const { minX, minY, maxX, maxY } = options.bounds;
      activeSegments = [
        ...activeSegments,
        ...Raycaster.getBoundingBoxSegments(minX, minY, maxX, maxY)
      ];
    }

    // Short lists cost less to scan directly. Larger scenes benefit from
    // indexing by direction once for all rays in this polygon.
    const sectors = activeSegments.length >= 48
      ? Array.from({ length: SECTOR_COUNT }, (): LineSegment[] => [])
      : null;
    const seenKeys = new Set<string>();
    const angles: number[] = [];
    function angleTo(p: Vector2): number {
      const angle = Math.atan2(p.y - origin.y, p.x - origin.x);
      const key = `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        angles.push(angle);
      }
      return angle;
    }
    for (const segment of activeSegments) {
      const a = angleTo(segment.p1);
      const b = angleTo(segment.p2);
      if (sectors) indexSegment(sectors, segment, a, b);
    }

    const intersections: Intersection[] = [];
    const offsets = [-0.0001, 0, 0.0001];
    for (const angle of angles) {
      for (const offset of offsets) {
        const rayAngle = angle + offset;
        const dir = new Vector2(Math.cos(rayAngle), Math.sin(rayAngle));
        const candidates = sectors ? sectors[sector(rayAngle) & SECTOR_MASK] : activeSegments;
        let closest: Intersection | null = null;
        for (const segment of candidates) {
          const hit = Raycaster.getIntersection(origin, dir, segment);
          if (hit && (!closest || hit.param < closest.param)) closest = hit;
        }
        if (closest) {
          closest.angle = rayAngle;
          intersections.push(closest);
        }
      }
    }

    // Sort intersections by angle
    intersections.sort((a, b) => a.angle - b.angle);

    return intersections.map(i => new Vector2(i.x, i.y));
  }
}
