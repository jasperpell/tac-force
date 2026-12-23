import { canReach } from '../engine/Clearance';
import { drawInteractTooltip } from '../engine/InteractTooltip';
import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import type { Player } from './Player';
import type { LargeCabinet } from './LargeCabinet';
import type { SmallCabinet } from './SmallCabinet';
import { isPointInFOV } from '../engine/Vision';

export class Medkit {
  pos: Vector2;
  healAmount: number = 100;
  rotation: number;
  isPlayerNearby: boolean = false;
  isBeingPickedUp: boolean = false;
  parentCabinet: SmallCabinet | null = null;
  cabinetOffset: Vector2 = new Vector2(0, 0);

  constructor(pos: Vector2, rotation: number = (Math.random() - 0.5) * 0.4) {
    this.pos = pos;
    this.rotation = rotation;
  }

  setParentCabinet(cabinet: SmallCabinet) {
    this.parentCabinet = cabinet;
    this.cabinetOffset = this.pos.sub(cabinet.pos);
  }

  update(
    player: Player,
    walls: LineSegment[] = [],
    largeCabinets: LargeCabinet[] = []
  ) {
    if (this.parentCabinet && !this.isBeingPickedUp) {
      this.pos = this.parentCabinet.pos.add(this.cabinetOffset);
    }

    if (this.isBeingPickedUp || player.isDead) {
      this.isPlayerNearby = false;
      return;
    }

    const dist = this.pos.dist(player.pos);
    const isWithinPickupRange = dist - player.radius <= 24;
    if (isWithinPickupRange) {
      this.isPlayerNearby = isPointInFOV(player, this.pos, walls, largeCabinets) && canReach(player.pos, this.pos, walls, largeCabinets);
    } else {
      this.isPlayerNearby = false;
    }
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    const w = 10;
    const h = 8;

    // Shadow
    ctx.fillStyle = isDim ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-w / 2 + 0.6, -h / 2 + 0.6, w, h);

    // Outer border & pouch body
    ctx.fillStyle = isDim ? '#5a5f63' : '#d9dfe3';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = isDim ? '#2b2f31' : '#586168';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(-w / 2, -h / 2, w, h);

    // Cross
    ctx.fillStyle = isDim ? '#5e1d1d' : '#c93838';
    ctx.fillRect(-0.9, -2.4, 1.8, 4.8);
    ctx.fillRect(-2.4, -0.9, 4.8, 1.8);

    ctx.restore();
  }

  drawTooltip(ctx: CanvasRenderingContext2D) {
    if (this.isPlayerNearby) {
      drawInteractTooltip(ctx, this.pos);
    }
  }
}
