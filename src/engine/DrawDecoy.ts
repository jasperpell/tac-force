import type { NoiseDecoy } from '../entities/NoiseDecoy';
import type { Vector2 } from './Vector2';

const AMBER = '#ffcf70';

export function drawDecoyAim(ctx: CanvasRenderingContext2D, start: Vector2, end: Vector2) {
  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 207, 112, 0.18)';
  ctx.beginPath();
  ctx.arc(end.x, end.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawDecoy(ctx: CanvasRenderingContext2D, decoy: NoiseDecoy) {
  const { pos, height, ringProgress } = decoy;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.ellipse(1, 1, 3.6, 2.5, 0, 0, 2 * Math.PI);
  ctx.fill();
  if (ringProgress < 1) {
    ctx.strokeStyle = AMBER;
    ctx.globalAlpha = (1 - ringProgress) ** 2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 5 + ringProgress * 58, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.translate(0, -height);
  ctx.fillStyle = '#19232c';
  ctx.strokeStyle = '#acb6bb';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = height > 0 || ringProgress < 0.35 ? '#fff5c5' : AMBER;
  ctx.beginPath();
  ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
