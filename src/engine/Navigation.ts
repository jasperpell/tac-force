import type { Bearing } from './EventBus';
import { canReach } from './Clearance';
import type { Cover } from './Clearance';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

/** Clockwise from screen up. Quantize distances and bearings for the HUD. */
export function bearingTo(from: Vector2, to: Vector2, tileSize: number): Bearing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const tiles = Math.ceil(Math.hypot(dx, dy) / tileSize);
  const bearing = tiles ? (Math.round(Math.atan2(dx, -dy) * 180 / Math.PI) + 360) % 360 : 0;
  return { bearing, tiles };
}

export function reachedWaypoint(
  from: Vector2,
  to: Vector2,
  reach: number,
  walls: LineSegment[],
  cover: readonly Cover[] = [],
): boolean {
  if (from.distSq(to) > reach * reach) return false;
  // A map pin may be placed on top of a cabinet. Approach that cabinet
  // from any side while still respecting cover between it and the player.
  const between = cover.filter(({ pos, w, h }) =>
    Math.abs(pos.x - to.x) > w / 2 || Math.abs(pos.y - to.y) > h / 2);
  return canReach(from, to, walls, between);
}
