import { isPointInFOV } from './Vision';
import type { Cash } from '../entities/Cash';
import type { Enemy } from '../entities/Enemy';
import type { SmallCabinet } from '../entities/SmallCabinet';
import { canSubdue } from './Restraint';
import type { GunDrop } from '../entities/GunDrop';
import type { LargeCabinet } from '../entities/LargeCabinet';
import type { Medkit } from '../entities/Medkit';
import type { Player } from '../entities/Player';
import { INTERACT_PROXIMITY_FADE_TILES } from './InteractTooltip';
import { getDoorHandlePos } from './Map';
import type { Map } from './Map';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

export type Interaction = { pos: Vector2; label: string } & (
  | { kind: 'cash'; item: Cash }
  | { kind: 'ammo'; item: GunDrop }
  | { kind: 'heal'; item: Medkit }
  | { kind: 'full' }
  | { kind: 'door'; segment: LineSegment; doorId: string }
  | { kind: 'subdue'; guard: Enemy; progress: number }
  | { kind: 'extract' }
);

interface Scene {
  player: Player;
  map: Map;
  walls: LineSegment[];
  largeCabinets: LargeCabinet[];
  smallCabinets: SmallCabinet[];
  enemies: Enemy[];
  cashes: Cash[];
  gunDrops: GunDrop[];
  medkits: Medkit[];
}

export interface Interactions {
  target: Interaction | null;
  nearby: Vector2[];
}

export function restraintPrompt(guard: Enemy, progress = 0): Interaction {
  return { kind: 'subdue', pos: guard.pos, guard, progress, label: 'Hold to subdue' };
}

/** The prompt and the E key share the same range, line of sight and tie breaking. */
export function findInteractions(scene: Scene, exit: { pos: Vector2; payout: number } | null, handsFree: boolean): Interactions {
  const { player, walls, largeCabinets, map } = scene;
  const result: Interactions = { target: null, nearby: [] };
  if (player.isDead || player.isOpeningDoor() || player.isPickingUpCash()) return result;

  const proximitySq = (map.tileSize * INTERACT_PROXIMITY_FADE_TILES) ** 2;
  const reachSq = (player.radius + 24) ** 2;
  let bestSq = Infinity;
  let fullKit: Interaction | null = null;
  let fullKitSq = Infinity;

  function inReach(pos: Vector2): boolean {
    const distSq = player.pos.distSq(pos);
    if (distSq > proximitySq || !isPointInFOV(player, pos, walls, largeCabinets)) return false;
    // Intact glass admits vision but stops the reaching hand.
    const reach = pos.sub(player.pos);
    for (const wall of walls) {
      if (!wall.isWindow) continue;
      const hit = Raycaster.getIntersection(player.pos, reach, wall);
      if (hit && hit.param < 1) return false;
    }
    result.nearby.push(pos);
    return distSq <= reachSq;
  }

  function offer(action: Interaction) {
    const distSq = player.pos.distSq(action.pos);
    if (distSq < bestSq) {
      bestSq = distSq;
      result.target = action;
    }
  }

  for (const item of scene.cashes) {
    if (!item.isBeingPickedUp && inReach(item.pos)) {
      offer({ kind: 'cash', pos: item.pos, item, label: `Take $${item.getValue()}` });
    }
  }
  for (const item of scene.gunDrops) {
    if (inReach(item.pos)) {
      offer({ kind: 'ammo', pos: item.pos, item, label: `Take ${item.ammoAmount} ${item.ammoType} rounds` });
    }
  }
  for (const item of scene.medkits) {
    if (item.isBeingPickedUp || !inReach(item.pos)) continue;
    const amount = Math.min(item.healAmount, player.maxHealth - player.health);
    if (amount > 0) {
      offer({ kind: 'heal', pos: item.pos, item, label: `Heal +${amount} HP` });
    } else if (player.pos.distSq(item.pos) < fullKitSq) {
      fullKitSq = player.pos.distSq(item.pos);
      fullKit = { kind: 'full', pos: item.pos, label: 'Health full' };
    }
  }
  for (const segment of walls) {
    const doorId = segment.doorId ?? segment.id;
    if (!segment.isDoor || segment.hasHandle === false || !doorId) continue;
    const pos = getDoorHandlePos(segment);
    if (inReach(pos)) {
      const label = map.isDoorClosed(doorId) ? 'Open door' : 'Close door';
      offer({ kind: 'door', pos, doorId, segment, label });
    }
  }
  if (!exit && handsFree) {
    for (const guard of scene.enemies) {
      if (canSubdue(scene, guard)) offer(restraintPrompt(guard));
    }
  }
  if (exit) {
    offer({ kind: 'extract', pos: exit.pos, label: `Extract for $${exit.payout.toLocaleString()}` });
  }
  result.target ??= fullKit;
  return result;
}
