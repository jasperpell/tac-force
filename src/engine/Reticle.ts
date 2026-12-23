import type { Player } from '../entities/Player';
import type { Vector2 } from './Vector2';

type Reticle =
  | { kind: 'aim'; gap: number; ads: boolean }
  | { kind: 'reload'; progress: number }
  | { kind: 'empty' | 'decoy' };

export function getReticle(
  player: Pick<Player, 'isADS' | 'ammo' | 'isReloading' | 'reloadTimer' | 'reloadDuration'>,
  spread: number,
  aimingDecoy: boolean,
): Reticle {
  if (aimingDecoy) return { kind: 'decoy' };
  if (player.isReloading) {
    const remaining = player.reloadDuration > 0 ? player.reloadTimer / player.reloadDuration : 0;
    return { kind: 'reload', progress: Math.min(1, Math.max(0, 1 - remaining)) };
  }
  if (!player.ammo) return { kind: 'empty' };
  // Show relative dispersion, leaving room for the center dot and the hit marker
  // even while turning quickly with a wide-spread weapon.
  const gap = 4 + 24 * (1 - Math.exp(-4 * spread));
  return { kind: 'aim', gap, ads: player.isADS };
}

export function drawReticle(ctx: CanvasRenderingContext2D, pointer: Vector2, reticle: Reticle) {
  const amber = '#ffcf70';
  const backing = 'rgba(2, 8, 12, 0.88)';
  ctx.save();
  ctx.translate(pointer.x, pointer.y);

  function stroke(color: string, width = 2) {
    ctx.lineWidth = width + 2;
    ctx.strokeStyle = backing;
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  const color = reticle.kind === 'aim' ? (reticle.ads ? '#84ffc0' : '#fff')
    : reticle.kind === 'empty' ? '#ff8b80' : amber;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (reticle.kind) {
    case 'aim': {
      const { gap } = reticle;
      const length = reticle.ads ? 4 : 5;
      for (const sign of [-1, 1]) {
        ctx.moveTo(sign * gap, 0);
        ctx.lineTo(sign * (gap + length), 0);
        ctx.moveTo(0, sign * gap);
        ctx.lineTo(0, sign * (gap + length));
      }
      stroke(color);
      break;
    }
    case 'reload': {
      const start = -Math.PI / 2;
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      stroke('rgba(255, 255, 255, 0.32)');
      ctx.beginPath();
      ctx.arc(0, 0, 11, start, start + reticle.progress * Math.PI * 2);
      stroke(color, 2.5);
      break;
    }
    case 'empty':
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.moveTo(-4, 0);
      ctx.lineTo(4, 0);
      stroke(color);
      break;
    case 'decoy':
      ctx.moveTo(0, -8);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      stroke(color);
      break;
  }
  if (reticle.kind !== 'empty') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = backing;
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
}
