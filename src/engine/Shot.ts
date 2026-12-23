import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

/** Floating-point rounding at 60 Hz must not turn a six-tick cooldown into seven. */
export function canFire(time: number, lastShot: number, interval: number): boolean {
  return time - lastShot + 1e-9 >= interval;
}

interface ShotTarget {
  pos: Vector2;
  radius: number;
  isDead: boolean;
}

/** Trace along the barrel from its pivot, even when the muzzle overlaps a target.
 * Direction is a unit vector. Cover wins ties with a target at the same distance.
 */
export function traceShot<T extends ShotTarget>(
  pivot: Vector2,
  direction: Vector2,
  muzzleDistance: number,
  walls: readonly LineSegment[],
  targets: readonly T[]
) {
  let distance = Infinity;
  let wall: LineSegment | null = null;
  let target: T | null = null;
  for (const segment of walls) {
    const hit = Raycaster.getIntersection(pivot, direction, segment);
    if (hit && hit.param < distance) {
      distance = hit.param;
      wall = segment;
    }
  }

  for (const actor of targets) {
    if (actor.isDead) continue;
    const offset = actor.pos.sub(pivot);
    const along = offset.dot(direction);
    const across = offset.x * direction.y - offset.y * direction.x;
    const halfChordSq = actor.radius * actor.radius - across * across;
    if (halfChordSq < 0) continue;
    const halfChord = Math.sqrt(halfChordSq);
    if (along + halfChord <= 0) continue;
    const entry = Math.max(0, along - halfChord);
    if (entry < distance) {
      distance = entry;
      target = actor;
      wall = null;
    }
  }

  // Draw from the muzzle unless that would send the tracer back toward the shooter.
  const start = Math.max(0, Math.min(muzzleDistance, distance - 0.1));
  const end = distance === Infinity ? start + 2000 : distance;
  return {
    muzzle: pivot.add(direction.mul(start)),
    impact: pivot.add(direction.mul(end)),
    target,
    wall,
  };
}
