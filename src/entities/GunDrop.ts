import { canReach } from '../engine/Clearance';
import { drawInteractTooltip } from '../engine/InteractTooltip';
import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import type { Player } from './Player';
import type { LargeCabinet } from './LargeCabinet';
import { isPointInFOV } from '../engine/Vision';
import type { LoadedWeapon } from '../assets/3d-models/WeaponRegistry';

// A dropped gun, left behind by a dead enemy. Static pickup — no physics.
export class GunDrop {
  pos: Vector2;
  rotation: number;
  isPlayerNearby: boolean = false;
  weapon: LoadedWeapon;

  constructor(pos: Vector2, weapon: LoadedWeapon, rotation: number = Math.random() * Math.PI * 2) {
    this.pos = pos;
    this.weapon = weapon;
    this.rotation = rotation;
  }

  get ammoAmount(): number {
    return this.weapon.config.stats.magSize * 2;
  }

  get ammoType(): string {
    return this.weapon.config.id === 'pistol' ? 'pistol' : 'rifle';
  }

  update(
    player: Player,
    walls: LineSegment[],
    largeCabinets: LargeCabinet[] = []
  ) {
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
    if (isDim) ctx.filter = 'brightness(0.45)';
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    const { render } = this.weapon.config;
    const drawWidth = render.sourceWidth * render.scale * render.lengthScale;
    const drawHeight = drawWidth * render.sideAspect;
    ctx.drawImage(this.weapon.sideImage, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);

    ctx.restore();
  }

  drawTooltip(ctx: CanvasRenderingContext2D) {
    if (this.isPlayerNearby) {
      drawInteractTooltip(ctx, this.pos);
    }
  }
}
