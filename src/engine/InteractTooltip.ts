import { Vector2 } from './Vector2';
import type { Interaction } from './Interactions';

export const INTERACT_PROXIMITY_FADE_TILES = 2.5;
const INTERACT_PROXIMITY_MAX_TILES = 2;
const INTERACT_PROXIMITY_MAX_RADIUS = 1.5;
const TOOLTIP_HEIGHT = 32;
const ANCHOR_GAP = 6;
const LEADER_LENGTH = 24;

export function drawInteractProximityCircle(
  ctx: CanvasRenderingContext2D,
  targetPos: Vector2,
  playerPos: Vector2,
  tileSize: number = 40
): void {
  const fadeStartDist = tileSize * INTERACT_PROXIMITY_FADE_TILES;
  const maxSizeDist = tileSize * INTERACT_PROXIMITY_MAX_TILES;
  const dist = targetPos.dist(playerPos);
  if (dist >= fadeStartDist) return;

  const t = Math.min(1, (fadeStartDist - dist) / (fadeStartDist - maxSizeDist));
  const radius = INTERACT_PROXIMITY_MAX_RADIUS * t;
  if (radius <= 0) return;

  ctx.save();
  ctx.translate(targetPos.x, targetPos.y);
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * t})`;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function getInteractTooltipLayout(anchor: Vector2, player: Vector2, width: number) {
  const offset = anchor.sub(player);
  const direction = offset.magSq() === 0 ? new Vector2(0, -1) : offset.normalize();
  const start = anchor.add(direction.mul(ANCHOR_GAP));
  const end = start.add(direction.mul(LEADER_LENGTH));

  // Continue along the ray until the box's near edge sits exactly at the line end.
  const halfWidth = width / 2;
  const halfHeight = TOOLTIP_HEIGHT / 2;
  const edgeToCenter = Math.min(halfWidth / Math.abs(direction.x), halfHeight / Math.abs(direction.y));
  const center = end.add(direction.mul(edgeToCenter));
  return { start, end, left: center.x - halfWidth, top: center.y - halfHeight };
}

/** Screen-space label with a short leader so the item remains visible. */
export function drawInteractTooltip(
  ctx: CanvasRenderingContext2D,
  action: Interaction,
  anchor: Vector2,
  player: Vector2
): void {
  const enabled = action.kind !== 'full';
  const accent = action.kind === 'extract' || action.kind === 'cash' ? '#8ce8b5' : '#f2f6f8';
  ctx.save();
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  const keyWidth = enabled ? 28 : 0;
  const width = Math.ceil(ctx.measureText(action.label).width) + keyWidth + 20;
  const { start, end, left, top } = getInteractTooltipLayout(anchor, player, width);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.fillStyle = 'rgba(8, 15, 19, 0.94)';
  ctx.fillRect(left, top, width, TOOLTIP_HEIGHT);
  ctx.strokeStyle = 'rgba(205, 222, 230, 0.5)';
  ctx.strokeRect(left + 0.5, top + 0.5, width - 1, TOOLTIP_HEIGHT - 1);
  if (enabled) {
    ctx.fillStyle = accent;
    ctx.fillRect(left + 6, top + 6, 20, 20);
    ctx.fillStyle = '#091115';
    ctx.textAlign = 'center';
    ctx.fillText('E', left + 16, top + TOOLTIP_HEIGHT / 2);
  }
  ctx.fillStyle = enabled ? accent : '#b3c3cc';
  ctx.textAlign = 'left';
  ctx.fillText(action.label, left + 10 + keyWidth, top + TOOLTIP_HEIGHT / 2);
  ctx.restore();
}
