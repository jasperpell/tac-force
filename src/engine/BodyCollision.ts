import { clearTravel } from './Clearance';
import type { Map } from './Map';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import { Vector2 } from './Vector2';

interface Body {
  pos: Vector2;
  radius: number;
  isDead: boolean;
}

interface Cabinet {
  pos: Vector2;
  w: number;
  h: number;
}

/** Closest point only for an actual penetration. Distant segments allocate nothing. */
export function wallContact(x: number, y: number, radius: number, { p1, p2 }: LineSegment) {
  if ((p1.x < x - radius && p2.x < x - radius) || (p1.x > x + radius && p2.x > x + radius) ||
      (p1.y < y - radius && p2.y < y - radius) || (p1.y > y + radius && p2.y > y + radius)) return null;

  const sx = p2.x - p1.x;
  const sy = p2.y - p1.y;
  const lengthSq = sx * sx + sy * sy;
  if (!lengthSq) return null;
  const projected = ((x - p1.x) * sx + (y - p1.y) * sy) / lengthSq;
  const t = Math.max(0, Math.min(1, projected));
  const px = p1.x + sx * t;
  const py = p1.y + sy * t;
  const dx = x - px;
  const dy = y - py;
  const distanceSq = dx * dx + dy * dy;
  return distanceSq < radius * radius ? { x: px, y: py, distanceSq } : null;
}

export function resolveWallContacts(
  body: Pick<Body, 'pos' | 'radius'>,
  walls: readonly LineSegment[],
  map?: Pick<Map, 'pushDoor'>,
): boolean {
  let collided = false;
  for (const wall of walls) {
    const { pos, radius } = body;
    const hit = wallContact(pos.x, pos.y, radius, wall);
    if (!hit || hit.distanceSq === 0) continue;

    const distance = Math.sqrt(hit.distanceSq);
    const push = radius - distance;
    const nx = (pos.x - hit.x) / distance;
    const ny = (pos.y - hit.y) / distance;
    body.pos = new Vector2(pos.x + nx * push, pos.y + ny * push);
    collided = true;
    if (map && wall.isDoor && wall.id) {
      map.pushDoor(wall.id, new Vector2(nx, ny), push, new Vector2(hit.x, hit.y));
    }
  }
  return collided;
}

function availablePush(
  { pos, radius }: Body, dir: Vector2, distance: number, walls: LineSegment[], cabinets: Cabinet[],
) {
  let available = clearTravel(pos, dir, distance, radius, walls);
  for (const cab of cabinets) {
    if (available <= 0) break;
    const hw = cab.w / 2;
    const hh = cab.h / 2;
    if (Math.abs(cab.pos.x - pos.x) > hw + radius + available ||
        Math.abs(cab.pos.y - pos.y) > hh + radius + available) continue;
    // Body collision uses the solid cabinet footprint, even if its rim is dented.
    const edges = Raycaster.getBoundingBoxSegments(
      cab.pos.x - hw, cab.pos.y - hh, cab.pos.x + hw, cab.pos.y + hh,
    );
    available = clearTravel(pos, dir, available, radius, edges);
  }
  return available;
}

function separate(a: Body, b: Body, walls: LineSegment[], cabinets: Cabinet[]): boolean {
  const dx = a.pos.x - b.pos.x;
  const dy = a.pos.y - b.pos.y;
  const distanceSq = dx * dx + dy * dy;
  const contact = a.radius + b.radius;
  if (distanceSq >= contact * contact) return false;
  const distance = Math.sqrt(distanceSq);
  const overlap = contact - distance;
  if (overlap < 0.001) return false;

  function along(dir: Vector2, required: number) {
    const maxA = availablePush(a, dir, required, walls, cabinets);
    const maxB = availablePush(b, dir.mul(-1), required, walls, cabinets);
    // Share pressure equally, transferring only the blocked portion to the
    // other actor. Neither can spend the same free space twice.
    const pushA = Math.min(maxA, Math.max(required / 2, required - maxB));
    const pushB = Math.min(maxB, required - pushA);
    return { dir, pushA, pushB };
  }

  let move = along(distance ? new Vector2(dx / distance, dy / distance) : new Vector2(1, 0), overlap);
  if (move.pushA + move.pushB < overlap - 0.001) {
    // If both backs are pinned, slide along the corridor. Try the shorter
    // correction first and only switch axes if the two bodies will fit.
    function slideOn(x: number, y: number) {
      const perpendicular = dx * y - dy * x;
      const required = Math.sqrt(contact * contact - perpendicular * perpendicular) - (dx * x + dy * y);
      const option = along(new Vector2(x, y), required);
      return option.pushA + option.pushB >= required - 0.001 ? option : null;
    }
    const x = Math.sign(dx) || 1;
    const y = Math.sign(dy) || 1;
    const slide = Math.abs(dx) > Math.abs(dy) ? slideOn(x, 0) ?? slideOn(0, y) : slideOn(0, y) ?? slideOn(x, 0);
    move = slide ?? move;
  }
  if (move.pushA + move.pushB < 0.001) return false;
  a.pos = a.pos.add(move.dir.mul(move.pushA));
  b.pos = b.pos.sub(move.dir.mul(move.pushB));
  return true;
}

export function separateBodies(actors: Body[], walls: LineSegment[], cabinets: Cabinet[]) {
  // A movement may nudge the next guard in a queue. Bound the work even
  // when a moving door has left too little room to separate everyone.
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.isDead) continue;
      for (let j = i + 1; j < actors.length; j++) {
        const b = actors[j];
        if (!b.isDead && separate(a, b, walls, cabinets)) moved = true;
      }
    }
    if (!moved) break;
  }
}
