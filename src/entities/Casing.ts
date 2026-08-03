import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import { soundSystem } from '../engine/SoundSystem';

export class Casing {
  pos: Vector2;
  vel: Vector2;
  rotation: number;
  rotationSpeed: number;
  friction: number;
  isLanded: boolean = false;
  image: HTMLImageElement;
  emitIndicatorOnBounce: boolean;

  constructor(pos: Vector2, vel: Vector2, image: HTMLImageElement, emitIndicatorOnBounce: boolean = true) {
    this.pos = pos;
    this.vel = vel;
    this.image = image;
    this.emitIndicatorOnBounce = emitIndicatorOnBounce;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 30; // fast spin
    this.friction = 3.0 + Math.random() * 2.0; // sliding friction
  }

  update(dt: number, walls: LineSegment[], playerPos?: Vector2) {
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
      const impactSpeed = Math.abs(dot);
      
      this.vel = this.vel.sub(hitNormal.mul(2 * dot)).mul(0.4); // 0.4 restitution
      if (this.vel.mag() < 15) {
        this.vel = new Vector2(0, 0);
        this.rotationSpeed = 0;
        this.isLanded = true;
      }
      
      // Play bounce sound if impact was hard enough
      if (impactSpeed > 20 && playerPos) {
        const volumeMult = Math.min(1, impactSpeed / 200);
        soundSystem.playCasingBounce(this.pos, playerPos, volumeMult, this.emitIndicatorOnBounce);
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

    const drawWidth = 5;
    const drawHeight = 5;
    ctx.drawImage(this.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);

    ctx.restore();
  }
}
