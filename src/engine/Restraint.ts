import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

const HOLD_SECONDS = 0.6;
const REACH = 14;
const HALF_ANGLE = Math.cos(55 * Math.PI / 180);

interface Scene {
  player: Player;
  walls: LineSegment[];
  smallCabinets: Cover[];
  largeCabinets: Cover[];
}

interface Cover {
  pos: Vector2;
  w: number;
  h: number;
  getSegments(): LineSegment[];
}

export interface RestrainedGuard {
  pos: Vector2;
  angle: number;
}

// Require room for the hand. A single sight ray can pass through a bullet hole.
function hasClearReach(scene: Scene, target: Vector2, direction: Vector2, distance: number) {
  const origin = scene.player.pos;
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
    const hit = Raycaster.getIntersection(origin, direction, segment);
    return (hit && hit.param <= distance) || nearArm(p1) || nearArm(p2);
  }
  function inWay(cabinet: Cover) {
    const { pos, w, h } = cabinet;
    return pos.x + w / 2 >= left && pos.x - w / 2 <= right &&
      pos.y + h / 2 >= top && pos.y - h / 2 <= bottom && cabinet.getSegments().some(blocks);
  }
  return !scene.walls.some(blocks) && !scene.smallCabinets.some(inWay) && !scene.largeCabinets.some(inWay);
}

export function canSubdue(scene: Scene, guard: Enemy): boolean {
  const { player } = scene;
  if (guard.isDead || guard.awarenessState === 'engaged' || player.isDead || player.isReloading ||
      player.isOpeningDoor() || player.isPickingUpCash()) return false;
  const distanceSq = player.pos.distSq(guard.pos);
  if (!distanceSq || distanceSq > (player.radius + guard.radius + REACH) ** 2) return false;
  const distance = Math.sqrt(distanceSq);
  const direction = guard.pos.sub(player.pos).div(distance);
  return player.dir.dot(direction) >= HALF_ANGLE && guard.dir.dot(direction) >= HALF_ANGLE &&
    hasClearReach(scene, guard.pos, direction, distance);
}

export class Restraint {
  readonly guard: Enemy;
  private elapsed = 0;

  constructor(guard: Enemy) {
    this.guard = guard;
  }

  get progress() {
    return Math.min(1, this.elapsed / HOLD_SECONDS);
  }

  advance(dt: number): boolean {
    this.elapsed += dt;
    return this.elapsed + 1e-9 >= HOLD_SECONDS;
  }
}
