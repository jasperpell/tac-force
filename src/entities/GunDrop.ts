import { drawInteractTooltip } from '../engine/InteractTooltip';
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
      drawInteractTooltip(ctx, this.pos);
    }
  }
}
