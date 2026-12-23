import type { Vector2 } from './Vector2';
import type { Interaction } from './Interactions';

export const INTERACT_PROXIMITY_FADE_TILES = 2.5;
const INTERACT_PROXIMITY_MAX_TILES = 2;
const INTERACT_PROXIMITY_MAX_RADIUS = 1.5;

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

/** Screen-space label with a short leader so the item remains visible. */
export function drawInteractTooltip(
  ctx: CanvasRenderingContext2D,
  action: Interaction,
  anchor: Vector2,
  player: Vector2,
  key: string
): void {
  const enabled = action.kind !== 'full';
  const accent = action.kind === 'subdue' ? '#9bd8ff'
    : action.kind === 'extract' || action.kind === 'cash' ? '#8ce8b5' : '#f2f6f8';
  ctx.save();
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  const keyWidth = enabled ? Math.max(28, Math.ceil(ctx.measureText(key).width) + 18) : 0;
  const width = Math.ceil(ctx.measureText(action.label).width) + keyWidth + 20;
  const left = Math.round(Math.max(6, Math.min(ctx.canvas.width - width - 6, anchor.x - width / 2)));
  const below = anchor.y < 76 || (anchor.y > player.y && anchor.y < ctx.canvas.height - 76);
  const gap = Math.max(22, 39 - Math.abs(anchor.y - player.y));
  const top = Math.round(anchor.y + (below ? gap : -gap - 32));

  if (anchor.distSq(player) > 30 ** 2) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y + (below ? 6 : -6));
    ctx.lineTo(anchor.x, below ? top : top + 32);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(8, 15, 19, 0.94)';
  ctx.fillRect(left, top, width, 32);
  ctx.strokeStyle = 'rgba(205, 222, 230, 0.5)';
  ctx.strokeRect(left + 0.5, top + 0.5, width - 1, 31);
  if (enabled) {
    ctx.fillStyle = accent;
    ctx.fillRect(left + 6, top + 6, keyWidth - 8, 20);
    ctx.fillStyle = '#091115';
    ctx.textAlign = 'center';
    ctx.fillText(key, left + 2 + keyWidth / 2, top + 16);
  }
  ctx.fillStyle = enabled ? accent : '#b3c3cc';
  ctx.textAlign = 'left';
  ctx.fillText(action.label, left + 10 + keyWidth, top + 16);
  if (action.kind === 'subdue') {
    ctx.fillStyle = '#324452';
    ctx.fillRect(left, top + 30, width, 3);
    ctx.fillStyle = accent;
    ctx.fillRect(left, top + 30, width * action.progress, 3);
  }
  ctx.restore();
}
