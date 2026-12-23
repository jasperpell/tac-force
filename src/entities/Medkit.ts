import { Vector2 } from '../engine/Vector2';
import type { SmallCabinet } from './SmallCabinet';

export class Medkit {
  pos: Vector2;
  healAmount: number = 100;
  rotation: number;
  isBeingPickedUp: boolean = false;
  parentCabinet: SmallCabinet | null = null;
  cabinetOffset: Vector2 = new Vector2(0, 0);

  constructor(pos: Vector2, random = Math.random) {
    this.pos = pos;
    this.rotation = (random() - 0.5) * 0.4;
  }

  setParentCabinet(cabinet: SmallCabinet) {
    this.parentCabinet = cabinet;
    this.cabinetOffset = this.pos.sub(cabinet.pos);
  }

  update() {
    if (this.parentCabinet && !this.isBeingPickedUp) {
      this.pos = this.parentCabinet.pos.add(this.cabinetOffset);
    }
  }

  draw(ctx: CanvasRenderingContext2D, isDim = false, position = this.pos) {
    ctx.save();
    ctx.translate(position.x, position.y);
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
}
