import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { canReach } from './Clearance';
import type { Cover } from './Clearance';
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

export interface RestrainedGuard {
  pos: Vector2;
  angle: number;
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
    canReach(player.pos, guard.pos, scene.walls, [...scene.smallCabinets, ...scene.largeCabinets]);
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
