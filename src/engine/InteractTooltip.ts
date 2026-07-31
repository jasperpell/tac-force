import { Vector2 } from './Vector2';

export function drawInteractTooltip(ctx: CanvasRenderingContext2D, pos: Vector2): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);

  const radius = 5.5;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.arc(0.5, 0.5, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(10, 10, 12, 0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 7px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', 0, 0.5);

  ctx.restore();
}
