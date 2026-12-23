import type { Bearing } from './EventBus';
import { Raycaster } from './Raycaster';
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

export function reachedWaypoint(from: Vector2, to: Vector2, reach: number, walls: LineSegment[]): boolean {
  if (from.distSq(to) > reach * reach) return false;
  const delta = to.sub(from);
  // A pin across a wall or a glass pane stays active until we get to its side.
  for (const wall of walls) {
    const hit = Raycaster.getIntersection(from, delta, wall);
    if (hit && hit.param < 1 - 1e-6) return false;
  }
  return true;
}
