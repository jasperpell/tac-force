import type { LargeCabinet } from '../entities/LargeCabinet';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

/** Shared by guards, player interactions and the rendered field of view. */
export const VISION_FOV_HALF_ANGLE_DEG = 80;

interface Observer {
  pos: Vector2;
  dir: Vector2;
  radius: number;
}

export function eyePosition(observer: Observer): Vector2 {
  return observer.pos.add(observer.dir.mul(observer.radius * 0.5));
}

export function isPointInFOV(
  observer: Observer,
  target: Vector2,
  walls: LineSegment[],
  cabinets: LargeCabinet[],
  facing = Math.atan2(observer.dir.y, observer.dir.x),
): boolean {
  return isPointInFOVOf(eyePosition(observer), facing, target, VISION_FOV_HALF_ANGLE_DEG, walls, cabinets);
}

export function isPointInFOVOf(
  eye: Vector2,
  facing: number,
  target: Vector2,
  halfAngleDeg: number,
  walls: LineSegment[],
  cabinets: LargeCabinet[],
): boolean {
  const delta = target.sub(eye);
  const distance = delta.mag();
  if (!distance) return true;
  let angle = Math.atan2(delta.y, delta.x) - facing;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle <= -Math.PI) angle += Math.PI * 2;
  if (Math.abs(angle) > halfAngleDeg * Math.PI / 180) return false;

  const dir = delta.mul(1 / distance);
  const minX = Math.min(eye.x, target.x);
  const maxX = Math.max(eye.x, target.x);
  const minY = Math.min(eye.y, target.y);
  const maxY = Math.max(eye.y, target.y);
  // A wall at the target (e.g. its door handle) is still visible.
  function blocks(segment: LineSegment) {
    const hit = Raycaster.getIntersection(eye, dir, segment);
    return hit && hit.param > 0.1 && hit.param < distance - 1;
  }

  for (const wall of walls) {
    if (wall.isWindow) continue;
    const { p1, p2 } = wall;
    if ((p1.x < minX && p2.x < minX) || (p1.x > maxX && p2.x > maxX) ||
        (p1.y < minY && p2.y < minY) || (p1.y > maxY && p2.y > maxY)) continue;
    if (blocks(wall)) return false;
  }
  // Only build the eye-dependent outline of a cabinet that could cross this sight line.
  for (const cabinet of cabinets) {
    const { pos, w, h } = cabinet;
    if (pos.x + w / 2 < minX || pos.x - w / 2 > maxX || pos.y + h / 2 < minY || pos.y - h / 2 > maxY) continue;
    for (const edge of cabinet.getVisionSegments(eye)) {
      if (blocks(edge)) return false;
    }
  }
  return true;
}
