import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import type { Player } from './Player';
import type { LargeCabinet } from './LargeCabinet';
import { isPointInFOV } from './Cash';

// A dropped M4, left behind by a dead enemy. Static pickup — no physics.
export class GunDrop {
  pos: Vector2;
  rotation: number;
  isPlayerNearby: boolean = false;
  image: HTMLImageElement;

  constructor(pos: Vector2, image: HTMLImageElement, rotation: number = Math.random() * Math.PI * 2) {
    this.pos = pos;
    this.image = image;
    this.rotation = rotation;
  }

  update(
    player: Player,
    walls: LineSegment[],
    largeCabinets: LargeCabinet[] = []
  ) {
    const dist = this.pos.dist(player.pos);
    const isWithinPickupRange = dist - player.radius <= 24;

    if (isWithinPickupRange) {
      this.isPlayerNearby = isPointInFOV(player, this.pos, walls, largeCabinets);
    } else {
      this.isPlayerNearby = false;
    }
  }

  private drawETooltip(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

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

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    if (isDim) ctx.filter = 'brightness(0.45)';
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    // Match in-hand M4 length: 1200 * 0.045 * 0.5 (see RenderSystem.drawCharacter)
    const drawWidth = 27;
    const drawHeight = drawWidth * (469.74353 / 1610);
    ctx.drawImage(this.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);

    ctx.restore();
  }

  drawTooltip(ctx: CanvasRenderingContext2D) {
    if (this.isPlayerNearby) {
      this.drawETooltip(ctx);
    }
  }
}
