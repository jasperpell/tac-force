import { clearTravel } from './Clearance';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

export interface BarrelPose {
  readonly pullBack: number;
  readonly scale: number;
}

export const EXTENDED: BarrelPose = { pullBack: 0, scale: 1 };

/** Fit the barrel to cover on both sides of the grip. Pull the stock back
 * first, then lower the weapon (foreshorten it in the top-down view).
 * The pivot stays inside the body and is always the origin of hit tests.
 */
export function fitBarrel(
  pivot: Vector2, direction: Vector2, length: number, walls: readonly LineSegment[], recoil = 0,
): BarrelPose {
  const radius = 1.5;
  const reach = clearTravel(pivot, direction, Math.max(0, length - recoil), radius, walls);
  if (reach === length) return EXTENDED;
  const pullBack = clearTravel(pivot, direction.mul(-1), Math.min(8, length - reach), radius, walls);
  return { pullBack, scale: (reach + pullBack) / length };
}

export function barrelOffset(pose: BarrelPose, along: number): number {
  return along * pose.scale - pose.pullBack;
}
