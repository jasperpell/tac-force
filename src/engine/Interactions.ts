import { isPointInFOV } from './Vision';
import type { Cash } from '../entities/Cash';
import type { GunDrop } from '../entities/GunDrop';
import type { LargeCabinet } from '../entities/LargeCabinet';
import type { Medkit } from '../entities/Medkit';
import type { Player } from '../entities/Player';
import { INTERACT_PROXIMITY_FADE_TILES } from './InteractTooltip';
import { getDoorHandlePos } from './Map';
import type { Map } from './Map';
import { canReach } from './Clearance';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

export type Interaction = { pos: Vector2; label: string } & (
  | { kind: 'cash'; item: Cash }
  | { kind: 'ammo'; item: GunDrop }
  | { kind: 'heal'; item: Medkit }
  | { kind: 'full' }
  | { kind: 'door'; segment: LineSegment; doorId: string; opening: boolean }
  | { kind: 'extract' }
);

interface Scene {
  player: Player;
  map: Map;
  walls: LineSegment[];
  largeCabinets: LargeCabinet[];
  cashes: Cash[];
  gunDrops: GunDrop[];
  medkits: Medkit[];
}

export interface Interactions {
  target: Interaction | null;
  nearby: Vector2[];
}

/** The prompt and the E key share the same range, line of sight and tie breaking. */
export function findInteractions(scene: Scene, exit: Vector2 | null): Interactions {
  const { player, walls, largeCabinets, map } = scene;
  const result: Interactions = { target: null, nearby: [] };
  if (player.isDead || player.isOpeningDoor() || player.isPickingUp()) return result;

  const proximitySq = (map.tileSize * INTERACT_PROXIMITY_FADE_TILES) ** 2;
  const reachSq = (player.radius + 24) ** 2;
  let bestSq = Infinity;
  let fullKit: Interaction | null = null;
  let fullKitSq = Infinity;

  function inReach(pos: Vector2, handleId?: string): boolean {
    const distSq = player.pos.distSq(pos);
    if (distSq > proximitySq || !isPointInFOV(player, pos, walls, largeCabinets)) return false;
    if (!canReach(player.pos, pos, walls, largeCabinets, handleId)) return false;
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
      offer({ kind: 'cash', pos: item.pos, item, label: 'Pick up' });
    }
  }
  for (const item of scene.gunDrops) {
    if (inReach(item.pos)) {
      offer({ kind: 'ammo', pos: item.pos, item, label: 'Pick up' });
    }
  }
  for (const item of scene.medkits) {
    if (item.isBeingPickedUp || !inReach(item.pos)) continue;
    const amount = Math.min(item.healAmount, player.maxHealth - player.health);
    if (amount > 0) {
      offer({ kind: 'heal', pos: item.pos, item, label: 'Heal' });
    } else if (player.pos.distSq(item.pos) < fullKitSq) {
      fullKitSq = player.pos.distSq(item.pos);
      fullKit = { kind: 'full', pos: item.pos, label: 'Health full' };
    }
  }
  for (const segment of walls) {
    const doorId = segment.doorId ?? segment.id;
    if (!segment.isDoor || segment.hasHandle === false || !doorId) continue;
    const pos = getDoorHandlePos(segment);
    if (inReach(pos, doorId)) {
      const opening = map.isDoorClosed(doorId);
      offer({ kind: 'door', pos, doorId, segment, opening, label: opening ? 'Open' : 'Close' });
    }
  }
  if (exit) {
    offer({ kind: 'extract', pos: exit, label: 'Extract' });
  }
  result.target ??= fullKit;
  return result;
}
