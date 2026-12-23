import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';

export type MagazineVariant = 'rifle' | 'pistol';

export class MagazineDrop {
  pos: Vector2;
  vel: Vector2;
  rotation: number;
  rotationSpeed: number;
  friction: number;
  isLanded: boolean = false;
  image: HTMLImageElement;
  variant: MagazineVariant;
  isLoaded: boolean;

  constructor(
    pos: Vector2,
    vel: Vector2,
    image: HTMLImageElement,
    variant: MagazineVariant = 'rifle',
    isLoaded: boolean = false
  ) {
    this.pos = pos;
    this.vel = vel;
    this.image = image;
    this.variant = variant;
    this.isLoaded = isLoaded;
    
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 15;
    this.friction = 4.0 + Math.random() * 2.0;
  }

  update(dt: number, walls: LineSegment[]) {
    if (this.isLanded) return;

    const speed = this.vel.mag();
    if (speed < 5) {
      this.vel = new Vector2(0, 0);
      this.rotationSpeed = 0;
      this.isLanded = true;
      return;
    }

    const moveStep = this.vel.mul(dt);
    const moveDist = moveStep.mag();
    const moveDir = moveDist > 0 ? moveStep.mul(1 / moveDist) : new Vector2(0, 0);

    let hitSomething = false;
    let closestParam = moveDist;
    let hitNormal: Vector2 | null = null;

    for (const wall of walls) {
      const hit = Raycaster.getIntersection(this.pos, moveDir, wall);
      if (hit && hit.param >= 0 && hit.param <= closestParam) {
        closestParam = hit.param;
        hitSomething = true;

        const wallVec = wall.p2.sub(wall.p1);
        let normal = new Vector2(-wallVec.y, wallVec.x).normalize();
        if (moveDir.dot(normal) > 0) {
          normal = normal.mul(-1);
        }
        hitNormal = normal;
      }
    }

    if (hitSomething && hitNormal) {
      this.pos = this.pos.add(moveDir.mul(closestParam));
      // Bounce with damping
      const dot = this.vel.dot(hitNormal);
      this.vel = this.vel.sub(hitNormal.mul(2 * dot)).mul(0.3);
      if (this.vel.mag() < 15) {
        this.vel = new Vector2(0, 0);
        this.rotationSpeed = 0;
        this.isLanded = true;
      }
    } else {
      this.pos = this.pos.add(moveStep);
    }

    // Apply friction drag
    this.vel = this.vel.mul(Math.max(0, 1 - this.friction * dt));
    this.rotation += this.rotationSpeed * dt;
    this.rotationSpeed *= Math.max(0, 1 - this.friction * dt);
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    if (isDim) ctx.filter = 'brightness(0.45)';
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    if (this.variant === 'pistol') {
      // Compact straight pistol magazine (visibly smaller than the 12x15 curved rifle mag)
      const bodyW = 4.4;
      const bodyH = 8.4;
      const halfW = bodyW / 2;
      const halfH = bodyH / 2;

      // Gunmetal body
      ctx.fillStyle = '#2d3136';
      ctx.strokeStyle = '#141619';
      ctx.lineWidth = 0.7;
      ctx.fillRect(-halfW, -halfH, bodyW, bodyH);
      ctx.strokeRect(-halfW, -halfH, bodyW, bodyH);

      // Subtle steel highlight ridge along the left edge
      ctx.fillStyle = '#4f565f';
      ctx.fillRect(-halfW + 0.45, -halfH + 1.0, 0.9, bodyH - 2.4);

      // Flared baseplate at bottom
      const baseW = 5.4;
      const baseH = 1.6;
      ctx.fillStyle = '#181a1d';
      ctx.fillRect(-baseW / 2, halfH - baseH + 0.6, baseW, baseH);

      // Top feed lip recess or loaded brass-tip round accent
      if (this.isLoaded) {
        ctx.fillStyle = '#d4b254';
        ctx.fillRect(-halfW + 0.7, -halfH - 0.4, bodyW - 1.4, 1.5);
        ctx.fillStyle = '#edd27a';
        ctx.fillRect(-halfW + 1.1, -halfH - 0.4, 1.0, 1.1);
      } else {
        ctx.fillStyle = '#141619';
        ctx.fillRect(-halfW + 0.6, -halfH, bodyW - 1.2, 1.1);
      }
    } else {
      const drawWidth = 12;
      const drawHeight = 15;
      ctx.drawImage(this.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    }

    ctx.restore();
  }
}
