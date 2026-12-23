import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

export interface Cover {
  pos: Vector2;
  w: number;
  h: number;
  getSegments(): LineSegment[];
}

// Require room for the hand. A single sight ray can pass through a bullet hole.
export function canReach(
  origin: Vector2,
  target: Vector2,
  walls: readonly LineSegment[],
  cover: readonly Cover[] = [],
  handleId?: string,
): boolean {
  const offset = target.sub(origin);
  const distance = offset.mag();
  if (distance === 0) return true;
  const direction = offset.div(distance);
  const clearance = 3;
  const left = Math.min(origin.x, target.x) - clearance;
  const right = Math.max(origin.x, target.x) + clearance;
  const top = Math.min(origin.y, target.y) - clearance;
  const bottom = Math.max(origin.y, target.y) + clearance;

  function nearArm(point: Vector2) {
    const delta = point.sub(origin);
    const along = delta.dot(direction);
    return along >= 0 && along <= distance &&
      Math.abs(delta.x * direction.y - delta.y * direction.x) < clearance;
  }
  function blocks(segment: LineSegment) {
    const { p1, p2 } = segment;
    if ((p1.x < left && p2.x < left) || (p1.x > right && p2.x > right) ||
        (p1.y < top && p2.y < top) || (p1.y > bottom && p2.y > bottom)) return false;
    if (handleId && segment.isDoor && (segment.doorId ?? segment.id) === handleId) return false;
    const hit = Raycaster.getIntersection(origin, direction, segment);
    // A door handle or a waypoint can lie on the surface being touched.
    if (hit && hit.param <= distance + 1e-6) return hit.param < distance - 1e-6;
    return nearArm(p1) || nearArm(p2);
  }
  function inWay(cabinet: Cover) {
    const { pos, w, h } = cabinet;
    return pos.x + w / 2 >= left && pos.x - w / 2 <= right &&
      pos.y + h / 2 >= top && pos.y - h / 2 <= bottom && cabinet.getSegments().some(blocks);
  }
  return !walls.some(blocks) && !cover.some(inWay);
}

/** Travel distance of a disk along a unit direction, including contact with wall ends. */
export function clearTravel(
  from: Vector2,
  direction: Vector2,
  distance: number,
  radius: number,
  obstacles: readonly LineSegment[],
): number {
  const endX = from.x + direction.x * distance;
  const endY = from.y + direction.y * distance;
  const left = Math.min(from.x, endX) - radius;
  const right = Math.max(from.x, endX) + radius;
  const top = Math.min(from.y, endY) - radius;
  const bottom = Math.max(from.y, endY) + radius;
  const radiusSq = radius * radius;

  function checkEnd(point: Vector2) {
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    const along = dx * direction.x + dy * direction.y;
    if (along <= 0 || along >= distance + radius) return;
    const across = dx * direction.y - dy * direction.x;
    const chordSq = radiusSq - across * across;
    if (chordSq > 0) distance = Math.min(distance, Math.max(0, along - Math.sqrt(chordSq)));
  }

  for (const { p1, p2 } of obstacles) {
    if ((p1.x < left && p2.x < left) || (p1.x > right && p2.x > right) ||
        (p1.y < top && p2.y < top) || (p1.y > bottom && p2.y > bottom)) continue;
    checkEnd(p1);
    checkEnd(p2);

    // Solve contact with the infinite line, then accept only a point whose
    // projection falls on the segment. Moving away from contact stays legal.
    const sx = p2.x - p1.x;
    const sy = p2.y - p1.y;
    const dx = from.x - p1.x;
    const dy = from.y - p1.y;
    const normalDistance = dx * sy - dy * sx;
    const approach = direction.y * sx - direction.x * sy;
    if (normalDistance * approach <= 0) continue;
    const lengthSq = sx * sx + sy * sy;
    const touch = Math.max(0, (Math.abs(normalDistance) - radius * Math.sqrt(lengthSq)) / Math.abs(approach));
    if (touch >= distance) continue;
    const projection = (dx + direction.x * touch) * sx + (dy + direction.y * touch) * sy;
    if (projection >= 0 && projection <= lengthSq) distance = touch;
  }
  return distance;
}
