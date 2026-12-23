import type { Bearing, Navigation } from './EventBus';
import type { Game } from './Game';
import type { LineSegment } from './Raycaster';
import type { SupplyMarker } from './SupplyMemory';
import { Vector2 } from './Vector2';

export interface FloorMap {
  floor: number;
  tileSize: number;
  bounds: { x: number; y: number; w: number; h: number };
  plan: readonly LineSegment[];
  explored: HTMLCanvasElement;
  player: Vector2;
  facing: number;
  exit: Vector2;
  waypoint?: Vector2;
  navigation: Navigation;
  supplies: SupplyMarker[];
}

/** Read only while paused, when the renderer's exploration mask is stationary. */
export function getFloorMap(game: Game): FloorMap {
  const { playBounds, tileSize, floorPlan } = game.map;
  return {
    floor: game.floor,
    tileSize,
    // Pad the perimeter by one tile so edge markers remain fully visible.
    bounds: {
      x: (playBounds.x - 1) * tileSize, y: (playBounds.y - 1) * tileSize,
      w: (playBounds.w + 2) * tileSize, h: (playBounds.h + 2) * tileSize,
    },
    plan: floorPlan,
    explored: game.renderSystem.fowMaskCanvas,
    player: game.player.pos.clone(),
    facing: Math.atan2(game.player.dir.y, game.player.dir.x),
    exit: game.extractionZone.center.clone(),
    navigation: game.getNavigation(),
    waypoint: game.waypoint?.clone(),
    supplies: game.renderSystem.supplyMemory.markers(game.cashes, game.medkits),
  };
}

export function describeBearing({ bearing, tiles }: Bearing): string {
  if (tiles === 0) return 'Here';
  const direction = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8];
  return `${tiles} ${tiles === 1 ? 'tile' : 'tiles'} ${direction}`;
}

export function describeExit(nav: Navigation): string {
  return nav.atExit ? 'At exit' : `Exit · ${describeBearing(nav)}`;
}

/** Keep pins inside the playable rectangle, excluding the map's one-tile margin.
 * Never consult hidden walls or supplies when choosing a destination. */
export function mapPoint(map: Pick<FloorMap, 'tileSize' | 'bounds'>, x: number, y: number): Vector2 {
  const { tileSize, bounds } = map;
  const limit = (n: number, start: number, size: number) =>
    Math.max(start + tileSize, Math.min(start + size - tileSize, n));
  return new Vector2(limit(x, bounds.x, bounds.w), limit(y, bounds.y, bounds.h));
}

export function drawFloorMap(canvas: HTMLCanvasElement, map: FloorMap) {
  const { bounds, tileSize, explored } = map;
  canvas.width = bounds.w;
  canvas.height = bounds.h;
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.translate(-bounds.x, -bounds.y);
  ctx.fillStyle = '#324a54';
  ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);

  for (const { p1, p2, isDoor, isWindow } of map.plan) {
    ctx.lineWidth = isDoor ? 15 : isWindow ? 9 : 7;
    ctx.strokeStyle = isDoor ? '#ffcb7b' : isWindow ? '#65d7ff' : '#d2e6ea';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  // Clip the entire drawing, including partial walls, to the player's memory.
  // Dynamic entities are deliberately absent from this layer.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(explored, 0, 0);
  ctx.restore();

  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#0b141b';
  ctx.fillRect(0, 0, bounds.w, bounds.h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath();
  for (let x = tileSize; x < bounds.w; x += tileSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, bounds.h);
  }
  for (let y = tileSize; y < bounds.h; y += tileSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(bounds.w, y);
  }
  ctx.strokeStyle = 'rgba(158, 197, 213, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();
}
